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

    // Parallel fetch teacher profile and auth metadata alongside student records
    const teacherProfilePromise = supabaseAdmin
      .from('teacher_profiles')
      .select('name')
      .eq('user_id', user.id)
      .maybeSingle()

    const authUsersPromise = supabaseAdmin.auth.admin
      .listUsers({ perPage: 1000 })
      .catch((e: any) => {
        console.warn('Could not list auth users metadata in teacher route:', e)
        return { data: { users: [] }, error: e }
      })

    // Single clean query — no non-existent columns (year/term don't exist in student_profiles).
    // Use left join (profiles(email) not profiles!inner(email)) so students without a profiles
    // row are NOT silently dropped.
    let students: any[] | null = null
    const primaryQuery = await supabaseAdmin
      .from('student_profiles')
      .select(`
        id,
        user_id,
        name,
        registration_number,
        profile_photo,
        guardian_name,
        guardian_mobile,
        dob,
        date_of_birth,
        address,
        enrolment_status,
        class_name,
        syllabus,
        break_from_date,
        break_to_date,
        break_reason,
        last_class_date,
        stopped_reason,
        academy_joined_date,
        profiles(email)
      `)
      .eq('teacher_id', user.id)

    if (primaryQuery.error) {
      // If syllabus column is missing, retry without it
      if (primaryQuery.error.code === '42703' || primaryQuery.error.message?.includes('syllabus') || primaryQuery.error.message?.includes('column')) {
        const fallbackQuery = await supabaseAdmin
          .from('student_profiles')
          .select(`
            id,
            user_id,
            name,
            registration_number,
            profile_photo,
            guardian_name,
            guardian_mobile,
            dob,
            date_of_birth,
            address,
            enrolment_status,
            class_name,
            break_from_date,
            break_to_date,
            break_reason,
            last_class_date,
            stopped_reason,
            academy_joined_date,
            profiles(email)
          `)
          .eq('teacher_id', user.id)
        if (fallbackQuery.error) throw fallbackQuery.error
        students = (fallbackQuery.data || []).map((s: any) => ({ ...s, syllabus: null }))
      } else {
        throw primaryQuery.error
      }
    } else {
      students = primaryQuery.data
    }

    const [{ data: teacherProfile }, authUsersData] = await Promise.all([
      teacherProfilePromise,
      authUsersPromise
    ])

    let authMetaMap = new Map<string, any>()
    if (authUsersData?.data?.users) {
      authMetaMap = new Map(authUsersData.data.users.map((u: any) => [u.id, u.user_metadata || {}]))
    }

    const mappedStudents = students?.map((s: any) => {
      const meta = authMetaMap.get(s.user_id) || {}
      return {
        id: s.user_id || s.id,
        user_id: s.user_id,
        name: s.name,
        registration_number: s.registration_number,
        profile_photo: s.profile_photo,
        gender: meta.gender || s.gender || null,
        guardian_name: s.guardian_name || null,
        guardian_mobile: s.guardian_mobile || null,
        dob: s.dob || s.date_of_birth || null,
        address: s.address || null,
        enrolment_status: s.enrolment_status,
        class_name: s.class_name || meta.class_name || meta.year || null,
        year: s.year || s.class_name || meta.year || meta.class_name || null,
        term: s.term || meta.term || null,
        syllabus: s.syllabus || meta.syllabus || null,
        break_from_date: s.break_from_date || '',
        break_to_date: s.break_to_date || '',
        break_reason: s.break_reason || '',
        last_class_date: s.last_class_date || '',
        stopped_reason: s.stopped_reason || '',
        academy_joined_date: s.academy_joined_date || null,
        email: s.profiles?.email || null,
      }
    }) || []

    return NextResponse.json({ 
      students: mappedStudents,
      teacher: {
        id: user.id,
        email: user.email,
        name: teacherProfile?.name || user.user_metadata?.full_name || user.user_metadata?.name || user.email
      }
    })
  } catch (error: any) {
    return NextResponse.json({ error: error.message }, { status: 500 })
  }
}
