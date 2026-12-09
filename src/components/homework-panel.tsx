'use client'

import { useState, useEffect, useRef } from 'react'
import { createClient } from '@/lib/supabase/client'
import {
  BookOpen,
  CheckCircle2,
  Clock,
  AlertCircle,
  Upload,
  FileText,
  Download,
  Search,
  Loader2,
  Send,
  X,
  Trash2,
  ExternalLink,
  Award,
  RotateCcw,
  Mic,
  Square,
} from 'lucide-react'
import { toast } from 'sonner'
import { PaginationControls } from '@/components/pagination-controls'

export interface HomeworkAssignment {
  id: string
  class_id: string
  teacher_id: string
  student_id: string
  group_id: string | null
  class_title: string | null
  title: string
  instructions: string | null
  due_date: string | null
  attachment_url: string | null
  attachment_name: string | null
  status: 'pending' | 'submitted' | 'needs_revision' | 'reviewed'
  student_response: string | null
  submission_file_url: string | null
  submission_file_name: string | null
  submitted_at: string | null
  teacher_feedback: string | null
  grade: string | null
  reviewed_at: string | null
  created_at: string
  student_name?: string
  student_reg_no?: string
  teacher_name?: string
}

interface HomeworkPanelProps {
  mode: 'teacher' | 'student'
}

