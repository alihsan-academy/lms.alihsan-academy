import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { addWeeks } from 'date-fns'
import { createGoogleMeetRoom } from '@/lib/google-meet'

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

    const body = await request.json()
    const { studentId, studentIds, groupId, groupName, title, meetLink, date, time, repeatWeekly } = body

    const targetStudentIds: string[] = Array.isArray(studentIds) && studentIds.length > 0
      ? studentIds
      : (studentId ? [studentId] : [])

    if (targetStudentIds.length === 0 || !date || !time) {
      return NextResponse.json({ error: 'studentId (or studentIds), date, and time are required' }, { status: 400 })
    }

    const sessionTitle = (title && typeof title === 'string' && title.trim()) ? title.trim() : 'Moral Class Alihsan Academy'

    const supabaseAdmin = getAdminClient()

    // Verify caller role and email
    const { data: profile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('role, email')
      .eq('id', user.id)
      .single()

    if (profileError || !profile || (profile.role !== 'teacher' && profile.role !== 'superadmin' && profile.role !== 'admin')) {
      return NextResponse.json({ error: 'Forbidden: Only teachers and admins can schedule classes' }, { status: 403 })
    }

    // If teacher, ensure all students are assigned to this teacher and not stopped
    if (profile.role === 'teacher') {
      const { data: studentProfiles, error: studentError } = await supabaseAdmin
        .from('student_profiles')
        .select('user_id, teacher_id, enrolment_status, name')
        .in('user_id', targetStudentIds)

      if (studentError || !studentProfiles) {
        return NextResponse.json({ error: 'Failed to verify students' }, { status: 500 })
      }

      const unauthorized = studentProfiles.some(sp => sp.teacher_id !== user.id)
      if (unauthorized || studentProfiles.length !== targetStudentIds.length) {
        return NextResponse.json({ error: 'Forbidden: You can only schedule classes for your assigned students' }, { status: 403 })
      }

      const stopped = studentProfiles.some(sp => sp.enrolment_status === 'stopped')
      if (stopped) {
        return NextResponse.json({ error: 'Cannot schedule class: One or more selected students have stopped enrolment.' }, { status: 400 })
      }
    }

    const dateTimeString = `${date}T${time}:00`
    const ukDate = new Date(
      new Date(dateTimeString).toLocaleString('en-US', {
        timeZone: 'Europe/London'
      })
    )
    const utcOffset = new Date(dateTimeString).getTime() - ukDate.getTime()
    const scheduledUTC = new Date(new Date(dateTimeString).getTime() + utcOffset)

    if (isNaN(scheduledUTC.getTime()) || scheduledUTC.getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Cannot schedule a class in the past. Please choose a future UK date and time.' },
        { status: 400 }
      )
    }

    // Resolve Google Meet Link: auto-generate via Google Calendar/Meet API if not manually passed
    let effectiveMeetLink = (meetLink && typeof meetLink === 'string' && meetLink.trim()) ? meetLink.trim() : null
    let googleEventId: string | null = null

    if (!effectiveMeetLink) {
      try {
        const { data: studentRecords } = await supabaseAdmin
          .from('student_profiles')
          .select('user_id, name')
          .in('user_id', targetStudentIds)

        const { data: studentAuthProfiles } = await supabaseAdmin
          .from('profiles')
          .select('id, email')
          .in('id', targetStudentIds)

        const studentNames = studentRecords?.map(s => s.name).filter(Boolean).join(', ') || 'Students'
        const isGroup = targetStudentIds.length > 1
        const meetSummary = isGroup
          ? `${sessionTitle} (${groupName || 'Group Session'} - ${targetStudentIds.length} students)`
          : `${sessionTitle} (${studentRecords?.[0]?.name || 'Student'})`

        const allRealStudentEmails = (studentAuthProfiles || [])
          .map((p: any) => String(p.email || '').trim().toLowerCase())
          .filter((e: string) => e.includes('@') && !e.endsWith('@student.alihsanacademy.uk'))

        const meetResult = await createGoogleMeetRoom({
          teacherEmail: profile.email || user.email || '',
          studentEmails: allRealStudentEmails,
          studentName: isGroup ? (groupName || 'Group Class') : (studentRecords?.[0]?.name || 'Student'),
          summary: meetSummary,
          description: isGroup
            ? `Group class: ${groupName || 'Group Class'} with students: ${studentNames}`
            : 'Online interactive lesson conducted via Al-Ihsan Academy LMS.',
          startTime: scheduledUTC,
          endTime: new Date(scheduledUTC.getTime() + 45 * 60 * 1000)
        })

        if (meetResult.success && meetResult.meetLink) {
          effectiveMeetLink = meetResult.meetLink
          googleEventId = meetResult.eventId || null
        }
      } catch (meetGenError) {
        console.warn('[Class Create] Auto Google Meet generation failed, proceeding:', meetGenError)
      }
    }

    const isGroup = targetStudentIds.length > 1
    const sharedGroupId = isGroup ? (groupId || `grp_sess_${Date.now()}`) : null

    const metaPayload = JSON.stringify({
      title: sessionTitle,
      recording_url: null,
      google_event_id: googleEventId,
      auto_generated_meet: !!googleEventId,
      is_group: isGroup,
      group_id: sharedGroupId,
      group_name: groupName || (isGroup ? 'Group Class' : null),
      group_student_ids: isGroup ? targetStudentIds : undefined
    })

    const classesToCreate = []

    for (const sId of targetStudentIds) {
      if (repeatWeekly) {
        for (let i = 0; i < 4; i++) {
          classesToCreate.push({
            teacher_id: user.id,
            student_id: sId,
            meet_link: effectiveMeetLink || null,
            scheduled_at: addWeeks(scheduledUTC, i).toISOString(),
            status: 'scheduled',
            recording_url: metaPayload
          })
        }
      } else {
        classesToCreate.push({
          teacher_id: user.id,
          student_id: sId,
          meet_link: effectiveMeetLink || null,
          scheduled_at: scheduledUTC.toISOString(),
          status: 'scheduled',
          recording_url: metaPayload
        })
      }
    }

    const { error } = await supabaseAdmin.from('classes').insert(classesToCreate)
    if (error) throw error

    return NextResponse.json({ success: true, count: classesToCreate.length })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
