'use client'

import { useState, useEffect, ChangeEvent } from 'react'
import { createClient } from '@/lib/supabase/client'
import { Loader2, Upload, Shield, Star, Award, Save } from 'lucide-react'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { toast } from 'sonner'
import { format, parseISO } from 'date-fns'
import { motion } from 'framer-motion'
import { AnimatedCard } from '@/components/animated-card'
import { BouncyButton } from '@/components/bouncy-button'
import { SecurityPasswordCard } from '@/components/security-password-card'
import { normalizeTerm } from '@/components/academic-distribution-card'

function calculateCompletion(data: any) {
  const fields = [
    !!data.full_name,
    !!data.dob,
    !!data.guardian_name,
    !!data.guardian_mobile,
    !!data.address,
    !!data.profile_photo
  ]
  const total = fields.length
  const filled = fields.filter(Boolean).length
  return { filled, total, percent: Math.round((filled / total) * 100) }
}

export default function StudentProfilePage() {
  const supabase = createClient()
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [profile, setProfile] = useState<any>(null)
  const [completion, setCompletion] = useState({ filled: 0, total: 0, percent: 0 })

  useEffect(() => {
    async function fetchProfile() {
      try {
        const { data: { session } } = await supabase.auth.getSession()
        const headers: Record<string, string> = session?.access_token
          ? { Authorization: `Bearer ${session.access_token}` }
          : {}

        const res = await fetch('/api/student/profile', { headers, cache: 'no-store' })
        if (res.ok) {
          const data = await res.json()
          const stud = data.studentProfile
          const meta = data.userMetadata || {}
          const rawJoined = data.academyJoinedDate
          let formattedJoined = ''
          if (rawJoined) {
            const parsedDt = new Date(rawJoined)
            if (!isNaN(parsedDt.getTime())) {
              formattedJoined = format(parsedDt, 'yyyy-MM-dd')
            }
          }

          const combined = {
            registered_email: data.email || '',
            full_name: stud?.name || meta?.full_name || '',
            assigned_teacher_name: data.assignedTeacherName || 'Not Assigned',
            registration_number: stud?.registration_number || '',
            dob: stud?.dob ? format(parseISO(stud.dob), 'yyyy-MM-dd') : '',
            guardian_name: stud?.guardian_name || '',
            guardian_mobile: stud?.guardian_mobile || '',
            address: stud?.address || '',
            profile_photo: stud?.profile_photo || '',
            academy_joined_date: formattedJoined,
            class_name: stud?.class_name || meta?.class_name || meta?.year || '',
            year: stud?.year || stud?.class_name || meta?.year || meta?.class_name || '',
            syllabus: stud?.syllabus || meta?.syllabus || '',
            term: normalizeTerm(stud?.term || meta?.term) !== 'Unassigned'
              ? normalizeTerm(stud?.term || meta?.term)
              : (stud?.term || meta?.term || ''),
            enrolment_status: stud?.enrolment_status || meta?.enrolment_status || 'ongoing',
            break_from_date: stud?.break_from_date || '',
            break_to_date: stud?.break_to_date || '',
            break_reason: stud?.break_reason || '',
            last_class_date: stud?.last_class_date || '',
            stopped_reason: stud?.stopped_reason || ''
          }
          setProfile(combined)
          setCompletion(calculateCompletion(combined))
          setLoading(false)
          return
        }
      } catch (e) {
        console.warn('API /api/student/profile fallback triggered:', e)
      }

      const { data: { user } } = await supabase.auth.getUser()
      if (!user) return

      const { data: stud } = await supabase
        .from('student_profiles')
        .select('*')
        .eq('user_id', user.id)
        .single()

      const rawJoined = stud?.academy_joined_date || stud?.joined_date || stud?.created_at || user.created_at
      let formattedJoined = ''
      if (rawJoined) {
        const parsedDt = new Date(rawJoined)
        if (!isNaN(parsedDt.getTime())) {
          formattedJoined = format(parsedDt, 'yyyy-MM-dd')
        }
      }

      const combined = {
        registered_email: user.email,
        full_name: stud?.name || user.user_metadata?.full_name || '',
        assigned_teacher_name: 'Not Assigned',
        registration_number: stud?.registration_number || '',
        dob: stud?.dob ? format(parseISO(stud.dob), 'yyyy-MM-dd') : '',
        guardian_name: stud?.guardian_name || '',
        guardian_mobile: stud?.guardian_mobile || '',
        address: stud?.address || '',
        profile_photo: stud?.profile_photo || '',
        academy_joined_date: formattedJoined,
        class_name: stud?.class_name || user.user_metadata?.class_name || user.user_metadata?.year || '',
        year: stud?.year || stud?.class_name || user.user_metadata?.year || user.user_metadata?.class_name || '',
        syllabus: stud?.syllabus || user.user_metadata?.syllabus || '',
        term: normalizeTerm(stud?.term || user.user_metadata?.term) !== 'Unassigned'
          ? normalizeTerm(stud?.term || user.user_metadata?.term)
          : (stud?.term || user.user_metadata?.term || ''),
        enrolment_status: stud?.enrolment_status || user.user_metadata?.enrolment_status || 'ongoing',
        break_from_date: stud?.break_from_date || '',
        break_to_date: stud?.break_to_date || '',
        break_reason: stud?.break_reason || '',
        last_class_date: stud?.last_class_date || '',
        stopped_reason: stud?.stopped_reason || ''
      }
      setProfile(combined)
      setCompletion(calculateCompletion(combined))
      setLoading(false)
    }
    fetchProfile()
  }, [])

  const handleChange = (e: ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => {
    const { name, value } = e.target
    const updatedProfile = { ...profile, [name]: value }
    setProfile(updatedProfile)
    setCompletion(calculateCompletion(updatedProfile))
  }

  const handlePhotoUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    
    setSaving(true)
    const fileExt = file.name.split('.').pop()
    const fileName = `${profile.registration_number || 'profile'}_${Date.now()}.${fileExt}`
    const { error: uploadError } = await supabase.storage.from('profiles').upload(fileName, file, { upsert: true })
    
    if (uploadError) {
      toast.error('Photo upload failed')
      setSaving(false)
      return
    }
    
    const { data: urlData } = supabase.storage.from('profiles').getPublicUrl(fileName)
    const { data: { user } } = await supabase.auth.getUser()
    if (user) {
      const { error: dbErr } = await supabase
        .from('student_profiles')
        .update({ profile_photo: urlData.publicUrl })
        .eq('user_id', user.id)
      if (dbErr) {
        toast.error('Photo uploaded, but failed to save to profile.')
        setSaving(false)
        return
      }
    }
    const updatedProfile = { ...profile, profile_photo: urlData.publicUrl }
    setProfile(updatedProfile)
    setCompletion(calculateCompletion(updatedProfile))
    toast.success('Profile photo updated!')
    setSaving(false)
  }

  const handleSave = async () => {
    setSaving(true)
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return

    // Note: Class / Year, Term, Assigned Teacher, and Academy Joined Date are managed strictly by Admins to prevent unauthorised alterations
    const updatePayload: any = {
      name: profile.full_name,
      dob: profile.dob ? new Date(profile.dob).toISOString() : null,
      guardian_name: profile.guardian_name,
      guardian_mobile: profile.guardian_mobile,
      address: profile.address,
      profile_photo: profile.profile_photo,
    }

    const { error: studError } = await supabase.from('student_profiles').update(updatePayload).eq('user_id', user.id)

    if (studError) {
      toast.error('Failed to save your details.')
    } else {
      toast.success('Profile saved successfully.')
    }
    setSaving(false)
  }

  if (loading || !profile) {
    return (
      <div className="flex justify-center items-center min-h-[50vh]">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6 sm:space-y-8 px-3.5 sm:px-6 pb-24 md:pb-8 pt-4">
      {/* Profile Card Section */}
      <AnimatedCard delay={0.2} className="bg-[#0D4A47] p-5 sm:p-6 flex flex-col items-center text-center relative overflow-hidden border border-[#145955] text-white rounded-xl sm:rounded-2xl shadow-sm">
        <div className="absolute top-0 right-0 p-4 opacity-10">
          <Shield className="h-24 w-24" />
        </div>
        <div className="relative mb-4 z-10">
          <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full bg-white flex items-center justify-center overflow-hidden border-4 border-white/20 shadow-md">
            {profile.profile_photo ? (
              <img src={profile.profile_photo} alt="Profile" className="w-full h-full object-cover" />
            ) : (
              <span className="text-2xl sm:text-3xl font-bold text-[#0D4A47]">{profile.full_name?.charAt(0) || 'U'}</span>
            )}
          </div>
          <label
            title="Change Profile Photo"
            className="absolute bottom-0 right-0 p-2 bg-[#E8A020] rounded-full text-white cursor-pointer hover:bg-[#D97706] transition-colors shadow-sm border-2 border-white w-10 h-10 flex items-center justify-center"
          >
            <Upload className="h-4 w-4" />
            <input type="file" accept="image/*" className="hidden" onChange={handlePhotoUpload} disabled={saving} />
          </label>
        </div>
        
        <h3 className="text-lg sm:text-xl font-bold z-10">{profile.full_name || 'Your Name'}</h3>
        <div className="flex flex-wrap items-center justify-center gap-2 mt-2">
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white font-medium text-xs gap-1.5">
            <Award className="h-3.5 w-3.5 text-[#FCD34D]" /> Reg No: {profile.registration_number || 'N/A'}
          </div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white font-medium text-xs gap-1.5">
            <Award className="h-3.5 w-3.5 text-[#FCD34D]" /> Class / Year: {profile.year || profile.class_name || 'N/A'}
          </div>
          <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white font-medium text-xs gap-1.5">
            <Award className="h-3.5 w-3.5 text-[#FCD34D]" /> Term: {profile.term || 'N/A'}
          </div>
          {profile.syllabus && (
            <div className="inline-flex items-center px-3 py-1 rounded-full bg-white/10 backdrop-blur-sm border border-white/20 text-white font-medium text-xs gap-1.5">
              <Award className="h-3.5 w-3.5 text-[#FCD34D]" /> Syllabus: {profile.syllabus}
            </div>
          )}
        </div>
      </AnimatedCard>

      <AnimatedCard delay={0.3} className="p-4 sm:p-8 space-y-6 sm:space-y-8 rounded-xl sm:rounded-2xl">
        <div>
          <h4 className="font-black text-foreground text-lg sm:text-xl mb-4 flex items-center gap-2">
            <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-primary/20 text-primary flex items-center justify-center text-xs sm:text-sm">1</span>
            Personal Information
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 bg-muted/30 p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border-2 border-border/50">
            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">Registered Email</Label>
              <Input value={profile.registered_email} disabled className="bg-muted border-none opacity-70 font-medium h-11 text-base md:text-sm" />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">Registration Number</Label>
              <Input value={profile.registration_number} disabled className="bg-primary/5 border-primary/20 font-black text-primary h-11 text-base md:text-sm" />
            </div>

            {/* Class / Year (Locked for Student) */}
            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">
                Class / Year
              </Label>
              <Input
                value={profile.year || profile.class_name || 'Not Assigned'}
                disabled
                className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed"
              />
            </div>

            {/* Term (Locked for Student) */}
            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">
                Term
              </Label>
              <Input
                value={profile.term || 'Not Assigned'}
                disabled
                className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed"
              />
            </div>

            {/* Syllabus (Locked for Student) */}
            <div className="space-y-1.5 sm:space-y-2 md:col-span-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">
                Syllabus
              </Label>
              <Input
                value={profile.syllabus || 'Not Assigned'}
                disabled
                className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="text-muted-foreground font-bold text-xs uppercase tracking-wider">Full Name</Label>
              <Input name="full_name" value={profile.full_name} disabled className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed" />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="text-muted-foreground font-bold text-xs uppercase tracking-wider">Date of Birth</Label>
              <Input type="date" name="dob" value={profile.dob} disabled className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed" />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="text-muted-foreground font-bold text-xs uppercase tracking-wider">Guardian Name</Label>
              <Input name="guardian_name" value={profile.guardian_name || 'Not Provided'} disabled className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed" />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="text-muted-foreground font-bold text-xs uppercase tracking-wider">Guardian Mobile Number</Label>
              <Input name="guardian_mobile" value={profile.guardian_mobile || 'Not Provided'} disabled className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed" />
            </div>

            <div className="space-y-1.5 sm:space-y-2 md:col-span-2">
              <Label className="text-muted-foreground font-bold text-xs uppercase tracking-wider">Home Address</Label>
              <Textarea name="address" value={profile.address || 'Not Provided'} disabled rows={3} className="bg-muted border-none opacity-80 font-medium resize-none text-base md:text-sm cursor-not-allowed" />
            </div>
          </div>
        </div>

        <div>
          <h4 className="font-black text-foreground text-lg sm:text-xl mb-4 flex items-center gap-2">
             <span className="w-7 h-7 sm:w-8 sm:h-8 rounded-full bg-secondary/20 text-secondary flex items-center justify-center text-xs sm:text-sm">2</span>
            Academy Details
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 sm:gap-6 bg-muted/30 p-3.5 sm:p-6 rounded-xl sm:rounded-2xl border-2 border-border/50">
            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">Assigned Teacher</Label>
              <Input value={profile.assigned_teacher_name} disabled className="bg-muted border-none opacity-70 font-medium h-11 text-base md:text-sm" />
            </div>

            <div className="space-y-1.5 sm:space-y-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider">Academy Joined Date</Label>
              <Input
                type="date"
                value={profile.academy_joined_date}
                disabled
                className="bg-muted border-none opacity-80 font-bold h-11 text-base md:text-sm cursor-not-allowed"
              />
            </div>

            <div className="space-y-1.5 sm:space-y-2 md:col-span-2 mt-2">
              <Label className="flex items-center gap-2 text-muted-foreground font-bold text-xs uppercase tracking-wider mb-2">
                Enrolment Status
              </Label>
              <div className="flex flex-col gap-2 bg-white/50 rounded-xl p-3.5 sm:p-4 border-2 border-border/30">
                <div className="flex items-center">
                  <StatusBadge status={profile.enrolment_status || 'ongoing'} />
                </div>
                {profile.enrolment_status === 'break' && (
                  <p className="text-xs sm:text-sm text-muted-foreground font-semibold mt-1">
                    Break: {profile.break_from_date} → {profile.break_to_date}
                    {profile.break_reason && <> · <em className="text-foreground/80">{profile.break_reason}</em></>}
                  </p>
                )}
                {profile.enrolment_status === 'stopped' && (
                  <p className="text-xs sm:text-sm text-muted-foreground font-semibold mt-1">
                    Last class: {profile.last_class_date}
                    {profile.stopped_reason && <> · <em className="text-foreground/80">{profile.stopped_reason}</em></>}
                  </p>
                )}
              </div>
            </div>
          </div>
        </div>

        <p className="text-xs text-muted-foreground font-medium">
          Profile details are managed by the Academy Administration. Contact support if any update is needed.
        </p>
      </AnimatedCard>

      {/* Security & Password Settings via Email Verification */}
      <AnimatedCard delay={0.3}>
        <SecurityPasswordCard 
          userEmail={profile.registered_email} 
          userName={profile.full_name} 
          role="student" 
        />
      </AnimatedCard>
    </div>
  )
}

function StatusBadge({ status }: { status: string }) {
  const map: Record<string, { label: string, className: string }> = {
    ongoing:  { label: 'Ongoing',   className: 'bg-emerald-50 text-emerald-700 border-emerald-200' },
    break:    { label: 'On a Break', className: 'bg-amber-50 text-amber-700 border-amber-200' },
    stopped:  { label: 'Stopped',   className: 'bg-rose-50 text-rose-700 border-rose-200' },
  }
  const s = map[status] || map.ongoing
  return (
    <span className={`px-2.5 py-0.5 rounded-full text-xs font-bold uppercase tracking-wider border ${s.className}`}>
      {s.label}
    </span>
  )
}
