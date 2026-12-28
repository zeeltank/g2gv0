import { resolveApiBaseUrl } from '@/lib/api-config'

/**
 * The candidate's API client. Deliberately separate from services/talent/*.
 *
 * Every method in services/talent/* begins with contextParams(), which throws
 * "Your session has expired. Please sign in again." when there is no
 * token. A candidate has no token and never will - they are not a user of this
 * product - so those services cannot be reused here at all.
 *
 * This client sends no Authorization header and no tenant parameters. The
 * organisation is identified by the careers slug in the path, which is the
 * resource itself.
 */

export type CareersPosting = {
  id: number
  title: string
  department: string | null
  location: string | null
  employment_type: string | null
  /** On-site, Hybrid or Remote. Null means not stated, never On-site. */
  work_mode: string | null
  /** The date applications OPEN. Null means open on publication. */
  opens_on?: string | null
  experience: string | null
  positions: number | null
  deadline: string | null
  posted_at: string | null
  skills: string[]
  salary_min: number | null
  salary_max: number | null
  description?: string | null
  education?: string | null
  certifications?: string | null
  benefits?: string | null
  priority?: string | null
}

export type CareersOrganisation = {
  name: string
  slug: string
  industry?: string | null
  website?: string | null
  address?: string | null
}

/** One step on the candidate's own timeline. */
export type TrackStage = {
  name: string
  state: 'done' | 'current' | 'upcoming'
}

/**
 * What a candidate is allowed to see about their own application.
 *
 * Deliberately narrower than the recruiter's view: a coarse stage, never the
 * internal status; whether an assessment is waiting, never its score.
 */
export type ApplicationTracking = {
  candidate: { name: string; email: string | null }
  organisation: { name: string | null; slug: string | null; website: string | null }
  application: {
    reference: string
    job_id: number | null
    job_title: string | null
    department: string | null
    location: string | null
    employment_type: string | null
    applied_date: string | null
  }
  timeline: { current: string; index: number; stages: TrackStage[]; closed: boolean }
  assessment: { waiting: boolean; submitted: boolean; expires_at: string | null } | null
  offer: { position: string | null; start_date: string | null; responded: boolean } | null
  expires_at: string | null
}

export class CareersError extends Error {
  status: number
  fieldErrors?: Record<string, string[]>
  /**
   * The server's reason word, when it sent one (slice S7B, wave 4). Of the words the candidate's routes send, the page reads ONE: `time_over` (HTTP 409 on a saved answer: the time of
   * the test is over). The dead-link words (not_found, expired, used, closed) are never read: the page prints the sentence and nothing else, so a guessed link learns nothing.
   * An older server sends none.
   */
  reason?: string

  constructor(message: string, status: number, fieldErrors?: Record<string, string[]>, reason?: string) {
    super(message)
    this.name = 'CareersError'
    this.status = status
    this.fieldErrors = fieldErrors
    this.reason = reason
  }
}

async function readError(response: Response): Promise<CareersError> {
  try {
    const payload = await response.json()
    return new CareersError(
      payload?.message ?? `Request failed (${response.status})`,
      response.status,
      payload?.errors,
      typeof payload?.reason === 'string' ? payload.reason : undefined,
    )
  } catch {
    // A 429 from the throttle middleware has no JSON body worth parsing.
    if (response.status === 429) {
      return new CareersError('Too many requests. Please wait a moment and try again.', 429)
    }
    return new CareersError(`Request failed (${response.status})`, response.status)
  }
}

async function get<T>(path: string): Promise<T> {
  const response = await fetch(`${resolveApiBaseUrl()}${path}`, {
    headers: { Accept: 'application/json' },
    cache: 'no-store',
  })
  if (!response.ok) throw await readError(response)
  const payload = await response.json()
  return payload.data as T
}

export const careersApi = {
  organisation(slug: string) {
    return get<{ organisation: CareersOrganisation; postings: CareersPosting[]; total: number }>(
      `/careers/${encodeURIComponent(slug)}`,
    )
  },

  posting(slug: string, id: string | number) {
    return get<{ organisation: CareersOrganisation; posting: CareersPosting }>(
      `/careers/${encodeURIComponent(slug)}/postings/${id}`,
    )
  },

  /**
   * Multipart, because the CV is a required file. No Content-Type header is set
   * on purpose - the browser has to supply the multipart boundary itself.
   */
  async apply(slug: string, id: string | number, form: FormData) {
    const response = await fetch(
      `${resolveApiBaseUrl()}/careers/${encodeURIComponent(slug)}/postings/${id}/apply`,
      { method: 'POST', headers: { Accept: 'application/json' }, body: form },
    )
    if (!response.ok) throw await readError(response)
    return response.json() as Promise<{
      status: number
      message: string
      data: {
        application_id: number
        /** Where the candidate can follow it. Returned even when email is off. */
        track_url: string
        track_expires: string
        emailed: boolean
      }
    }>
  },

  /**
   * One candidate's own application. The token IS the credential, so nothing
   * else is sent - no slug, no id, nothing that could be tampered with.
   */
  track(token: string) {
    return get<ApplicationTracking>(`/careers/track/${encodeURIComponent(token)}`)
  },
}

