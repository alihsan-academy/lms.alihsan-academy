import { google } from 'googleapis'

function getCleanPrivateKey(rawKey?: string): string | null {
  if (!rawKey) return null
  let cleaned = rawKey.trim()
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    try {
      cleaned = JSON.parse(cleaned)
    } catch {}
  }
  return cleaned.replace(/\\n/g, '\n')
}

export interface CreateMeetRoomParams {
  teacherEmail: string
  studentEmail?: string
  studentEmails?: string[]
  studentName?: string
  summary?: string
  description?: string
  startTime?: Date
  endTime?: Date
}

export interface CreateMeetRoomResult {
  success: boolean
  meetLink?: string
  eventId?: string
  error?: string
}

export async function createGoogleMeetRoom(params: CreateMeetRoomParams): Promise<CreateMeetRoomResult> {
  const serviceAccountEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const privateKey = getCleanPrivateKey(process.env.GOOGLE_PRIVATE_KEY)
  const adminEmail = process.env.GOOGLE_ADMIN_EMAIL || 'academy@alihsan.co.uk'

  if (!serviceAccountEmail || !privateKey) {
    console.warn('[Google Meet API] Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_PRIVATE_KEY.')
    return {
      success: false,
      error: 'Google Meet credentials are not fully configured in environment variables.',
    }
  }

  const {
    teacherEmail,
    studentEmail,
    studentEmails,
    studentName,
    summary = studentName ? `Class: ${studentName} - Al-Ihsan Academy` : 'Moral Class - Al-Ihsan Academy',
    description = 'Online interactive lesson conducted via Al-Ihsan Academy LMS.',
    startTime = new Date(Date.now() + 5 * 60 * 1000), // Default 5 mins from now
    endTime = new Date(Date.now() + 50 * 60 * 1000),  // Default 45 mins session
  } = params

  // Determine impersonation target: prefer teacher email if it's an @alihsan domain, otherwise admin email
  const targetSubject = teacherEmail && (teacherEmail.endsWith('@alihsan.co.uk') || teacherEmail.endsWith('@alihsan.academy'))
    ? teacherEmail.trim().toLowerCase()
    : adminEmail

  try {
    const auth = new google.auth.JWT({
      email: serviceAccountEmail,
      key: privateKey,
      scopes: [
        'https://www.googleapis.com/auth/calendar',
        'https://www.googleapis.com/auth/meetings.space.created',
      ],
      subject: targetSubject,
    })

    const calendar = google.calendar({ version: 'v3', auth })

    const rawEmails = [
      ...(Array.isArray(studentEmails) ? studentEmails : []),
      ...(studentEmail ? [studentEmail] : []),
    ]
      .map((e) => String(e || '').trim().toLowerCase())
      .filter((e) => e.includes('@') && !e.endsWith('@student.alihsanacademy.uk'))

    const uniqueEmails = Array.from(new Set(rawEmails))

    const attendeesList = uniqueEmails.length > 0
      ? uniqueEmails.map((email) => ({
          email,
          displayName: uniqueEmails.length === 1 ? (studentName || 'Student') : undefined,
          responseStatus: 'accepted',
        }))
      : undefined

    const response = await calendar.events.insert({
      calendarId: 'primary',
      conferenceDataVersion: 1,
      sendUpdates: attendeesList ? 'all' : 'none',
      requestBody: {
        summary,
        description,
        start: { dateTime: startTime.toISOString() },
        end: { dateTime: endTime.toISOString() },
        attendees: attendeesList,
        guestsCanSeeOtherGuests: true,
        guestsCanInviteOthers: false,
        reminders: {
          useDefault: false,
          overrides: [
            { method: 'popup', minutes: 60 },
            { method: 'popup', minutes: 30 },
            { method: 'popup', minutes: 10 },
          ],
        },
        conferenceData: {
          createRequest: {
            requestId: `lms-${Date.now()}-${Math.random().toString(36).substring(2, 7)}`,
            conferenceSolutionKey: { type: 'hangoutsMeet' },
          },
        },
      },
    })

    const meetLink =
      response.data.conferenceData?.entryPoints?.[0]?.uri ||
      response.data.hangoutLink ||
      undefined

    if (!meetLink) {
      throw new Error('Google Calendar event created but no Google Meet link was returned.')
    }

    return {
      success: true,
      meetLink,
      eventId: response.data.id || undefined,
    }
  } catch (err: any) {
    console.error('[Google Meet API] Error generating Meet link:', err?.message || err)
    
    // If impersonating specific teacher failed, attempt fallback to organization admin email
    if (targetSubject !== adminEmail) {
      console.warn('[Google Meet API] Retrying with organization admin email fallback...')
      try {
        const fallbackAuth = new google.auth.JWT({
          email: serviceAccountEmail,
          key: privateKey,
          scopes: ['https://www.googleapis.com/auth/calendar'],
          subject: adminEmail,
        })
        const fallbackCal = google.calendar({ version: 'v3', auth: fallbackAuth })
        const res = await fallbackCal.events.insert({
          calendarId: 'primary',
          conferenceDataVersion: 1,
          requestBody: {
            summary,
            description,
            start: { dateTime: startTime.toISOString() },
            end: { dateTime: endTime.toISOString() },
            conferenceData: {
              createRequest: {
                requestId: `lms-${Date.now()}`,
                conferenceSolutionKey: { type: 'hangoutsMeet' },
              },
            },
          },
        })
        const fallbackLink = res.data.conferenceData?.entryPoints?.[0]?.uri || res.data.hangoutLink
        if (fallbackLink) {
          return { success: true, meetLink: fallbackLink, eventId: res.data.id || undefined }
        }
      } catch (fallbackErr: any) {
        console.error('[Google Meet API Fallback Error]:', fallbackErr?.message || fallbackErr)
      }
    }

    return {
      success: false,
      error: err?.message || 'Failed to auto-generate Google Meet link.',
    }
  }
}