export default function HomeworkPanel({ mode }: HomeworkPanelProps) {
  const supabase = createClient()
  const [assignments, setAssignments] = useState<HomeworkAssignment[]>([])
  const [loading, setLoading] = useState(true)
  const [searchQuery, setSearchQuery] = useState('')
  const [filterTab, setFilterTab] = useState<'primary' | 'secondary' | 'reviewed' | 'all'>('primary')
  const [datePreset, setDatePreset] = useState<'all' | 'today' | '7d' | '30d' | 'custom'>('all')
  const [specificDate, setSpecificDate] = useState('')
  const [currentPage, setCurrentPage] = useState(1)
  const PAGE_SIZE = 10

  useEffect(() => {
    setCurrentPage(1)
  }, [filterTab, searchQuery, datePreset, specificDate])

  const handleAudioPlay = (e: React.SyntheticEvent<HTMLAudioElement>) => {
    const current = e.currentTarget
    document.querySelectorAll('audio').forEach((audioEl) => {
      if (audioEl !== current && !audioEl.paused) {
        audioEl.pause()
      }
    })
  }

  // Student submit modal state
  const [submittingItem, setSubmittingItem] = useState<HomeworkAssignment | null>(null)
  const [studentResponse, setStudentResponse] = useState('')
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [isUploading, setIsUploading] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Live voice recording state
  const [isRecording, setIsRecording] = useState(false)
  const [recordingSeconds, setRecordingSeconds] = useState(0)
  const [recordedAudioUrl, setRecordedAudioUrl] = useState<string | null>(null)
  const [recordedAudioFile, setRecordedAudioFile] = useState<File | null>(null)
  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const mediaStreamRef = useRef<MediaStream | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<ReturnType<typeof setInterval> | null>(null)

  // Teacher evaluate modal state
  const [evaluatingItem, setEvaluatingItem] = useState<HomeworkAssignment | null>(null)
  const [evalStatus, setEvalStatus] = useState<'reviewed' | 'needs_revision'>('reviewed')
  const [evalGrade, setEvalGrade] = useState('')
  const [evalFeedback, setEvalFeedback] = useState('')
  const [isSavingEval, setIsSavingEval] = useState(false)

  async function getAuthHeaders() {
    const { data: { session } } = await supabase.auth.getSession()
    return {
      'Content-Type': 'application/json',
      ...(session?.access_token ? { Authorization: `Bearer ${session.access_token}` } : {}),
    }
  }

  async function fetchHomework() {
    setLoading(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch('/api/homework', { headers, cache: 'no-store' })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to load homework')
      setAssignments(data.assignments || [])
    } catch (err: any) {
      console.error(err)
      toast.error(err.message || 'Could not load homework assignments')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    fetchHomework()
    return () => {
      cleanupRecorder()
    }
  }, [])

  function cleanupRecorder() {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current)
      recordingTimerRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try {
        mediaRecorderRef.current.stop()
      } catch {}
    }
    if (mediaStreamRef.current) {
      mediaStreamRef.current.getTracks().forEach((t) => t.stop())
      mediaStreamRef.current = null
    }
    setIsRecording(false)
  }

  function clearRecording() {
    cleanupRecorder()
    if (recordedAudioUrl) {
      URL.revokeObjectURL(recordedAudioUrl)
    }
    setRecordedAudioUrl(null)
    setRecordedAudioFile(null)
    setRecordingSeconds(0)
  }

  function closeSubmitModal() {
    clearRecording()
    setSubmittingItem(null)
  }

  async function startRecording() {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      toast.error('Voice recording is not supported in this browser.')
      return
    }
    try {
      clearRecording()
      setSelectedFile(null)
      if (fileInputRef.current) fileInputRef.current.value = ''

      const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      mediaStreamRef.current = stream

      const preferredTypes = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg']
      const supportedType = preferredTypes.find((t) => MediaRecorder.isTypeSupported(t))
      const recorder = supportedType ? new MediaRecorder(stream, { mimeType: supportedType }) : new MediaRecorder(stream)

      audioChunksRef.current = []
      recorder.ondataavailable = (ev) => {
        if (ev.data && ev.data.size > 0) {
          audioChunksRef.current.push(ev.data)
        }
      }
      recorder.onstop = () => {
        const mime = recorder.mimeType || supportedType || 'audio/webm'
        const ext = mime.includes('mp4') ? 'm4a' : mime.includes('ogg') ? 'ogg' : 'webm'
        const blob = new Blob(audioChunksRef.current, { type: mime })
        if (blob.size > 0) {
          const url = URL.createObjectURL(blob)
          const file = new File([blob], `voice-answer-${Date.now()}.${ext}`, { type: mime })
          setRecordedAudioUrl(url)
          setRecordedAudioFile(file)
        }
        if (mediaStreamRef.current) {
          mediaStreamRef.current.getTracks().forEach((t) => t.stop())
          mediaStreamRef.current = null
        }
      }

      mediaRecorderRef.current = recorder
      recorder.start()
      setIsRecording(true)
      setRecordingSeconds(0)
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => prev + 1)
      }, 1000)
    } catch (err: any) {
      console.error('Microphone error:', err)
      toast.error('Could not access microphone. Please allow microphone permission.')
      cleanupRecorder()
    }
  }

  function stopRecording() {
    if (recordingTimerRef.current) {
      clearInterval(recordingTimerRef.current)
      recordingTimerRef.current = null
    }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop()
    }
    setIsRecording(false)
  }

  function formatDuration(secs: number) {
    const mins = Math.floor(secs / 60).toString().padStart(2, '0')
    const rem = (secs % 60).toString().padStart(2, '0')
    return `${mins}:${rem}`
  }

  function isAudioFile(name?: string | null, url?: string | null) {
    const target = `${name || ''} ${url || ''}`.toLowerCase()
    return /\.(webm|mp3|wav|m4a|ogg|aac|opus)(\?|$|\s)/.test(target)
  }

  async function handleStudentSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!submittingItem) return
    if (isRecording) {
      toast.error('Please stop your voice recording before submitting.')
      return
    }
    const fileToUpload = recordedAudioFile || selectedFile
    if (!studentResponse.trim() && !fileToUpload && !submittingItem.submission_file_url) {
      toast.error('Please write your answer, record a voice note, or upload a file.')
      return
    }

    setIsUploading(true)
    try {
      const headers = await getAuthHeaders()
      let submissionFileUrl = submittingItem.submission_file_url
      let submissionFileName = submittingItem.submission_file_name

      if (fileToUpload) {
        const urlRes = await fetch('/api/homework/upload-url', {
          method: 'POST',
          headers,
          body: JSON.stringify({ fileName: fileToUpload.name, folder: 'submissions' }),
        })
        const urlData = await urlRes.json()
        if (!urlRes.ok) throw new Error(urlData.error || 'Failed to prepare upload')

        const uploadRes = await fetch(urlData.signedUrl, {
          method: 'PUT',
          headers: { 'Content-Type': fileToUpload.type || 'application/octet-stream' },
          body: fileToUpload,
        })
        if (!uploadRes.ok) throw new Error('File upload failed')

        submissionFileUrl = urlData.publicUrl
        submissionFileName = fileToUpload.name
      }

      const res = await fetch('/api/homework', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: submittingItem.id,
          action: 'submit',
          studentResponse: studentResponse.trim(),
          submissionFileUrl,
          submissionFileName,
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to submit homework')

      toast.success('Homework submitted successfully!')
      clearRecording()
      setSubmittingItem(null)
      setStudentResponse('')
      setSelectedFile(null)
      await fetchHomework()
    } catch (err: any) {
      toast.error(err.message || 'Submission failed')
    } finally {
      setIsUploading(false)
    }
  }

  async function handleTeacherEvaluate(e: React.FormEvent) {
    e.preventDefault()
    if (!evaluatingItem) return
    setIsSavingEval(true)
    try {
      const headers = await getAuthHeaders()
      const res = await fetch('/api/homework', {
        method: 'PATCH',
        headers,
        body: JSON.stringify({
          id: evaluatingItem.id,
          action: 'evaluate',
          status: evalStatus,
          grade: evalGrade.trim(),
          teacherFeedback: evalFeedback.trim(),
        }),
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to save evaluation')

      toast.success(evalStatus === 'reviewed' ? 'Homework marked as Reviewed!' : 'Sent back for revision.')
      setEvaluatingItem(null)
      await fetchHomework()
    } catch (err: any) {
      toast.error(err.message || 'Failed to save evaluation')
    } finally {
      setIsSavingEval(false)
    }
  }

  async function handleDelete(id: string) {
    if (!confirm('Delete this homework assignment?')) return
    try {
      const headers = await getAuthHeaders()
      const res = await fetch(`/api/homework?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers,
      })
      const data = await res.json()
      if (!res.ok) throw new Error(data.error || 'Failed to delete')
      toast.success('Homework deleted')
      setAssignments(prev => prev.filter(a => a.id !== id))
    } catch (err: any) {
      toast.error(err.message || 'Delete failed')
    }
  }

  const primaryCount = mode === 'teacher'
    ? assignments.filter(a => a.status === 'submitted').length
    : assignments.filter(a => a.status === 'pending' || a.status === 'needs_revision').length

  const secondaryCount = mode === 'teacher'
    ? assignments.filter(a => a.status === 'pending' || a.status === 'needs_revision').length
    : assignments.filter(a => a.status === 'submitted').length

  const reviewedCount = assignments.filter(a => a.status === 'reviewed').length

  const nowMs = Date.now()
  const todayUK = new Date(nowMs).toLocaleDateString('en-CA', { timeZone: 'Europe/London' })

  const filtered = assignments.filter(a => {
    if (filterTab === 'primary') {
      if (mode === 'teacher' && a.status !== 'submitted') return false
      if (mode === 'student' && !['pending', 'needs_revision'].includes(a.status)) return false
    } else if (filterTab === 'secondary') {
      if (mode === 'teacher' && !['pending', 'needs_revision'].includes(a.status)) return false
      if (mode === 'student' && a.status !== 'submitted') return false
    } else if (filterTab === 'reviewed') {
      if (a.status !== 'reviewed') return false
    }

    const refDateStr = a.submitted_at || a.created_at
    if (refDateStr) {
      const refMs = new Date(refDateStr).getTime()
      const refUKDate = new Date(refDateStr).toLocaleDateString('en-CA', { timeZone: 'Europe/London' })
      if (datePreset === 'custom' && specificDate) {
        if (refUKDate !== specificDate && a.due_date !== specificDate) return false
      } else if (datePreset === 'today') {
        if (refUKDate !== todayUK && a.due_date !== todayUK) return false
      } else if (datePreset === '7d') {
        if (refMs < nowMs - 7 * 24 * 60 * 60 * 1000) return false
      } else if (datePreset === '30d') {
        if (refMs < nowMs - 30 * 24 * 60 * 60 * 1000) return false
      }
    }

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase()
      const hay = `${a.title} ${a.instructions || ''} ${a.student_name || ''} ${a.teacher_name || ''} ${a.class_title || ''}`.toLowerCase()
      if (!hay.includes(q)) return false
    }
    return true
  })

  function renderStatusBadge(status: HomeworkAssignment['status']) {
    switch (status) {
      case 'submitted':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-blue-50 text-blue-800 border border-blue-200">
            <Clock className="h-3 w-3" />
            Submitted
          </span>
        )
      case 'needs_revision':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-rose-50 text-rose-800 border border-rose-200">
            <RotateCcw className="h-3 w-3" />
            Needs Revision
          </span>
        )
      case 'reviewed':
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-emerald-50 text-emerald-800 border border-emerald-200">
            <CheckCircle2 className="h-3 w-3" />
            Reviewed
          </span>
        )
      default:
        return (
          <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-[11px] font-bold bg-amber-50 text-amber-800 border border-amber-200">
            <AlertCircle className="h-3 w-3" />
            Pending
          </span>
        )
    }
  }

  return (
    <div className="space-y-5 w-full max-w-full">
      {/* Header */}
      <div className="bg-white p-5 rounded-2xl border-2 border-border shadow-sm flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h3 className="font-black text-foreground text-xl flex items-center gap-2">
            <BookOpen className="h-5 w-5 text-[#1A6B4A]" />
            <span>{mode === 'teacher' ? 'Homework Review & Evaluation' : 'My Homework'}</span>
          </h3>
          <p className="text-muted-foreground font-medium text-sm">
            {mode === 'teacher'
              ? 'Review student submissions, provide feedback, and track pending assignments.'
              : 'View assigned homework, upload your work, and read teacher feedback.'}
          </p>
        </div>

        <div className="relative w-full md:w-72">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={mode === 'teacher' ? 'Search student or task...' : 'Search homework...'}
            className="w-full min-h-[44px] pl-9 pr-3 py-2 rounded-xl border border-border bg-muted/30 text-base sm:text-sm font-medium focus:outline-none focus:ring-2 focus:ring-primary/30"
          />
        </div>
      </div>

      {/* Filter Tabs */}
      <div className="flex flex-wrap items-center gap-2 bg-white p-2 rounded-xl border border-border shadow-xs">
        <button
          type="button"
          onClick={() => setFilterTab('primary')}
          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            filterTab === 'primary'
              ? 'bg-[#1A6B4A] text-white shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <span>{mode === 'teacher' ? 'Needs Review' : 'To Do'}</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${filterTab === 'primary' ? 'bg-white/20 text-white' : 'bg-amber-100 text-amber-800'}`}>
            {primaryCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('secondary')}
          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            filterTab === 'secondary'
              ? 'bg-blue-700 text-white shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <span>{mode === 'teacher' ? 'Awaiting Student' : 'Submitted'}</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${filterTab === 'secondary' ? 'bg-white/20 text-white' : 'bg-muted text-foreground'}`}>
            {secondaryCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('reviewed')}
          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            filterTab === 'reviewed'
              ? 'bg-slate-800 text-white shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <span>Reviewed</span>
          <span className={`px-1.5 py-0.5 rounded-full text-[10px] font-extrabold ${filterTab === 'reviewed' ? 'bg-white/20 text-white' : 'bg-muted text-foreground'}`}>
            {reviewedCount}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setFilterTab('all')}
          className={`min-h-[44px] px-3.5 py-2 rounded-lg text-xs sm:text-sm font-bold flex items-center gap-1.5 transition-all cursor-pointer ${
            filterTab === 'all'
              ? 'bg-primary text-white shadow-xs'
              : 'text-muted-foreground hover:bg-muted hover:text-foreground'
          }`}
        >
          <span>All ({assignments.length})</span>
        </button>

        {/* Date Filter Controls */}
        <div className="flex flex-wrap items-center gap-2 w-full lg:w-auto lg:ml-auto pt-1 lg:pt-0 border-t lg:border-t-0 border-border/60">
          <select
            aria-label="Filter homework by date range"
            value={datePreset}
            onChange={(e) => {
              const val = e.target.value as 'all' | 'today' | '7d' | '30d' | 'custom'
              setDatePreset(val)
              if (val !== 'custom') setSpecificDate('')
            }}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-border bg-muted/40 text-base sm:text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer"
          >
            <option value="all">All Dates</option>
            <option value="today">Today</option>
            <option value="7d">Last 7 Days</option>
            <option value="30d">Last 30 Days</option>
            {specificDate && <option value="custom">Specific Date</option>}
          </select>

          <input
            type="date"
            aria-label="Filter homework by specific date"
            value={specificDate}
            onChange={(e) => {
              setSpecificDate(e.target.value)
              setDatePreset(e.target.value ? 'custom' : 'all')
            }}
            className="min-h-[44px] px-3 py-2 rounded-lg border border-border bg-muted/40 text-base sm:text-xs font-bold text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 cursor-pointer"
          />

          {(datePreset !== 'all' || specificDate) && (
            <button
              type="button"
              onClick={() => {
                setDatePreset('all')
                setSpecificDate('')
              }}
              title="Clear date filter"
              className="min-h-[44px] px-3 py-2 rounded-lg border border-border bg-muted/60 hover:bg-muted text-xs font-bold text-foreground flex items-center gap-1 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
              <span>Clear</span>
            </button>
          )}
        </div>
      </div>

      {/* List */}
      {loading ? (
        <div className="flex flex-col items-center justify-center p-14 gap-3 bg-white rounded-2xl border border-border">
          <Loader2 className="h-7 w-7 animate-spin text-[#1A6B4A]" />
          <p className="text-sm font-semibold text-muted-foreground">Loading homework...</p>
        </div>
      ) : filtered.length === 0 ? (
        <div className="bg-white rounded-2xl border border-dashed border-border p-12 text-center flex flex-col items-center">
          <BookOpen className="h-10 w-10 text-muted-foreground/60 mb-3" />
          <h4 className="text-lg font-black text-foreground">No Homework Here</h4>
          <p className="text-sm text-muted-foreground mt-1 max-w-md">
            {mode === 'teacher'
              ? 'Assign homework from the "Class Notes & Homework" modal when completing a class.'
              : 'You have no homework matching this filter right now.'}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          {filtered.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE).map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-border p-4 sm:p-5 shadow-xs hover:border-primary/40 transition-colors space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                <div className="space-y-1.5">
                  {mode === 'teacher' && (
                    <div className="inline-flex flex-wrap items-center gap-2 px-2.5 py-1 rounded-xl bg-emerald-50 border border-emerald-200/90">
                      <span className="text-sm sm:text-base font-black text-[#1A6B4A] tracking-tight">
                        {item.student_name || 'Student'}
                      </span>
                      {item.student_reg_no && (
                        <span className="px-2 py-0.5 rounded-md bg-white border border-emerald-300 text-xs font-mono font-extrabold text-emerald-950">
                          #{item.student_reg_no}
                        </span>
                      )}
                    </div>
                  )}

                  <div className="flex flex-wrap items-center gap-2">
                    <h4 className="font-black text-foreground text-base">{item.title}</h4>
                    {renderStatusBadge(item.status)}
                    {item.grade && (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold bg-emerald-100 text-emerald-900 border border-emerald-300">
                        <Award className="h-3 w-3" />
                        {item.grade}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-xs font-semibold text-muted-foreground">
                    {mode === 'student' && (
                      <span className="text-primary font-bold">Teacher: {item.teacher_name}</span>
                    )}
                    {item.class_title && (
                      <>
                        {mode === 'student' && <span>•</span>}
                        <span>{item.class_title}</span>
                      </>
                    )}
                    {item.due_date && (
                      <>
                        <span>•</span>
                        <span className="text-amber-700 font-bold">
                          Due: {new Date(item.due_date + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                        </span>
                      </>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {mode === 'student' && (item.status === 'pending' || item.status === 'needs_revision') && (
                    <button
                      type="button"
                      onClick={() => {
                        setSubmittingItem(item)
                        setStudentResponse(item.student_response || '')
                        setSelectedFile(null)
                      }}
                      className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1A6B4A] hover:bg-[#14553b] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer shadow-xs"
                    >
                      <Upload className="h-4 w-4" />
                      <span>{item.status === 'needs_revision' ? 'Resubmit Homework' : 'Submit Homework'}</span>
                    </button>
                  )}

                  {mode === 'teacher' && (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          setEvaluatingItem(item)
                          setEvalStatus(item.status === 'needs_revision' ? 'needs_revision' : 'reviewed')
                          setEvalGrade(item.grade || '')
                          setEvalFeedback(item.teacher_feedback || '')
                        }}
                        className="min-h-[44px] px-4 py-2 rounded-xl bg-[#1E293B] hover:bg-[#0F172A] text-white text-xs sm:text-sm font-bold flex items-center gap-2 cursor-pointer shadow-xs"
                      >
                        <CheckCircle2 className="h-4 w-4 text-emerald-300" />
                        <span>{item.status === 'reviewed' ? 'Update Evaluation' : 'Evaluate / Review'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleDelete(item.id)}
                        title="Delete Homework"
                        className="min-h-[44px] min-w-[44px] p-2 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 flex items-center justify-center cursor-pointer"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {item.instructions && (
                <p className="text-sm text-foreground/90 bg-muted/40 p-3 rounded-xl border border-border/60 whitespace-pre-wrap">
                  {item.instructions}
                </p>
              )}

              {item.attachment_url && (
                <div className="space-y-2">
                  {isAudioFile(item.attachment_name, item.attachment_url) ? (
                    <div className="bg-teal-50/70 border border-teal-200 rounded-xl p-2.5 space-y-1">
                      <p className="text-[11px] font-bold text-teal-900 flex items-center gap-1.5">
                        <Mic className="h-3.5 w-3.5 text-teal-700" />
                        <span>Teacher Voice Instruction</span>
                      </p>
                      <audio
                        controls
                        preload="metadata"
                        src={item.attachment_url}
                        onPlay={handleAudioPlay}
                        className="w-full max-w-md h-10"
                      />
                    </div>
                  ) : (
                    <a
                      href={item.attachment_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold"
                    >
                      <Download className="h-3.5 w-3.5" />
                      <span>Reference File: {item.attachment_name || 'Download Attachment'}</span>
                    </a>
                  )}
                </div>
              )}

              {(item.student_response || item.submission_file_url) && (
                <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3 space-y-2">
                  <p className="text-xs font-extrabold uppercase tracking-wider text-blue-900">
                    Student Submission {item.submitted_at ? `· ${new Date(item.submitted_at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}
                  </p>
                  {item.student_response && (
                    <p className="text-sm text-foreground whitespace-pre-wrap">{item.student_response}</p>
                  )}
                  {item.submission_file_url && (
                    <div className="space-y-2">
                      {isAudioFile(item.submission_file_name, item.submission_file_url) ? (
                        <div className="bg-white border border-blue-200 rounded-xl p-2.5 space-y-1">
                          <p className="text-[11px] font-bold text-blue-900 flex items-center gap-1.5">
                            <Mic className="h-3.5 w-3.5 text-emerald-700" />
                            <span>Voice Recording</span>
                          </p>
                          <audio
                            controls
                            preload="metadata"
                            src={item.submission_file_url}
                            onPlay={handleAudioPlay}
                            className="w-full max-w-md h-10"
                          />
                        </div>
                      ) : (
                        <a
                          href={item.submission_file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white hover:bg-blue-50 text-blue-800 border border-blue-200 text-xs font-bold"
                        >
                          <ExternalLink className="h-3.5 w-3.5" />
                          <span>View Submitted File: {item.submission_file_name || 'Attachment'}</span>
                        </a>
                      )}
                    </div>
                  )}
                </div>
              )}

              {item.teacher_feedback && (
                <div className={`rounded-xl p-3 border space-y-1 ${item.status === 'needs_revision' ? 'bg-rose-50/70 border-rose-200' : 'bg-emerald-50/70 border-emerald-200'}`}>
                  <p className={`text-xs font-extrabold uppercase tracking-wider ${item.status === 'needs_revision' ? 'text-rose-900' : 'text-emerald-900'}`}>
                    Teacher Feedback
                  </p>
                  <p className="text-sm text-foreground whitespace-pre-wrap">{item.teacher_feedback}</p>
                </div>
              )}
            </div>
          ))}
          <PaginationControls
            currentPage={currentPage}
            totalItems={filtered.length}
            pageSize={PAGE_SIZE}
            onPageChange={setCurrentPage}
          />
        </div>
      )}

      {/* Student Submit Modal */}
      {submittingItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-lg w-full border border-border shadow-xl relative my-auto">
            <button
              type="button"
              onClick={closeSubmitModal}
              className="absolute right-3.5 top-3.5 p-2 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="text-lg font-black text-foreground mb-1">Submit Homework</h3>
            <p className="text-xs font-semibold text-muted-foreground mb-4">{submittingItem.title}</p>

            <form onSubmit={handleStudentSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Your Answer / Notes
                </label>
                <textarea
                  rows={4}
                  value={studentResponse}
                  onChange={(e) => setStudentResponse(e.target.value)}
                  placeholder="Write your homework response or notes for your teacher..."
                  className="w-full rounded-xl border border-border p-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              {/* Live Voice Recording Option */}
              <div className="rounded-xl border border-border bg-muted/20 p-3.5 space-y-2.5">
                <div className="flex items-center justify-between gap-2">
                  <label className="text-xs font-bold text-foreground flex items-center gap-1.5">
                    <Mic className="h-3.5 w-3.5 text-[#1A6B4A]" />
                    <span>Record Live Voice Answer (optional)</span>
                  </label>
                  {isRecording && (
                    <span className="inline-flex items-center gap-1.5 text-xs font-black text-rose-600">
                      <span className="h-2 w-2 rounded-full bg-rose-600 animate-pulse" />
                      {formatDuration(recordingSeconds)}
                    </span>
                  )}
                </div>

                {!isRecording && !recordedAudioUrl && (
                  <button
                    type="button"
                    onClick={startRecording}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl border-2 border-dashed border-[#1A6B4A]/40 bg-white hover:bg-emerald-50/60 text-[#1A6B4A] text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer transition-colors"
                  >
                    <Mic className="h-4 w-4" />
                    <span>Start Voice Recording</span>
                  </button>
                )}

                {isRecording && (
                  <button
                    type="button"
                    onClick={stopRecording}
                    className="w-full min-h-[44px] px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-700 text-white text-xs sm:text-sm font-bold flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Square className="h-4 w-4 fill-white" />
                    <span>Stop Recording ({formatDuration(recordingSeconds)})</span>
                  </button>
                )}

                {!isRecording && recordedAudioUrl && (
                  <div className="space-y-2 bg-white p-2.5 rounded-xl border border-emerald-200">
                    <audio controls src={recordedAudioUrl} className="w-full h-10" />
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[11px] font-bold text-emerald-800">
                        Voice recording ready ({formatDuration(recordingSeconds)})
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={startRecording}
                          className="text-xs font-bold text-[#1A6B4A] hover:underline cursor-pointer"
                        >
                          Re-record
                        </button>
                        <button
                          type="button"
                          onClick={clearRecording}
                          className="text-xs font-bold text-rose-600 hover:underline cursor-pointer"
                        >
                          Remove
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">
                  Or Attach File (Photo, PDF, Document, or Audio - optional)
                </label>
                <input
                  ref={fileInputRef}
                  type="file"
                  onChange={(e) => {
                    const f = e.target.files?.[0] || null
                    if (f) clearRecording()
                    setSelectedFile(f)
                  }}
                  className="w-full text-base sm:text-sm file:mr-3 file:py-2 file:px-4 file:rounded-xl file:border-0 file:text-xs file:font-bold file:bg-muted file:text-foreground hover:file:bg-muted/80 cursor-pointer"
                />
                {selectedFile && (
                  <p className="text-xs text-emerald-700 font-semibold mt-1 flex items-center gap-1">
                    <FileText className="h-3.5 w-3.5" />
                    Selected: {selectedFile.name}
                  </p>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={closeSubmitModal}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-border text-sm font-bold text-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isUploading}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1A6B4A] hover:bg-[#14553b] text-white text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isUploading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
                  <span>{isUploading ? 'Submitting...' : 'Submit Homework'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Teacher Evaluate Modal */}
      {evaluatingItem && (
        <div className="fixed inset-0 z-[100] flex items-center justify-center bg-black/60 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl p-5 sm:p-6 max-w-lg w-full border border-border shadow-xl relative my-auto max-h-[90vh] overflow-y-auto">
            <button
              type="button"
              onClick={() => setEvaluatingItem(null)}
              className="absolute right-3.5 top-3.5 p-2 hover:bg-muted rounded-lg text-muted-foreground cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>

            <h3 className="text-lg font-black text-foreground mb-1">Evaluate Homework</h3>
            <p className="text-xs font-semibold text-muted-foreground mb-4">
              {evaluatingItem.title} · {evaluatingItem.student_name}
            </p>

            {(evaluatingItem.student_response || evaluatingItem.submission_file_url) ? (
              <div className="bg-blue-50/60 border border-blue-200 rounded-xl p-3 mb-4 space-y-2">
                <p className="text-xs font-extrabold uppercase text-blue-900">Student Work</p>
                {evaluatingItem.student_response && (
                  <p className="text-sm text-foreground whitespace-pre-wrap">{evaluatingItem.student_response}</p>
                )}
                {evaluatingItem.submission_file_url && (
                  isAudioFile(evaluatingItem.submission_file_name, evaluatingItem.submission_file_url) ? (
                    <audio
                      controls
                      preload="metadata"
                      src={evaluatingItem.submission_file_url}
                      onPlay={handleAudioPlay}
                      className="w-full h-10"
                    />
                  ) : (
                    <a
                      href={evaluatingItem.submission_file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white text-blue-800 border border-blue-200 text-xs font-bold"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      <span>Open {evaluatingItem.submission_file_name || 'Submitted File'}</span>
                    </a>
                  )
                )}
              </div>
            ) : (
              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3 mb-4 text-xs font-semibold text-amber-900">
                The student has not submitted a response yet. You can still record feedback or mark it reviewed.
              </div>
            )}

            <form onSubmit={handleTeacherEvaluate} className="space-y-4">
              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Evaluation Outcome</label>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setEvalStatus('reviewed')}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer ${
                      evalStatus === 'reviewed'
                        ? 'bg-[#1A6B4A] text-white border-[#1A6B4A]'
                        : 'bg-white text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    Approved / Reviewed
                  </button>
                  <button
                    type="button"
                    onClick={() => setEvalStatus('needs_revision')}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs sm:text-sm font-bold cursor-pointer ${
                      evalStatus === 'needs_revision'
                        ? 'bg-rose-600 text-white border-rose-600'
                        : 'bg-white text-foreground border-border hover:bg-muted'
                    }`}
                  >
                    Needs Revision
                  </button>
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Grade / Rating (optional)</label>
                <select
                  value={evalGrade}
                  onChange={(e) => setEvalGrade(e.target.value)}
                  className="w-full min-h-[44px] rounded-xl border border-border px-3 py-2 text-base sm:text-sm font-semibold bg-white"
                >
                  <option value="">No Grade</option>
                  <option value="Excellent">Excellent</option>
                  <option value="Good">Good</option>
                  <option value="Satisfactory">Satisfactory</option>
                  <option value="Needs Practice">Needs Practice</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-bold text-foreground mb-1.5">Teacher Feedback / Remarks</label>
                <textarea
                  rows={3}
                  value={evalFeedback}
                  onChange={(e) => setEvalFeedback(e.target.value)}
                  placeholder="Write encouraging feedback or corrections for the student..."
                  className="w-full rounded-xl border border-border p-3 text-base sm:text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setEvaluatingItem(null)}
                  className="min-h-[44px] px-4 py-2 rounded-xl border border-border text-sm font-bold text-foreground hover:bg-muted cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={isSavingEval}
                  className="min-h-[44px] px-5 py-2 rounded-xl bg-[#1A6B4A] hover:bg-[#14553b] text-white text-sm font-bold flex items-center gap-2 cursor-pointer disabled:opacity-60"
                >
                  {isSavingEval ? <Loader2 className="h-4 w-4 animate-spin" /> : <CheckCircle2 className="h-4 w-4" />}
                  <span>{isSavingEval ? 'Saving...' : 'Save Evaluation'}</span>
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}
