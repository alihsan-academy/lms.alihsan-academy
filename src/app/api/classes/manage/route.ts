import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

async function getAuthenticatedUser(request: Request) {
  const supabase = await createServerSupabaseClient()
  const authHeader = request.headers.get('Authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null

  const {
    data: { user },
    error: userError,
  } = bearerToken
    ? await supabase.auth.getUser(bearerToken)
    : await supabase.auth.getUser()

  if (userError || !user) return null
  return user
}

function parseMetadata(raw: any): Record<string, any> {
  if (!raw) return {}
  if (typeof raw === 'string' && raw.trim().startsWith('{')) {
    try {
      return JSON.parse(raw)
    } catch {
      return { recording_url: raw }
    }
  }
  if (typeof raw === 'string') {
    return { recording_url: raw }
  }
  return {}
}

function ukDateTimeToUTC(date: string, time: string): Date {
  const dateTimeString = `${date}T${time}:00`
  const ukDate = new Date(
    new Date(dateTimeString).toLocaleString('en-US', {
      timeZone: 'Europe/London',
    })
  )
  const utcOffset = new Date(dateTimeString).getTime() - ukDate.getTime()
  return new Date(new Date(dateTimeString).getTime() + utcOffset)
}

export async function PATCH(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const { classId, date, time, reason, applyToGroup } = body

    if (!classId || !date || !time) {
      return NextResponse.json({ error: 'classId, date, and time are required' }, { status: 400 })
    }

    const supabaseAdmin = getAdminClient()

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = profile?.role || user.user_metadata?.role
    if (!role || !['teacher', 'admin', 'superadmin'].includes(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: existingClass, error: fetchError } = await supabaseAdmin
      .from('classes')
      .select('*')
      .eq('id', classId)
      .single()

    if (fetchError || !existingClass) {
      return NextResponse.json({ error: 'Scheduled class not found' }, { status: 404 })
    }

    if (role === 'teacher' && existingClass.teacher_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden: You can only postpone your own classes' }, { status: 403 })
    }

    if (existingClass.status === 'completed') {
      return NextResponse.json({ error: 'Completed classes cannot be postponed' }, { status: 400 })
    }

    const newScheduledUTC = ukDateTimeToUTC(date, time)
    if (isNaN(newScheduledUTC.getTime())) {
      return NextResponse.json({ error: 'Invalid date or time format' }, { status: 400 })
    }

    if (newScheduledUTC.getTime() <= Date.now()) {
      return NextResponse.json(
        { error: 'Cannot postpone a class to a past date or time. Please choose a future UK date and time.' },
        { status: 400 }
      )
    }

    const existingMeta = parseMetadata(existingClass.recording_url)
    const groupId = existingMeta.group_id || null

    // Determine target rows to postpone (single class or all scheduled classes in same group session)
    let targetClasses = [existingClass]
    if (applyToGroup && groupId) {
      const { data: groupClasses } = await supabaseAdmin
        .from('classes')
        .select('*')
        .eq('teacher_id', existingClass.teacher_id)
        .eq('scheduled_at', existingClass.scheduled_at)
        .neq('status', 'completed')

      if (groupClasses && groupClasses.length > 0) {
        const matched = groupClasses.filter((c: any) => {
          const m = parseMetadata(c.recording_url)
          return m.group_id === groupId
        })
        if (matched.length > 0) {
          targetClasses = matched
        }
      }
    }

    const postponedAt = new Date().toISOString()
    const cleanReason = reason && typeof reason === 'string' && reason.trim() ? reason.trim() : null

    for (const cls of targetClasses) {
      const meta = parseMetadata(cls.recording_url)
      const updatedMeta = {
        ...meta,
        postponed: true,
        postponed_from: meta.postponed_from || cls.scheduled_at,
        postpone_reason: cleanReason,
        postponed_at: postponedAt,
        reminded_60m: false,
        reminded_30m: false,
        reminded_10m: false,
      }

      const { error: updateErr } = await supabaseAdmin
        .from('classes')
        .update({
          scheduled_at: newScheduledUTC.toISOString(),
          status: 'scheduled',
          recording_url: JSON.stringify(updatedMeta),
        })
        .eq('id', cls.id)

      if (updateErr) throw updateErr
    }

    return NextResponse.json({
      success: true,
      updatedCount: targetClasses.length,
      scheduled_at: newScheduledUTC.toISOString(),
    })
  } catch (error: any) {
    console.error('[Classes Manage PATCH]', error)
    return NextResponse.json({ error: error.message || 'Failed to postpone class' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getAuthenticatedUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const url = new URL(request.url)
    let classId = url.searchParams.get('classId')
    let applyToGroup = url.searchParams.get('applyToGroup') === 'true'

    if (!classId) {
      try {
        const body = await request.json()
        classId = body.classId
        applyToGroup = !!body.applyToGroup
      } catch {}
    }

    if (!classId) {
      return NextResponse.json({ error: 'classId is required' }, { status: 400 })
    }

    const supabaseAdmin = getAdminClient()

    const { data: profile } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    const role = profile?.role || user.user_metadata?.role
    if (!role || !['teacher', 'admin', 'superadmin'].includes(role)) {
      return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const { data: existingClass, error: fetchError } = await supabaseAdmin
      .from('classes')
      .select('*')
      .eq('id', classId)
      .single()

    if (fetchError || !existingClass) {
      return NextResponse.json({ error: 'Scheduled class not found' }, { status: 404 })
    }

    if (role === 'teacher' && existingClass.teacher_id !== user.id) {
      return NextResponse.json({ error: 'Forbidden: You can only delete your own classes' }, { status: 403 })
    }

    if (existingClass.status === 'completed') {
      return NextResponse.json({ error: 'Completed classes cannot be deleted' }, { status: 400 })
    }

    const existingMeta = parseMetadata(existingClass.recording_url)
    const groupId = existingMeta.group_id || null

    let idsToDelete = [existingClass.id]
    if (applyToGroup && groupId) {
      const { data: groupClasses } = await supabaseAdmin
        .from('classes')
        .select('*')
        .eq('teacher_id', existingClass.teacher_id)
        .eq('scheduled_at', existingClass.scheduled_at)
        .neq('status', 'completed')

      if (groupClasses && groupClasses.length > 0) {
        const matchedIds = groupClasses
          .filter((c: any) => parseMetadata(c.recording_url).group_id === groupId)
          .map((c: any) => c.id)
        if (matchedIds.length > 0) {
          idsToDelete = matchedIds
        }
      }
    }

    // Remove any attendance rows referencing these class IDs (if any) before deleting classes
    await supabaseAdmin.from('attendance').delete().in('class_id', idsToDelete)

    const { error: deleteErr } = await supabaseAdmin
      .from('classes')
      .delete()
      .in('id', idsToDelete)

    if (deleteErr) throw deleteErr

    return NextResponse.json({
      success: true,
      deletedCount: idsToDelete.length,
    })
  } catch (error: any) {
    console.error('[Classes Manage DELETE]', error)
    return NextResponse.json({ error: error.message || 'Failed to delete class' }, { status: 500 })
  }
}