export interface MeetSessionDetails {
  durationMinutes: number | null
  recordingUrl: string | null
}

/**
 * Queries Google Meet API v2 to retrieve actual meeting duration in minutes
 * and any generated Google Drive recording URL for the given Meet link.
 */
export interface MeetAttendanceDetails {
  durationMinutes: number | null
  recordingUrl: string | null
  hasEndedConference: boolean
  hasActiveConference?: boolean
  teacherJoined: boolean
  studentJoined: boolean
  attendanceOutcome: 'present' | 'student_unavailable' | 'teacher_unavailable' | null
  participantNames: string[]
}

const GENERIC_NAME_TOKENS = new Set([
  'teacher',
  'admin',
  'test',
  'academy',
  'alihsan',
  'ihsan',
  'abdul',
  'mohammed',
  'muhammad',
  'mohammad',
  'ahmed',
  'ahmad',
  'syed',
  'sheikh',
  'ustad',
  'ustadh',
  'hafiz',
  'qari',
])

function normalizeNameTokens(name?: string | null): string[] {
  if (!name) return []
  return name
    .toLowerCase()
    .split(/\s+/)
    .map((t) => t.replace(/[^a-z]/g, ''))
    .filter((t) => t.length >= 3)
}

function countMatchingTokens(displayNameLower: string, displayTokens: string[], targetTokens: string[]): number {
  let count = 0
  for (const tok of targetTokens) {
    if (displayTokens.includes(tok) || (tok.length >= 4 && displayNameLower.includes(tok))) {
      count++
    }
  }
  return count
}

