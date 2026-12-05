import { getAdminClient } from '@/lib/supabase/admin'
import { createClient as createServerSupabaseClient } from '@/lib/supabase/server'
import { NextResponse } from 'next/server'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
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

    const { data: stud, error: studError } = await supabaseAdmin
      .from('student_profiles')
      .select('*')
      .eq('user_id', user.id)
      .maybeSingle()

    if (studError) throw studError

    let teacherName = 'Not Assigned'
    if (stud?.teacher_id) {
      const { data: tp } = await supabaseAdmin
        .from('teacher_profiles')
        .select('name, full_name, user_id')
        .or(`user_id.eq.${stud.teacher_id},id.eq.${stud.teacher_id}`)
        .limit(1)
        .maybeSingle()

      if (tp?.name || tp?.full_name) {
        teacherName = tp.name || tp.full_name
      } else {
        const { data: prof } = await supabaseAdmin
          .from('profiles')
          .select('email')
          .eq('id', stud.teacher_id)
          .maybeSingle()
        if (prof?.email) {
          teacherName = prof.email
        }
      }
    }

    const resolvedJoinedDate =
      stud?.academy_joined_date ||
      stud?.joined_date ||
      stud?.created_at ||
      user.created_at ||
      null

    return NextResponse.json({
      studentProfile: stud || null,
      assignedTeacherName: teacherName,
      academyJoinedDate: resolvedJoinedDate,
      userMetadata: user.user_metadata || {},
      email: user.email || '',
    })
  } catch (error: any) {
    console.error('[Student Profile GET]', error)
    return NextResponse.json({ error: error.message || 'Failed to load profile' }, { status: 500 })
  }
}
