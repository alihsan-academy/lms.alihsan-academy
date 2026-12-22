import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import * as webpush from 'web-push'

export const dynamic = 'force-dynamic'

function parseMeta(raw: any): Record<string, any> {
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

function formatUKTimeOnly(iso: string): string {
  return new Date(iso).toLocaleString('en-GB', {
    timeZone: 'Europe/London',
    hour: '2-digit',
    minute: '2-digit',
    hour12: true,
  })
}

async function runClassReminders(request: Request) {
  try {
    const cronSecret = (process.env.CRON_SECRET || '').trim()
    if (cronSecret) {
      const authHeader = request.headers.get('Authorization')
      if (authHeader !== `Bearer ${cronSecret}`) {
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
      }
    }

    const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim()
    const privateKey = (process.env.VAPID_PRIVATE_KEY || '').trim()
    const contactEmail = process.env.GOOGLE_ADMIN_EMAIL || 'academy@alihsan.co.uk'

    if (!publicKey || !privateKey) {
      return NextResponse.json({
        skipped: true,
        reason: 'VAPID keys not configured (NEXT_PUBLIC_VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY)',
      })
    }

    webpush.setVapidDetails(`mailto:${contactEmail}`, publicKey, privateKey)

    const supabaseAdmin = getAdminClient()
    const nowMs = Date.now()
    const minIso = new Date(nowMs).toISOString()
    const maxIso = new Date(nowMs + 70 * 60 * 1000).toISOString()

    // Fetch all scheduled classes starting within the next 70 minutes
    const { data: upcomingClasses, error: clsErr } = await supabaseAdmin
      .from('classes')
      .select('id, teacher_id, student_id, meet_link, scheduled_at, status, recording_url')
      .eq('status', 'scheduled')
      .gte('scheduled_at', minIso)
      .lte('scheduled_at', maxIso)

    if (clsErr) throw clsErr
    if (!upcomingClasses || upcomingClasses.length === 0) {
      return NextResponse.json({ sentCount: 0, checkedClasses: 0 })
    }

    // Load push subscriptions for involved teachers and students
    const userIds = new Set<string>()
    upcomingClasses.forEach((c) => {
      if (c.teacher_id) userIds.add(c.teacher_id)
      if (c.student_id) userIds.add(c.student_id)
    })

    const [authUserResults, { data: teacherProfiles }, { data: studentProfiles }] = await Promise.all([
      Promise.all(
        Array.from(userIds).map((uid) =>
          supabaseAdmin.auth.admin.getUserById(uid).catch(() => ({ data: { user: null } }))
        )
      ),
      supabaseAdmin
        .from('teacher_profiles')
        .select('user_id, name, full_name')
        .in('user_id', Array.from(userIds)),
      supabaseAdmin
        .from('student_profiles')
        .select('user_id, name')
        .in('user_id', Array.from(userIds)),
    ])

    const userSubMap = new Map<string, { subs: any[]; meta: Record<string, any> }>()
    for (const res of authUserResults) {
      const u = res?.data?.user
      if (u && userIds.has(u.id)) {
        const subs = Array.isArray(u.user_metadata?.push_subscriptions)
          ? u.user_metadata.push_subscriptions
          : []
        userSubMap.set(u.id, { subs, meta: u.user_metadata || {} })
      }
    }

    const teacherNameMap = new Map<string, string>()
    for (const t of teacherProfiles || []) {
      teacherNameMap.set(t.user_id, t.name || t.full_name || 'Teacher')
    }

    const studentNameMap = new Map<string, string>()
    for (const s of studentProfiles || []) {
      studentNameMap.set(s.user_id, s.name || 'Student')
    }

    const expiredEndpointsByUser = new Map<string, Set<string>>()
    const teacherNotifiedKeys = new Set<string>() // Deduplicate group session reminders per teacher
    let sentCount = 0

    const sendToUserDevices = async (userId: string, payload: Record<string, any>) => {
      const entry = userSubMap.get(userId)
      if (!entry || entry.subs.length === 0) return

      await Promise.all(
        entry.subs.map(async (sub) => {
          try {
            await webpush.sendNotification(sub, JSON.stringify(payload))
            sentCount++
          } catch (err: any) {
            if (err?.statusCode === 410 || err?.statusCode === 404) {
              if (!expiredEndpointsByUser.has(userId)) {
                expiredEndpointsByUser.set(userId, new Set())
              }
              expiredEndpointsByUser.get(userId)!.add(sub.endpoint)
            }
          }
        })
      )
    }

    for (const cls of upcomingClasses) {
      const diffMins = Math.round((new Date(cls.scheduled_at).getTime() - nowMs) / 60000)
      const meta = parseMeta(cls.recording_url)

      let windowKey: '60m' | '30m' | '10m' | null = null
      let flagKey: 'reminded_60m' | 'reminded_30m' | 'reminded_10m' | null = null
      let labelText = ''

      if (diffMins >= 50 && diffMins <= 70 && !meta.reminded_60m) {
        windowKey = '60m'
        flagKey = 'reminded_60m'
        labelText = '1 Hour'
      } else if (diffMins >= 22 && diffMins <= 38 && !meta.reminded_30m) {
        windowKey = '30m'
        flagKey = 'reminded_30m'
        labelText = '30 Minutes'
      } else if (diffMins >= 3 && diffMins <= 17 && !meta.reminded_10m) {
        windowKey = '10m'
        flagKey = 'reminded_10m'
        labelText = '10 Minutes'
      }

      if (!windowKey || !flagKey) continue

      const timeStr = formatUKTimeOnly(cls.scheduled_at)
      const title = meta.title || 'Moral Class Alihsan Academy'
      const teacherName = teacherNameMap.get(cls.teacher_id) || 'your teacher'
      const studentName = studentNameMap.get(cls.student_id) || 'Student'

      // 1. Notify Student devices
      await sendToUserDevices(cls.student_id, {
        title: `⏰ Class in ${labelText} — ${title}`,
        body: `Starts at ${timeStr} (UK Time) with ${teacherName}. Tap to open & join.`,
        url: cls.meet_link || '/student/dashboard',
        tag: `student-${cls.id}-${windowKey}`,
      })

      // 2. Notify Teacher devices (deduplicated per group session & window)
      const teacherDedupKey =
        meta.is_group && meta.group_id
          ? `${cls.teacher_id}-${meta.group_id}-${cls.scheduled_at}-${windowKey}`
          : `${cls.id}-${windowKey}`

      if (!teacherNotifiedKeys.has(teacherDedupKey)) {
        teacherNotifiedKeys.add(teacherDedupKey)
        const sessionLabel = meta.is_group ? `${meta.group_name || 'Group Class'}` : studentName
        await sendToUserDevices(cls.teacher_id, {
          title: `⏰ Class in ${labelText} — ${sessionLabel}`,
          body: `${title} at ${timeStr} (UK Time). Tap to open your schedule.`,
          url: '/teacher/dashboard',
          tag: `teacher-${teacherDedupKey}`,
        })
      }

      // 3. Mark this reminder window as sent so it is never duplicated
      const updatedMeta = {
        ...meta,
        [flagKey]: true,
      }
      await supabaseAdmin
        .from('classes')
        .update({ recording_url: JSON.stringify(updatedMeta) })
        .eq('id', cls.id)
    }

    // Prune any expired device subscriptions
    for (const [userId, expiredSet] of expiredEndpointsByUser.entries()) {
      const entry = userSubMap.get(userId)
      if (!entry) continue
      const remaining = entry.subs.filter((s) => !expiredSet.has(s.endpoint))
      await supabaseAdmin.auth.admin.updateUserById(userId, {
        user_metadata: {
          ...entry.meta,
          push_subscriptions: remaining,
        },
      })
    }

    return NextResponse.json({
      success: true,
      checkedClasses: upcomingClasses.length,
      sentCount,
    })
  } catch (err: any) {
    console.error('[Cron Class Reminders]', err)
    return NextResponse.json({ error: err.message || 'Cron execution failed' }, { status: 500 })
  }
}

export async function GET(request: Request) {
  return runClassReminders(request)
}

export async function POST(request: Request) {
  return runClassReminders(request)
}