function isTeacherParticipantName(
  displayName: string,
  teacherEmail?: string | null,
  teacherName?: string | null,
  studentNames?: string[]
): boolean {
  const dn = displayName.trim().toLowerCase()
  if (!dn) return false
  if (dn.includes('teacher of al ihsan') || dn.includes('al ihsan academy')) return true

  const dnCompact = dn.replace(/[^a-z]/g, '')
  const dnTokens = normalizeNameTokens(dn)

  // Score against any known student names for this session so shared tokens (e.g. "Abdul") never misclassify a student as the teacher
  let bestStudentScore = 0
  let bestStudentTokenRatio = 0
  if (Array.isArray(studentNames)) {
    for (const sName of studentNames) {
      const sTokens = normalizeNameTokens(sName)
      if (sTokens.length === 0) continue
      const sCompact = sName.toLowerCase().replace(/[^a-z]/g, '')
      if (sCompact.length >= 5 && dnCompact === sCompact) {
        return false
      }
      const matched = countMatchingTokens(dn, dnTokens, sTokens)
      const ratio = matched / sTokens.length
      if (matched > bestStudentScore || (matched === bestStudentScore && ratio > bestStudentTokenRatio)) {
        bestStudentScore = matched
        bestStudentTokenRatio = ratio
      }
    }
  }

  let teacherEmailMatched = false
  if (teacherEmail) {
    const emailLocal = teacherEmail.split('@')[0]?.toLowerCase() || ''
    const primaryLocal = emailLocal.split('.')[0]?.replace(/[^a-z]/g, '') || ''
    const fullLocal = emailLocal.replace(/[^a-z]/g, '')
    if (
      (fullLocal.length >= 5 && dnCompact.includes(fullLocal)) ||
      (primaryLocal.length >= 5 && dnCompact.includes(primaryLocal))
    ) {
      teacherEmailMatched = true
    }
  }

  if (teacherEmailMatched && bestStudentScore === 0) {
    return true
  }

  const teacherTokens = normalizeNameTokens(teacherName).filter(
    (t) => t !== 'teacher' && t !== 'admin' && t !== 'test' && t !== 'academy'
  )

  if (teacherTokens.length > 0) {
    const teacherCompact = teacherTokens.join('')
    if (teacherCompact.length >= 5 && dnCompact === teacherCompact) {
      return true
    }

    const teacherMatches = countMatchingTokens(dn, dnTokens, teacherTokens)
    const nonGenericTeacherMatches = teacherTokens.filter(
      (t) => !GENERIC_NAME_TOKENS.has(t) && (dnTokens.includes(t) || (t.length >= 4 && dn.includes(t)))
    ).length

    // If a student name matches at least as strongly as the teacher name, treat as student
    if (bestStudentScore > 0 && bestStudentScore >= teacherMatches) {
      return false
    }

    if (teacherTokens.length >= 2) {
      // Require at least 2 matching tokens (or email match + 1 non-generic token)
      if (teacherMatches >= 2 && nonGenericTeacherMatches >= 1) {
        return true
      }
      if (teacherEmailMatched && nonGenericTeacherMatches >= 1) {
        return true
      }
      return false
    }

    // Single-token teacher name: require exact/non-generic token match and no student match
    if (teacherMatches === 1 && nonGenericTeacherMatches === 1 && bestStudentScore === 0) {
      return true
    }
  }

  return teacherEmailMatched && bestStudentScore === 0
}

type TimeInterval = [number, number]

function mergeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  if (intervals.length === 0) return []
  const sorted = [...intervals]
    .filter(([s, e]) => Number.isFinite(s) && Number.isFinite(e) && e > s)
    .sort((a, b) => a[0] - b[0])
  if (sorted.length === 0) return []
  const merged: TimeInterval[] = [sorted[0]]
  for (let i = 1; i < sorted.length; i++) {
    const [start, end] = sorted[i]
    const last = merged[merged.length - 1]
    if (start <= last[1]) {
      last[1] = Math.max(last[1], end)
    } else {
      merged.push([start, end])
    }
  }
  return merged
}

function computeOverlapMs(a: TimeInterval[], b: TimeInterval[]): number {
  const ma = mergeIntervals(a)
  const mb = mergeIntervals(b)
  let totalMs = 0
  let i = 0
  let j = 0
  while (i < ma.length && j < mb.length) {
    const start = Math.max(ma[i][0], mb[j][0])
    const end = Math.min(ma[i][1], mb[j][1])
    if (end > start) {
      totalMs += end - start
    }
    if (ma[i][1] < mb[j][1]) i++
    else j++
  }
  return totalMs
}

