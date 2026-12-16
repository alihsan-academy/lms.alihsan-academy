"use client"

import { useState, useEffect, useMemo } from 'react'
import { createClient } from '@/lib/supabase/client'
import { LogoutButton } from '@/components/logout-button'
import { AcademyHeader } from '@/components/academy-header'
import { Users, GraduationCap, BookOpen, BarChart3, Loader2, UserPlus, UserMinus, ShieldAlert, CheckCircle, CheckCircle2, Search, AlertCircle, X, RefreshCw, Trash, Pencil, Save, ChevronDown, UserCheck, Clock, XCircle, Lock, Key, Calendar, Filter, Copy, Mail, ChevronLeft, ChevronRight, Menu, Star, MessageSquarePlus, Download } from 'lucide-react'
import { format, parseISO } from 'date-fns'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Label } from '@/components/ui/label'
import { toast } from 'sonner'
import { Avatar } from '@/components/avatar'
import { motion, AnimatePresence } from 'framer-motion'
import { Skeleton } from '@/components/skeleton'
import { AnimatedCard } from '@/components/animated-card'
import { BouncyButton } from '@/components/bouncy-button'
import { PageTransition } from '@/components/page-transition'
import { AdminAttendanceManager } from '@/components/admin-attendance-manager'
import { DateRangeFilter } from '@/components/date-range-filter'
import { MonthlyStudentTrendChart } from '@/components/monthly-student-trend-chart'
import { AcademicDistributionCard, normalizeTerm, normalizeYear } from '@/components/academic-distribution-card'
import { UnifiedAdminAnalyticsWidget } from '@/components/unified-admin-analytics-widget'
import { DateFilterType, getDateRange, isDateWithinRange, parseClassMetadata } from '@/lib/attendance-utils'
import { SecurityPasswordCard } from '@/components/security-password-card'
import SyllabusBank from '@/components/syllabus-bank'
import { TeacherFilterDropdown } from '@/components/teacher-filter-dropdown'
import { generateStudentRosterPDF } from '@/lib/pdf-generator'

type Tab = 'statistics' | 'students' | 'teachers' | 'attendance' | 'manage' | 'syllabus'

