import { NextResponse } from 'next/server'
import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'

export const dynamic = 'force-dynamic'

async function getAuthUser(request: Request) {
  const supabase = await createServerSupabaseClient()
  const authHeader = request.headers.get('Authorization')
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null

  const {
    data: { user },
    error,
  } = bearerToken ? await supabase.auth.getUser(bearerToken) : await supabase.auth.getUser()

  if (error || !user) return null
  return user
}

export async function GET() {
  const publicKey = (process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY || '').trim()
  return NextResponse.json({
    configured: Boolean(publicKey && process.env.VAPID_PRIVATE_KEY),
    publicKey: publicKey || null,
  })
}

export async function POST(request: Request) {
  try {
    const user = await getAuthUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json()
    const subscription = body?.subscription
    const deviceLabel = typeof body?.deviceLabel === 'string' ? body.deviceLabel.slice(0, 60) : 'Device'

    if (!subscription || !subscription.endpoint || !subscription.keys?.p256dh || !subscription.keys?.auth) {
      return NextResponse.json({ error: 'Invalid push subscription payload' }, { status: 400 })
    }

    const supabaseAdmin = getAdminClient()
    const { data: userRecord, error: fetchErr } = await supabaseAdmin.auth.admin.getUserById(user.id)
    if (fetchErr || !userRecord?.user) {
      return NextResponse.json({ error: 'User not found' }, { status: 404 })
    }

    const currentMeta = userRecord.user.user_metadata || {}
    const existingSubs: any[] = Array.isArray(currentMeta.push_subscriptions)
      ? currentMeta.push_subscriptions
      : []

    const filtered = existingSubs.filter((s) => s?.endpoint !== subscription.endpoint)
    const updatedSubs = [
      {
        endpoint: subscription.endpoint,
        expirationTime: subscription.expirationTime || null,
        keys: subscription.keys,
        deviceLabel,
        updatedAt: new Date().toISOString(),
      },
      ...filtered,
    ].slice(0, 10)

    const { error: updateErr } = await supabaseAdmin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...currentMeta,
        push_subscriptions: updatedSubs,
      },
    })

    if (updateErr) throw updateErr

    return NextResponse.json({ success: true, deviceCount: updatedSubs.length })
  } catch (err: any) {
    console.error('[Push Subscribe POST]', err)
    return NextResponse.json({ error: err.message || 'Failed to save subscription' }, { status: 500 })
  }
}

export async function DELETE(request: Request) {
  try {
    const user = await getAuthUser(request)
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    const body = await request.json().catch(() => ({}))
    const endpoint = body?.endpoint

    const supabaseAdmin = getAdminClient()
    const { data: userRecord } = await supabaseAdmin.auth.admin.getUserById(user.id)
    const currentMeta = userRecord?.user?.user_metadata || {}
    const existingSubs: any[] = Array.isArray(currentMeta.push_subscriptions)
      ? currentMeta.push_subscriptions
      : []

    const updatedSubs = endpoint
      ? existingSubs.filter((s) => s?.endpoint !== endpoint)
      : []

    await supabaseAdmin.auth.admin.updateUserById(user.id, {
      user_metadata: {
        ...currentMeta,
        push_subscriptions: updatedSubs,
      },
    })

    return NextResponse.json({ success: true, deviceCount: updatedSubs.length })
  } catch (err: any) {
    console.error('[Push Subscribe DELETE]', err)
    return NextResponse.json({ error: err.message || 'Failed to remove subscription' }, { status: 500 })
  }
}