export type OfferResponse = {
  organisation: string | null
  candidate_name: string | null
  position: string | null
  salary: string | null
  start_date: string | null
  location: string | null
  employment_type: string | null
  expires_at: string | null
  /** 'accepted' | 'declined' when the candidate has already answered. */
  already_decided: string | null
}

/**
 * The candidate's own offer, opened by the link they were sent.
 *
 * The token in the path is the whole authorisation — it opens one offer and
 * nothing else. Every failure (unknown, expired, already used) comes back as a
 * 410 with a sentence meant for a person to read.
 */
export const offerApi = {
  show(token: string) {
    return get<OfferResponse>(`/offer-response/${encodeURIComponent(token)}`)
  },

  async respond(token: string, decision: 'accepted' | 'declined', note?: string) {
    const response = await fetch(`${resolveApiBaseUrl()}/offer-response/${encodeURIComponent(token)}`, {
      method: 'POST',
      headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
      body: JSON.stringify({ decision, note }),
    })
    if (!response.ok) throw await readError(response)
    return response.json() as Promise<{ status: number; message: string }>
  },
}

export type AssessmentQuestion = {
  id: number
  format: 'mcq' | 'short_answer' | 'coding'
  question: string
  /** Present for mcq only. */
  options: string[] | null
  max_score: number
  /** What the candidate has already saved, so a resumed sitting is not lost. */
  answer: string | null
}

export type CandidateAssessment = {
  organisation: string | null
  candidate_name: string | null
  title: string | null
  instructions: string | null
  time_limit_minutes: number | null
  expires_at: string | null
  total_marks: number
  /**
   * Which test of the job role's plan this is ("Test 2 of 3") and its name. Null for a test sent before tests were numbered, and from a server that does not send it: the page then says
   * nothing about a plan. The pass mark and the weight are never sent to the candidate.
   */
  round?: { no: number; total: number; name: string | null } | null
  // ---- BEGIN slice S7B (wave 4): the server's clock. Every key is optional: an older server sends none of them, and then the page is exactly what it was (no Start screen, no countdown). ----
  /** The real start has happened (the attempt exists). `false` = the Start screen; absent = an older server. */
  started?: boolean
  /** ISO-8601 UTC, or null before Start. */
  started_at?: string | null
  /** ISO-8601 UTC: the start plus the limit, written once by the server. Null before Start, for an untimed test, and for a test that was already running before the server kept time. */
  deadline_at?: string | null
  /** Whole seconds left at `server_time`; null when untimed or not started. */
  seconds_remaining?: number | null
  /** The server's own "now" (ISO-8601 UTC), so a browser with a wrong clock can correct itself. */
  server_time?: string
  // ---- END slice S7B ----
  /**
   * How many questions the paper has, whether or not they came with this answer. A timed test that has not been started comes with NO question (`questions` is empty) and this number, so the
   * Start screen can say "N questions"; the paper is asked for again after Start. Absent from an older server, which always sends the questions.
   */
  question_count?: number
  /** In THIS sitting's own order: every candidate of a test sits the same paper, in an order of their own. Empty before Start for a timed test (see `question_count`). */
  questions: AssessmentQuestion[]
}

// ---- BEGIN slice S7B (wave 4): Start and the integrity hints ----
/** What `POST .../start` answers: the same clock keys as the paper, and nothing else. */
export type AssessmentStartResult = {
  started: boolean
  started_at: string | null
  deadline_at: string | null
  seconds_remaining: number | null
  server_time: string
}

/** The two hints the page can send: the candidate left the page, or pasted into an answer. */
export type AssessmentSignalType = 'left_page' | 'pasted'
// ---- END slice S7B ----

/** "Test 2 of 3", or null when the test is not part of a plan. */
export function testPlace(round: CandidateAssessment['round']): string | null {
  return round ? `Test ${round.no} of ${Math.max(round.total, round.no)}` : null
}

/** How many questions the paper has: the server's own count when it sends one (it sends no question before Start), else what came. */
export function questionCountOf(paper: Pick<CandidateAssessment, 'question_count' | 'questions'>): number {
  return typeof paper.question_count === 'number' ? paper.question_count : paper.questions.length
}

