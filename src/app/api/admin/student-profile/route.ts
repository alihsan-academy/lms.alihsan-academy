import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'

export const dynamic = 'force-dynamic'

export async function PATCH(request: Request) {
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

    const { data: callerProfile, error: profileError } = await supabaseAdmin
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (profileError || !callerProfile || (callerProfile.role !== 'superadmin' && callerProfile.role !== 'admin')) {
      return NextResponse.json({ error: 'Forbidden: Admin access required' }, { status: 403 })
    }

    const body = await request.json()
    const {
      studentId,
      name,
      dob,
      guardianName,
      guardianMobile,
      address,
      academyJoinedDate,
      gender,
    } = body

    if (!studentId || typeof studentId !== 'string') {
      return NextResponse.json({ error: 'Student ID is required' }, { status: 400 })
    }

    if (!name || typeof name !== 'string' || name.trim().length === 0) {
      return NextResponse.json({ error: 'Student name cannot be empty' }, { status: 400 })
    }

    // Resolve targetUserId whether studentId is user_id or student_profiles.id
    let targetUserId = studentId
    const { data: profileCheck } = await supabaseAdmin
      .from('student_profiles')
      .select('id, user_id')
      .or(`user_id.eq.${studentId},id.eq.${studentId}`)
      .limit(1)
      .maybeSingle()

    if (profileCheck?.user_id) {
      targetUserId = profileCheck.user_id
    }

    const trimmedName = name.trim()
    const cleanDob = dob ? String(dob).trim() : null
    const cleanGuardianName = guardianName ? String(guardianName).trim() : null
    const cleanGuardianMobile = guardianMobile ? String(guardianMobile).trim() : null
    const cleanAddress = address ? String(address).trim() : null
    const cleanJoinedDate = academyJoinedDate ? String(academyJoinedDate).trim() : null
    const cleanGender = gender ? String(gender).trim().toLowerCase() : null

    const updatePayload: Record<string, any> = {
      name: trimmedName,
      dob: cleanDob,
      date_of_birth: cleanDob,
      guardian_name: cleanGuardianName,
      guardian_mobile: cleanGuardianMobile,
      address: cleanAddress,
      academy_joined_date: cleanJoinedDate,
      joined_date: cleanJoinedDate,
    }

    const { data: updatedRows, error: updateError } = await supabaseAdmin
      .from('student_profiles')
      .update(updatePayload)
      .eq('user_id', targetUserId)
      .select()

    if (updateError) throw updateError

    if (!updatedRows || updatedRows.length === 0) {
      const { error: insertError } = await supabaseAdmin
        .from('student_profiles')
        .insert({
          user_id: targetUserId,
          ...updatePayload,
        })
      if (insertError) throw insertError
    }

    // Sync name and gender into auth user_metadata (used across Teacher, Student, and Admin portals)
    try {
      const { data: userRecord } = await supabaseAdmin.auth.admin.getUserById(targetUserId)
      const currentMeta = userRecord?.user?.user_metadata || {}
      await supabaseAdmin.auth.admin.updateUserById(targetUserId, {
        user_metadata: {
          ...currentMeta,
          name: trimmedName,
          full_name: trimmedName,
          gender: cleanGender,
        },
      })
    } catch (metaErr) {
      console.warn('Could not sync student auth metadata:', metaErr)
    }

    return NextResponse.json({
      success: true,
      message: 'Student profile updated successfully.',
    })
  } catch (err: any) {
    console.error('Error in PATCH /api/admin/student-profile:', err)
    return NextResponse.json({ error: err.message || 'Internal Server Error' }, { status: 500 })
  }
}