export default function SuperAdminDashboard() {
  const formatUKTime = (dateStr: string) => {
    return new Date(dateStr).toLocaleString('en-GB', {
      timeZone: 'Europe/London',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true
    })
  }

  const [activeTab, setActiveTab] = useState<Tab>('statistics')
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(false)
  const [isMobileMoreOpen, setIsMobileMoreOpen] = useState(false)
  const [isLoading, setIsLoading] = useState(true)
  const supabase = createClient()

  // Data state
  const [students, setStudents] = useState<any[]>([])
  const [teachers, setTeachers] = useState<any[]>([])
  const [attendanceRecords, setAttendanceRecords] = useState<any[]>([])
  const [classes, setClasses] = useState<any[]>([])
  const [allUsers, setAllUsers] = useState<any[]>([])
  const [statsLoading, setStatsLoading] = useState(true)
  
  // UI state
  const [searchQuery, setSearchQuery] = useState('')
  const [studentStatusFilter, setStudentStatusFilter] = useState('all')
  const [studentYearFilter, setStudentYearFilter] = useState('all')
  const [studentTermFilter, setStudentTermFilter] = useState('all')
  const [studentGenderFilter, setStudentGenderFilter] = useState('all')
  const [studentSyllabusFilter, setStudentSyllabusFilter] = useState('all')
  const [studentTeacherFilter, setStudentTeacherFilter] = useState('all')
  const [removeAccessSearchQuery, setRemoveAccessSearchQuery] = useState('')
  const [removeAccessRoleFilter, setRemoveAccessRoleFilter] = useState('all')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [newUser, setNewUser] = useState({
    email: '',
    password: '',
    role: 'student',
    name: '',
    registrationNumber: '',
    year: '',
    className: '',
    term: '',
    dob: '',
    guardianName: '',
    guardianMobile: '',
    address: '',
    academyJoinedDate: '',
    teacherId: '',
    enrolmentStatus: 'ongoing',
    dateOfJoining: '',
    mobileNumber: '',
    educationalQualifications: '',
    currentCountry: '',
    currentState: '',
  })
  const [createdCredentials, setCreatedCredentials] = useState<{
    role: string
    name: string
    email: string
    temporaryPassword: string
    loginPath: string
    teacherAssigned: boolean
    teacherName?: string
    emailSent?: boolean
    emailSkipped?: boolean
    emailError?: string
  } | null>(null)
  const [editingStudentId, setEditingStudentId] = useState<string | null>(null)
  const [reassigningStudentId, setReassigningStudentId] = useState<string | null>(null)
  const [selectedTeacherId, setSelectedTeacherId] = useState('')
  const [teacherChangeReason, setTeacherChangeReason] = useState('')
  const [selectedProfile, setSelectedProfile] = useState<any>(null)
  const [isProfileModalOpen, setIsProfileModalOpen] = useState(false)
  const [isEditingTeacher, setIsEditingTeacher] = useState(false)
  const [isSavingTeacher, setIsSavingTeacher] = useState(false)

  // Super Admin Teacher Evaluation (Rating & Remarks) states
  const [currentUserRole, setCurrentUserRole] = useState<string>('superadmin')
  const [hoveredRatings, setHoveredRatings] = useState<{ [teacherId: string]: number }>({})
  const [isUpdatingTeacherRating, setIsUpdatingTeacherRating] = useState<string | null>(null)
  const [isRemarkModalOpen, setIsRemarkModalOpen] = useState(false)
  const [remarkTargetTeacher, setRemarkTargetTeacher] = useState<any>(null)
  const [remarkDraftText, setRemarkDraftText] = useState('')
  const [remarkDraftRating, setRemarkDraftRating] = useState<number | null>(null)
  const [isSavingRemarkModal, setIsSavingRemarkModal] = useState(false)

  const isSuperAdmin = currentUserRole === 'superadmin'

  // Security & Password Reset states
  const [adminEmail, setAdminEmail] = useState('')
  const [isPasswordSectionOpen, setIsPasswordSectionOpen] = useState(false)
  const [adminTargetEmail, setAdminTargetEmail] = useState('')
  const [adminTargetNewPassword, setAdminTargetNewPassword] = useState('')
  const [isUpdatingCredentials, setIsUpdatingCredentials] = useState(false)

  // Simple inline status & academic details management state for Student Profile
  const [inlineStatus, setInlineStatus] = useState<'ongoing' | 'break' | 'stopped'>('ongoing')
  const [inlineYear, setInlineYear] = useState('')
  const [inlineTerm, setInlineTerm] = useState('')
  const [inlineGender, setInlineGender] = useState('')
  const [inlineSyllabus, setInlineSyllabus] = useState('')
  const [inlineBreakFrom, setInlineBreakFrom] = useState('')
  const [inlineBreakTo, setInlineBreakTo] = useState('')
  const [inlineBreakReason, setInlineBreakReason] = useState('')
  const [inlineStoppedDate, setInlineStoppedDate] = useState('')
  const [inlineStoppedReason, setInlineStoppedReason] = useState('')
  const [isSavingStatus, setIsSavingStatus] = useState(false)

  // Statistics tab Date & Period Filter state
  const [statsFilterType, setStatsFilterType] = useState<DateFilterType>('all_time')
  const [statsCustomStart, setStatsCustomStart] = useState('')
  const [statsCustomEnd, setStatsCustomEnd] = useState('')

  const statsDateRange = useMemo(() => {
    return getDateRange(statsFilterType, statsCustomStart, statsCustomEnd)
  }, [statsFilterType, statsCustomStart, statsCustomEnd])

  // Extract available unique terms across students
  const availableTerms = useMemo(() => {
    const set = new Set<string>()
    students.forEach((s) => {
      if (s.term && typeof s.term === 'string' && s.term !== 'N/A' && s.term.trim()) {
        set.add(s.term.trim())
      }
    })
    return Array.from(set).sort()
  }, [students])

  // Extract available unique years across students
  const availableYears = useMemo(() => {
    const set = new Set<string>()
    students.forEach((s) => {
      const y = normalizeYear(s.year, s.class_name)
      if (y && y !== 'Unassigned') {
        set.add(y)
      }
    })
    return Array.from(set).sort((a, b) => {
      const numA = parseInt(a.replace(/\D/g, ''), 10)
      const numB = parseInt(b.replace(/\D/g, ''), 10)
      if (!isNaN(numA) && !isNaN(numB)) return numA - numB
      return a.localeCompare(b)
    })
  }, [students])

  // Filtered classes within statsDateRange
  const statsFilteredClasses = useMemo(() => {
    return classes.filter((c: any) => isDateWithinRange(c.scheduled_at, statsDateRange))
  }, [classes, statsDateRange])

  // Period-aware student breakdown: Active, On Break, and Stopped
  const statsStudentBreakdown = useMemo(() => {
    const isAllTime = !statsDateRange.start && !statsDateRange.end

    const activeList: any[] = []
    const breakList: any[] = []
    const stoppedList: any[] = []

    students.forEach((s: any) => {
      // 1. All-Time Mode (based directly on current database enrolment status)
      if (isAllTime) {
        if (s.enrolment_status === 'ongoing') activeList.push(s)
        else if (s.enrolment_status === 'break') breakList.push(s)
        else if (s.enrolment_status === 'stopped') stoppedList.push(s)
        else activeList.push(s)
        return
      }

      // 3. Date Range Filter Mode
      const rangeStart = statsDateRange.start!
      const rangeEnd = statsDateRange.end!

      const joinStr = s.academy_joined_date || s.joined_date || s.created_at
      let joinDate: Date | null = null
      if (joinStr) {
        try {
          joinDate = new Date(joinStr)
        } catch {}
      }

      // If joined after period end, exclude from this period
      if (joinDate && joinDate.getTime() > rangeEnd.getTime()) {
        return
      }

      // Check if student stopped during or before this period
      let stoppedInPeriod = false
      let stoppedBeforePeriod = false
      if (s.enrolment_status === 'stopped') {
        const stopStr = s.last_class_date || s.updated_at
        if (stopStr) {
          try {
            const stopDate = new Date(stopStr)
            if (stopDate.getTime() < rangeStart.getTime()) {
              stoppedBeforePeriod = true
            } else if (stopDate.getTime() <= rangeEnd.getTime()) {
              stoppedInPeriod = true
            }
          } catch {
            stoppedInPeriod = true
          }
        } else {
          stoppedInPeriod = true
        }
      }

      // Check if student had a break overlapping this period
      let breakInPeriod = false
      let fullBreakForPeriod = false
      if (s.break_from_date) {
        try {
          const bStart = new Date(s.break_from_date)
          const bEnd = s.break_to_date ? new Date(s.break_to_date) : new Date(8640000000000000)
          if (bStart.getTime() <= rangeEnd.getTime() && bEnd.getTime() >= rangeStart.getTime()) {
            breakInPeriod = true
            if (bStart.getTime() <= rangeStart.getTime() && bEnd.getTime() >= rangeEnd.getTime()) {
              fullBreakForPeriod = true
            }
          }
        } catch {}
      } else if (s.enrolment_status === 'break') {
        breakInPeriod = true
      }

      // Check if student had classes during this period
      const hasClassesInPeriod = statsFilteredClasses.some((c: any) => c.student_id === s.id)

      if (stoppedInPeriod) {
        stoppedList.push(s)
      } else if (stoppedBeforePeriod && !hasClassesInPeriod) {
        // Stopped before period and had no classes in this period, exclude
        return
      } else if (breakInPeriod && fullBreakForPeriod) {
        breakList.push(s)
      } else if (breakInPeriod && !hasClassesInPeriod) {
        breakList.push(s)
      } else {
        activeList.push(s)
      }
    })

    return {
      activeList,
      breakList,
      stoppedList,
      allRelevantStudents: [...activeList, ...breakList, ...stoppedList],
      totalCount: activeList.length + breakList.length + stoppedList.length,
      activeCount: activeList.length,
      breakCount: breakList.length,
      stoppedCount: stoppedList.length
    }
  }, [students, statsDateRange, statsFilteredClasses])

  // Filtered students active / relevant in statsDateRange
  const statsFilteredStudents = useMemo(() => {
    return statsStudentBreakdown.allRelevantStudents
  }, [statsStudentBreakdown])

  // Filtered teachers active in statsDateRange
  const statsFilteredTeachers = useMemo(() => {
    if (!statsDateRange.start && !statsDateRange.end) {
      return teachers
    }
    return teachers.filter((t: any) => {
      const hasClasses = statsFilteredClasses.some((c: any) => c.teacher_id === t.id)
      const hasStudents = statsFilteredStudents.some((s: any) => s.teacher_id === t.id)
      return hasClasses || hasStudents
    })
  }, [teachers, statsFilteredClasses, statsFilteredStudents, statsDateRange])

  // Metrics for Academy Overview
  const statsSummary = useMemo(() => {
    let attended = 0
    let completedOrPast = 0

    statsFilteredClasses.forEach((c: any) => {
      const att = attendanceRecords.find((a: any) => a.class_id === c.id)
      const meta = parseClassMetadata(c, att)
      if (meta.status === 'present') {
        attended++
      }
      if (
        meta.status === 'present' ||
        meta.status === 'absent' ||
        meta.status === 'teacher_unavailable' ||
        meta.status === 'student_unavailable' ||
        c.status === 'completed'
      ) {
        completedOrPast++
      }
    })

    const rate = completedOrPast > 0
      ? Math.round((attended / completedOrPast) * 100)
      : (statsFilteredClasses.length > 0 && attended > 0
          ? Math.round((attended / statsFilteredClasses.length) * 100)
          : 0)

    return {
      totalStudents: statsStudentBreakdown.totalCount,
      activeStudents: statsStudentBreakdown.activeCount,
      breakStudents: statsStudentBreakdown.breakCount,
      stoppedStudents: statsStudentBreakdown.stoppedCount,
      totalTeachers: statsFilteredTeachers.length,
      totalClasses: statsFilteredClasses.length,
      attendedClasses: attended,
      completedOrPast,
      attendanceRate: rate
    }
  }, [statsFilteredClasses, statsStudentBreakdown, statsFilteredTeachers, attendanceRecords])

  // Sync status and academic fields whenever selectedProfile changes
  useEffect(() => {
    if (selectedProfile && selectedProfile.role === 'student') {
      const current = (selectedProfile.enrolment_status as any) || 'ongoing'
      setInlineStatus(['ongoing', 'break', 'stopped'].includes(current) ? current : 'ongoing')
      setInlineYear(selectedProfile.year || selectedProfile.class_name || '')
      setInlineTerm(selectedProfile.term || '')
      setInlineBreakFrom(selectedProfile.break_from_date || '')
      setInlineBreakTo(selectedProfile.break_to_date || '')
      setInlineBreakReason(selectedProfile.break_reason || '')
      setInlineStoppedDate(selectedProfile.last_class_date || '')
      setInlineStoppedReason(selectedProfile.stopped_reason || '')
      setInlineGender(selectedProfile.gender || '')
      setInlineSyllabus(selectedProfile.syllabus || '')
    }
  }, [selectedProfile])

  async function handleSaveInlineStatus() {
    if (!selectedProfile) return
    const studentIdentifier = selectedProfile.user_id || selectedProfile.id

    if (inlineStatus === 'break') {
      if (!inlineBreakFrom) {
        toast.error('Please enter the break start date.')
        return
      }
      if (!inlineBreakTo) {
        toast.error('Please enter the break end date.')
        return
      }
      if (new Date(inlineBreakFrom) > new Date(inlineBreakTo)) {
        toast.error('Break start date cannot be after the end date.')
        return
      }
    } else if (inlineStatus === 'stopped') {
      if (!inlineStoppedDate) {
        toast.error('Please enter the last class date.')
        return
      }
      if (!inlineStoppedReason.trim()) {
        toast.error('Please provide a reason for stopping / quitting.')
        return
      }
    }

    setIsSavingStatus(true)
    try {
      const headers = await getAuthHeaders()

      const response = await fetch('/api/student/status', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          studentId: studentIdentifier,
          enrolmentStatus: inlineStatus,
          year: inlineYear,
          class_name: inlineYear,
          term: inlineTerm,
          syllabus: inlineSyllabus,
          breakFromDate: inlineStatus === 'break' ? inlineBreakFrom : null,
          breakToDate: inlineStatus === 'break' ? inlineBreakTo : null,
          breakReason: inlineStatus === 'break' ? inlineBreakReason.trim() : null,
          lastClassDate: inlineStatus === 'stopped' ? inlineStoppedDate : null,
          stoppedReason: inlineStatus === 'stopped' ? inlineStoppedReason.trim() : null,
        })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update student status')
      }

      if (inlineGender && inlineGender !== selectedProfile.gender) {
        try {
          await fetch('/api/admin/users', {
            method: 'PATCH',
            headers,
            body: JSON.stringify({ userId: studentIdentifier, gender: inlineGender })
          })
        } catch (err) {
          console.warn('Could not update gender:', err)
        }
      }

      const updatedRecord = {
        ...selectedProfile,
        year: inlineYear,
        class_name: inlineYear,
        term: inlineTerm,
        gender: inlineGender || selectedProfile.gender || null,
        enrolment_status: inlineStatus,
        break_from_date: inlineStatus === 'break' ? inlineBreakFrom : null,
        break_to_date: inlineStatus === 'break' ? inlineBreakTo : null,
        break_reason: inlineStatus === 'break' ? inlineBreakReason : null,
        last_class_date: inlineStatus === 'stopped' ? inlineStoppedDate : null,
        stopped_reason: inlineStatus === 'stopped' ? inlineStoppedReason : null,
        login_revoked: data.loginRevoked ?? (inlineStatus === 'stopped'),
        stopped_by: data.stoppedBy ?? (inlineStatus === 'stopped' ? 'superadmin' : null),
      }

      const targetStudentId = selectedProfile.id || selectedProfile.user_id
      setSelectedProfile(updatedRecord)
      setStudents(prev => prev.map(s => {
        const matches = s.id === targetStudentId || (s.user_id && s.user_id === targetStudentId)
        if (!matches) return s
        return {
          ...s,
          year: inlineYear,
          class_name: inlineYear,
          term: inlineTerm,
          syllabus: inlineSyllabus,
          gender: inlineGender || s.gender || null,
          enrolment_status: inlineStatus,
          break_from_date: inlineStatus === 'break' ? inlineBreakFrom : null,
          break_to_date: inlineStatus === 'break' ? inlineBreakTo : null,
          break_reason: inlineStatus === 'break' ? inlineBreakReason : null,
          last_class_date: inlineStatus === 'stopped' ? inlineStoppedDate : null,
          stopped_reason: inlineStatus === 'stopped' ? inlineStoppedReason : null,
          login_revoked: data.loginRevoked ?? (inlineStatus === 'stopped'),
          stopped_by: data.stoppedBy ?? (inlineStatus === 'stopped' ? 'superadmin' : null),
        }
      }))

      if (inlineStatus === 'stopped') {
        toast.success('Details updated. Student portal access has been revoked.')
      } else {
        toast.success('Student details and status updated successfully.')
      }
      await fetchData()
    } catch (err: any) {
      toast.error(err.message || 'Failed to update status')
    } finally {
      setIsSavingStatus(false)
    }
  }

  const [isTogglingAccess, setIsTogglingAccess] = useState(false)

  async function handleToggleLoginRevocation(studentIdentifier: string, revoke: boolean) {
    setIsTogglingAccess(true)
    try {
      const headers = await getAuthHeaders()

      const response = await fetch('/api/student/status', {
        method: 'POST',
        headers,
        body: JSON.stringify({
          studentId: studentIdentifier,
          toggleRevocationOnly: true,
          loginRevoked: revoke
        })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update student portal access')
      }

      toast.success(revoke ? 'Student portal login access has been REVOKED.' : 'Student portal login access has been RESTORED.')

      if (selectedProfile) {
        setSelectedProfile((prev: any) => ({
          ...prev,
          login_revoked: revoke,
          stopped_by: data.stoppedBy || (revoke ? 'superadmin' : prev.stopped_by)
        }))
      }

      setStudents((prev) => prev.map((s) => {
        const matches = s.id === studentIdentifier || s.user_id === studentIdentifier
        if (!matches) return s
        return {
          ...s,
          login_revoked: revoke,
          stopped_by: data.stoppedBy || (revoke ? 'superadmin' : s.stopped_by)
        }
      }))

      await fetchData()
    } catch (err: any) {
      toast.error(err.message || 'Failed to toggle portal access')
    } finally {
      setIsTogglingAccess(false)
    }
  }
  const [editTeacherForm, setEditTeacherForm] = useState({
    name: '',
    date_of_joining: '',
    mobile_number: '',
    current_country: '',
    current_state: '',
    educational_qualifications: '',
  })

  const [isEditingStudent, setIsEditingStudent] = useState(false)
  const [isSavingStudent, setIsSavingStudent] = useState(false)
  const [editStudentForm, setEditStudentForm] = useState({
    name: '',
    dob: '',
    guardian_name: '',
    guardian_mobile: '',
    address: '',
    academy_joined_date: '',
    gender: '',
  })

  const startEditStudent = () => {
    if (!selectedProfile) return
    const rawDob = selectedProfile.dob || selectedProfile.date_of_birth || ''
    const cleanDob = rawDob.includes('T') ? rawDob.split('T')[0] : rawDob
    const rawJoined = selectedProfile.academy_joined_date || selectedProfile.joined_date || ''
    const cleanJoined = rawJoined.includes('T') ? rawJoined.split('T')[0] : rawJoined
    setEditStudentForm({
      name: selectedProfile.name || '',
      dob: cleanDob,
      guardian_name: selectedProfile.guardian_name || '',
      guardian_mobile: selectedProfile.guardian_mobile || '',
      address: selectedProfile.address || '',
      academy_joined_date: cleanJoined,
      gender: selectedProfile.gender ? String(selectedProfile.gender).toLowerCase() : '',
    })
    setIsEditingStudent(true)
  }

  async function handleSaveStudentProfile(e?: React.FormEvent) {
    if (e) e.preventDefault()
    if (!selectedProfile) return
    if (!editStudentForm.name.trim()) {
      toast.error('Student name cannot be empty')
      return
    }

    setIsSavingStudent(true)
    try {
      const targetStudentId = selectedProfile.user_id || selectedProfile.id
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/student-profile', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          studentId: targetStudentId,
          name: editStudentForm.name.trim(),
          dob: editStudentForm.dob || null,
          guardianName: editStudentForm.guardian_name || null,
          guardianMobile: editStudentForm.guardian_mobile || null,
          address: editStudentForm.address || null,
          academyJoinedDate: editStudentForm.academy_joined_date || null,
          gender: editStudentForm.gender || null,
        }),
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update student profile')
      }

      const updatedProfile = {
        ...selectedProfile,
        name: editStudentForm.name.trim(),
        dob: editStudentForm.dob || null,
        date_of_birth: editStudentForm.dob || null,
        guardian_name: editStudentForm.guardian_name || null,
        guardian_mobile: editStudentForm.guardian_mobile || null,
        address: editStudentForm.address || null,
        academy_joined_date: editStudentForm.academy_joined_date || null,
        joined_date: editStudentForm.academy_joined_date || null,
        gender: editStudentForm.gender || null,
      }
      setSelectedProfile(updatedProfile)
      setInlineGender(editStudentForm.gender || '')

      setStudents(prev => prev.map(s => (s.id === selectedProfile.id || s.user_id === targetStudentId) ? { ...s, ...updatedProfile } : s))
      setAllUsers(prev => prev.map(u => (u.id === selectedProfile.id || u.id === targetStudentId) ? { ...u, name: editStudentForm.name.trim() } : u))

      toast.success('Student profile updated successfully.')
      setIsEditingStudent(false)
      fetchData()
    } catch (err: any) {
      console.error('Error saving student profile:', err)
      toast.error(err.message || 'Failed to save student details')
    } finally {
      setIsSavingStudent(false)
    }
  }

  const startEditTeacher = () => {
    if (!selectedProfile) return
    const rawDoj = selectedProfile.date_of_joining || selectedProfile.joined_date || selectedProfile.doj || ''
    const cleanDoj = rawDoj.includes('T') ? rawDoj.split('T')[0] : rawDoj
    setEditTeacherForm({
      name: selectedProfile.name || '',
      date_of_joining: cleanDoj,
      mobile_number: selectedProfile.mobile_number || selectedProfile.mobile || '',
      current_country: selectedProfile.current_country || selectedProfile.country || '',
      current_state: selectedProfile.current_state || selectedProfile.state || '',
      educational_qualifications: selectedProfile.educational_qualifications || selectedProfile.qualification || '',
    })
    setIsEditingTeacher(true)
  }

  async function handleSaveTeacherProfile(e?: React.FormEvent) {
    if (e) e.preventDefault()
    if (!selectedProfile) return
    if (!editTeacherForm.name.trim()) {
      toast.error('Teacher full name cannot be empty')
      return
    }

    setIsSavingTeacher(true)
    try {
      const targetTeacherId = selectedProfile.user_id || selectedProfile.id
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/teacher-profile', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          teacherId: targetTeacherId,
          name: editTeacherForm.name.trim(),
          dateOfJoining: editTeacherForm.date_of_joining || null,
          mobileNumber: editTeacherForm.mobile_number || null,
          country: editTeacherForm.current_country || null,
          state: editTeacherForm.current_state || null,
          educationalQualifications: editTeacherForm.educational_qualifications || null
        })
      })

      const data = await response.json()
      if (!response.ok) {
        throw new Error(data.error || 'Failed to update teacher profile')
      }

      const updatedProfile = {
        ...selectedProfile,
        name: editTeacherForm.name.trim(),
        date_of_joining: editTeacherForm.date_of_joining || null,
        mobile_number: editTeacherForm.mobile_number || null,
        current_country: editTeacherForm.current_country || null,
        current_state: editTeacherForm.current_state || null,
        educational_qualifications: editTeacherForm.educational_qualifications || null
      }
      setSelectedProfile(updatedProfile)

      // Update local teachers array
      setTeachers(prev => prev.map(t => (t.id === selectedProfile.id || t.user_id === targetTeacherId) ? { ...t, ...updatedProfile } : t))
      // Update local allUsers array
      setAllUsers(prev => prev.map(u => (u.id === selectedProfile.id || u.id === targetTeacherId) ? { ...u, name: editTeacherForm.name.trim() } : u))

      toast.success('Teacher profile updated successfully.')
      setIsEditingTeacher(false)
      fetchData()
    } catch (err: any) {
      console.error('Error saving teacher profile:', err)
      toast.error(err.message || 'Failed to save teacher details')
    } finally {
      setIsSavingTeacher(false)
    }
  }

  async function handleSaveTeacherEvaluation(
    teacherId: string, 
    rating?: number | null, 
    remarks?: string | null, 
    teacherName?: string
  ) {
    if (!teacherId) return
    setIsUpdatingTeacherRating(teacherId)
    try {
      const headers = await getAuthHeaders()
      const payload: any = { teacherId }
      if (rating !== undefined) payload.rating = rating
      if (remarks !== undefined) payload.remarks = remarks

      // Optimistically update teachers state
      setTeachers(prev => prev.map(t => {
        if (t.id === teacherId || t.user_id === teacherId) {
          return {
            ...t,
            ...(rating !== undefined ? { rating } : {}),
            ...(remarks !== undefined ? { remarks } : {})
          }
        }
        return t
      }))

      // Optimistically update selectedProfile if currently open
      if (selectedProfile && (selectedProfile.id === teacherId || selectedProfile.user_id === teacherId)) {
        setSelectedProfile((prev: any) => ({
          ...prev,
          ...(rating !== undefined ? { rating } : {}),
          ...(remarks !== undefined ? { remarks } : {})
        }))
      }

      const res = await fetch('/api/admin/teacher-evaluation', {
        method: 'POST',
        headers,
        body: JSON.stringify(payload)
      })

      const data = await res.json()
      if (!res.ok) {
        throw new Error(data.error || 'Failed to update educator evaluation')
      }

      toast.success(
        rating !== undefined && remarks !== undefined
          ? `Evaluation saved for ${teacherName || 'educator'}`
          : rating !== undefined
            ? `Rating for ${teacherName || 'educator'} set to ${rating ? `${rating} ★` : 'unrated'}`
            : `Remarks saved for ${teacherName || 'educator'}`
      )
    } catch (err: any) {
      console.error('Error saving teacher evaluation:', err)
      toast.error(err.message || 'Failed to save evaluation')
      fetchData()
    } finally {
      setIsUpdatingTeacherRating(null)
    }
  }

  const openRemarksModal = (teacher: any) => {
    setRemarkTargetTeacher(teacher)
    setRemarkDraftText(teacher.remarks || '')
    setRemarkDraftRating(teacher.rating !== undefined && teacher.rating !== null ? Number(teacher.rating) : null)
    setIsRemarkModalOpen(true)
  }

  async function handleSaveRemarkModal() {
    if (!remarkTargetTeacher) return
    setIsSavingRemarkModal(true)
    try {
      await handleSaveTeacherEvaluation(
        remarkTargetTeacher.id,
        remarkDraftRating,
        remarkDraftText,
        remarkTargetTeacher.name
      )
      setIsRemarkModalOpen(false)
    } finally {
      setIsSavingRemarkModal(false)
    }
  }

  useEffect(() => {
    fetchData()
    supabase.auth.getUser().then(async ({ data }) => {
      if (data?.user?.email) {
        setAdminEmail(data.user.email)
        try {
          const { data: profile } = await supabase
            .from('profiles')
            .select('role')
            .eq('id', data.user.id)
            .single()
          if (profile?.role) {
            setCurrentUserRole(profile.role)
          }
        } catch {}
      }
    })
  }, [])

  useEffect(() => {
    if (selectedProfile?.email) {
      setAdminTargetEmail(selectedProfile.email)
      setAdminTargetNewPassword('')
    }
  }, [selectedProfile])

  async function handleAdminUpdateCredentials() {
    if (!selectedProfile) return
    const targetUserId = selectedProfile.user_id || selectedProfile.id
    if (!targetUserId) return

    const emailChanged = adminTargetEmail && adminTargetEmail.trim().toLowerCase() !== (selectedProfile.email || '').toLowerCase()
    const passwordSet = Boolean(adminTargetNewPassword && adminTargetNewPassword.trim().length >= 6)

    if (!emailChanged && !passwordSet) {
      if (adminTargetNewPassword && adminTargetNewPassword.trim().length > 0 && adminTargetNewPassword.trim().length < 6) {
        toast.error("Password must be at least 6 characters")
        return
      }
      toast.info("No credential changes detected to save.")
      return
    }

    setIsUpdatingCredentials(true)
    try {
      const headers = await getAuthHeaders()
      const payload: any = { userId: targetUserId }
      if (emailChanged) payload.newEmail = adminTargetEmail.trim().toLowerCase()
      if (passwordSet) payload.newPassword = adminTargetNewPassword.trim()

      const res = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers,
        body: JSON.stringify(payload)
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to update credentials')

      toast.success(
        emailChanged && passwordSet
          ? "Registered email and password updated successfully!"
          : emailChanged
          ? "Registered email updated successfully!"
          : "Password updated successfully!"
      )
      setSelectedProfile((prev: any) => ({
        ...prev,
        email: emailChanged ? adminTargetEmail.trim().toLowerCase() : prev.email
      }))
      setAdminTargetNewPassword('')
      fetchData()
    } catch (err: any) {
      toast.error(err.message || 'Failed to update credentials')
    } finally {
      setIsUpdatingCredentials(false)
    }
  }

  async function handleAdminSendUserPasswordReset() {
    if (!selectedProfile?.email) return
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(selectedProfile.email, {
        redirectTo: `${window.location.origin}/reset-password`
      })
      if (error) throw error
      toast.success(`Password reset email sent to ${selectedProfile.email}!`)
    } catch (err: any) {
      toast.error(err.message || "Failed to send reset link")
    }
  }

  useEffect(() => {
    setSearchQuery('')
  }, [activeTab])

  const getAuthHeaders = async () => {
    try {
      let { data: { session } } = await supabase.auth.getSession()

      // If token is missing or nearing expiration, refresh session
      if (!session || (session.expires_at && session.expires_at * 1000 - Date.now() < 60000)) {
        const { data: refreshData } = await supabase.auth.refreshSession()
        if (refreshData?.session) {
          session = refreshData.session
        }
      }

      const token = session?.access_token
      return {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    } catch {
      return { 'Content-Type': 'application/json' }
    }
  }

  async function fetchData() {
    setIsLoading(true)
    try {
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/data', { cache: 'no-store', headers })
      const data = await response.json()
      
      if (!response.ok) throw new Error(data.error || "Failed to fetch data")

      const mappedStudents = data.students?.map((s: any) => {
        const sp = s.student_profiles?.[0] || {}
        return {
          ...s,
          user_id: s.id,
          name: sp.name || s.email,
          class_name: sp.class_name || s.class_name || sp.year || s.year || 'N/A',
          year: sp.year || s.year || sp.class_name || s.class_name || 'N/A',
          term: sp.term || s.term || 'N/A',
          teacher_id: sp.teacher_id || null,
          registration_number: sp.registration_number || 'N/A',
          profile_photo: sp.profile_photo || null,
          gender: sp.gender || s.gender || null,
          syllabus: sp.syllabus || s.syllabus || null,
          guardian_name: sp.guardian_name || null,
          guardian_mobile: sp.guardian_mobile || null,
          address: sp.address || null,
          dob: sp.dob || sp.date_of_birth || null,
          academy_joined_date: sp.academy_joined_date || sp.joined_date || null,
          created_at: sp.academy_joined_date || sp.joined_date || null,
          enrolment_status: sp.enrolment_status || 'ongoing',
          break_from_date: sp.break_from_date || '',
          break_to_date: sp.break_to_date || '',
          break_reason: sp.break_reason || '',
          last_class_date: sp.last_class_date || '',
          stopped_reason: sp.stopped_reason || '',
          login_revoked: s.login_revoked ?? sp.login_revoked ?? false,
          stopped_by: s.stopped_by || sp.stopped_by || null,
          teacher_history: Array.isArray(s.teacher_history) ? s.teacher_history : [],
        }
      }) || []

      const mappedTeachers = data.teachers?.map((t: any) => {
        const tp = t.teacher_profiles?.[0] || {}
        return {
          ...tp,
          ...t,
          id: t.id,
          user_id: t.id,
          teacher_profile_id: tp.id,
          name: tp.name || tp.full_name || t.email,
          profile_photo: tp.profile_photo || tp.photo_url || null,
          mobile_number: tp.mobile_number || tp.mobile || '',
          date_of_joining: tp.date_of_joining || tp.joined_date || tp.doj || '',
          educational_qualifications: tp.educational_qualifications || tp.qualification || '',
          current_country: tp.current_country || tp.country || '',
          current_state: tp.current_state || tp.state || '',
          bank_name: tp.bank_name || '',
          bank_account_number: tp.bank_account_number || tp.bank_account || '',
          rating: t.rating ?? tp.rating ?? null,
          remarks: t.remarks ?? tp.remarks ?? '',
        }
      }) || []

      if (data.currentUserRole) {
        setCurrentUserRole(data.currentUserRole)
      }

      const mappedAllUsers = data.allUsers?.map((u: any) => {
        let name = u.email;
        if (u.role === 'student' && u.student_profiles?.[0]?.name) {
          name = u.student_profiles[0].name;
        } else if (u.role === 'teacher' && u.teacher_profiles?.[0]?.name) {
          name = u.teacher_profiles[0].name;
        }
        return { ...u, name }
      }) || []

      setAllUsers(mappedAllUsers)
      setStudents(mappedStudents)
      setTeachers(mappedTeachers)
      setAttendanceRecords(data.attendance || [])
      setClasses(data.classes || [])
      setStatsLoading(false)

    } catch (error) {
      console.error("Error fetching superadmin data:", error)
      toast.error("Failed to load dashboard data.")
    } finally {
      setIsLoading(false)
    }
  }

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault()
    setIsSubmitting(true)
    
    try {
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/users', {
        method: 'POST',
        headers,
        body: JSON.stringify({ ...newUser, fullName: newUser.name })
      })
      
      const result = await response.json()
      
      if (!response.ok) throw new Error(result.error || "Failed to create user")
      
      toast.success("User profile created successfully.")
      if (result.credentials) {
        const assignedTeacherObj = teachers.find(t => t.id === newUser.teacherId)
        setCreatedCredentials({
          ...result.credentials,
          teacherName: assignedTeacherObj?.name || 'Unassigned'
        })
      }
      setNewUser({
        email: '',
        password: '',
        role: newUser.role || 'student',
        name: '',
        registrationNumber: '',
        year: '',
        className: '',
        term: '',
        dob: '',
        guardianName: '',
        guardianMobile: '',
        address: '',
        academyJoinedDate: '',
        teacherId: '',
        enrolmentStatus: 'ongoing',
        dateOfJoining: '',
        mobileNumber: '',
        educationalQualifications: '',
        currentCountry: '',
        currentState: '',
      })
      fetchData()
    } catch (error: any) {
      toast.error(error.message)
      if (error.message.includes("Service Role")) {
        toast.error("Missing SUPABASE_SERVICE_ROLE_KEY in .env.local", { duration: 5000 })
      }
    } finally {
      setIsSubmitting(false)
    }
  }

  const [removingUserId, setRemovingUserId] = useState<string | null>(null)
  const [showConfirm, setShowConfirm] = useState<string | null>(null)

  const confirmRemove = async (userId: string) => {
    setRemovingUserId(userId)
    setShowConfirm(null)
    
    try {
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/users', {
        method: 'DELETE',
        headers,
        body: JSON.stringify({ userId })
      })

      const data = await response.json()
      if (!response.ok) throw new Error(data.error || 'Failed to remove user')

      setAllUsers(prev => prev.filter(u => u.id !== userId))
      setStudents(prev => prev.filter(s => s.id !== userId))
      setTeachers(prev => prev.filter(t => t.id !== userId))
      
      toast.success('User removed successfully.')
      fetchData()
    } catch (error: any) {
      toast.error('Failed to remove: ' + error.message)
    } finally {
      setRemovingUserId(null)
    }
  }

  async function handleReassignTeacher(studentId: string, teacherId: string, reason?: string) {
    setReassigningStudentId(studentId)
    try {
      const headers = await getAuthHeaders()
      const response = await fetch('/api/admin/users', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          userId: studentId,
          teacherId: teacherId || null,
          teacherChangeReason: reason?.trim() || '',
        })
      })
      const result = await response.json()
      if (!response.ok) throw new Error(result.error || "Failed to reassign teacher")
      
      toast.success("Student reassigned successfully.")
      setEditingStudentId(null)
      setSelectedTeacherId('')
      setTeacherChangeReason('')
      fetchData()
      return true
    } catch (error: any) {
      toast.error(error.message)
      return false
    } finally {
      setReassigningStudentId(null)
    }
  }

  async function handleUpdateStatus(studentId: string, status: string, payload?: any) {
    try {
      const headers = await getAuthHeaders()

      const response = await fetch('/api/student/status', {
        method: 'POST',
        headers,
        body: JSON.stringify({ studentId, status, payload })
      })
      const result = await response.json().catch(() => ({}))
      if (!response.ok) throw new Error(result.error || 'Failed to update status')
      toast.success('Status updated successfully')
      fetchData()
      setIsProfileModalOpen(false)
    } catch(err: any) {
      toast.error(err.message)
    }
  }

  const safeLower = (value: unknown) => String(value ?? '').toLowerCase()

  const filteredStudents = students.filter(s => {
    const matchesSearch = safeLower(s.name).includes(safeLower(searchQuery)) || 
      safeLower(s.email).includes(safeLower(searchQuery)) ||
      safeLower(s.registration_number).includes(safeLower(searchQuery));
    
    let matchesStatus = true;
    if (studentStatusFilter === 'all') {
      matchesStatus = true;
    } else if (studentStatusFilter === 'ongoing') {
      matchesStatus = s.enrolment_status === 'ongoing';
    } else if (studentStatusFilter === 'break') {
      matchesStatus = s.enrolment_status === 'break';
    } else if (studentStatusFilter === 'stopped') {
      matchesStatus = s.enrolment_status === 'stopped';
    } else if (studentStatusFilter === 'stopped_revoked') {
      matchesStatus = s.enrolment_status === 'stopped' && s.login_revoked === true;
    } else if (studentStatusFilter === 'stopped_active') {
      matchesStatus = s.enrolment_status === 'stopped' && s.login_revoked !== true;
    } else {
      matchesStatus = s.enrolment_status === studentStatusFilter;
    }

    const studentYear = normalizeYear(s.year, s.class_name);
    const matchesYear = studentYearFilter === 'all' || studentYear === studentYearFilter;

    const studentTerm = normalizeTerm(s.term);
    const matchesTerm = studentTermFilter === 'all' || studentTerm === studentTermFilter;

    const studentGender = safeLower(s.gender);
    const matchesGender =
      studentGenderFilter === 'all' ||
      (studentGenderFilter === 'unspecified'
        ? (!studentGender || studentGender === 'null' || studentGender === 'n/a' || studentGender === '')
        : studentGender === safeLower(studentGenderFilter));

    let matchesTeacher = true;
    if (studentTeacherFilter === 'all') {
      matchesTeacher = true;
    } else if (studentTeacherFilter === 'unassigned') {
      matchesTeacher = !s.teacher_id || s.teacher_id === '' || s.teacher_id === 'null';
    } else if (studentTeacherFilter === 'assigned') {
      matchesTeacher = Boolean(s.teacher_id && s.teacher_id !== '' && s.teacher_id !== 'null');
    } else {
      matchesTeacher = s.teacher_id === studentTeacherFilter;
    }

    let matchesSyllabus = true;
    if (studentSyllabusFilter === 'all') {
      matchesSyllabus = true;
    } else if (studentSyllabusFilter === 'unassigned') {
      matchesSyllabus = !s.syllabus || s.syllabus === '' || s.syllabus === 'null';
    } else {
      matchesSyllabus = s.syllabus === studentSyllabusFilter;
    }

    return matchesSearch && matchesStatus && matchesYear && matchesTerm && matchesGender && matchesTeacher && matchesSyllabus;
  })

  const unassignedStudentsCount = useMemo(() => {
    return students.filter(s => !s.teacher_id || s.teacher_id === '' || s.teacher_id === 'null').length;
  }, [students]);

  const filteredTeachers = teachers.filter(t => 
    safeLower(t.name).includes(safeLower(searchQuery)) || 
    safeLower(t.email).includes(safeLower(searchQuery)) ||
    (isSuperAdmin && safeLower(t.remarks).includes(safeLower(searchQuery)))
  )

  if (isLoading && allUsers.length === 0) {
    return (
      <div className="min-h-screen bg-background flex flex-col">
        <header className="bg-white border-b-2 border-border p-4 flex justify-between items-center shadow-sm">
          <Skeleton className="h-8 w-48 rounded-full" />
          <div className="flex gap-4">
            <Skeleton className="h-8 w-24 rounded-full" />
            <Skeleton className="h-8 w-12 rounded-full" />
          </div>
        </header>
        <div className="p-8 max-w-6xl mx-auto w-full space-y-8">
          <Skeleton className="h-8 w-40 rounded-full" />
          <div className="grid grid-cols-2 md:grid-cols-5 gap-4">
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
            <Skeleton className="h-32 w-full rounded-2xl" />
          </div>
          <Skeleton className="h-96 w-full rounded-3xl" />
        </div>
      </div>
    )
  }

  return (
    <div className="min-h-screen md:h-screen md:max-h-screen bg-background flex flex-col pb-24 md:pb-0 font-sans selection:bg-primary/20 md:overflow-hidden">
      <header className="bg-white border-b-2 border-border p-3 md:p-4 flex justify-between items-center sticky top-0 z-40 shadow-sm backdrop-blur-md bg-white/90 shrink-0">
        <div className="flex items-center gap-3">
          <AcademyHeader size="sm" showTagline={true} />
          <div className="hidden sm:flex items-center gap-2 border-l-2 border-border pl-4 ml-2">
             <ShieldAlert className="h-5 w-5 text-destructive" />
             <span className="font-extrabold text-foreground text-xl">Super Admin</span>
          </div>
          <span className="sm:hidden text-[10px] font-black text-rose-800 bg-rose-50 px-2 py-0.5 rounded-full border border-rose-200">
            SuperAdmin
          </span>
        </div>
        <div className="flex items-center gap-2 sm:gap-3">
          <BouncyButton 
            variant="outline"
            size="sm"
            onClick={fetchData} 
            disabled={isLoading}
            className="gap-2 hidden sm:flex border-2"
          >
            {isLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Refresh
          </BouncyButton>
          <LogoutButton />
        </div>
      </header>

      {/* Main Container with 15% Collapsible Left Rail (FROZEN IN PLACE) */}
      <div className="flex-1 flex flex-col md:flex-row md:overflow-hidden min-h-0 w-full">
        {/* Desktop 15% Collapsible Left Rail */}
        <aside className={`hidden md:flex flex-col bg-[#0B1320] text-slate-300 border-r border-slate-800 transition-all duration-200 shrink-0 h-full z-30 select-none ${
          isSidebarCollapsed ? 'w-[64px] min-w-[64px]' : 'w-[15%] min-w-[195px] max-w-[230px]'
        }`}>
          {/* Rail Header with In-Sidebar Collapse Toggle */}
          <div className={`p-2.5 sm:p-3 border-b border-slate-800/80 flex ${isSidebarCollapsed ? 'flex-col items-center gap-2' : 'items-center justify-between'} shrink-0`}>
            {!isSidebarCollapsed ? (
              <div className="flex flex-col gap-1 overflow-hidden truncate">
                <div className="bg-white rounded-lg p-1.5 flex items-center justify-center shadow-xs border border-white/20 max-w-[150px]">
                  <img
                    src="/alihsan-official-logo.png"
                    alt="Al-Ihsan Academy"
                    className="h-6 w-auto object-contain"
                  />
                </div>
                <p className="text-[9px] font-extrabold uppercase tracking-wider text-emerald-400 pl-1">Super Admin OS</p>
              </div>
            ) : (
              <div className="w-8 h-8 rounded-lg bg-white p-1 flex items-center justify-center shrink-0 shadow-xs border border-white/20" title="Al-Ihsan Super Admin">
                <img
                  src="/alihsan-emblem.png"
                  alt="Al-Ihsan Logo"
                  className="w-full h-full object-contain"
                />
              </div>
            )}
            <button
              type="button"
              onClick={() => setIsSidebarCollapsed(!isSidebarCollapsed)}
              className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
              title={isSidebarCollapsed ? "Expand Sidebar (15%)" : "Collapse Sidebar (64px)"}
            >
              {isSidebarCollapsed ? (
                <ChevronRight className="h-4 w-4" />
              ) : (
                <ChevronLeft className="h-4 w-4" />
              )}
            </button>
          </div>

          {/* Navigation Sections */}
          <div className="flex-1 py-3 px-2 space-y-4 overflow-y-auto custom-scrollbar text-[15px]">
            <div>
              {!isSidebarCollapsed && (
                <span className="px-2 mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                  Analytics
                </span>
              )}
              <nav className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('statistics')}
                  title="Statistics"
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'statistics'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <BarChart3 className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Statistics</span>}
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('attendance')}
                  title="Attendance Log"
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'attendance'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <CheckCircle className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Attendance</span>}
                  </div>
                </button>
              </nav>
            </div>

            <div>
              {!isSidebarCollapsed && (
                <span className="px-2 mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                  Academic Rosters
                </span>
              )}
              <nav className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('students')}
                  title={`Students (${students.length})`}
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'students'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <GraduationCap className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Students</span>}
                  </div>
                  {!isSidebarCollapsed && students.length > 0 && (
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-950/80 text-emerald-300 font-mono">
                      {students.length}
                    </span>
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setActiveTab('teachers')}
                  title={`Educator (${teachers.length})`}
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'teachers'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <BookOpen className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Educator</span>}
                  </div>
                  {!isSidebarCollapsed && teachers.length > 0 && (
                    <span className="text-[11px] font-bold px-1.5 py-0.5 rounded bg-slate-950/80 text-emerald-300 font-mono">
                      {teachers.length}
                    </span>
                  )}
                </button>
              </nav>
            </div>

            <div>
              {!isSidebarCollapsed && (
                <span className="px-2 mb-1.5 text-[11px] font-extrabold uppercase tracking-wider text-emerald-400 block">
                  Governance
                </span>
              )}
              <nav className="space-y-1.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('manage')}
                  title="Manage Users"
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'manage'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <Users className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Manage Users</span>}
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('syllabus')}
                  title="Syllabus Bank"
                  className={`w-full text-left px-3 py-2.5 rounded-xl font-bold text-[15px] flex items-center transition-all active:scale-[0.98] cursor-pointer ${
                    isSidebarCollapsed ? 'justify-center' : 'justify-between'
                  } ${
                    activeTab === 'syllabus'
                      ? 'bg-[#1A6B4A] text-white font-extrabold shadow-md ring-1 ring-emerald-400/50'
                      : 'text-slate-100 bg-slate-900/50 hover:text-white hover:bg-slate-800/80'
                  }`}
                >
                  <div className="flex items-center gap-2.5 truncate">
                    <BookOpen className="h-[18px] w-[18px] shrink-0" />
                    {!isSidebarCollapsed && <span className="truncate">Syllabus Bank</span>}
                  </div>
                </button>
              </nav>
            </div>
          </div>

          {/* Compact User Footer */}
          <div className="p-2.5 border-t border-slate-800/80 bg-[#070D18] shrink-0">
            <div className={`flex items-center gap-2 ${isSidebarCollapsed ? 'justify-center' : ''}`}>
              <div className="w-6 h-6 rounded-full bg-emerald-800 text-white flex items-center justify-center font-bold text-[10px] shrink-0 border border-emerald-600/40">
                SA
              </div>
              {!isSidebarCollapsed && (
                <div className="truncate">
                  <p className="text-[11px] font-semibold text-white leading-tight truncate">Super Admin</p>
                  <p className="text-[9px] text-slate-400 truncate">Al-Ihsan Academy</p>
                </div>
              )}
            </div>
          </div>
        </aside>

        <main className="flex-1 w-full min-w-0 p-4 md:p-6 lg:p-8 md:overflow-y-auto md:h-full custom-scrollbar">
        <AnimatePresence mode="wait">
          {activeTab === 'statistics' && (
            <PageTransition key="statistics" className="space-y-8">
              {/* Academy Period & Date Filter */}
              <section className="space-y-3">
                <DateRangeFilter
                  title="Filter Academy Period"
                  currentFilter={statsFilterType}
                  customStart={statsCustomStart}
                  customEnd={statsCustomEnd}
                  onFilterChange={(filter, start, end) => {
                    setStatsFilterType(filter)
                    if (start) setStatsCustomStart(start)
                    if (end) setStatsCustomEnd(end)
                  }}
                  resolvedRange={statsDateRange}
                />
              </section>

              {/* Academy Overview Cards */}
              <section id="academy-overview-section">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-2xl font-black text-foreground">Academy Overview</h3>
                    <p className="text-xs text-muted-foreground font-medium">
                      Performance & attendance metrics for {statsDateRange.label}
                    </p>
                  </div>
                  {statsFilterType !== 'all_time' && (
                    <button
                      type="button"
                      onClick={() => setStatsFilterType('all_time')}
                      className="self-start sm:self-auto text-xs font-bold text-muted-foreground hover:text-foreground px-3 py-1.5 rounded-lg bg-muted/60 hover:bg-muted border border-border transition-colors cursor-pointer"
                    >
                      Reset to All Time
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5 sm:gap-3.5">
                  <DashboardStatCard 
                    title="Active Students" 
                    value={statsLoading ? null : statsSummary.activeStudents} 
                    index={0} 
                    gradient="from-[#1A6B4A] to-emerald-600" 
                    subtitle={statsFilterType !== 'all_time' ? 'Active in period' : 'Currently ongoing'}
                    onClick={() => {
                      setStudentStatusFilter('ongoing')
                      setActiveTab('students')
                    }}
                  />
                  <DashboardStatCard 
                    title="On Break" 
                    value={statsLoading ? null : statsSummary.breakStudents} 
                    index={1} 
                    gradient="from-amber-500 to-amber-600" 
                    subtitle={statsFilterType !== 'all_time' ? 'On break in period' : 'Temporary leave'}
                    onClick={() => {
                      setStudentStatusFilter('break')
                      setActiveTab('students')
                    }}
                  />
                  <DashboardStatCard 
                    title="Class Stopped" 
                    value={statsLoading ? null : statsSummary.stoppedStudents} 
                    index={2} 
                    gradient="from-rose-500 to-red-600" 
                    subtitle={statsFilterType !== 'all_time' ? 'Stopped in period' : 'Discontinued / Quit'}
                    onClick={() => {
                      setStudentStatusFilter('stopped')
                      setActiveTab('students')
                    }}
                  />
                  <DashboardStatCard 
                    title="Total Faculty" 
                    value={statsLoading ? null : statsSummary.totalTeachers} 
                    index={3} 
                    gradient="from-blue-500 to-indigo-600" 
                    subtitle={statsFilterType !== 'all_time' ? 'Active in period' : 'Teachers'}
                    onClick={() => setActiveTab('teachers')}
                  />
                  <DashboardStatCard 
                    title="Scheduled" 
                    value={statsLoading ? null : statsSummary.totalClasses} 
                    index={4} 
                    gradient="from-purple-500 to-indigo-600" 
                    subtitle="Class sessions"
                    onClick={() => setActiveTab('attendance')}
                  />
                  <DashboardStatCard 
                    title="Attendance" 
                    value={statsLoading ? null : `${statsSummary.attendanceRate}%`} 
                    index={5} 
                    gradient="from-pink-500 to-rose-600" 
                    subtitle={`${statsSummary.attendedClasses}/${statsSummary.completedOrPast} attended`}
                    onClick={() => setActiveTab('attendance')}
                  />
                </div>

                {/* Period Status Summary Strip */}
                <div className="mt-3 p-3 bg-muted/30 rounded-xl border border-border/70 flex flex-wrap items-center justify-between gap-2.5 text-xs">
                  <div className="flex flex-wrap items-center gap-2 sm:gap-4 font-semibold text-muted-foreground">
                    <span className="text-foreground font-black">
                      Period Summary:
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-emerald-600" />
                      Active: <strong className="text-foreground">{statsSummary.activeStudents}</strong>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-amber-500" />
                      On Break: <strong className="text-foreground">{statsSummary.breakStudents}</strong>
                    </span>
                    <span className="flex items-center gap-1.5">
                      <span className="w-2 h-2 rounded-full bg-rose-600" />
                      Stopped: <strong className="text-foreground">{statsSummary.stoppedStudents}</strong>
                    </span>
                    <span className="text-muted-foreground/80">
                      (Total Enrolled: <strong className="text-foreground">{statsSummary.totalStudents}</strong>)
                    </span>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] text-muted-foreground font-medium hidden sm:inline">Quick Filter:</span>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStatusFilter('ongoing')
                        setActiveTab('students')
                      }}
                      className="px-2 py-0.5 rounded text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200 hover:bg-emerald-100 transition-colors cursor-pointer"
                    >
                      View Active ({statsSummary.activeStudents})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStatusFilter('break')
                        setActiveTab('students')
                      }}
                      className="px-2 py-0.5 rounded text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100 transition-colors cursor-pointer"
                    >
                      View Break ({statsSummary.breakStudents})
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStatusFilter('stopped')
                        setActiveTab('students')
                      }}
                      className="px-2 py-0.5 rounded text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200 hover:bg-rose-100 transition-colors cursor-pointer"
                    >
                      View Stopped ({statsSummary.stoppedStudents})
                    </button>
                  </div>
                </div>
              </section>

              {/* Academic Year & Term Distribution Matrix */}
              <section>
                <AcademicDistributionCard
                  students={statsFilteredStudents}
                  onSelectYear={(y) => {
                    setStudentYearFilter(y)
                    setActiveTab('students')
                  }}
                  onSelectTerm={(t) => {
                    setStudentTermFilter(t)
                    setActiveTab('students')
                  }}
                />
              </section>

              {/* Monthly Student Count Graphical Representation & Trend Analysis */}
              <section>
                <MonthlyStudentTrendChart
                  students={students}
                  classes={classes}
                  onSelectMonth={(start, end) => {
                    setStatsFilterType('custom')
                    setStatsCustomStart(start)
                    setStatsCustomEnd(end)
                    try {
                      const startDateObj = new Date(`${start}T00:00:00`)
                      const monthName = format(startDateObj, 'MMMM yyyy')
                      toast.success(`Dashboard filtered to ${monthName}`, {
                        description: `Showing active students, attendance, and classes for ${monthName}.`
                      })
                    } catch {}
                    const el = document.getElementById('academy-overview-section')
                    if (el) {
                      el.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    } else {
                      window.scrollTo({ top: 0, behavior: 'smooth' })
                    }
                  }}
                />
              </section>

              {/* Unified 3-in-1 Analytics: Students Under Teachers (with Style B Quick Roster Modal), Student Attendance, & Teacher Performance */}
              <section>
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
                  <div>
                    <h3 className="text-2xl font-black text-foreground">Academy Performance & Rosters</h3>
                    <p className="text-xs text-muted-foreground font-medium">
                      Compact view of faculty assignments, student attendance, and teacher performance for {statsDateRange.label}.
                    </p>
                  </div>
                </div>
                <UnifiedAdminAnalyticsWidget
                  teachers={teachers}
                  students={statsFilteredStudents}
                  classes={statsFilteredClasses}
                  attendanceRecords={attendanceRecords}
                />
              </section>
            </PageTransition>
          )}
          
          {activeTab === 'students' && (
            <PageTransition key="students" className="space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-5 rounded-2xl shadow-sm border-2 border-border">
                <h3 className="text-2xl font-black text-foreground">All Students <span className="text-primary">({students.length})</span></h3>
                <div className="flex flex-col sm:flex-row w-full md:w-auto items-stretch sm:items-center gap-2.5 flex-wrap">
                  <div className="relative w-full sm:w-60">
                    <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                    <Input 
                      placeholder="Search students..." 
                      value={searchQuery}
                      onChange={(e) => setSearchQuery(e.target.value)}
                      className="pl-9 border-2 bg-muted/30 font-medium h-11 text-xs sm:text-sm"
                    />
                  </div>

                  {/* Year Filter */}
                  <div className="relative min-w-[130px]">
                    <select
                      className="w-full p-2.5 pr-7 border-2 border-border rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 appearance-none cursor-pointer text-xs"
                      value={studentYearFilter}
                      onChange={(e) => setStudentYearFilter(e.target.value)}
                    >
                      <option value="all">All Years</option>
                      {availableYears.map((yr) => (
                        <option key={yr} value={yr}>{yr}</option>
                      ))}
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  </div>

                  {/* Term Filter */}
                  <div className="relative min-w-[120px]">
                    <select
                      className="w-full p-2.5 pr-7 border-2 border-border rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 appearance-none cursor-pointer text-xs"
                      value={studentTermFilter}
                      onChange={(e) => setStudentTermFilter(e.target.value)}
                    >
                      <option value="all">All Terms</option>
                      <option value="Term 01">Term 01</option>
                      <option value="Term 02">Term 02</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  </div>

                  {/* Status Filter */}
                  <div className="relative min-w-[150px]">
                    <select
                      className="w-full p-2.5 pr-7 border-2 border-border rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 appearance-none cursor-pointer text-xs"
                      value={studentStatusFilter}
                      onChange={(e) => setStudentStatusFilter(e.target.value)}
                    >
                      <option value="all">All Status</option>
                      <option value="ongoing">Ongoing</option>
                      <option value="break">On Break</option>
                      <option value="stopped">Stopped (All)</option>
                      <option value="stopped_revoked">Stopped: Revoked</option>
                      <option value="stopped_active">Stopped: Active</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  </div>

                  {/* Gender Filter */}
                  <div className="relative min-w-[130px]">
                    <select
                      className="w-full p-2.5 pr-7 border-2 border-border rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 appearance-none cursor-pointer text-xs"
                      value={studentGenderFilter}
                      onChange={(e) => setStudentGenderFilter(e.target.value)}
                    >
                      <option value="all">All Genders</option>
                      <option value="male">Male</option>
                      <option value="female">Female</option>
                      <option value="unspecified">Not Specified</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  </div>

                  {/* Teacher Assignment Filter (Searchable) */}
                  <TeacherFilterDropdown
                    value={studentTeacherFilter}
                    onChange={setStudentTeacherFilter}
                    teachers={teachers}
                    unassignedCount={unassignedStudentsCount}
                  />

                  {/* Syllabus Filter */}
                  <div className="relative min-w-[160px]">
                    <select
                      className="w-full p-2.5 pr-7 border-2 border-border rounded-xl bg-white font-bold text-foreground focus:ring-2 focus:ring-primary/20 outline-none h-11 appearance-none cursor-pointer text-xs"
                      value={studentSyllabusFilter}
                      onChange={(e) => setStudentSyllabusFilter(e.target.value)}
                    >
                      <option value="all">All Syllabus</option>
                      <option value="English Medium Syllabus">English Medium</option>
                      <option value="Traditional Syllabus (Arabic Malayalam)">Traditional (Arabic Malayalam)</option>
                      <option value="unassigned">Unassigned Syllabus</option>
                    </select>
                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                  </div>

                  {/* Reset Filters */}
                  {(studentStatusFilter !== 'all' || studentYearFilter !== 'all' || studentTermFilter !== 'all' || studentGenderFilter !== 'all' || studentTeacherFilter !== 'all' || studentSyllabusFilter !== 'all' || searchQuery) && (
                    <button
                      type="button"
                      onClick={() => {
                        setStudentStatusFilter('all')
                        setStudentYearFilter('all')
                        setStudentTermFilter('all')
                        setStudentGenderFilter('all')
                        setStudentTeacherFilter('all')
                        setStudentSyllabusFilter('all')
                        setSearchQuery('')
                      }}
                      className="text-xs font-bold text-muted-foreground hover:text-foreground px-3 py-2 rounded-xl border border-border bg-muted/40 hover:bg-muted transition-colors cursor-pointer h-11 flex items-center"
                    >
                      Reset
                    </button>
                  )}

                  {/* Download Filtered Students PDF */}
                  <button
                    type="button"
                    onClick={() => {
                      const parts: string[] = []
                      if (studentYearFilter !== 'all') parts.push(`Year: ${studentYearFilter}`)
                      if (studentTermFilter !== 'all') parts.push(`Term: ${studentTermFilter}`)
                      if (studentStatusFilter !== 'all') parts.push(`Status: ${studentStatusFilter}`)
                      if (studentGenderFilter !== 'all') parts.push(`Gender: ${studentGenderFilter}`)
                      if (studentTeacherFilter !== 'all') {
                        const tName = studentTeacherFilter === 'unassigned'
                          ? 'Unassigned'
                          : (teachers.find(t => t.id === studentTeacherFilter)?.name || studentTeacherFilter)
                        parts.push(`Teacher: ${tName}`)
                      }
                      if (studentSyllabusFilter !== 'all') parts.push(`Syllabus: ${studentSyllabusFilter}`)
                      if (searchQuery.trim()) parts.push(`Search: "${searchQuery.trim()}"`)

                      generateStudentRosterPDF({
                        filterSummary: parts.join('  |  '),
                        studentsData: filteredStudents.map(s => {
                          const assignedTeacher = teachers.find(t => t.id === s.teacher_id)
                          return {
                            registration_number: s.registration_number || 'N/A',
                            name: s.name || s.email,
                            gender: s.gender || '',
                            enrolment_status: s.enrolment_status || 'ongoing',
                            year: normalizeYear(s.year, s.class_name),
                            term: normalizeTerm(s.term) !== 'Unassigned' ? normalizeTerm(s.term) : (s.term || 'Unassigned'),
                            syllabus: s.syllabus || 'Unassigned',
                            assigned_teacher: assignedTeacher?.name || 'Unassigned',
                          }
                        }),
                      })
                      toast.success(`Downloaded PDF for ${filteredStudents.length} student${filteredStudents.length === 1 ? '' : 's'}.`)
                    }}
                    disabled={filteredStudents.length === 0}
                    className="h-11 px-4 py-2 rounded-xl bg-[#1A6B4A] hover:bg-[#14553b] text-white text-xs font-extrabold flex items-center gap-2 shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Download className="h-4 w-4 shrink-0" />
                    <span>Download PDF ({filteredStudents.length})</span>
                  </button>
                </div>
              </div>

              {/* Unassigned Students Alert Banner */}
              {unassignedStudentsCount > 0 && studentTeacherFilter !== 'unassigned' && (
                <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-4 bg-gradient-to-r from-amber-50 via-orange-50 to-amber-50 border-2 border-amber-300 rounded-2xl text-amber-950 shadow-sm animate-in fade-in">
                  <div className="flex items-center gap-3">
                    <div className="w-10 h-10 rounded-xl bg-amber-200 text-amber-900 flex items-center justify-center shrink-0 shadow-2xs">
                      <AlertCircle className="w-5 h-5 text-amber-800" />
                    </div>
                    <div>
                      <p className="text-sm font-black text-amber-950 flex items-center gap-2">
                        <span>{unassignedStudentsCount} {unassignedStudentsCount === 1 ? 'Student' : 'Students'} Awaiting Teacher Assignment</span>
                        <span className="px-2 py-0.5 text-[10px] font-black uppercase rounded bg-amber-200 text-amber-900 border border-amber-300">
                          Action Required
                        </span>
                      </p>
                      <p className="text-xs text-amber-800 font-medium mt-0.5">
                        These students came through the admission portal and require a teacher to be assigned manually.
                      </p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => setStudentTeacherFilter('unassigned')}
                    className="px-4 py-2 bg-amber-600 hover:bg-amber-700 active:scale-95 text-white rounded-xl text-xs font-black transition-all shrink-0 shadow-xs cursor-pointer flex items-center gap-1.5"
                  >
                    <UserPlus className="w-4 h-4" />
                    View Unassigned ({unassignedStudentsCount})
                  </button>
                </div>
              )}

              <AnimatedCard delay={0.1} className="p-0 overflow-hidden border-2 border-border">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse min-w-[1050px]">
                    <thead>
                      <tr className="bg-muted border-b-2 border-border">
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[100px]">Reg No</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[200px]">Student Name</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[130px]">Status</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[180px]">Academic Year & Term</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[320px]">Assigned Teacher</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[130px]">Joined Date</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest text-right whitespace-nowrap min-w-[130px]">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-border">
                      {filteredStudents.length > 0 ? filteredStudents.map((s) => (
                        <tr key={s.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-4 font-black text-primary whitespace-nowrap">{s.registration_number}</td>
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <Avatar photoUrl={s.profile_photo} name={s.name} size="sm" />
                              <div>
                                <div className="flex items-center gap-2">
                                  <p className="font-bold text-foreground text-sm leading-tight">{s.name}</p>
                                  {s.gender === 'female' && (
                                    <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-rose-50 text-rose-700 border border-rose-200">
                                      Female
                                    </span>
                                  )}
                                  {s.gender === 'male' && (
                                    <span className="px-1.5 py-0.2 text-[9px] font-black uppercase rounded bg-blue-50 text-blue-700 border border-blue-200">
                                      Male
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex items-center gap-2">
                              <StatusBadge 
                                status={s.enrolment_status} 
                                loginRevoked={s.login_revoked}
                                stoppedBy={s.stopped_by}
                              />
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation()
                                  setSelectedProfile(s)
                                  setIsProfileModalOpen(true)
                                }}
                                className="p-1 rounded-lg hover:bg-emerald-50 text-muted-foreground hover:text-emerald-700 transition-colors cursor-pointer"
                                title="Edit enrolment status"
                              >
                                <Pencil className="h-3.5 w-3.5" />
                              </button>
                            </div>
                          </td>
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex flex-col gap-1 items-start">
                              <span className="inline-flex items-center bg-primary/10 text-primary border border-primary/20 px-2.5 py-0.5 rounded-lg text-xs font-black uppercase tracking-wide whitespace-nowrap">
                                {normalizeYear(s.year, s.class_name)}
                              </span>
                              <span className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider whitespace-nowrap border ${
                                normalizeTerm(s.term) === 'Term 01' ? 'bg-emerald-50 text-emerald-800 border-emerald-200' :
                                normalizeTerm(s.term) === 'Term 02' ? 'bg-amber-50 text-amber-800 border-amber-200' :
                                'bg-slate-50 text-slate-600 border-slate-200'
                              }`}>
                                {normalizeTerm(s.term)}
                              </span>
                            </div>
                          </td>
                          <td className="p-4 text-sm font-medium text-foreground whitespace-nowrap">
                            {editingStudentId === s.id ? (
                              <div className="space-y-1.5 max-w-[340px]">
                                <div className="flex items-center gap-2">
                                  <div className="relative flex-1 min-w-[180px]">
                                    <select
                                      className="w-full bg-white border-2 border-primary/50 focus:border-primary rounded-xl outline-none text-xs sm:text-sm font-semibold py-1.5 pl-3 pr-8 h-10 shadow-sm appearance-none cursor-pointer"
                                      value={selectedTeacherId}
                                      onChange={(e) => setSelectedTeacherId(e.target.value)}
                                    >
                                      <option value="" className="text-muted-foreground italic">Unassigned</option>
                                      {teachers.map(t => (
                                        <option key={t.id} value={t.id}>{t.name}</option>
                                      ))}
                                    </select>
                                    <ChevronDown className="absolute right-2.5 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground pointer-events-none" />
                                  </div>
                                  <button
                                    type="button"
                                    onClick={() => handleReassignTeacher(s.id, selectedTeacherId, teacherChangeReason)}
                                    disabled={reassigningStudentId === s.id}
                                    className="h-10 px-3 text-xs bg-primary hover:bg-primary/90 active:scale-95 text-white rounded-xl font-bold flex items-center justify-center gap-1 shadow-sm transition-all disabled:opacity-50 shrink-0 cursor-pointer"
                                  >
                                    {reassigningStudentId === s.id ? <Loader2 className="h-4 w-4 animate-spin" /> : "Save"}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingStudentId(null)
                                      setSelectedTeacherId('')
                                      setTeacherChangeReason('')
                                    }}
                                    className="h-10 px-2.5 text-xs border-2 border-border hover:bg-muted text-muted-foreground hover:text-foreground rounded-xl font-semibold transition-all shrink-0 cursor-pointer"
                                  >
                                    Cancel
                                  </button>
                                </div>
                                <Input
                                  type="text"
                                  value={teacherChangeReason}
                                  onChange={(e) => setTeacherChangeReason(e.target.value)}
                                  placeholder="Reason for change (optional)..."
                                  className="h-9 text-base sm:text-xs bg-white border border-border/80 font-medium"
                                />
                              </div>
                            ) : (
                              <div className="flex items-center gap-2.5">
                                {s.teacher_id && teachers.find(t => t.id === s.teacher_id) ? (
                                  <>
                                    <span className="font-bold text-foreground text-sm min-w-[130px] truncate">
                                      {teachers.find(t => t.id === s.teacher_id)?.name}
                                    </span>
                                    <button
                                      type="button"
                                      className="px-2.5 py-1 text-xs font-bold rounded-lg border-2 border-border hover:border-primary/40 hover:bg-primary/10 hover:text-primary transition-all flex items-center gap-1 text-muted-foreground shrink-0 shadow-2xs cursor-pointer"
                                      onClick={() => {
                                        setEditingStudentId(s.id)
                                        setSelectedTeacherId(s.teacher_id || '')
                                        setTeacherChangeReason('')
                                      }}
                                    >
                                      <Pencil className="h-3 w-3" />
                                      Change
                                    </button>
                                  </>
                                ) : (
                                  <>
                                    <span className="px-2.5 py-1 text-xs font-black rounded-lg bg-amber-100 text-amber-900 border border-amber-300 flex items-center gap-1 shrink-0 shadow-2xs animate-pulse">
                                      <AlertCircle className="h-3.5 w-3.5 text-amber-700" />
                                      Needs Teacher
                                    </span>
                                    <button
                                      type="button"
                                      className="px-2.5 py-1 text-xs font-black rounded-lg bg-primary text-white hover:bg-primary/90 active:scale-95 transition-all flex items-center gap-1 shadow-xs shrink-0 cursor-pointer"
                                      onClick={() => {
                                        setEditingStudentId(s.id)
                                        setSelectedTeacherId('')
                                        setTeacherChangeReason('')
                                      }}
                                    >
                                      <UserPlus className="h-3 w-3" />
                                      Assign Teacher
                                    </button>
                                  </>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="p-4 text-xs text-muted-foreground font-bold whitespace-nowrap">
                            {s.academy_joined_date || s.created_at ? format(new Date(s.academy_joined_date || s.created_at), "MMM d, yyyy") : "N/A"}
                          </td>
                          <td className="p-4 text-right whitespace-nowrap">
                            <BouncyButton 
                              size="sm" 
                              variant="ghost"
                              onClick={() => {
                                setSelectedProfile(s)
                                setIsProfileModalOpen(true)
                              }}
                            >
                              View Profile
                            </BouncyButton>
                          </td>
                        </tr>
                      )) : (
                        <tr><td colSpan={7} className="p-8 text-center text-muted-foreground font-bold">No students found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </AnimatedCard>
            </PageTransition>
          )}

          {activeTab === 'teachers' && (
            <PageTransition key="teachers" className="space-y-6">
              <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4 bg-white p-5 rounded-2xl shadow-sm border-2 border-border">
                <h3 className="text-2xl font-black text-foreground">All Teachers <span className="text-primary">({teachers.length})</span></h3>
                <div className="relative w-full md:w-80">
                  <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-5 w-5 text-muted-foreground" />
                  <Input 
                    placeholder="Search teachers..." 
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    className="pl-10 border-2 bg-muted/30 font-medium h-12"
                  />
                </div>
              </div>

              <AnimatedCard delay={0.1} className="p-0 overflow-hidden border-2 border-border">
                <div className="overflow-x-auto w-full">
                  <table className={`w-full text-left border-collapse ${isSuperAdmin ? 'min-w-[950px]' : 'min-w-[750px]'}`}>
                    <thead>
                      <tr className="bg-muted border-b-2 border-border">
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[220px]">Teacher Name</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[130px]">Students Count</th>
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[130px]">Joined Date</th>
                        {isSuperAdmin && (
                          <>
                            <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[180px]">Rating</th>
                            <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest whitespace-nowrap min-w-[240px]">Remarks</th>
                          </>
                        )}
                        <th className="p-4 text-xs font-black text-foreground uppercase tracking-widest text-right whitespace-nowrap min-w-[110px]">Actions</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y-2 divide-border">
                      {filteredTeachers.length > 0 ? filteredTeachers.map((t) => {
                        const studentCount = students.filter(s => s.teacher_id === t.id).length;
                        return (
                        <tr key={t.id} className="hover:bg-muted/30 transition-colors">
                          <td className="p-4 whitespace-nowrap">
                            <div className="flex items-center gap-3">
                              <Avatar photoUrl={t.profile_photo} name={t.name} size="sm" />
                              <div>
                                <p className="font-bold text-foreground text-sm sm:text-base leading-tight">{t.name}</p>
                                <p className="text-xs font-medium text-muted-foreground">{t.email}</p>
                              </div>
                            </div>
                          </td>
                          <td className="p-4 text-foreground font-black text-lg whitespace-nowrap">{studentCount}</td>
                          <td className="p-4 text-xs text-muted-foreground font-bold whitespace-nowrap">
                            {format(new Date(t.created_at), "MMM d, yyyy")}
                          </td>
                          {isSuperAdmin && (
                            <>
                              <td className="p-4 whitespace-nowrap">
                                <div className="flex items-center gap-2">
                                  <div 
                                    className="flex items-center gap-0.5"
                                    onMouseLeave={() => setHoveredRatings(prev => ({ ...prev, [t.id]: 0 }))}
                                  >
                                    {[1, 2, 3, 4, 5].map((star) => {
                                      const activeVal = hoveredRatings[t.id] || Number(t.rating) || 0
                                      const isFilled = star <= activeVal
                                      return (
                                        <button
                                          key={star}
                                          type="button"
                                          disabled={isUpdatingTeacherRating === t.id}
                                          onClick={() => {
                                            const currentRating = Number(t.rating) || 0
                                            const newRating = currentRating === star ? null : star
                                            handleSaveTeacherEvaluation(t.id, newRating, undefined, t.name)
                                          }}
                                          onMouseEnter={() => setHoveredRatings(prev => ({ ...prev, [t.id]: star }))}
                                          className="p-1 -m-0.5 rounded hover:bg-amber-100/60 transition-colors cursor-pointer group disabled:opacity-50"
                                          title={`Rate ${star} star${star > 1 ? 's' : ''} (Click again to clear)`}
                                        >
                                          <Star 
                                            className={`h-4 w-4 transition-all duration-150 ${
                                              isFilled 
                                                ? 'fill-amber-400 text-amber-500 scale-110' 
                                                : 'text-slate-300 hover:text-amber-300 fill-transparent'
                                            }`}
                                          />
                                        </button>
                                      )
                                    })}
                                  </div>
                                  {t.rating ? (
                                    <span className="text-[11px] font-black text-amber-900 bg-amber-50 border border-amber-200/80 px-1.5 py-0.5 rounded-md">
                                      {t.rating}/5
                                    </span>
                                  ) : (
                                    <span className="text-[10px] font-semibold text-muted-foreground/60 italic">
                                      Unrated
                                    </span>
                                  )}
                                  {isUpdatingTeacherRating === t.id && (
                                    <Loader2 className="h-3 w-3 animate-spin text-amber-600 ml-1" />
                                  )}
                                </div>
                              </td>
                              <td className="p-4">
                                {t.remarks && String(t.remarks).trim().length > 0 ? (
                                  <button
                                    type="button"
                                    onClick={() => openRemarksModal(t)}
                                    className="group text-left max-w-[260px] p-1.5 rounded-lg hover:bg-muted/70 transition-all flex items-start gap-1.5 border border-transparent hover:border-border cursor-pointer"
                                    title="Click to view or edit remark"
                                  >
                                    <p className="text-xs text-foreground font-medium line-clamp-2 leading-snug break-words">
                                      {t.remarks}
                                    </p>
                                    <Pencil className="h-3 w-3 text-muted-foreground/60 group-hover:text-primary shrink-0 mt-0.5" />
                                  </button>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => openRemarksModal(t)}
                                    className="inline-flex items-center gap-1.5 text-[11px] font-bold text-muted-foreground hover:text-foreground hover:border-primary/50 bg-white hover:bg-primary/5 px-2.5 py-1.5 rounded-lg border border-dashed border-border transition-all cursor-pointer"
                                    title="Add administrative remarks for this educator"
                                  >
                                    <MessageSquarePlus className="h-3.5 w-3.5 text-primary/70" />
                                    <span>Add Remark</span>
                                  </button>
                                )}
                              </td>
                            </>
                          )}
                          <td className="p-4 text-right whitespace-nowrap">
                            <BouncyButton 
                              size="sm" 
                              variant="ghost"
                              onClick={() => {
                                setSelectedProfile(t)
                                setIsProfileModalOpen(true)
                              }}
                            >
                              Profile
                            </BouncyButton>
                          </td>
                        </tr>
                      )}) : (
                        <tr><td colSpan={isSuperAdmin ? 6 : 4} className="p-8 text-center text-muted-foreground font-bold">No teachers found.</td></tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </AnimatedCard>
            </PageTransition>
          )}

          {activeTab === 'attendance' && (
            <PageTransition key="attendance">
              <AdminAttendanceManager
                students={students}
                teachers={teachers}
                classes={classes}
                attendance={attendanceRecords}
                allUsers={allUsers}
              />
            </PageTransition>
          )}

          {activeTab === 'manage' && (
            <PageTransition key="manage" className="space-y-4">
              
              {/* Credentials & Welcome Mail Pipeline Modal / Notification Banner */}
              {createdCredentials && (
                <AnimatedCard delay={0.1} className="p-3.5 sm:p-4 rounded-xl border-2 border-emerald-500/40 bg-emerald-50/40 shadow-xs space-y-2.5">
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-2">
                      <div className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
                        <CheckCircle2 className="h-4 w-4" />
                      </div>
                      <div>
                        <h4 className="text-xs sm:text-sm font-black text-emerald-950">
                          {createdCredentials.role === 'student' ? 'Student' : createdCredentials.role === 'teacher' ? 'Teacher' : 'Admin'} Profile Created & Credentials Generated
                        </h4>
                        <p className="text-[11px] font-semibold text-emerald-800">
                          {createdCredentials.name} · {createdCredentials.email}
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setCreatedCredentials(null)}
                      className="text-emerald-800 hover:text-emerald-950 text-xs font-bold p-1 rounded-md hover:bg-emerald-100/60 transition-colors cursor-pointer"
                    >
                      ✕ Close
                    </button>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-white p-2.5 rounded-lg border border-emerald-200 text-xs">
                    <div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Login Email</span>
                      <strong className="text-foreground font-mono">{createdCredentials.email}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Temporary Password</span>
                      <strong className="text-emerald-700 font-mono">{createdCredentials.temporaryPassword}</strong>
                    </div>
                    <div>
                      <span className="text-[10px] font-bold text-muted-foreground uppercase block">Portal URL</span>
                      <a href={createdCredentials.loginPath} target="_blank" rel="noreferrer" className="text-primary font-semibold underline truncate block">
                        {typeof window !== 'undefined' ? `${window.location.origin}${createdCredentials.loginPath}` : createdCredentials.loginPath}
                      </a>
                    </div>
                  </div>

                  {/* Resend Automated Email Delivery Status */}
                  {createdCredentials.emailSent ? (
                    <div className="text-[11px] font-semibold text-emerald-900 bg-emerald-100/70 border border-emerald-300 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                      <span>Welcome email with login credentials has been automatically sent to <strong>{createdCredentials.email}</strong> via Resend.</span>
                    </div>
                  ) : createdCredentials.emailSkipped ? (
                    <div className="text-[11px] font-medium text-amber-900 bg-amber-50 border border-amber-200 px-2.5 py-1.5 rounded-lg flex items-center gap-1.5">
                      <AlertCircle className="h-3.5 w-3.5 text-amber-600 shrink-0" />
                      <span>Resend pipeline ready. Add <strong>RESEND_API_KEY</strong> to Vercel to automatically send welcome emails to inboxes.</span>
                    </div>
                  ) : null}

                  {createdCredentials.role === 'student' && (
                    <div className="text-[11px] font-medium text-emerald-900 bg-emerald-100/60 px-2.5 py-1.5 rounded-md flex items-center gap-2">
                      <span className="font-bold">Database Pipeline:</span>
                      {createdCredentials.teacherAssigned ? (
                        <span>Assigned to <strong>{createdCredentials.teacherName}</strong>. Classes can now be scheduled by the teacher.</span>
                      ) : (
                        <span>Student is tagged under <strong className="text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">Teacher Unassigned</strong>. Once you assign a teacher from the Students tab, classes can be scheduled.</span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    <button
                      type="button"
                      onClick={() => {
                        const portalUrl = typeof window !== 'undefined' ? `${window.location.origin}${createdCredentials.loginPath}` : `https://alihsan-lms.vercel.app${createdCredentials.loginPath}`
                        const message = `Welcome to Al-Ihsan Academy, ${createdCredentials.name}!\n\nHere are your LMS login credentials:\n• Platform URL: ${portalUrl}\n• Email: ${createdCredentials.email}\n• Temporary Password: ${createdCredentials.temporaryPassword}\n\nPlease log in and update your profile settings.`
                        navigator.clipboard.writeText(message)
                        toast.success("Credentials message copied to clipboard!")
                      }}
                      className="px-3 py-1.5 bg-emerald-700 hover:bg-emerald-800 text-white font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Copy className="h-3.5 w-3.5" />
                      Copy Welcome & Credentials Message
                    </button>

                    <a
                      href={`mailto:${createdCredentials.email}?subject=${encodeURIComponent('Welcome to Al-Ihsan Academy - Your LMS Login Details')}&body=${encodeURIComponent(
                        `Dear ${createdCredentials.name},\n\nWelcome to Al-Ihsan Academy!\n\nYour academy LMS portal account has been created. You can log in using the details below:\n\nPlatform Login URL: ${typeof window !== 'undefined' ? `${window.location.origin}${createdCredentials.loginPath}` : `https://alihsan-lms.vercel.app${createdCredentials.loginPath}`}\nRegistered Email: ${createdCredentials.email}\nTemporary Password: ${createdCredentials.temporaryPassword}\n\nUpon your first login, please update your profile settings and change your password.\n\nWarm regards,\nAl-Ihsan Academy Administration`
                      )}`}
                      className="px-3 py-1.5 bg-white border border-emerald-300 hover:bg-emerald-50 text-emerald-900 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-xs cursor-pointer"
                    >
                      <Mail className="h-3.5 w-3.5 text-emerald-700" />
                      Send Email to {createdCredentials.role === 'student' ? 'Student / Guardian' : 'Teacher'}
                    </a>
                  </div>
                </AnimatedCard>
              )}

              {/* Create New Profile Card - Compact */}
              <AnimatedCard delay={0.1} className="p-3.5 sm:p-4.5 rounded-xl border border-border shadow-xs">
                <div className="flex items-center justify-between mb-3 pb-2 border-b border-border/70">
                  <h3 className="text-sm sm:text-base font-black text-foreground flex items-center gap-2">
                    <span className="bg-primary/10 p-1.5 rounded-lg text-primary"><UserPlus className="h-4 w-4" /></span>
                    Create New Profile
                  </h3>
                  <div className="flex items-center gap-2">
                    <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Account Role</label>
                    <select 
                      id="create-user-role"
                      className="px-2.5 py-1 border border-border rounded-lg bg-white font-bold text-xs text-foreground focus:border-primary outline-none cursor-pointer h-7"
                      value={newUser.role}
                      onChange={e => setNewUser({...newUser, role: e.target.value})}
                    >
                      <option value="student">Student</option>
                      <option value="teacher">Teacher</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>

                <form onSubmit={handleCreateUser} className="space-y-3">
                  {/* STUDENT CREATION FORM (Screenshot 2 specification) */}
                  {newUser.role === 'student' && (
                    <div className="space-y-3">
                      {/* Section 1: Personal Information */}
                      <div className="bg-muted/20 p-2.5 sm:p-3 rounded-xl border border-border/70 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-primary">
                          <span className="w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[9px]">1</span>
                          <span>Personal Information</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Registered Email <span className="text-destructive">*</span></label>
                            <Input 
                              type="email"
                              placeholder="e.g. student@gmail.com" 
                              value={newUser.email}
                              onChange={e => setNewUser({...newUser, email: e.target.value})}
                              required
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Temporary Password <span className="text-destructive">*</span></label>
                            <Input 
                              type="password"
                              placeholder="Min 6 characters" 
                              value={newUser.password}
                              onChange={e => setNewUser({...newUser, password: e.target.value})}
                              required
                              minLength={6}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Registration Number <span className="text-destructive">*</span></label>
                            <Input 
                              placeholder="e.g. 221133" 
                              value={newUser.registrationNumber || ''}
                              onChange={e => setNewUser({...newUser, registrationNumber: e.target.value})}
                              required
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Class / Year</label>
                            <select
                              value={newUser.year || ''}
                              onChange={e => setNewUser({...newUser, year: e.target.value})}
                              className="w-full rounded-md border border-border bg-white px-2 py-1 text-xs font-medium h-7.5 cursor-pointer text-foreground focus:border-primary outline-none"
                            >
                              <option value="">Select Year</option>
                              {Array.from({ length: 10 }, (_, i) => `Year ${i + 1}`).map(yr => (
                                <option key={yr} value={yr}>{yr}</option>
                              ))}
                            </select>
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Term</label>
                            <select
                              value={newUser.term || ''}
                              onChange={e => setNewUser({...newUser, term: e.target.value})}
                              className="w-full rounded-md border border-border bg-white px-2 py-1 text-xs font-medium h-7.5 cursor-pointer text-foreground focus:border-primary outline-none"
                            >
                              <option value="">Select Term</option>
                              <option value="Term 01">Term 01</option>
                              <option value="Term 02">Term 02</option>
                            </select>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Full Name <span className="text-destructive">*</span></label>
                            <Input 
                              placeholder="Student Full Name" 
                              value={newUser.name}
                              onChange={e => setNewUser({...newUser, name: e.target.value})}
                              required
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Date of Birth</label>
                            <Input 
                              type="date"
                              value={newUser.dob || ''}
                              onChange={e => setNewUser({...newUser, dob: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Guardian Name</label>
                            <Input 
                              placeholder="Father/Guardian name" 
                              value={newUser.guardianName || ''}
                              onChange={e => setNewUser({...newUser, guardianName: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Guardian Mobile Number</label>
                            <Input 
                              placeholder="e.g. +44 1234 567890" 
                              value={newUser.guardianMobile || ''}
                              onChange={e => setNewUser({...newUser, guardianMobile: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>
                        </div>

                        <div className="space-y-1">
                          <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Home Address</label>
                          <Textarea 
                            rows={2}
                            placeholder="Enter your full residential address" 
                            value={newUser.address || ''}
                            onChange={e => setNewUser({...newUser, address: e.target.value})}
                            className="bg-white text-xs font-medium resize-none min-h-[44px]"
                          />
                        </div>
                      </div>

                      {/* Section 2: Academy Details & Teacher Assignment */}
                      <div className="bg-muted/20 p-2.5 sm:p-3 rounded-xl border border-border/70 space-y-2.5">
                        <div className="flex items-center justify-between">
                          <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-primary">
                            <span className="w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[9px]">2</span>
                            <span>Academy Details & Teacher Assignment</span>
                          </div>
                          <span className="text-[10px] text-muted-foreground font-semibold">
                            {newUser.teacherId ? '✓ Teacher Selected' : '● Unassigned'}
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                          {/* Prominent Teacher Assignment Dropdown */}
                          <div className="space-y-1 sm:col-span-1 bg-white p-2 rounded-lg border-2 border-primary/30 shadow-2xs">
                            <label className="text-[10px] font-black text-foreground uppercase tracking-wider flex items-center gap-1">
                              <UserCheck className="h-3 w-3 text-primary" />
                              <span>Assign Teacher</span>
                              <span className="text-[9px] font-normal text-muted-foreground">(Optional)</span>
                            </label>
                            <div className="relative">
                              <select 
                                className="w-full pl-2 pr-7 py-1 border border-border focus:border-primary rounded-md bg-white outline-none font-semibold h-8 text-xs cursor-pointer text-foreground appearance-none"
                                value={newUser.teacherId}
                                onChange={e => setNewUser({...newUser, teacherId: e.target.value})}
                              >
                                <option value="">— Leave Unassigned (Teacher Unassigned Tag) —</option>
                                {teachers.map(t => (
                                  <option key={t.id} value={t.id}>
                                    {t.name} {t.email ? `(${t.email})` : ''}
                                  </option>
                                ))}
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                            </div>
                            <div className="mt-1">
                              {newUser.teacherId ? (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded leading-none">
                                  ✓ Assigned to {teachers.find(t => t.id === newUser.teacherId)?.name}
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 text-[9px] font-bold text-amber-800 bg-amber-50 border border-amber-200 px-1.5 py-0.5 rounded leading-none">
                                  ● Tagged as &quot;Teacher Unassigned&quot;
                                </span>
                              )}
                            </div>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Academy Joined Date</label>
                            <Input 
                              type="date"
                              value={newUser.academyJoinedDate || ''}
                              onChange={e => setNewUser({...newUser, academyJoinedDate: e.target.value})}
                              className="bg-white h-8 text-xs font-medium"
                            />
                            <span className="text-[9px] text-muted-foreground block">
                              Defaults to today if left empty.
                            </span>
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Enrolment Status</label>
                            <div className="relative">
                              <select 
                                className="w-full pl-2 pr-7 py-1 border border-border rounded-lg bg-white focus:border-primary outline-none font-medium h-8 text-xs cursor-pointer appearance-none"
                                value={newUser.enrolmentStatus || 'ongoing'}
                                onChange={e => setNewUser({...newUser, enrolmentStatus: e.target.value})}
                              >
                                <option value="ongoing">Ongoing (Active classes)</option>
                                <option value="break">On Break (Temporary leave)</option>
                                <option value="stopped">Stopped (Discontinued)</option>
                              </select>
                              <ChevronDown className="absolute right-2 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground pointer-events-none" />
                            </div>
                            <span className="text-[9px] text-muted-foreground block">
                              Initial student enrolment status.
                            </span>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* TEACHER CREATION FORM (Screenshot 3 specification) */}
                  {newUser.role === 'teacher' && (
                    <div className="space-y-3">
                      {/* Section 1: Professional Information */}
                      <div className="bg-muted/20 p-2.5 sm:p-3 rounded-xl border border-border/70 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-primary">
                          <span className="w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[9px]">1</span>
                          <span>Professional Information</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Registered Email <span className="text-destructive">*</span></label>
                            <Input 
                              type="email"
                              placeholder="e.g. teacher@gmail.com" 
                              value={newUser.email}
                              onChange={e => setNewUser({...newUser, email: e.target.value})}
                              required
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Full Name <span className="text-destructive">*</span></label>
                            <Input 
                              placeholder="Teacher Full Name" 
                              value={newUser.name}
                              onChange={e => setNewUser({...newUser, name: e.target.value})}
                              required
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Temporary Password <span className="text-destructive">*</span></label>
                            <Input 
                              type="password"
                              placeholder="Min 6 characters" 
                              value={newUser.password}
                              onChange={e => setNewUser({...newUser, password: e.target.value})}
                              required
                              minLength={6}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Date of Joining Academy</label>
                            <Input 
                              type="date"
                              value={newUser.dateOfJoining || ''}
                              onChange={e => setNewUser({...newUser, dateOfJoining: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Mobile Number</label>
                            <Input 
                              placeholder="e.g. +44 1234 567890" 
                              value={newUser.mobileNumber || ''}
                              onChange={e => setNewUser({...newUser, mobileNumber: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Educational Qualifications</label>
                            <Input 
                              placeholder="e.g. Alimiyyah, BA Islamic Studies" 
                              value={newUser.educationalQualifications || ''}
                              onChange={e => setNewUser({...newUser, educationalQualifications: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>
                        </div>
                      </div>

                      {/* Section 2: Location Details */}
                      <div className="bg-muted/20 p-2.5 sm:p-3 rounded-xl border border-border/70 space-y-2.5">
                        <div className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-wider text-primary">
                          <span className="w-4 h-4 rounded-full bg-primary/10 text-primary flex items-center justify-center text-[9px]">2</span>
                          <span>Location Details</span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Current Country</label>
                            <Input 
                              placeholder="e.g. United Kingdom" 
                              value={newUser.currentCountry || ''}
                              onChange={e => setNewUser({...newUser, currentCountry: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>

                          <div className="space-y-1">
                            <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Current State / Region</label>
                            <Input 
                              placeholder="e.g. Greater London, Midlands" 
                              value={newUser.currentState || ''}
                              onChange={e => setNewUser({...newUser, currentState: e.target.value})}
                              className="bg-white h-7.5 text-xs font-medium"
                            />
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {/* ADMIN CREATION FORM */}
                  {newUser.role === 'admin' && (
                    <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 bg-muted/20 p-2.5 sm:p-3 rounded-xl border border-border/70">
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Full Name <span className="text-destructive">*</span></label>
                        <Input 
                          placeholder="Admin Full Name" 
                          value={newUser.name}
                          onChange={e => setNewUser({...newUser, name: e.target.value})}
                          required
                          className="bg-white h-7.5 text-xs font-medium"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Email Address <span className="text-destructive">*</span></label>
                        <Input 
                          type="email"
                          placeholder="admin@alihsan.com" 
                          value={newUser.email}
                          onChange={e => setNewUser({...newUser, email: e.target.value})}
                          required
                          className="bg-white h-7.5 text-xs font-medium"
                        />
                      </div>
                      <div className="space-y-1">
                        <label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">Temporary Password <span className="text-destructive">*</span></label>
                        <Input 
                          type="password"
                          placeholder="Min 6 characters" 
                          value={newUser.password}
                          onChange={e => setNewUser({...newUser, password: e.target.value})}
                          required
                          minLength={6}
                          className="bg-white h-7.5 text-xs font-medium"
                        />
                      </div>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-0.5">
                    <BouncyButton 
                      type="submit" 
                      disabled={isSubmitting} 
                      className="h-8 px-4 text-xs font-bold bg-primary hover:bg-primary/90 text-white rounded-lg shadow-xs flex items-center gap-1.5 cursor-pointer"
                    >
                      {isSubmitting ? <Loader2 className="animate-spin h-3.5 w-3.5" /> : <UserPlus className="h-3.5 w-3.5" />}
                      {isSubmitting ? "Creating Profile..." : "Create Profile & Generate Credentials"}
                    </BouncyButton>
                  </div>
                </form>
              </AnimatedCard>

              {/* Super Admin Password Management - Minimal Space & Collapsible */}
              {adminEmail && (
                <div className="bg-white rounded-xl border border-border shadow-xs overflow-hidden">
                  <div className="p-3 sm:p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-muted/10">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-emerald-50 text-emerald-800 flex items-center justify-center shrink-0 border border-emerald-200">
                        <Key className="h-4 w-4 text-emerald-700" />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <h4 className="text-xs sm:text-sm font-black text-foreground">Account Security & Password</h4>
                          <span className="text-[10px] font-bold text-emerald-800 bg-emerald-50 border border-emerald-200 px-1.5 py-0.2 rounded">
                            Super Admin
                          </span>
                        </div>
                        <p className="text-[11px] text-muted-foreground font-medium truncate">
                          Update master password or send verification link ({adminEmail})
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setIsPasswordSectionOpen(!isPasswordSectionOpen)}
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-border bg-white hover:bg-muted font-bold text-xs text-foreground transition-colors shadow-xs cursor-pointer shrink-0 self-start sm:self-auto min-h-[36px]"
                    >
                      <Key className="h-3.5 w-3.5 text-primary" />
                      <span>{isPasswordSectionOpen ? 'Hide Password Settings' : 'Change Password'}</span>
                      <ChevronDown className={`h-3.5 w-3.5 transition-transform duration-200 ${isPasswordSectionOpen ? 'rotate-180' : ''}`} />
                    </button>
                  </div>

                  {isPasswordSectionOpen && (
                    <div className="border-t border-border p-3.5 sm:p-5 bg-white">
                      <SecurityPasswordCard userEmail={adminEmail} role="superadmin" className="border-0 shadow-none p-0" />
                    </div>
                  )}
                </div>
              )}

              {/* Danger Zone: Remove Access - Compact */}
              <AnimatedCard delay={0.2} className="p-3.5 sm:p-4.5 rounded-xl border border-destructive/30 bg-destructive/5 shadow-xs">
                <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3 mb-2.5 pb-2 border-b border-destructive/20">
                  <div>
                    <h3 className="text-xs sm:text-sm font-black text-destructive flex items-center gap-1.5 m-0">
                      <UserMinus className="h-4 w-4" /> Danger Zone: Remove Access
                    </h3>
                    <p className="text-[11px] text-muted-foreground font-medium mt-0.5">
                      Showing {allUsers.length} total users in academy. Revoking access removes their profile permanently.
                    </p>
                  </div>
                  <div className="flex w-full sm:w-auto items-center gap-2">
                    <div className="relative w-full sm:w-60">
                      <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                      <Input 
                        placeholder="Search users..." 
                        value={removeAccessSearchQuery}
                        onChange={(e) => setRemoveAccessSearchQuery(e.target.value)}
                        className="pl-8 pr-3 h-7.5 text-xs bg-white font-medium border-destructive/30 focus-visible:ring-destructive"
                      />
                    </div>
                    <select
                      className="px-2 py-1 border border-border rounded-lg bg-white font-bold text-xs text-foreground outline-none h-7.5 cursor-pointer"
                      value={removeAccessRoleFilter}
                      onChange={(e) => setRemoveAccessRoleFilter(e.target.value)}
                    >
                      <option value="all">All Roles</option>
                      <option value="teacher">Teacher</option>
                      <option value="student">Student</option>
                      <option value="admin">Admin</option>
                    </select>
                  </div>
                </div>
                
                {(() => {
                  const filteredRemoveUsers = allUsers
                    .filter(u => removeAccessRoleFilter === 'all' ? true : u.role === removeAccessRoleFilter)
                    .filter(u => safeLower(u.name).includes(safeLower(removeAccessSearchQuery)) || safeLower(u.email).includes(safeLower(removeAccessSearchQuery)))
                  
                  return (
                    <div className="overflow-x-auto border border-border rounded-xl bg-white">
                      <table className="w-full text-left border-collapse min-w-[600px]">
                        <thead>
                          <tr className="bg-muted/40 border-b border-border">
                            <th className="px-3 py-2 text-[10px] font-black text-foreground uppercase tracking-widest">User</th>
                            <th className="px-3 py-2 text-[10px] font-black text-foreground uppercase tracking-widest">Role</th>
                            <th className="px-3 py-2 text-[10px] font-black text-foreground uppercase tracking-widest text-right">Action</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-border">
                          {filteredRemoveUsers.length > 0 ? filteredRemoveUsers.map((u) => (
                            <tr key={u.id} className="hover:bg-destructive/5 transition-colors">
                              <td className="px-3 py-2">
                                <p className="font-bold text-foreground text-xs">{u.name}</p>
                                <p className="text-[11px] font-medium text-muted-foreground">{u.email}</p>
                              </td>
                              <td className="px-3 py-2">
                                <span className="bg-muted text-foreground border border-border px-2 py-0.5 rounded-md text-[10px] font-bold uppercase tracking-wider">
                                  {u.role}
                                </span>
                              </td>
                              <td className="px-3 py-2 text-right">
                                {showConfirm === u.id ? (
                                  <div className="flex items-center justify-end gap-2">
                                    <span className="text-sm text-destructive font-black">Sure?</span>
                                    <BouncyButton
                                      size="sm"
                                      variant="destructive"
                                      onClick={() => confirmRemove(u.id)}
                                    >
                                      Yes, Remove
                                    </BouncyButton>
                                    <BouncyButton
                                      size="sm"
                                      variant="outline"
                                      onClick={() => setShowConfirm(null)}
                                    >
                                      Cancel
                                    </BouncyButton>
                                  </div>
                                ) : removingUserId === u.id ? (
                                  <div className="flex items-center justify-end gap-2 text-muted-foreground">
                                    <Loader2 className="animate-spin h-4 w-4" />
                                    <span className="text-xs font-bold">Removing...</span>
                                  </div>
                                ) : (
                                  <BouncyButton
                                    size="sm"
                                    variant="destructive"
                                    onClick={() => setShowConfirm(u.id)}
                                  >
                                    <Trash className="h-4 w-4 mr-2" /> Remove
                                  </BouncyButton>
                                )}
                              </td>
                            </tr>
                          )) : (
                            <tr>
                              <td colSpan={3} className="p-8 text-center text-muted-foreground font-bold">
                                No users found matching your search.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  )
                })()}
              </AnimatedCard>

            </PageTransition>
          )}

          {activeTab === 'syllabus' && (
            <PageTransition key="syllabus" className="flex-1 min-h-0 flex flex-col">
              <div className="flex-1 min-h-0 overflow-hidden rounded-xl border border-border/60">
                <SyllabusBank mode="admin" />
              </div>
            </PageTransition>
          )}
        </AnimatePresence>
      </main>
      </div>

      {/* Profile Modal */}
      <AnimatePresence>
        {isProfileModalOpen && selectedProfile && (
          <div className="fixed inset-0 z-[100] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
            <motion.div 
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.96, y: 8 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-2xl shadow-xl w-full max-w-lg max-h-[85vh] overflow-hidden flex flex-col border border-border"
            >
            <div className="p-4 sm:p-5 border-b border-border flex justify-between items-center bg-muted/30">
              <h3 className="text-base sm:text-lg font-bold text-foreground">
                {selectedProfile.role === 'student'
                  ? (isEditingStudent ? 'Edit Student Profile' : 'Student Profile')
                  : (isEditingTeacher ? 'Edit Teacher Profile' : 'Teacher Profile')}
              </h3>
              <div className="flex items-center gap-2">
                {selectedProfile.role === 'student' && !isEditingStudent && (
                  <button 
                    type="button"
                    onClick={startEditStudent}
                    className="flex items-center gap-1.5 font-bold text-xs h-8 px-3 rounded-lg border border-border bg-white hover:bg-muted text-foreground transition-colors cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-primary" />
                    <span>Edit</span>
                  </button>
                )}
                {selectedProfile.role === 'student' && isEditingStudent && (
                  <button 
                    type="button"
                    onClick={() => setIsEditingStudent(false)}
                    className="font-bold text-xs h-8 px-3 rounded-lg text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                {selectedProfile.role === 'teacher' && !isEditingTeacher && (
                  <button 
                    type="button"
                    onClick={startEditTeacher}
                    className="flex items-center gap-1.5 font-bold text-xs h-8 px-3 rounded-lg border border-border bg-white hover:bg-muted text-foreground transition-colors cursor-pointer"
                  >
                    <Pencil className="h-3.5 w-3.5 text-primary" />
                    <span>Edit</span>
                  </button>
                )}
                {selectedProfile.role === 'teacher' && isEditingTeacher && (
                  <button 
                    type="button"
                    onClick={() => setIsEditingTeacher(false)}
                    className="font-bold text-xs h-8 px-3 rounded-lg text-muted-foreground hover:bg-muted transition-colors cursor-pointer"
                  >
                    Cancel
                  </button>
                )}
                <button 
                  type="button"
                  onClick={() => { setIsProfileModalOpen(false); setIsEditingTeacher(false); setIsEditingStudent(false); }}
                  className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>
            </div>
            
            <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4">
              {/* Header Profile Identity */}
              <div className="flex items-center gap-3.5 p-3 bg-muted/20 rounded-xl border border-border/60">
                <Avatar photoUrl={selectedProfile.profile_photo} name={selectedProfile.name} size="md" className="border-2 border-primary/20 shadow-xs shrink-0" />
                <div className="min-w-0 flex-1">
                  <h4 className="text-base font-bold text-foreground truncate">{selectedProfile.name}</h4>
                  <p className="text-xs text-muted-foreground truncate">{selectedProfile.email}</p>
                  {selectedProfile.role === 'student' && (
                    <span className="inline-block mt-1 text-[10px] font-semibold text-primary font-mono bg-primary/10 px-2 py-0.5 rounded-md">
                      Reg: {selectedProfile.registration_number}
                    </span>
                  )}
                </div>
              </div>

              <div className="space-y-4">
                {selectedProfile.role === 'student' ? (
                  <>
                    {isEditingStudent ? (
                      <div className="space-y-3 p-3.5 bg-muted/20 rounded-xl border border-border">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div className="space-y-1 sm:col-span-2">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Full Name *
                            </Label>
                            <Input
                              value={editStudentForm.name}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, name: e.target.value }))}
                              placeholder="Enter student full name"
                              className="font-medium bg-white h-10 text-base sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Date of Birth
                            </Label>
                            <Input
                              type="date"
                              value={editStudentForm.dob}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, dob: e.target.value }))}
                              className="font-medium bg-white h-10 text-base sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Gender
                            </Label>
                            <select
                              value={editStudentForm.gender}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, gender: e.target.value }))}
                              className="w-full h-10 px-3 rounded-lg border border-border bg-white font-medium text-base sm:text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30"
                            >
                              <option value="">Not Specified</option>
                              <option value="male">Male</option>
                              <option value="female">Female</option>
                            </select>
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Guardian Name
                            </Label>
                            <Input
                              value={editStudentForm.guardian_name}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, guardian_name: e.target.value }))}
                              placeholder="Father / Guardian name"
                              className="font-medium bg-white h-10 text-base sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Guardian Mobile
                            </Label>
                            <Input
                              value={editStudentForm.guardian_mobile}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, guardian_mobile: e.target.value }))}
                              placeholder="e.g. +44 7123 456789"
                              className="font-medium bg-white h-10 text-base sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Academy Joined Date
                            </Label>
                            <Input
                              type="date"
                              value={editStudentForm.academy_joined_date}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, academy_joined_date: e.target.value }))}
                              className="font-medium bg-white h-10 text-base sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Address
                            </Label>
                            <Textarea
                              value={editStudentForm.address}
                              onChange={(e) => setEditStudentForm(prev => ({ ...prev, address: e.target.value }))}
                              placeholder="Enter full residential address"
                              rows={2}
                              className="font-medium bg-white resize-none text-base sm:text-sm"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsEditingStudent(false)}
                            disabled={isSavingStudent}
                            className="h-9 px-4 font-semibold text-xs rounded-lg border border-border bg-white hover:bg-muted text-foreground transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveStudentProfile}
                            disabled={isSavingStudent}
                            className="h-9 px-4 bg-primary hover:bg-primary/90 text-white font-bold text-xs flex items-center gap-1.5 rounded-lg shadow-xs transition-all cursor-pointer disabled:opacity-60"
                          >
                            {isSavingStudent ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" />
                                <span>Save Changes</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-muted/15 rounded-xl border border-border/50">
                        <ProfileItem label="Assigned Teacher" value={teachers.find(t => t.id === selectedProfile.teacher_id)?.name || 'Unassigned'} />
                        <ProfileItem label="Gender" value={selectedProfile.gender ? (selectedProfile.gender.charAt(0).toUpperCase() + selectedProfile.gender.slice(1).toLowerCase()) : 'Not Specified'} />
                        <ProfileItem label="Syllabus" value={selectedProfile.syllabus || 'Not Assigned'} />
                        <ProfileItem label="Class / Year" value={normalizeYear(selectedProfile.year, selectedProfile.class_name)} />
                        <ProfileItem label="Term" value={normalizeTerm(selectedProfile.term)} />
                        <ProfileItem label="Date of Birth" value={selectedProfile.dob ? format(parseISO(selectedProfile.dob), 'MMM d, yyyy') : 'N/A'} />
                        <ProfileItem label="Guardian Name" value={selectedProfile.guardian_name} />
                        <ProfileItem label="Guardian Mobile" value={selectedProfile.guardian_mobile} />
                        <ProfileItem label="Address" value={selectedProfile.address} />
                        <ProfileItem label="Academy Joined Date" value={selectedProfile.academy_joined_date ? format(parseISO(selectedProfile.academy_joined_date), 'MMM d, yyyy') : (selectedProfile.joined_date ? format(parseISO(selectedProfile.joined_date), 'MMM d, yyyy') : 'N/A')} />
                      </div>
                    )}

                    {/* Simplified Teacher Change History Log */}
                    {Array.isArray(selectedProfile.teacher_history) && selectedProfile.teacher_history.length > 0 && (
                      <div className="p-3 rounded-xl border border-border/70 bg-muted/20 space-y-2">
                        <p className="text-[11px] font-black uppercase tracking-wider text-muted-foreground">
                          Teacher Change History
                        </p>
                        <div className="space-y-1.5 max-h-36 overflow-y-auto pr-1">
                          {selectedProfile.teacher_history.map((entry: any, idx: number) => (
                            <div key={idx} className="text-xs bg-white px-2.5 py-2 rounded-lg border border-border/60 space-y-0.5">
                              <div className="flex flex-wrap items-center justify-between gap-1">
                                <span className="font-bold text-foreground">
                                  Previous: {entry.previous_teacher_name || 'Unassigned'} → {entry.new_teacher_name || 'Unassigned'}
                                </span>
                                <span className="text-[10px] font-semibold text-muted-foreground">
                                  {entry.changed_at ? format(new Date(entry.changed_at), 'MMM d, yyyy') : ''}
                                </span>
                              </div>
                              {entry.reason && (
                                <p className="text-[11px] text-muted-foreground font-medium">
                                  Reason: {entry.reason}
                                </p>
                              )}
                            </div>
                          ))}
                        </div>
                      </div>
                    )}
                    
                    {/* Academic Level & Status Management */}
                    <div className="pt-2 border-t border-border space-y-3">
                      <div className="flex items-center justify-between">
                        <div>
                          <h5 className="font-bold text-foreground text-sm">Academic Details & Status</h5>
                          <p className="text-[11px] text-muted-foreground">Manage student class/year, term, and enrolment status</p>
                        </div>
                        <StatusBadge 
                          status={selectedProfile.enrolment_status || 'ongoing'} 
                          loginRevoked={selectedProfile.login_revoked}
                          stoppedBy={selectedProfile.stopped_by}
                        />
                      </div>

                      {/* Year & Term Editable Inputs with Quick Progression */}
                      <div className="p-3 bg-muted/20 rounded-xl border border-border/70 space-y-2.5">
                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">Class / Year</Label>
                            <select
                              value={inlineYear}
                              onChange={(e) => setInlineYear(e.target.value)}
                              className="w-full rounded-md border border-input bg-white px-2.5 py-1 text-base sm:text-xs font-semibold min-h-[44px] sm:min-h-0 sm:h-9 cursor-pointer text-foreground"
                            >
                              <option value="">Select Year</option>
                              {Array.from({ length: 10 }, (_, i) => `Year ${i + 1}`).map(yr => (
                                <option key={yr} value={yr}>{yr}</option>
                              ))}
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">Term</Label>
                            <select
                              value={normalizeTerm(inlineTerm) === 'Term 01' ? 'Term 01' : normalizeTerm(inlineTerm) === 'Term 02' ? 'Term 02' : inlineTerm}
                              onChange={(e) => setInlineTerm(e.target.value)}
                              className="w-full rounded-md border border-input bg-white px-2.5 py-1 text-base sm:text-xs font-semibold min-h-[44px] sm:min-h-0 sm:h-9 cursor-pointer text-foreground"
                            >
                              <option value="">Select term</option>
                              <option value="Term 01">Term 01</option>
                              <option value="Term 02">Term 02</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">Syllabus</Label>
                            <select
                              value={inlineSyllabus || ''}
                              onChange={(e) => setInlineSyllabus(e.target.value)}
                              className="w-full rounded-md border border-input bg-white px-2.5 py-1 text-base sm:text-xs font-semibold min-h-[44px] sm:min-h-0 sm:h-9 cursor-pointer text-foreground"
                            >
                              <option value="">Select Syllabus</option>
                              <option value="English Medium Syllabus">English Medium</option>
                              <option value="Traditional Syllabus (Arabic Malayalam)">Traditional (Arabic Malayalam)</option>
                            </select>
                          </div>
                          <div className="space-y-1">
                            <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">Gender</Label>
                            <select
                              value={inlineGender ? inlineGender.toLowerCase() : ''}
                              onChange={(e) => setInlineGender(e.target.value)}
                              className="w-full rounded-md border border-input bg-white px-2.5 py-1 text-base sm:text-xs font-semibold min-h-[44px] sm:min-h-0 sm:h-9 cursor-pointer text-foreground"
                            >
                              <option value="">Select Gender</option>
                              <option value="male">Male</option>
                              <option value="female">Female</option>
                            </select>
                          </div>
                        </div>

                        {/* Quick Progression Helper Actions */}
                        <div className="pt-1.5 flex items-center gap-2 flex-wrap border-t border-border/60">
                          <span className="text-[10px] font-black text-muted-foreground uppercase tracking-wider">
                            Progression:
                          </span>
                          {normalizeTerm(inlineTerm) === 'Term 01' && (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineTerm('Term 02')
                                toast.info('Advanced to Term 02. Click "Save Status" to confirm.')
                              }}
                              className="px-2.5 py-1 rounded-md bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <span>Advance to Term 02</span>
                            </button>
                          )}
                          {normalizeTerm(inlineTerm) === 'Term 02' && (
                            <button
                              type="button"
                              onClick={() => {
                                const currentNum = parseInt(String(inlineYear).replace(/\D/g, ''), 10)
                                if (!isNaN(currentNum)) {
                                  setInlineYear(`Year ${currentNum + 1}`)
                                }
                                setInlineTerm('Term 01')
                                toast.info(`Promoted to ${!isNaN(currentNum) ? `Year ${currentNum + 1}` : 'Next Year'}, Term 01. Click "Save Status" to confirm.`)
                              }}
                              className="px-2.5 py-1 rounded-md bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <span>Promote to Next Year (Term 01)</span>
                            </button>
                          )}
                          {normalizeTerm(inlineTerm) === 'Unassigned' && (
                            <button
                              type="button"
                              onClick={() => {
                                setInlineTerm('Term 01')
                                toast.info('Set to Term 01. Click "Save Status" to confirm.')
                              }}
                              className="px-2.5 py-1 rounded-md bg-blue-50 hover:bg-blue-100 text-blue-900 border border-blue-200 text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer"
                            >
                              <span>Set to Term 01</span>
                            </button>
                          )}
                        </div>
                      </div>

                      {/* If student is stopped, show Superadmin Portal Access management card */}
                      {selectedProfile.enrolment_status === 'stopped' && (
                        <div className={`p-3 rounded-xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 ${
                          selectedProfile.login_revoked
                            ? 'bg-rose-50/70 border-rose-200'
                            : 'bg-amber-50/70 border-amber-200'
                        }`}>
                          <div className="flex items-start gap-2.5">
                            {selectedProfile.login_revoked ? (
                              <div className="p-1.5 rounded-lg bg-rose-100 text-rose-700 shrink-0 mt-0.5">
                                <Lock className="h-4 w-4" />
                              </div>
                            ) : (
                              <div className="p-1.5 rounded-lg bg-amber-100 text-amber-800 shrink-0 mt-0.5">
                                <Key className="h-4 w-4" />
                              </div>
                            )}
                            <div>
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <span className={`text-xs font-black uppercase tracking-wider ${
                                  selectedProfile.login_revoked ? 'text-rose-900' : 'text-amber-900'
                                }`}>
                                  Portal Access: {selectedProfile.login_revoked ? 'Revoked' : 'Active'}
                                </span>
                                {selectedProfile.stopped_by && (
                                  <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-white border border-border text-muted-foreground">
                                    Stopped by: {selectedProfile.stopped_by === 'teacher' ? 'Teacher' : 'Super Admin'}
                                  </span>
                                )}
                              </div>
                              <p className="text-[11px] text-muted-foreground mt-0.5">
                                {selectedProfile.login_revoked
                                  ? 'This student cannot log in to the student portal.'
                                  : 'This student can still log in to the student portal unless revoked.'}
                              </p>
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleLoginRevocation(
                              selectedProfile.user_id || selectedProfile.id,
                              !selectedProfile.login_revoked
                            )}
                            disabled={isTogglingAccess}
                            className={`px-3 py-2 rounded-xl font-black text-xs shrink-0 flex items-center justify-center gap-1.5 transition-all cursor-pointer shadow-xs border ${
                              selectedProfile.login_revoked
                                ? 'bg-white hover:bg-emerald-50 text-emerald-800 border-emerald-300 hover:border-emerald-400'
                                : 'bg-rose-600 hover:bg-rose-700 text-white border-rose-700 shadow-rose-200'
                            }`}
                          >
                            {isTogglingAccess ? (
                              <Loader2 className="h-3.5 w-3.5 animate-spin" />
                            ) : selectedProfile.login_revoked ? (
                              <>
                                <Key className="h-3.5 w-3.5" />
                                <span>Restore Portal Login</span>
                              </>
                            ) : (
                              <>
                                <Lock className="h-3.5 w-3.5" />
                                <span>Revoke Portal Login</span>
                              </>
                            )}
                          </button>
                        </div>
                      )}

                      <div className="bg-muted/30 p-3 rounded-xl border border-border/70 space-y-2.5">
                        <div className="grid grid-cols-3 gap-1.5">
                          <button
                            type="button"
                            onClick={() => setInlineStatus('ongoing')}
                            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border min-h-[38px] ${
                              inlineStatus === 'ongoing'
                                ? 'bg-emerald-600 text-white border-emerald-700 shadow-xs'
                                : 'bg-white text-muted-foreground border-border hover:bg-muted/60'
                            }`}
                          >
                            <CheckCircle2 className="h-3.5 w-3.5" />
                            <span>Ongoing</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setInlineStatus('break')}
                            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border min-h-[38px] ${
                              inlineStatus === 'break'
                                ? 'bg-amber-600 text-white border-amber-700 shadow-xs'
                                : 'bg-white text-muted-foreground border-border hover:bg-muted/60'
                            }`}
                          >
                            <Clock className="h-3.5 w-3.5" />
                            <span>On Break</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setInlineStatus('stopped')}
                            className={`py-2 px-2 rounded-lg text-xs font-bold transition-all flex items-center justify-center gap-1.5 cursor-pointer border min-h-[38px] ${
                              inlineStatus === 'stopped'
                                ? 'bg-rose-600 text-white border-rose-700 shadow-xs'
                                : 'bg-white text-muted-foreground border-border hover:bg-muted/60'
                            }`}
                          >
                            <XCircle className="h-3.5 w-3.5" />
                            <span>Stopped</span>
                          </button>
                        </div>

                        {inlineStatus === 'ongoing' && (
                          <div className="p-2.5 bg-emerald-50 rounded-lg border border-emerald-200 text-xs text-emerald-900 font-medium flex items-center gap-2">
                            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-700 shrink-0" />
                            <span>Student is active and attending regular classes.</span>
                          </div>
                        )}

                        {inlineStatus === 'break' && (
                          <div className="bg-white p-3 rounded-lg border border-amber-200 space-y-2.5">
                            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                              <div className="space-y-1">
                                <Label className="text-[11px] font-bold text-amber-950">Break Start Date *</Label>
                                <Input
                                  type="date"
                                  value={inlineBreakFrom}
                                  onChange={(e) => setInlineBreakFrom(e.target.value)}
                                  className="h-9 text-xs bg-amber-50/20 border-amber-300"
                                />
                              </div>
                              <div className="space-y-1">
                                <Label className="text-[11px] font-bold text-amber-950">Break End Date *</Label>
                                <Input
                                  type="date"
                                  value={inlineBreakTo}
                                  onChange={(e) => setInlineBreakTo(e.target.value)}
                                  className="h-9 text-xs bg-amber-50/20 border-amber-300"
                                />
                              </div>
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-amber-950">Reason (Optional)</Label>
                              <Input
                                placeholder="e.g. Travel, exams, medical..."
                                value={inlineBreakReason}
                                onChange={(e) => setInlineBreakReason(e.target.value)}
                                className="h-9 text-xs bg-amber-50/20 border-amber-300"
                              />
                            </div>
                          </div>
                        )}

                        {inlineStatus === 'stopped' && (
                          <div className="bg-white p-3 rounded-lg border border-rose-200 space-y-2.5">
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-rose-950">Last Class Date *</Label>
                              <Input
                                type="date"
                                value={inlineStoppedDate}
                                onChange={(e) => setInlineStoppedDate(e.target.value)}
                                className="h-9 text-xs bg-rose-50/20 border-rose-300"
                              />
                            </div>
                            <div className="space-y-1">
                              <Label className="text-[11px] font-bold text-rose-950">Reason for Stopping / Quitting *</Label>
                              <Input
                                placeholder="e.g. Course completed, relocated..."
                                value={inlineStoppedReason}
                                onChange={(e) => setInlineStoppedReason(e.target.value)}
                                className="h-9 text-xs bg-rose-50/20 border-rose-300"
                              />
                            </div>
                            <p className="text-[11px] font-medium text-rose-700 bg-rose-50 p-2 rounded-md border border-rose-200">
                              Note: Marking as stopped immediately revokes student portal login access.
                            </p>
                          </div>
                        )}

                        <div className="flex justify-end pt-1">
                          <button
                            type="button"
                            onClick={handleSaveInlineStatus}
                            disabled={isSavingStatus}
                            className="h-9 px-4 rounded-lg bg-primary hover:bg-primary/90 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                          >
                            {isSavingStatus ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" />
                                <span>Save Details & Status</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    </div>
                    
                    {/* Attendance Stats */}
                    <div className="pt-2 border-t border-border">
                      <h5 className="font-bold text-foreground text-sm mb-2.5">Attendance Stats</h5>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                        {(() => {
                          const studentClasses = classes.filter(c => c.student_id === selectedProfile.id);
                          const studentAttendance = attendanceRecords.filter(a => a.student_id === selectedProfile.id);
                          const totalClasses = studentClasses.length;
                          const present = studentAttendance.length;
                          const absent = totalClasses - present;
                          const percentage = totalClasses > 0 ? Math.round((present / totalClasses) * 100) : 0;
                          
                          return (
                            <>
                              <ModalStatCard label="Classes" value={totalClasses} />
                              <ModalStatCard label="Present" value={present} color="text-primary" />
                              <ModalStatCard label="Absent" value={absent} color="text-destructive" />
                              <ModalStatCard label="Rate" value={`${percentage}%`} color={percentage >= 75 ? 'text-primary' : 'text-secondary'} />
                            </>
                          )
                        })()}
                      </div>
                    </div>
                  </>
                ) : (
                  <>
                    {isEditingTeacher ? (
                      <div className="space-y-4">
                        <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 text-xs font-medium text-amber-900 flex items-start gap-2">
                          <Lock className="h-3.5 w-3.5 shrink-0 text-amber-800 mt-0.5" />
                          <span>
                            <strong>Admin Note:</strong> Profile photos are personal to each educator and can only be updated by the teacher directly. All other profile details can be edited below.
                          </span>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 bg-muted/20 p-3.5 rounded-xl border border-border/60">
                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Teacher Full Name <span className="text-destructive">*</span>
                            </Label>
                            <Input
                              value={editTeacherForm.name}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, name: e.target.value }))}
                              placeholder="e.g. Sheikh Ahmed"
                              className="font-medium bg-white h-9 text-xs sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Date of Joining
                            </Label>
                            <Input
                              type="date"
                              value={editTeacherForm.date_of_joining}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, date_of_joining: e.target.value }))}
                              className="font-medium bg-white h-9 text-xs sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Mobile Number
                            </Label>
                            <Input
                              value={editTeacherForm.mobile_number}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, mobile_number: e.target.value }))}
                              placeholder="e.g. +44 7123 456789"
                              className="font-medium bg-white h-9 text-xs sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Country
                            </Label>
                            <Input
                              value={editTeacherForm.current_country}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, current_country: e.target.value }))}
                              placeholder="e.g. United Kingdom"
                              className="font-medium bg-white h-9 text-xs sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              State / Region
                            </Label>
                            <Input
                              value={editTeacherForm.current_state}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, current_state: e.target.value }))}
                              placeholder="e.g. London / Birmingham"
                              className="font-medium bg-white h-9 text-xs sm:text-sm"
                            />
                          </div>

                          <div className="space-y-1 sm:col-span-2">
                            <Label className="font-bold text-foreground text-xs uppercase tracking-wider">
                              Educational Qualifications
                            </Label>
                            <Textarea
                              value={editTeacherForm.educational_qualifications}
                              onChange={(e) => setEditTeacherForm(prev => ({ ...prev, educational_qualifications: e.target.value }))}
                              placeholder="e.g. B.A. Islamic Studies, Hafiz-ul-Quran"
                              rows={2}
                              className="font-medium bg-white resize-none text-xs sm:text-sm"
                            />
                          </div>
                        </div>

                        <div className="flex justify-end gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsEditingTeacher(false)}
                            disabled={isSavingTeacher}
                            className="h-9 px-4 font-semibold text-xs rounded-lg border border-border bg-white hover:bg-muted text-foreground transition-colors cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={handleSaveTeacherProfile}
                            disabled={isSavingTeacher}
                            className="h-9 px-4 bg-primary hover:bg-primary/90 text-white font-bold text-xs flex items-center gap-1.5 rounded-lg shadow-xs transition-all cursor-pointer disabled:opacity-60"
                          >
                            {isSavingTeacher ? (
                              <>
                                <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                                <span>Saving...</span>
                              </>
                            ) : (
                              <>
                                <Save className="h-3.5 w-3.5" />
                                <span>Save Changes</span>
                              </>
                            )}
                          </button>
                        </div>
                      </div>
                    ) : (
                      <>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 bg-muted/15 rounded-xl border border-border/50">
                          <ProfileItem 
                            label="Date of Joining" 
                            value={selectedProfile.date_of_joining ? (
                              selectedProfile.date_of_joining.includes('-') 
                                ? format(parseISO(selectedProfile.date_of_joining.split('T')[0]), 'MMM d, yyyy') 
                                : selectedProfile.date_of_joining
                            ) : (selectedProfile.created_at ? format(new Date(selectedProfile.created_at), 'MMM d, yyyy') : 'N/A')} 
                          />
                          <ProfileItem label="Mobile Number" value={selectedProfile.mobile_number || 'N/A'} />
                          <ProfileItem label="Country" value={selectedProfile.current_country || 'N/A'} />
                          <ProfileItem label="State / Region" value={selectedProfile.current_state || 'N/A'} />
                          <div className="sm:col-span-2">
                            <ProfileItem label="Educational Qualifications" value={selectedProfile.educational_qualifications || 'N/A'} />
                          </div>
                          {selectedProfile.bank_account_number ? (
                            <div className="sm:col-span-2">
                              <ProfileItem label="Bank Account Details" value={`${selectedProfile.bank_name || ''} - ${selectedProfile.bank_account_number}`} />
                            </div>
                          ) : null}
                        </div>

                        {/* Teacher Performance */}
                        <div className="pt-2 border-t border-border">
                          <h5 className="font-bold text-foreground text-sm mb-2.5">Teaching Performance</h5>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                            {(() => {
                              const teacherClasses = classes.filter(c => c.teacher_id === selectedProfile.id);
                              const assignedStudents = students.filter(s => s.teacher_id === selectedProfile.id);
                              const completed = teacherClasses.filter(c => c.status === 'completed').length;
                              const rate = teacherClasses.length > 0 ? Math.round((completed / teacherClasses.length) * 100) : 0;
                              
                              return (
                                <>
                                  <ModalStatCard label="Assigned" value={assignedStudents.length} />
                                  <ModalStatCard label="Classes" value={teacherClasses.length} />
                                  <ModalStatCard label="Completed" value={completed} color="text-primary" />
                                  <ModalStatCard label="Rate" value={`${rate}%`} color={rate >= 75 ? 'text-primary' : 'text-secondary'} />
                                </>
                              )
                            })()}
                          </div>
                        </div>

                        {/* Assigned Students */}
                        <div className="pt-2 border-t border-border">
                          <Label className="font-bold text-foreground text-xs uppercase tracking-wider">Assigned Students</Label>
                          <div className="flex flex-wrap gap-1.5 mt-2">
                            {students.filter(s => s.teacher_id === selectedProfile.id).map(s => (
                              <span key={s.id} className="bg-muted text-foreground border border-border px-2.5 py-1 rounded-lg text-xs font-semibold">
                                {s.name}
                              </span>
                            ))}
                            {students.filter(s => s.teacher_id === selectedProfile.id).length === 0 && (
                              <span className="text-xs font-medium text-muted-foreground">No students assigned</span>
                            )}
                          </div>
                        </div>

                        {/* Super Admin Evaluation & Remarks */}
                        {isSuperAdmin && (
                          <div className="pt-2 border-t border-border">
                            <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/40 space-y-2.5">
                              <div className="flex items-center justify-between">
                                <div className="flex items-center gap-1.5">
                                  <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                                  <h5 className="font-bold text-amber-950 text-xs sm:text-sm">Super Admin Evaluation & Remarks</h5>
                                </div>
                                <button
                                  type="button"
                                  onClick={() => openRemarksModal(selectedProfile)}
                                  className="text-xs font-bold text-amber-900 hover:text-amber-950 bg-white hover:bg-amber-100/60 px-2.5 py-1 rounded-lg border border-amber-300 shadow-2xs transition-colors cursor-pointer flex items-center gap-1"
                                >
                                  <Pencil className="h-3 w-3" />
                                  <span>Edit</span>
                                </button>
                              </div>
                              <div className="flex items-center gap-2">
                                <div className="flex items-center gap-0.5">
                                  {[1, 2, 3, 4, 5].map((star) => (
                                    <Star
                                      key={star}
                                      className={`h-4 w-4 ${
                                        star <= (Number(selectedProfile.rating) || 0)
                                          ? 'fill-amber-400 text-amber-500'
                                          : 'text-slate-300 fill-transparent'
                                      }`}
                                    />
                                  ))}
                                </div>
                                <span className="text-xs font-black text-amber-900 bg-white px-2 py-0.5 rounded border border-amber-200">
                                  {selectedProfile.rating ? `${selectedProfile.rating} / 5 Stars` : 'Unrated'}
                                </span>
                              </div>
                              <div className="bg-white/90 p-2.5 rounded-lg border border-amber-200/80">
                                <span className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider block mb-0.5">Remarks</span>
                                <p className="text-xs text-foreground font-medium whitespace-pre-wrap leading-relaxed">
                                  {selectedProfile.remarks && String(selectedProfile.remarks).trim().length > 0
                                    ? selectedProfile.remarks
                                    : <span className="text-muted-foreground italic">No remarks added yet. Click &quot;Edit&quot; to add notes.</span>}
                                </p>
                              </div>
                            </div>
                          </div>
                        )}
                      </>
                    )}
                  </>
                )}

                {/* Superadmin Credentials & Email Management */}
                <div className="pt-3 border-t border-border space-y-3">
                  <div className="flex items-center justify-between">
                    <div>
                      <h5 className="font-bold text-foreground text-sm flex items-center gap-1.5">
                        <Key className="h-4 w-4 text-primary" />
                        Admin Credentials & Email Management
                      </h5>
                      <p className="text-[11px] text-muted-foreground">
                        Safely update registered email or set temporary password for this account
                      </p>
                    </div>
                    <span className="text-[10px] font-black uppercase tracking-wider px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200">
                      Super Admin
                    </span>
                  </div>

                  <div className="p-3 bg-muted/20 rounded-xl border border-border/70 space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div className="space-y-1">
                        <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">
                          Registered Email
                        </Label>
                        <Input
                          type="email"
                          value={adminTargetEmail}
                          onChange={(e) => setAdminTargetEmail(e.target.value)}
                          placeholder="e.g. parent@example.com"
                          className="h-9 text-xs bg-white font-medium"
                        />
                      </div>
                      <div className="space-y-1">
                        <Label className="text-[11px] font-bold text-foreground uppercase tracking-wider">
                          Set New Password (Optional)
                        </Label>
                        <Input
                          type="password"
                          value={adminTargetNewPassword}
                          onChange={(e) => setAdminTargetNewPassword(e.target.value)}
                          placeholder="Min. 6 chars (leave blank to keep current)"
                          className="h-9 text-xs bg-white font-medium"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 pt-1 border-t border-border/60">
                      <button
                        type="button"
                        onClick={handleAdminSendUserPasswordReset}
                        className="px-2.5 py-1.5 rounded-lg border border-border bg-white hover:bg-muted text-[11px] font-bold text-foreground flex items-center gap-1.5 transition-colors cursor-pointer"
                        title="Send password reset link to user's registered email"
                      >
                        <Mail className="h-3.5 w-3.5 text-primary" />
                        <span>Send Password Reset Email</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleAdminUpdateCredentials}
                        disabled={isUpdatingCredentials}
                        className="h-8 px-3.5 rounded-lg bg-primary hover:bg-primary/90 text-white font-bold text-xs flex items-center gap-1.5 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                      >
                        {isUpdatingCredentials ? (
                          <>
                            <Loader2 className="h-3.5 w-3.5 animate-spin text-white" />
                            <span>Updating...</span>
                          </>
                        ) : (
                          <>
                            <Save className="h-3.5 w-3.5" />
                            <span>Save Credentials</span>
                          </>
                        )}
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Super Admin Educator Remarks & Rating Modal */}
      <AnimatePresence>
        {isRemarkModalOpen && remarkTargetTeacher && (
          <div className="fixed inset-0 z-[110] flex items-center justify-center p-3 sm:p-4 bg-black/60 backdrop-blur-xs">
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }}
              animate={{ opacity: 1, scale: 1, y: 0 }}
              exit={{ opacity: 0, scale: 0.95, y: 10 }}
              transition={{ duration: 0.2 }}
              className="bg-white rounded-2xl shadow-2xl w-full max-w-lg overflow-hidden border border-border flex flex-col"
            >
              {/* Header */}
              <div className="p-4 sm:p-5 border-b border-border flex justify-between items-center bg-muted/30">
                <div className="flex items-center gap-2.5">
                  <div className="p-2 rounded-xl bg-amber-500/10 text-amber-800 border border-amber-200">
                    <Star className="h-4 w-4 fill-amber-400 text-amber-500" />
                  </div>
                  <div>
                    <h3 className="text-base sm:text-lg font-black text-foreground">
                      Educator Evaluation & Remarks
                    </h3>
                    <p className="text-[11px] font-semibold text-muted-foreground">
                      Super Admin Confidential Record
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setIsRemarkModalOpen(false)}
                  className="p-1.5 hover:bg-muted rounded-lg text-muted-foreground hover:text-foreground transition-colors cursor-pointer"
                >
                  <X className="h-5 w-5" />
                </button>
              </div>

              {/* Body */}
              <div className="p-4 sm:p-5 space-y-4">
                {/* Teacher Summary Identity */}
                <div className="flex items-center gap-3 p-3 bg-muted/20 rounded-xl border border-border/60">
                  <Avatar photoUrl={remarkTargetTeacher.profile_photo} name={remarkTargetTeacher.name} size="sm" />
                  <div className="min-w-0 flex-1">
                    <h4 className="text-sm font-bold text-foreground truncate">{remarkTargetTeacher.name}</h4>
                    <p className="text-xs text-muted-foreground truncate">{remarkTargetTeacher.email}</p>
                  </div>
                  <span className="text-[10px] font-bold text-amber-900 bg-amber-100/70 border border-amber-300 px-2 py-0.5 rounded-full shrink-0">
                    Super Admin Only
                  </span>
                </div>

                {/* Rating Selector */}
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-foreground uppercase tracking-wider block">
                    Star Rating (1 - 5 Stars)
                  </Label>
                  <div className="flex items-center gap-2 bg-muted/15 p-3 rounded-xl border border-border/50 flex-wrap sm:flex-nowrap">
                    <div className="flex items-center gap-1">
                      {[1, 2, 3, 4, 5].map((star) => (
                        <button
                          key={star}
                          type="button"
                          onClick={() => setRemarkDraftRating(remarkDraftRating === star ? null : star)}
                          className="p-1 rounded-md hover:bg-amber-100/60 transition-colors cursor-pointer"
                          title={`Select ${star} Star${star > 1 ? 's' : ''}`}
                        >
                          <Star
                            className={`h-6 w-6 transition-transform ${
                              star <= (remarkDraftRating || 0)
                                ? 'fill-amber-400 text-amber-500 scale-110'
                                : 'text-slate-300 hover:text-amber-300 fill-transparent'
                            }`}
                          />
                        </button>
                      ))}
                    </div>
                    <div className="sm:ml-2 sm:pl-3 sm:border-l border-border flex items-center gap-2">
                      {remarkDraftRating ? (
                        <>
                          <span className="text-xs font-black text-amber-800 bg-amber-50 px-2 py-1 rounded-md border border-amber-200">
                            {remarkDraftRating} of 5 Stars
                          </span>
                          <button
                            type="button"
                            onClick={() => setRemarkDraftRating(null)}
                            className="text-[11px] font-semibold text-muted-foreground hover:text-rose-600 underline cursor-pointer"
                          >
                            Clear
                          </button>
                        </>
                      ) : (
                        <span className="text-xs text-muted-foreground font-medium italic">
                          Click star to rate (Optional)
                        </span>
                      )}
                    </div>
                  </div>
                </div>

                {/* Remarks Textarea */}
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-foreground uppercase tracking-wider">
                      Remarks & Observation Notes
                    </Label>
                    {remarkDraftText && (
                      <button
                        type="button"
                        onClick={() => setRemarkDraftText('')}
                        className="text-[11px] font-semibold text-rose-600 hover:underline cursor-pointer"
                      >
                        Clear Text
                      </button>
                    )}
                  </div>
                  <Textarea
                    rows={4}
                    value={remarkDraftText}
                    onChange={(e) => setRemarkDraftText(e.target.value)}
                    placeholder="Add any administrative feedback, observation notes, teaching quality remarks, or reminders regarding this educator..."
                    className="font-medium bg-muted/10 border-2 resize-none text-sm leading-relaxed"
                  />
                  <p className="text-[11px] text-muted-foreground font-medium">
                    💡 These remarks and ratings are strictly confidential to Super Admins and not visible to students or teachers.
                  </p>
                </div>
              </div>

              {/* Footer Buttons */}
              <div className="p-4 sm:p-5 border-t border-border flex items-center justify-end gap-2 bg-muted/20">
                <button
                  type="button"
                  onClick={() => setIsRemarkModalOpen(false)}
                  disabled={isSavingRemarkModal}
                  className="h-10 px-4 rounded-xl border border-border bg-white hover:bg-muted text-foreground font-bold text-xs transition-colors cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={handleSaveRemarkModal}
                  disabled={isSavingRemarkModal}
                  className="h-10 px-5 rounded-xl bg-primary hover:bg-primary/90 text-white font-black text-xs flex items-center gap-2 shadow-xs transition-all cursor-pointer disabled:opacity-60"
                >
                  {isSavingRemarkModal ? (
                    <>
                      <Loader2 className="h-4 w-4 animate-spin text-white" />
                      <span>Saving...</span>
                    </>
                  ) : (
                    <>
                      <Save className="h-4 w-4" />
                      <span>Save Evaluation</span>
                    </>
                  )}
                </button>
              </div>
            </motion.div>
          </div>
        )}
      </AnimatePresence>

      {/* Mobile "More" Drawer */}
      <AnimatePresence>
        {isMobileMoreOpen && (
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={() => setIsMobileMoreOpen(false)}
            className="fixed inset-0 z-40 bg-black/40 backdrop-blur-[1px] md:hidden"
          >
            <motion.div
              initial={{ y: 40, opacity: 0 }}
              animate={{ y: 0, opacity: 1 }}
              exit={{ y: 40, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="fixed bottom-[64px] left-3 right-3 bg-white rounded-2xl border border-border shadow-2xl p-3 space-y-1.5 z-50"
            >
              <div className="flex items-center justify-between px-2 pb-1.5 border-b border-border/70">
                <span className="text-xs font-extrabold uppercase tracking-wider text-muted-foreground">More Governance</span>
                <button
                  type="button"
                  onClick={() => setIsMobileMoreOpen(false)}
                  className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground cursor-pointer"
                  aria-label="Close menu"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>

              <button
                type="button"
                onClick={() => { setActiveTab('syllabus'); setIsMobileMoreOpen(false) }}
                className={`w-full min-h-[48px] px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 cursor-pointer ${
                  activeTab === 'syllabus' ? 'bg-[#1A6B4A] text-white' : 'text-foreground hover:bg-muted'
                }`}
              >
                <BookOpen className="h-5 w-5 shrink-0" />
                <span>Syllabus Bank</span>
              </button>

              <button
                type="button"
                onClick={() => { setActiveTab('manage'); setIsMobileMoreOpen(false) }}
                className={`w-full min-h-[48px] px-3 py-2.5 rounded-xl text-sm font-bold flex items-center gap-3 cursor-pointer ${
                  activeTab === 'manage' ? 'bg-[#1A6B4A] text-white' : 'text-foreground hover:bg-muted'
                }`}
              >
                <Users className="h-5 w-5 shrink-0" />
                <span>Manage Users</span>
              </button>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Mobile Bottom Navigation (5 core items) */}
      <nav className="fixed bottom-0 left-0 right-0 bg-white border-t border-border grid grid-cols-5 p-1 z-40 md:hidden pb-safe shadow-lg">
        <NavBtn active={activeTab === 'statistics'} onClick={() => { setActiveTab('statistics'); setIsMobileMoreOpen(false) }} icon={<BarChart3 className="size-4" />} label="Stats" />
        <NavBtn active={activeTab === 'students'} onClick={() => { setActiveTab('students'); setIsMobileMoreOpen(false) }} icon={<GraduationCap className="size-4" />} label="Students" />
        <NavBtn active={activeTab === 'teachers'} onClick={() => { setActiveTab('teachers'); setIsMobileMoreOpen(false) }} icon={<BookOpen className="size-4" />} label="Educator" />
        <NavBtn active={activeTab === 'attendance'} onClick={() => { setActiveTab('attendance'); setIsMobileMoreOpen(false) }} icon={<CheckCircle className="size-4" />} label="Attendance" />
        <NavBtn active={isMobileMoreOpen || ['syllabus', 'manage'].includes(activeTab)} onClick={() => setIsMobileMoreOpen((prev) => !prev)} icon={<Menu className="size-4" />} label="More" />
      </nav>
    </div>
  )
}

function DashboardStatCard({ 
  title, 
  value, 
  index, 
  gradient,
  subtitle,
  onClick
}: { 
  title: string, 
  value: any, 
  index: number, 
  gradient: string,
  subtitle?: string,
  onClick?: () => void
}) {
  return (
    <AnimatedCard 
      delay={index * 0.08} 
      className={`border-none text-white p-3.5 sm:p-5 relative overflow-hidden bg-gradient-to-br ${gradient} ${
        onClick ? 'cursor-pointer hover:scale-[1.02] active:scale-[0.99] transition-all shadow-sm hover:shadow-md' : ''
      }`}
      onClick={onClick}
    >
      <p className="text-white/80 text-[10px] font-black tracking-widest uppercase mb-1 truncate">{title}</p>
      {value === null ? (
        <div className="animate-pulse bg-white/30 h-7 sm:h-8 w-12 rounded mt-1" />
      ) : (
        <p className="text-2xl sm:text-3xl md:text-4xl font-black">{value}</p>
      )}
      {subtitle && (
        <p className="text-white/75 text-[10px] font-bold mt-1 truncate">{subtitle}</p>
      )}
    </AnimatedCard>
  )
}

function ProfileItem({ label, value }: { label: string, value: any }) {
  return (
    <div className="space-y-0.5">
      <Label className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider">{label}</Label>
      <p className="font-semibold text-foreground text-xs sm:text-sm truncate">{value || 'N/A'}</p>
    </div>
  )
}

function ModalStatCard({ label, value, color = 'text-foreground' }: { label: string, value: any, color?: string }) {
  return (
    <div className="bg-muted/40 border border-border/80 p-2.5 rounded-xl shadow-xs text-center">
      <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-wider mb-0.5">{label}</p>
      <p className={`text-base sm:text-lg font-black ${color}`}>{value}</p>
    </div>
  )
}

function NavTab({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: any, label: string }) {
  return (
    <button 
      onClick={onClick} 
      className={`px-3 py-1.5 rounded-lg text-xs font-semibold transition-all flex items-center gap-1.5 border shrink-0 whitespace-nowrap min-h-[36px] active:scale-[0.98] cursor-pointer ${
        active 
          ? 'bg-[#1A6B4A] text-white border-[#1A6B4A] shadow-xs' 
          : 'text-muted-foreground hover:text-foreground border-transparent hover:bg-muted'
      }`}
    >
      <span className="[&_svg]:size-4">{icon}</span>
      <span>{label}</span>
    </button>
  )
}

function NavBtn({ active, onClick, icon, label }: { active: boolean, onClick: () => void, icon: any, label: string }) {
  return (
    <button 
      onClick={onClick} 
      className={`flex flex-col items-center justify-center min-h-[48px] py-1 px-1 w-full transition-all active:scale-[0.97] cursor-pointer ${active ? 'text-[#1A6B4A] font-bold' : 'text-muted-foreground'}`}
    >
      <div className={`p-1 rounded-md mb-0.5 ${active ? 'bg-[#1A6B4A]/10 text-[#1A6B4A]' : ''}`}>
        {icon}
      </div>
      <span className="text-[10px] whitespace-nowrap">{label}</span>
    </button>
  )
}

function StatusBadge({ 
  status, 
  loginRevoked, 
  stoppedBy 
}: { 
  status: string
  loginRevoked?: boolean
  stoppedBy?: string | null 
}) {
  if (status === 'stopped') {
    if (loginRevoked) {
      return (
        <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border bg-rose-50 text-rose-700 border-rose-300">
          <Lock className="h-2.5 w-2.5" />
          Stopped · Revoked
        </span>
      )
    }
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border bg-amber-50 text-amber-800 border-amber-300">
        <Key className="h-2.5 w-2.5" />
        Stopped · Active {stoppedBy === 'teacher' ? '(Teacher)' : ''}
      </span>
    )
  }

  const map: Record<string, { label: string, className: string }> = {
    ongoing:  { label: 'Ongoing',   className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    break:    { label: 'On a Break', className: 'bg-amber-50 text-amber-700 border-amber-200' },
  }
  const s = map[status] || map.ongoing
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-[10px] font-black uppercase tracking-wider border ${s.className}`}>
      {s.label}
    </span>
  )
}
