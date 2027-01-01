import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { getGoogleMeetAttendanceDetails } from '@/lib/google-meet'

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

    const { classId, studentId, status, recordingUrl, remarks, homework, durationMinutes, presentStudentIds } = await request.json()
    if (!classId || !studentId) {
      return NextResponse.json({ error: 'classId and studentId are required' }, { status: 400 })
    }

    const supabaseAdmin = getAdminClient()

    // Check user role
    const { data: userProfile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const isPrivileged = userProfile?.role === 'superadmin' || userProfile?.role === 'admin'

    // Verify class exists and get teacher_id, scheduled_at, recording_url, and meet_link
    const { data: classRecord, error: fetchClassError } = await supabaseAdmin
      .from('classes')
      .select('id, teacher_id, scheduled_at, status, recording_url, meet_link')
      .eq('id', classId)
      .single()

    if (fetchClassError || !classRecord) {
      return NextResponse.json({ error: 'Class not found' }, { status: 404 })
    }

    if (!isPrivileged && classRecord.teacher_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden - not your class' }, { status: 403 })
    }

    // Teachers can only mark attendance after the class scheduled date & time has arrived
    if (!isPrivileged && classRecord.scheduled_at) {
      const scheduledTime = new Date(classRecord.scheduled_at).getTime()
      if (scheduledTime > Date.now()) {
        return NextResponse.json(
          { error: 'Attendance cannot be marked before the scheduled class date and time.' },
          { status: 400 }
        )
      }
    }

    let existingMeta: any = {}
    if (classRecord.recording_url && typeof classRecord.recording_url === 'string' && classRecord.recording_url.trim().startsWith('{')) {
      try {
        existingMeta = JSON.parse(classRecord.recording_url)
      } catch (e) {}
    }
    const sessionTitle = existingMeta.title || 'Moral Class Alihsan Academy'

    // Resolve real duration, recording URL, and automated attendance via Google Meet API:
    // Teachers cannot manually override attendance or duration; only admins/superadmins can override.
    let finalDuration: number | null = existingMeta.duration_minutes || null
    let detectedRecordingUrl: string | null = null
    let resolvedStatus: string = existingMeta.status_detail || 'present'

    const alreadyEvaluated =
      classRecord.status === 'completed' &&
      (Boolean(existingMeta.group_attendance_confirmed) ||
        (typeof existingMeta.duration_minutes === 'number' && existingMeta.duration_minutes > 0))

    if (isPrivileged) {
      if (typeof durationMinutes === 'number' && durationMinutes > 0) {
        finalDuration = Math.round(durationMinutes)
      }
      if (status) {
        resolvedStatus = status
      }
    } else if (classRecord.meet_link && !alreadyEvaluated) {
      const [{ data: teacherProfile }, { data: teacherDetails }, { data: studentDetails }] = await Promise.all([
        supabaseAdmin.from('profiles').select('email').eq('id', classRecord.teacher_id).maybeSingle(),
        supabaseAdmin.from('teacher_profiles').select('name, full_name').eq('user_id', classRecord.teacher_id).maybeSingle(),
        supabaseAdmin.from('student_profiles').select('name').eq('user_id', studentId).maybeSingle(),
      ])

      const sessionDetails = await getGoogleMeetAttendanceDetails(
        classRecord.meet_link,
        teacherProfile?.email || user.email,
        teacherDetails?.name || teacherDetails?.full_name || null,
        studentDetails?.name ? [studentDetails.name] : []
      )

      if (sessionDetails.durationMinutes !== null && sessionDetails.durationMinutes > 0) {
        finalDuration = sessionDetails.durationMinutes
      }
      if (sessionDetails.recordingUrl) {
        detectedRecordingUrl = sessionDetails.recordingUrl
      }
      // Always allow Google Meet's finalized outcome to set or heal an auto_marked status
      if ((!existingMeta.status_detail || existingMeta.auto_marked) && sessionDetails.hasEndedConference && sessionDetails.attendanceOutcome) {
        resolvedStatus = sessionDetails.attendanceOutcome
      }
    }

    const finalRecordingUrl = detectedRecordingUrl || recordingUrl || existingMeta.recording_url || null

    const baseMetaObj = {
      ...existingMeta,
      title: sessionTitle,
      recording_url: finalRecordingUrl,
      status_detail: resolvedStatus,
      reason: resolvedStatus,
      remarks: remarks || '',
      homework: typeof homework === 'string' ? homework.trim() : (existingMeta.homework || null),
      duration_minutes: finalDuration,
      ...(isPrivileged && status ? { auto_marked: false } : {}),
    }

    const metaPayload = JSON.stringify(baseMetaObj)

    // Identify target classes: single class or all sibling classes in the same group session
    const targetClasses: { id: string; student_id: string }[] = [{ id: classId, student_id: studentId }]

    if (existingMeta.is_group && existingMeta.group_id) {
      const { data: siblingClasses } = await supabaseAdmin
        .from('classes')
        .select('id, student_id, recording_url')
        .eq('teacher_id', classRecord.teacher_id)
        .eq('scheduled_at', classRecord.scheduled_at)
        .neq('id', classId)

      if (siblingClasses) {
        for (const sib of siblingClasses) {
          let sibMeta: any = {}
          if (sib.recording_url && typeof sib.recording_url === 'string' && sib.recording_url.trim().startsWith('{')) {
            try { sibMeta = JSON.parse(sib.recording_url) } catch {}
          }
          if (sibMeta.group_id && sibMeta.group_id === existingMeta.group_id) {
            targetClasses.push({ id: sib.id, student_id: sib.student_id })
          }
        }
      }
    }

    const useGroupChecklist =
      Array.isArray(presentStudentIds) &&
      !!existingMeta.is_group &&
      !!existingMeta.group_id &&
      (presentStudentIds.length > 0 || resolvedStatus !== 'teacher_unavailable')

    const nowIso = new Date().toISOString()

    await Promise.all(
      targetClasses.map(async (target) => {
        let targetMetaPayload = metaPayload
        let targetDbStatus: 'present' | 'absent' = resolvedStatus === 'present' ? 'present' : 'absent'

        if (useGroupChecklist) {
          const isPresent = presentStudentIds.includes(target.student_id)
          const targetDetail = isPresent ? 'present' : 'student_unavailable'
          const targetDuration = isPresent ? finalDuration : 0
          targetDbStatus = isPresent ? 'present' : 'absent'
          targetMetaPayload = JSON.stringify({
            ...baseMetaObj,
            status_detail: targetDetail,
            reason: targetDetail,
            duration_minutes: targetDuration,
            auto_marked: false,
            group_attendance_confirmed: true,
          })
        }

        const [{ error: clsUpdateErr }, { data: existingAttendanceRows }] = await Promise.all([
          supabaseAdmin
            .from('classes')
            .update({
              status: 'completed',
              recording_url: targetMetaPayload,
            })
            .eq('id', target.id),
          supabaseAdmin
            .from('attendance')
            .select('id')
            .eq('class_id', target.id)
            .order('marked_at', { ascending: false }),
        ])

        if (clsUpdateErr) throw clsUpdateErr

        if (existingAttendanceRows && existingAttendanceRows.length > 0) {
          const { error: attUpdateErr } = await supabaseAdmin
            .from('attendance')
            .update({
              status: targetDbStatus,
              marked_at: nowIso,
            })
            .eq('id', existingAttendanceRows[0].id)

          if (attUpdateErr) throw attUpdateErr

          if (existingAttendanceRows.length > 1) {
            const extraIds = existingAttendanceRows.slice(1).map((r: any) => r.id)
            await supabaseAdmin.from('attendance').delete().in('id', extraIds)
          }
        } else {
          const { error: attendanceError } = await supabaseAdmin
            .from('attendance')
            .insert({
              class_id: target.id,
              student_id: target.student_id,
              teacher_id: classRecord.teacher_id,
              status: targetDbStatus,
              marked_at: nowIso,
            })

          if (attendanceError && attendanceError.code !== '23505') {
            throw attendanceError
          }
        }
      })
    )

    return NextResponse.json({ success: true })
  } catch (error: any) {
    console.error('Error in complete class route:', error)
    return NextResponse.json({ error: error.message }, { status: 400 })
  }
}
