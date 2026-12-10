import { createServerClient } from '@supabase/ssr'
import { NextResponse } from 'next/server'
import { cookies } from 'next/headers'
import { SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY } from '@/lib/supabase/admin'

export const dynamic = 'force-dynamic'

export async function GET(request: Request) {
  try {
    const cookieStore = await cookies()
    
    // 1. Auth Client
    const supabaseAuth = createServerClient(
      SUPABASE_URL,
      SUPABASE_ANON_KEY,
      {
        cookies: {
          getAll() { return cookieStore.getAll() },
          setAll(cookiesToSet) {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options)
            )
          }
        }
      }
    )

    const authHeader = request.headers.get('Authorization')
    const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.substring(7) : null
    const { data: { user } } = bearerToken
      ? await supabaseAuth.auth.getUser(bearerToken)
      : await supabaseAuth.auth.getUser()
    
    if (!user) {
      return NextResponse.json(
        { error: 'Unauthorized' }, 
        { status: 401 }
      )
    }

    // 2. Admin Client for fetching data
    const supabase = createServerClient(
      SUPABASE_URL,
      SUPABASE_SERVICE_ROLE_KEY, // Bypasses RLS issues
      {
        cookies: {
          get(name: string) { return undefined },
          set(name: string, value: string, options: any) {},
          remove(name: string, options: any) {}
        }
      }
    )

    const { data: profile } = await supabase
      .from('profiles')
      .select('role')
      .eq('id', user.id)
      .single()

    if (!profile || (profile.role !== 'superadmin' && profile.role !== 'admin')) {
      return NextResponse.json(
        { error: 'Forbidden - Admin only' }, 
        { status: 403 }
      )
    }

    // Execute all queries in parallel for peak performance under 500+ concurrent users
    const [
      studentsResult,
      teachersResult,
      allUsersResult,
      attendanceResult,
      classesResult,
      authUsersResult
    ] = await Promise.all([
      supabase
        .from('profiles')
        .select('id, email, role, created_at, student_profiles(*)')
        .eq('role', 'student'),
      supabase
        .from('profiles')
        .select('id, email, role, created_at, teacher_profiles(*)')
        .eq('role', 'teacher'),
      supabase
        .from('profiles')
        .select('id, email, role, student_profiles(name), teacher_profiles(name)')
        .neq('role', 'superadmin'),
      supabase
        .from('attendance')
        .select(`
          *,
          classes (
            scheduled_at
          )
        `)
        .order('marked_at', { ascending: false }),
      supabase
        .from('classes')
        .select('*'),
      supabase.auth.admin.listUsers({ perPage: 1000 }).catch((e: any) => {
        console.warn('Could not list auth users metadata:', e)
        return { data: { users: [] }, error: e }
      })
    ])

    const { data: students, error: sError } = studentsResult
    const { data: teachers, error: tError } = teachersResult
    const { data: allUsers, error: uError } = allUsersResult
    const { data: attendance, error: aError } = attendanceResult
    const { data: classes, error: cError } = classesResult

    if (sError || tError || uError) throw sError || tError || uError
    if (aError || cError) console.error("Error fetching attendance or classes", aError, cError)

    // Build auth metadata map
    let authMetaMap = new Map<string, any>()
    if (authUsersResult?.data?.users) {
      authMetaMap = new Map(authUsersResult.data.users.map((u: any) => [u.id, u.user_metadata || {}]))
    }

    const enrichedStudents = (students || []).map((s: any) => {
      const meta = authMetaMap.get(s.id) || {}
      const spList = s.student_profiles || []
      const sp = spList[0] || {}
      const isStopped = sp.enrolment_status === 'stopped'
      const stoppedBy = meta.stopped_by || (isStopped ? (meta.login_revoked === false ? 'teacher' : 'superadmin') : null)
      const loginRevoked = meta.login_revoked ?? (isStopped && stoppedBy !== 'teacher')
      const resolvedYear = sp.year || sp.class_name || meta.year || meta.class_name || null
      const resolvedTerm = sp.term || meta.term || null
      const resolvedSyllabus = sp.syllabus || meta.syllabus || null
      const resolvedClass = sp.class_name || meta.class_name || resolvedYear || null
      const resolvedGender = (meta.gender || sp.gender || s.gender || null) ? String(meta.gender || sp.gender || s.gender).trim().toLowerCase() : null

      return {
        ...s,
        year: resolvedYear,
        term: resolvedTerm,
        syllabus: resolvedSyllabus,
        class_name: resolvedClass,
        gender: resolvedGender,
        login_revoked: loginRevoked,
        stopped_by: stoppedBy,
        teacher_history: Array.isArray(meta.teacher_history) ? meta.teacher_history : [],
        student_profiles: spList.map((p: any) => ({
          ...p,
          year: p.year || p.class_name || resolvedYear,
          term: p.term || resolvedTerm,
          syllabus: p.syllabus || resolvedSyllabus,
          class_name: p.class_name || resolvedClass,
          gender: p.gender || resolvedGender,
          login_revoked: loginRevoked,
          stopped_by: stoppedBy
        }))
      }
    })

    const isSuperAdminCaller = profile?.role === 'superadmin'

    const enrichedTeachers = (teachers || []).map((t: any) => {
      const meta = isSuperAdminCaller ? (authMetaMap.get(t.id) || {}) : {}
      const tpList = t.teacher_profiles || []
      const tp = tpList[0] || {}
      const resolvedRating = isSuperAdminCaller ? (tp.rating ?? meta.rating ?? null) : null
      const resolvedRemarks = isSuperAdminCaller ? (tp.remarks ?? tp.remark ?? meta.remarks ?? meta.remark ?? '') : ''

      return {
        ...t,
        rating: resolvedRating,
        remarks: resolvedRemarks,
        teacher_profiles: tpList.map((p: any) => {
          const sanitizedProfile = { ...p }
          if (!isSuperAdminCaller) {
            delete sanitizedProfile.rating
            delete sanitizedProfile.remarks
            delete sanitizedProfile.remark
          } else {
            sanitizedProfile.rating = p.rating ?? resolvedRating
            sanitizedProfile.remarks = p.remarks ?? p.remark ?? resolvedRemarks
          }
          return sanitizedProfile
        })
      }
    })

    return NextResponse.json({ 
      currentUserRole: profile?.role || 'admin',
      students: enrichedStudents || [], 
      teachers: enrichedTeachers || [],
      allUsers: allUsers || [],
      attendance: attendance || [],
      classes: classes || []
    })
  } catch (err: any) {
    console.error("Dashboard API Error:", err)
    return NextResponse.json({ error: err.message }, { status: 500 })
  }
}