/** Does the server keep the paper back until Start (it says there are questions and sent none)? An older server sends them with the page, and then this is false. */
export function paperWaitsForStart(paper: Pick<CandidateAssessment, 'question_count' | 'questions'>): boolean {
  return paper.questions.length === 0 && typeof paper.question_count === 'number' && paper.question_count > 0
}

/** What every candidate is told above their answers (India's DPDP rules: say what the answers are for, and how to have them corrected or deleted). */
export const ANSWERS_NOTICE = 'Your answers are used only to assess your application. Ask the hiring team to correct or delete them.'

/**
 * The candidate's own assessment, opened by the link they were sent.
 *
 * Lives beside offerApi and shares its rules deliberately: no Authorization
 * header, the token in the path is the whole authorisation, and unknown /
 * expired / already-used all arrive as one 410 carrying a sentence written for
 * a person. The page must never branch on `reason` of those — that is what makes
 * the three indistinguishable to someone guessing tokens. (The one reason it
 * reads is `time_over`, a 409 on a saved answer of a LIVE link: nothing about a
 * guessed token is given away by it.)
 *
 * The payload carries NO answer key. `correct_option` and `model_answer` are
 * columns on the same row as the question and are excluded server-side; if they
 * ever appear here, that is a leak, not a feature.
 */
export const assessmentApi = {
  show(token: string) {
    return get<CandidateAssessment>(`/candidate-assessment/${encodeURIComponent(token)}`)
  },

  /**
   * Autosave one answer. Deliberately separate from submit so a dropped
   * connection costs the current question rather than the whole sitting.
   *
   * `selected_option` and `answer` are separate fields because they are
   * separate columns, and the marker reads the MCQ choice from the former.
   */
  async saveAnswer(
    token: string,
    questionId: number,
    value: { answer?: string; selected_option?: string },
  ) {
    const response = await fetch(
      `${resolveApiBaseUrl()}/candidate-assessment/${encodeURIComponent(token)}/answer`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ question_id: questionId, ...value }),
      },
    )
    if (!response.ok) throw await readError(response)
    return response.json() as Promise<{ status: number; message: string }>
  },

  /** Final submit. Burns the link — there is no second attempt. */
  async submit(token: string) {
    const response = await fetch(
      `${resolveApiBaseUrl()}/candidate-assessment/${encodeURIComponent(token)}/submit`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
    )
    if (!response.ok) throw await readError(response)
    return response.json() as Promise<{ status: number; message: string }>
  },

  // ---- BEGIN slice S7B (wave 4): Start and the integrity hints ----
  /**
   * THE START BUTTON. The server opens the attempt and, for a timed test, writes the deadline ONCE (the real start plus the limit); a second call changes nothing and answers the same times.
   * A dead link answers 410 with its sentence, as `show` does.
   */
  async start(token: string): Promise<AssessmentStartResult> {
    const response = await fetch(
      `${resolveApiBaseUrl()}/candidate-assessment/${encodeURIComponent(token)}/start`,
      {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({}),
      },
    )
    if (!response.ok) throw await readError(response)
    const payload = await response.json()
    return payload.data as AssessmentStartResult
  },

  /**
   * A HINT for the hiring team: the candidate left the page, or pasted into an answer. FIRE AND FORGET: this never throws and never resolves to anything the page could show. A hint that
   * cannot be sent (no connection, a throttle, a link that has ended) is dropped quietly: it must never cost a candidate anything, and it never fails, holds back or lowers anybody.
   *
   * `count` is 1 to 20 (the server's own limit). `keepalive` lets the request outlive a page that is being hidden or closed; it is JSON, so `navigator.sendBeacon` is not used.
   */
  async signal(token: string, type: AssessmentSignalType, count = 1, options: { keepalive?: boolean } = {}): Promise<void> {
    try {
      await fetch(`${resolveApiBaseUrl()}/candidate-assessment/${encodeURIComponent(token)}/signal`, {
        method: 'POST',
        headers: { Accept: 'application/json', 'Content-Type': 'application/json' },
        body: JSON.stringify({ type, count: Math.min(20, Math.max(1, Math.trunc(Number(count)) || 1)) }),
        ...(options.keepalive ? { keepalive: true } : {}),
      })
    } catch {
      /* dropped on purpose: see above */
    }
  },
  // ---- END slice S7B ----
}

/** "₹6,00,000 – ₹12,00,000", or null when the posting does not say. */
export function formatSalaryRange(min: number | null, max: number | null): string | null {
  if (min === null && max === null) return null
  const money = (n: number) => `₹${n.toLocaleString('en-IN')}`
  if (min !== null && max !== null) return `${money(min)} – ${money(max)}`
  return money((min ?? max) as number)
}

/** "Closes 31 Dec 2026", or null when the role has no deadline. */
export function formatDeadline(value: string | null): string | null {
  if (!value) return null
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return null
  return date.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', year: 'numeric' })
}