/**
 * Queries Google Meet API v2 across all matching conference records for a Meet link
 * to automatically determine attendance outcome (present / student_unavailable / teacher_unavailable),
 * total call duration in minutes, and finalized recording URL.
 */
export async function getGoogleMeetAttendanceDetails(
  meetLink?: string | null,
  teacherEmail?: string | null,
  teacherName?: string | null,
  studentNames?: string[]
): Promise<MeetAttendanceDetails> {
  const empty: MeetAttendanceDetails = {
    durationMinutes: null,
    recordingUrl: null,
    hasEndedConference: false,
    hasActiveConference: false,
    teacherJoined: false,
    studentJoined: false,
    attendanceOutcome: null,
    participantNames: [],
  }

  if (!meetLink) return empty

  const match = meetLink.match(/meet\.google\.com\/([a-z0-9-]+)/i)
  const meetingCode = match ? match[1].toLowerCase().replace(/[^a-z]/g, '') : null
  if (!meetingCode) return empty

  const serviceAccountEmail = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL
  const privateKey = getCleanPrivateKey(process.env.GOOGLE_PRIVATE_KEY)
  const adminEmail = process.env.GOOGLE_ADMIN_EMAIL || 'academy@alihsan.co.uk'

  if (!serviceAccountEmail || !privateKey) return empty

  const targetSubject =
    teacherEmail && (teacherEmail.endsWith('@alihsan.co.uk') || teacherEmail.endsWith('@alihsan.academy'))
      ? teacherEmail.trim().toLowerCase()
      : adminEmail

  const attemptFetch = async (subject: string): Promise<MeetAttendanceDetails | null> => {
    try {
      const auth = new google.auth.JWT({
        email: serviceAccountEmail,
        key: privateKey,
        scopes: [
          'https://www.googleapis.com/auth/meetings.space.readonly',
          'https://www.googleapis.com/auth/meetings.space.created',
        ],
        subject,
      })

      const meet = google.meet({ version: 'v2', auth })
      const confRes = await meet.conferenceRecords.list({ pageSize: 50 })
      const records = confRes.data.conferenceRecords || []

      let hasEndedConference = false
      let hasActiveConference = false
      let teacherJoined = false
      let studentJoined = false
      let totalOverlapMs = 0
      let recordingUrl: string | null = null
      const participantSet = new Set<string>()
      const spaceCodeCache = new Map<string, string>()

      for (const rec of records) {
        if (!rec.space || !rec.startTime) continue
        try {
          let spaceCode = spaceCodeCache.get(rec.space)
          if (spaceCode === undefined) {
            const spaceRes = await meet.spaces.get({ name: rec.space })
            spaceCode = spaceRes.data.meetingCode ? spaceRes.data.meetingCode.replace(/[^a-z]/g, '') : ''
            spaceCodeCache.set(rec.space, spaceCode)
          }
          if (spaceCode !== meetingCode) continue

          if (!rec.endTime) {
            hasActiveConference = true
            continue
          }

          hasEndedConference = true
          const recStart = new Date(rec.startTime).getTime()
          const recEnd = new Date(rec.endTime).getTime()
          const teacherIntervals: TimeInterval[] = []
          const studentIntervals: TimeInterval[] = []

          if (rec.name) {
            try {
              const partRes = await meet.conferenceRecords.participants.list({ parent: rec.name })
              const participants = partRes.data.participants || []
              for (const p of participants) {
                const displayName =
                  p.signedinUser?.displayName ||
                  p.anonymousUser?.displayName ||
                  p.phoneUser?.displayName ||
                  ''
                if (displayName) participantSet.add(displayName)
                const isTeacher = isTeacherParticipantName(displayName, teacherEmail, teacherName, studentNames)
                if (isTeacher) teacherJoined = true
                else studentJoined = true

                // Fetch exact join/leave sessions so breaks/disconnects are excluded from overlap duration
                let pIntervals: TimeInterval[] = []
                if (p.name) {
                  try {
                    const sessRes = await meet.conferenceRecords.participants.participantSessions.list({
                      parent: p.name,
                    })
                    const sessions = sessRes.data.participantSessions || []
                    for (const sess of sessions) {
                      if (sess.startTime) {
                        const sMs = new Date(sess.startTime).getTime()
                        const eMs = sess.endTime ? new Date(sess.endTime).getTime() : recEnd
                        if (eMs > sMs) pIntervals.push([sMs, eMs])
                      }
                    }
                  } catch {
                    // Fallback to earliestStartTime/latestEndTime below
                  }
                }

                if (pIntervals.length === 0 && p.earliestStartTime) {
                  const sMs = new Date(p.earliestStartTime).getTime()
                  const eMs = p.latestEndTime ? new Date(p.latestEndTime).getTime() : recEnd
                  if (eMs > sMs) pIntervals.push([sMs, eMs])
                }

                if (pIntervals.length === 0 && recEnd > recStart) {
                  pIntervals.push([recStart, recEnd])
                }

                if (isTeacher) teacherIntervals.push(...pIntervals)
                else studentIntervals.push(...pIntervals)
              }
            } catch {
              // Ignore participant lookup failure for individual record
            }

            if (!recordingUrl) {
              try {
                const recRes = await meet.conferenceRecords.recordings.list({ parent: rec.name })
                const recordings = recRes.data.recordings || []
                for (const r of recordings) {
                  if (r.driveDestination?.exportUri) {
                    recordingUrl = r.driveDestination.exportUri
                    break
                  }
                }
              } catch {
                // Recording may not be available yet
              }
            }
          }

          if (teacherIntervals.length > 0 && studentIntervals.length > 0) {
            totalOverlapMs += computeOverlapMs(teacherIntervals, studentIntervals)
          }
        } catch {
          // Check next conference record
        }
      }

      if (!hasEndedConference) {
        if (hasActiveConference) {
          return {
            ...empty,
            hasActiveConference: true,
          }
        }
        return null
      }

      const durationMinutes =
        teacherJoined && studentJoined
          ? totalOverlapMs > 0
            ? Math.max(1, Math.round(totalOverlapMs / 60000))
            : 0
          : 0
      const attendanceOutcome: MeetAttendanceDetails['attendanceOutcome'] =
        teacherJoined && studentJoined
          ? 'present'
          : teacherJoined && !studentJoined
          ? 'student_unavailable'
          : 'teacher_unavailable'

      return {
        durationMinutes,
        recordingUrl,
        hasEndedConference,
        hasActiveConference,
        teacherJoined,
        studentJoined,
        attendanceOutcome,
        participantNames: Array.from(participantSet),
      }
    } catch (err) {
      console.warn(`[Google Meet API] Error querying conference records for ${subject}:`, err)
    }
    return null
  }

  const details = await attemptFetch(targetSubject)
  if (details !== null) return details

  if (targetSubject !== adminEmail) {
    const fallbackDetails = await attemptFetch(adminEmail)
    if (fallbackDetails !== null) return fallbackDetails
  }

  return empty
}

/**
 * Queries Google Meet API v2 to retrieve actual meeting duration in minutes
 * and finalized Drive recording URL (if available) by matching conference records.
 */
export async function getGoogleMeetSessionDetails(
  meetLink?: string | null,
  teacherEmail?: string | null
): Promise<MeetSessionDetails> {
  const details = await getGoogleMeetAttendanceDetails(meetLink, teacherEmail)
  return {
    durationMinutes: details.durationMinutes,
    recordingUrl: details.recordingUrl,
  }
}

/**
 * Queries Google Meet API v2 to retrieve actual meeting duration in minutes
 * by matching conference records for the given Google Meet link or meeting code.
 */
export async function getGoogleMeetActualDuration(
  meetLink?: string | null,
  teacherEmail?: string | null
): Promise<number | null> {
  const details = await getGoogleMeetSessionDetails(meetLink, teacherEmail)
  return details.durationMinutes
}

