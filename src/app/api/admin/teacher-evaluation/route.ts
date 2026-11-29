import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export const dynamic = 'force-dynamic'

async function handleTeacherEvaluationUpdate(request: Request) {
  try {
    const supabaseAdmin = getAdminClient()
    const supabase = await createServerSupabaseClient()
    const cookieStore = await cookies()

    const authHeader = request.headers.get('Authorization')
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null

    let user: any = null

    if (bearerToken) {
      const { data, error } = await supabaseAdmin.auth.getUser(bearerToken)
      if (!error && data?.user) {
        user = data.user
      }
    }

    if (!user) {
      const { data, error } = await supabase.auth.getUser()
      if (!error && data?.user) {
        user = data.user
      }
    }

    if (!user) {
      const allCookies = cookieStore.getAll()
      for (const c of allCookies) {
        if (c.name.includes('-auth-token')) {
          try {
            let tokenStr = c.value
            if (tokenStr.startsWith('base64-')) {
              tokenStr = Buffer.from(tokenStr.substring(7), 'base64').toString('utf8')
            }
            if (tokenStr.startsWith('[') || tokenStr.startsWith('{')) {
              const parsed = JSON.parse(tokenStr)
              const candidate = Array.isArray(parsed) ? parsed[0] : (parsed.access_token || parsed.token)
              if (candidate && typeof candidate === 'string') {
                const { data, error } = await supabaseAdmin.auth.getUser(candidate)
                if (!error && data?.user) {
                  user = data.user
                  break
                }
              }
            } else if (tokenStr.startsWith('eyJ')) {
              const { data, error } = await supabaseAdmin.auth.getUser(tokenStr)
              if (!error && data?.user) {
                user = data.user
                break
              }
            }
          } catch {}
        }
      }
    }

    if (!user) {
      return NextResponse.json({ error: 'Unauthorized: Session required' }, { status: 401 })
    }

    // Verify caller is SUPERADMIN only (Rule: "only to be visible for the super admins only")
    const { data: callerProfile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profileError || !callerProfile || callerProfile.role !== 'superadmin') {
      return NextResponse.json({ error: 'Forbidden: Superadmin access required' }, { status: 403 })
    }

    const body = await request.json()
    const { teacherId, rating, remarks } = body

    if (!teacherId || typeof teacherId !== 'string') {
      return NextResponse.json({ error: 'Teacher ID is required' }, { status: 400 })
    }

    // Resolve target user ID whether teacherId is user_id or teacher_profiles.id
    let targetUserId = teacherId
    const { data: profileCheck } = await supabaseAdmin
      .from('teacher_profiles')
      .select('id, user_id')
      .or(`user_id.eq.${teacherId},id.eq.${teacherId}`)
      .limit(1)
      .maybeSingle()

    if (profileCheck?.user_id) {
      targetUserId = profileCheck.user_id
    }

    // Validate and clean rating
    let cleanRating: number | null = null
    if (rating !== undefined && rating !== null && rating !== '') {
      const num = Number(rating)
      if (!isNaN(num) && num >= 0 && num <= 5) {
        cleanRating = Math.round(num * 10) / 10
      }
    }

    // Clean remarks
    const cleanRemarks = remarks !== undefined && remarks !== null ? String(remarks).trim() : null

    // 1. Fetch current target user from auth to preserve existing user_metadata
    const { data: userData, error: getUserError } = await supabaseAdmin.auth.admin.getUserById(targetUserId)
    if (getUserError || !userData?.user) {
      return NextResponse.json({ error: 'Target teacher user not found' }, { status: 404 })
    }

    const currentMeta = userData.user.user_metadata || {}
    const updatedMeta = {
      ...currentMeta,
      ...(rating !== undefined ? { rating: cleanRating } : {}),
      ...(remarks !== undefined ? { remarks: cleanRemarks } : {})
    }

    // Update in auth user_metadata
    const { error: updateAuthError } = await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
      user_metadata: updatedMeta
    })

    if (updateAuthError) {
      throw updateAuthError
    }

    // 2. Also try updating teacher_profiles database table if columns exist
    try {
      const updatePayload: Record<string, any> = {}
      if (rating !== undefined) updatePayload.rating = cleanRating
      if (remarks !== undefined) updatePayload.remarks = cleanRemarks

      if (Object.keys(updatePayload).length > 0) {
        await supabaseAdmin
          .from('teacher_profiles')
          .update(updatePayload)
          .eq('user_id', targetUserId)
      }
    } catch (dbErr) {
      console.warn('Note: teacher_profiles database update skipped or columns pending migration:', dbErr)
    }

    return NextResponse.json({
      success: true,
      teacherId: targetUserId,
      rating: cleanRating,
      remarks: cleanRemarks
    })
  } catch (err: any) {
    console.error('Error in teacher evaluation API:', err)
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 })
  }
}

export async function POST(request: Request) {
  return handleTeacherEvaluationUpdate(request)
}

export async function PATCH(request: Request) {
  return handleTeacherEvaluationUpdate(request)
}
