import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getGoogleMeetAttendanceDetails, MeetAttendanceDetails } from '@/lib/google-meet'

export const dynamic = 'force-dynamic'

/**
 * Automatically evaluates past scheduled classes using Google Meet API v2
 * (conferenceRecords + participants + recordings) and marks attendance:
 * - Teacher + Student joined -> present (Attended) + total call duration
 * - Teacher joined, no student -> student_unavailable (Student Absent)
 * - Teacher never joined (or >90m past with no conference) -> teacher_unavailable (Teacher Missed)
 */
export async function POST(request: Request) {
  try {
    const supabase = await createServerSupabaseClient()
    const authHeader = request.headers.get('Authorization')
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null
    const {
      data: { user },
      error: userError,
    } = bearerToken
      ? await supabase.auth.getUser(bearerToken)
      : await supabase.auth.getUser()

    if (userError || !user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const supabaseAdmin = getAdminClient()
    const { data: userProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = userProfile?.role || user.user_metadata?.role || 'student'
    if (!['teacher', 'student', 'admin', 'superadmin'].includes(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const nowMs = Date.now()
    const evalCutoffIso = new Date(nowMs - 45 * 60 * 1000).toISOString() // 45m after scheduled start
    const missedCutoffMs = nowMs - 90 * 60 * 1000 // 90m grace before marking no-conference as Teacher Missed

    let query = supabaseAdmin
      .from('classes')
      .select('id, teacher_id, student_id, meet_link, scheduled_at, status, recording_url')
      .eq('status', 'scheduled')
      .not('meet_link', 'is', null)
      .lte('scheduled_at', evalCutoffIso)
      .order('scheduled_at', { ascending: false })
      .limit(30)

    if (role === 'teacher') {
      query = query.eq('teacher_id', user.id)
    } else if (role === 'student') {
      query = query.eq('student_id', user.id)
    }

    const { data: candidateClasses, error: fetchErr } = await query
    if (fetchErr) throw fetchErr

    if (!candidateClasses || candidateClasses.length === 0) {
      return NextResponse.json({ updatedCount: 0, updatedClassIds: [] })
    }

    // Batch-fetch teacher emails/names and student names
    const uniqueTeacherIds = Array.from(new Set(candidateClasses.map((c) => c.teacher_id).filter(Boolean)))
    const uniqueStudentIds = Array.from(new Set(candidateClasses.map((c) => c.student_id).filter(Boolean)))
    const [{ data: teacherProfiles }, { data: teacherDetails }, { data: studentDetails }] = await Promise.all([
      supabaseAdmin.from('profiles').select('id, email').in('id', uniqueTeacherIds),
      supabaseAdmin.from('teacher_profiles').select('user_id, name, full_name').in('user_id', uniqueTeacherIds),
      supabaseAdmin.from('student_profiles').select('user_id, name').in('user_id', uniqueStudentIds),
    ])

    const studentNameMap = new Map<string, string>()
    for (const s of studentDetails || []) {
      if (s.user_id && s.name) {
        studentNameMap.set(s.user_id, s.name)
      }
    }

    const teacherInfoMap = new Map<string, { email: string | null; name: string | null }>()
    for (const id of uniqueTeacherIds) {
      const p = (teacherProfiles || []).find((x: any) => x.id === id)
      const d = (teacherDetails || []).find((x: any) => x.user_id === id)
      teacherInfoMap.set(id, {
        email: p?.email || null,
        name: d?.name || d?.full_name || null,
      })
    }

    // Deduplicate Google Meet API lookups by meet_link
    const uniqueMeetLinks = Array.from(new Set(candidateClasses.map((c) => c.meet_link).filter(Boolean) as string[]))
    const meetDetailsMap = new Map<string, MeetAttendanceDetails>()

    for (const link of uniqueMeetLinks) {
      const matchingClasses = candidateClasses.filter((c) => c.meet_link === link)
      const sample = matchingClasses[0]
      const tInfo = sample ? teacherInfoMap.get(sample.teacher_id) : undefined
      const linkStudentNames = matchingClasses
        .map((c) => studentNameMap.get(c.student_id))
        .filter((n): n is string => Boolean(n))
      const details = await getGoogleMeetAttendanceDetails(link, tInfo?.email, tInfo?.name, linkStudentNames)
      meetDetailsMap.set(link, details)
    }

    const parseMeta = (raw: string | null): Record<string, any> => {
      if (!raw || typeof raw !== 'string') return {}
      if (raw.trim().startsWith('{')) {
        try {
          return JSON.parse(raw)
        } catch {
          return {}
        }
      }
      return { recording_url: raw }
    }

    const updatedClassIds: string[] = []
    const nowIso = new Date().toISOString()

    for (const c of candidateClasses) {
      if (!c.meet_link) continue
      const details = meetDetailsMap.get(c.meet_link)
      const scheduledMs = new Date(c.scheduled_at).getTime()

      let outcome: 'present' | 'student_unavailable' | 'teacher_unavailable' | null = null
      let durationMinutes: number | null = null
      let recordingUrl: string | null = null

      if (details?.hasEndedConference && details.attendanceOutcome) {
        outcome = details.attendanceOutcome
        durationMinutes = details.durationMinutes
        recordingUrl = details.recordingUrl
      } else if (details?.hasActiveConference) {
        // Conference is still live/ongoing (e.g. 90+ mins); wait until the call finishes
        continue
      } else if (scheduledMs <= missedCutoffMs) {
        // 90+ minutes past scheduled start and no active or ended Meet conference ever occurred
        outcome = 'teacher_unavailable'
        durationMinutes = 0
      } else {
        // Still within 45–90m window and conference hasn't ended yet; wait for next check
        continue
      }

      const existingMeta = parseMeta(c.recording_url)
      const nextMeta = JSON.stringify({
        ...existingMeta,
        title: existingMeta.title || 'Moral Class Alihsan Academy',
        recording_url: recordingUrl || existingMeta.recording_url || null,
        status_detail: outcome,
        reason: outcome,
        duration_minutes: durationMinutes,
        auto_marked: true,
        auto_marked_at: nowIso,
      })

      const { error: updErr } = await supabaseAdmin
        .from('classes')
        .update({
          status: 'completed',
          recording_url: nextMeta,
        })
        .eq('id', c.id)

      if (updErr) continue

      const attStatus = outcome === 'present' ? 'present' : 'absent'
      const { data: existingAttRows } = await supabaseAdmin
        .from('attendance')
        .select('id')
        .eq('class_id', c.id)
        .order('marked_at', { ascending: false })

      if (existingAttRows && existingAttRows.length > 0) {
        await supabaseAdmin
          .from('attendance')
          .update({ status: attStatus, marked_at: nowIso })
          .eq('id', existingAttRows[0].id)

        if (existingAttRows.length > 1) {
          const extraIds = existingAttRows.slice(1).map((r: any) => r.id)
          await supabaseAdmin.from('attendance').delete().in('id', extraIds)
        }
      } else {
        await supabaseAdmin
          .from('attendance')
          .insert({
            class_id: c.id,
            student_id: c.student_id,
            teacher_id: c.teacher_id,
            status: attStatus,
            marked_at: nowIso,
          })
      }

      updatedClassIds.push(c.id)
    }

    return NextResponse.json({
      updatedCount: updatedClassIds.length,
      updatedClassIds,
    })
  } catch (error: any) {
    console.error('[Auto Attendance] Error:', error)
    return NextResponse.json({ error: error.message || 'Auto-attendance sync failed' }, { status: 500 })
  }
}
