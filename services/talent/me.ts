/**
 * "My Talent" service: the signed-in employee's OWN onboarding, exit and summary.
 *
 * Backed by GET|POST /api/me/talent/* (hp_erp Docs/talent-management/EMPLOYEE-SCREENS-CONTRACT.md), answering `{ status: true, data }` and, on a refusal,
 * `{ status: false, message }` with 401 (sign-in), 404 (not yours, or not found) or 422 (a rule).
 *
 * NO SUBJECT IS SENT AND NONE MAY BE ADDED.
 * Unlike the HR services beside it, these calls carry no `user_id`, `employee_id`, `sub_institute_id` or the rest of withLaravelParams: the server resolves the
 * person and the organisation from the bearer token alone (apiClient adds it), and ignores anything the request says about either. A request that cannot
 * name another employee cannot be pointed at one - there is nothing here to tamper with, and nothing to forget to remove. If a screen ever needs somebody
 * else's record, that is an HR screen behind an HR gate, not a parameter on one of these.
 */

import { ApiError, apiClient } from '@/services/core'
import type {
  BriefCompetency,
  BriefProbe,
  BriefRound,
  InterviewFacts,
  InterviewResumeLink,
  InterviewStatusKey,
  InterviewerPack,
  InterviewTransport,
  MyInterviewBrief,
  MyInterviewList,
  MyInterviewRow,
  MyScorecard,
  OtherScorecard,
  OthersBlock,
  RecommendationValue,
  RoundBand,
  ScorecardAnswer,
  ScorecardCriterion,
  ScorecardInput,
} from '@/types/my-interviews'
import type {
  MyClearance,
  MyDocument,
  MyExit,
  MyJourney,
  MyOnboarding,
  MyResignationPayload,
  MyStage,
  MyTalentFailure,
  MyTalentSummary,
  MyTask,
} from '@/types/my-talent'

interface MyEnvelope<T> {
  status: boolean | number
  message?: string
  data: T
}

/* ------------------------------------------------------------------ *
 * The reasons an employee can give for resigning
 * ------------------------------------------------------------------ */

/**
 * The reasons the HR Offboarding center offers, minus the one that is not an employee's to choose.
 *
 * The HR center reads them from GET /offboarding/filters (OffboardingController::filters), which is behind `subject:hr_elevated`: an Employee is refused it, so
 * this screen cannot ask the same endpoint. The words below are therefore the same six, kept in step with that list by
 * lib/talent/my-talent-service.test.ts (it reads the controller when the back end is checked out beside this repo). "Involuntary/Termination" is left
 * out on purpose: it is what HR records when the organisation ends a contract, not something a person resigns for.
 *
 * The value IS the label, as it is in HR's list: `exit_reason` is stored as that text and HR's reports group by it.
 */
export const MY_EXIT_REASONS: ReadonlyArray<{ value: string; label: string }> = [
  'Better Opportunity',
  'Career Change',
  'Personal Reasons',
  'Relocation',
  'Health Issues',
].map((reason) => ({ value: reason, label: reason }))

/** The longest `notes` and `exit_reason` the server accepts (POST /exit/resign). */
export const MY_EXIT_NOTES_MAX = 2000
export const MY_EXIT_REASON_MAX = 191

/* ------------------------------------------------------------------ *
 * Failures, in words
 * ------------------------------------------------------------------ */

export const MY_TALENT_SESSION_ENDED = 'Your session has ended. Sign in again to continue.'
export const MY_TALENT_OFFLINE = 'The server could not be reached. Check your connection and try again.'

/** The generic sentence ApiError writes when the server sent none of its own ("API Error: 500 Internal Server Error"). */
function isGenericApiMessage(message: string) {
  return /^API Error:\s*\d{3}/.test(message.trim())
}

/**
 * Turns whatever a call threw into the sentence to print, and says what kind of failure it was (a refusal and a lost sign-in cannot be fixed by trying again;
 * a dropped connection and a 500 can). The server's own sentence is kept when it wrote one; `fallback` stands in when it did not.
 */
export function describeMyTalentFailure(error: unknown, fallback: string): MyTalentFailure {
  if (error instanceof ApiError) {
    const own = error.message && !isGenericApiMessage(error.message) ? error.message : null
    const fields: Record<string, string> = {}
    for (const [field, sentences] of Object.entries(error.errors ?? {})) {
      const first = Array.isArray(sentences) ? sentences.find((sentence) => typeof sentence === 'string' && sentence.trim() !== '') : null
      if (first) fields[field] = first
    }

    if (error.status === 401) return { kind: 'session', message: MY_TALENT_SESSION_ENDED, fields }
    if (error.status === 403) return { kind: 'refused', message: own ?? 'You do not have permission to perform this action.', fields }
    if (error.status === 404) return { kind: 'missing', message: own ?? fallback, fields }
    if (error.status === 422) {
      // Laravel's own "The given data was invalid." says nothing; the first field's sentence does.
      const generic = !own || /^the given data was invalid/i.test(own)
      return { kind: 'rule', message: generic ? (Object.values(fields)[0] ?? fallback) : own, fields }
    }
    return { kind: 'fault', message: own ?? fallback, fields }
  }

  // fetch itself rejects with a TypeError when there is no connection at all.
  if (error instanceof TypeError) return { kind: 'network', message: MY_TALENT_OFFLINE, fields: {} }
  if (error instanceof Error && error.message) return { kind: 'fault', message: error.message, fields: {} }
  return { kind: 'fault', message: fallback, fields: {} }
}

/* ------------------------------------------------------------------ *
 * Reading the answers: a missing key is an empty list, never a crash
 * ------------------------------------------------------------------ */

function unwrap<T>(response: MyEnvelope<T> | null | undefined): T | null {
  if (!response || response.status === false || response.status === 0) {
    throw new Error(response?.message || 'The server did not accept that request.')
  }
  return response.data ?? null
}

function listOf<T>(value: T[] | null | undefined): T[] {
  return Array.isArray(value) ? value : []
}

function normaliseSummary(data: MyTalentSummary | null): MyTalentSummary {
  return {
    onboarding: data?.onboarding ?? null,
    exit: data?.exit ?? null,
    internal_jobs_open: Number(data?.internal_jobs_open ?? 0) || 0,
    // only when the server says it: an older server sends none, and the screen then draws no row
    ...(data?.interviews
      ? {
          interviews: {
            upcoming: Math.max(0, Math.trunc(Number(data.interviews.upcoming ?? 0) || 0)),
            ...(data.interviews.feedback_due !== undefined ? { feedback_due: Math.max(0, Math.trunc(Number(data.interviews.feedback_due) || 0)) } : {}),
          },
        }
      : {}),
  }
}

function normaliseOnboarding(data: MyOnboarding | null): MyOnboarding | null {
  if (!data || !data.journey) return null
  return {
    journey: data.journey as MyJourney,
    stages: listOf<MyStage>(data.stages),
    tasks: listOf<MyTask>(data.tasks),
    documents: listOf<MyDocument>(data.documents),
  }
}

function normaliseExit(data: MyExit | null): MyExit | null {
  if (!data) return null
  return { ...data, can_withdraw: data.can_withdraw === true, exit_interview_done: data.exit_interview_done === true, clearances: listOf<MyClearance>(data.clearances) }
}

/* ------------------------------------------------------------------ *
 * The calls
 * ------------------------------------------------------------------ */

export const myTalentService = {
  /** GET /me/talent/summary - the dashboard's three rows. */
  async getSummary(): Promise<MyTalentSummary> {
    return normaliseSummary(unwrap(await apiClient.get<MyEnvelope<MyTalentSummary | null>>('/me/talent/summary')))
  },

  /** GET /me/talent/onboarding - null when HR has not started a journey for this person. */
  async getOnboarding(): Promise<MyOnboarding | null> {
    return normaliseOnboarding(unwrap(await apiClient.get<MyEnvelope<MyOnboarding | null>>('/me/talent/onboarding')))
  },

  /**
   * POST /me/talent/onboarding/tasks/{id}/complete - completes ONE task, and only one that is the caller's own; anything else is a 404. Idempotent: a task that is
   * already complete answers 200 and writes nothing a second time.
   */
  async completeTask(taskId: number): Promise<{ message: string }> {
    if (!Number.isInteger(taskId) || taskId <= 0) throw new Error('That task could not be identified.')
    const response = await apiClient.post<MyEnvelope<unknown>>(`/me/talent/onboarding/tasks/${taskId}/complete`, {})
    unwrap(response)
    return { message: response?.message || 'Task marked complete.' }
  },

  /** GET /me/talent/exit - null when the person has no active or recent case. */
  async getExit(): Promise<MyExit | null> {
    return normaliseExit(unwrap(await apiClient.get<MyEnvelope<MyExit | null>>('/me/talent/exit')))
  },

  /**
   * POST /me/talent/exit/resign - opens the caller's OWN resignation. The body is exactly what the contract lists; `notes` is left out when nothing was written.
   * 422 when the person already has an active case.
   */
  async resign(payload: MyResignationPayload): Promise<MyExit | null> {
    const notes = payload.notes?.trim()
    const body: MyResignationPayload = {
      last_working_day: payload.last_working_day,
      exit_reason: payload.exit_reason,
      ...(notes ? { notes } : {}),
    }
    return normaliseExit(unwrap(await apiClient.post<MyEnvelope<MyExit | null>>('/me/talent/exit/resign', body)))
  },

  /** POST /me/talent/exit/withdraw - cancels the caller's OWN resignation while it is still `initiated` (a soft cancel, never a delete). 422 otherwise. */
  async withdraw(): Promise<MyExit | null> {
    return normaliseExit(unwrap(await apiClient.post<MyEnvelope<MyExit | null>>('/me/talent/exit/withdraw', {})))
  },
}


/* ------------------------------------------------------------------ *
 * "My interviews": the interviews the person is on, one brief, one resume link. Read-only.
 * ------------------------------------------------------------------ */

/** The server pages the list at 30. This screen asks for every page (a person is on a handful of interviews), up to this many, then says there are more. */
const INTERVIEW_PAGES_MAX = 10

const BANDS: readonly RoundBand[] = ['strong', 'meets', 'borderline', 'below', 'pending']

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null)
const words = (value: unknown): string[] => (Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string' && item.trim() !== '').map((item) => item.trim()) : [])

function statusKeyOf(value: unknown): InterviewStatusKey {
  return value === 'cancelled' || value === 'completed' ? value : 'scheduled'
}

const STATUS_WORDS: Record<InterviewStatusKey, string> = { scheduled: 'Scheduled', completed: 'Completed', cancelled: 'Cancelled' }

function normaliseRow(raw: unknown): MyInterviewRow | null {
  if (!isObject(raw)) return null
  const id = whole(raw.interview_id)
  if (id === null || id <= 0) return null
  const key = statusKeyOf(raw.status_key)
  return {
    interview_id: id,
    candidate_name: text(raw.candidate_name) ?? 'Candidate',
    job_title: text(raw.job_title),
    date: text(raw.date),
    time: text(raw.time),
    status: text(raw.status) ?? STATUS_WORDS[key],
    status_key: key,
    interview_no: whole(raw.interview_no),
    group: raw.group === 'earlier' ? 'earlier' : 'upcoming',
    // wave 2: only when the server says where the person stands; an older server sends none and the row draws none
    ...(typeof raw.feedback_state === 'string' ? { feedback_state: raw.feedback_state, feedback_due: raw.feedback_due === true, overdue: raw.overdue === true } : {}),
  }
}

function normaliseCompetency(raw: unknown): BriefCompetency | null {
  if (!isObject(raw)) return null
  const id = whole(raw.competency_id)
  const name = text(raw.name)
  if (id === null || name === null) return null
  return { competency_id: id, name, required_level: whole(raw.required_level), level: whole(raw.level), gap: whole(raw.gap), mandatory: raw.mandatory === true }
}

function normaliseProbe(raw: unknown): BriefProbe | null {
  if (!isObject(raw)) return null
  const competency = text(raw.competency)
  const topics = words(raw.topics)
  return competency && topics.length > 0 ? { competency, topics } : null
}

function normaliseRound(raw: unknown, position: number): BriefRound | null {
  if (!isObject(raw)) return null
  const band = BANDS.find((candidate) => candidate === raw.band) ?? 'pending'
  return {
    round_no: whole(raw.round_no) ?? position + 1,
    name: text(raw.name) ?? `Test ${position + 1}`,
    kind: text(raw.kind) ?? 'competency',
    state: text(raw.state) ?? 'invited',
    band,
    competencies: (Array.isArray(raw.competencies) ? raw.competencies : []).map(normaliseCompetency).filter((item): item is BriefCompetency => item !== null),
    probes: (Array.isArray(raw.probes) ? raw.probes : []).map(normaliseProbe).filter((item): item is BriefProbe => item !== null),
  }
}

function normaliseFacts(raw: unknown, fallbackId: number): InterviewFacts {
  const facts: Loose = isObject(raw) ? raw : {}
  const key = statusKeyOf(facts.status_key)
  return {
    id: whole(facts.id) ?? fallbackId,
    interview_no: whole(facts.interview_no),
    date: text(facts.date),
    time: text(facts.time),
    duration_minutes: whole(facts.duration_minutes),
    status: text(facts.status) ?? STATUS_WORDS[key],
    status_key: key,
    location: text(facts.location),
    panel: (Array.isArray(facts.panel) ? facts.panel : []).flatMap((member) => {
      const name = isObject(member) ? text(member.name) : null
      return name ? [{ name, is_me: (member as Loose).is_me === true }] : []
    }),
    mode: text(facts.mode),
    meeting_link: text(facts.meeting_link),
    instructions: text(facts.instructions),
  }
}

/** Copies only the keys the screen draws, so a key a newer server adds (or sends by mistake) is never held, let alone shown. */
function normalisePack(raw: unknown): InterviewerPack {
  const pack: Loose = isObject(raw) ? raw : {}
  const application: Loose = isObject(pack.application) ? pack.application : {}
  const profile: Loose = isObject(application.profile) ? application.profile : {}
  const resume: Loose = isObject(pack.resume) ? pack.resume : {}
  const summary: Loose = isObject(pack.screening) && isObject(pack.screening.summary) ? pack.screening.summary : {}
  const assessment: Loose = isObject(pack.assessment) ? pack.assessment : {}
  const rounds = (Array.isArray(assessment.rounds) ? assessment.rounds : []).map(normaliseRound).filter((round): round is BriefRound => round !== null)
  const verdict = isObject(pack.verdict) ? pack.verdict : null

  return {
    application: {
      id: whole(application.id) ?? 0,
      name: text(application.name) ?? 'Candidate',
      job_title: text(application.job_title),
      department: text(application.department),
      applied_on: text(application.applied_on),
      stage: text(application.stage),
      profile: {
        experience: text(profile.experience),
        education: text(profile.education),
        skills: words(profile.skills),
        certifications: words(profile.certifications),
        current_location: text(profile.current_location),
        employment_type: text(profile.employment_type),
      },
    },
    resume: { has_file: resume.has_file === true },
    screening: { summary: { strengths: words(summary.strengths), gaps: words(summary.gaps) } },
    assessment: { rounds_total: Math.max(whole(assessment.rounds_total) ?? 0, rounds.length), complete: assessment.complete === true, rounds },
    verdict: verdict
      ? {
          value: verdict.value === 'advance' || verdict.value === 'hold' || verdict.value === 'decline' ? verdict.value : null,
          label: text(verdict.label),
          // the reason and who decided are sent only once the person's own scorecard is in
          ...('reason' in verdict || 'decided_by' in verdict ? { reason: text(verdict.reason), decided_by: text(verdict.decided_by), decided_on: text(verdict.decided_on) } : {}),
        }
      : null,
    interviews: (Array.isArray(pack.interviews) ? pack.interviews : []).flatMap((item) => {
      const number = isObject(item) ? whole(item.interview_no) : null
      return number !== null ? [{ interview_no: number, date: text((item as Loose).date), time: text((item as Loose).time), status: text((item as Loose).status) ?? 'Scheduled', is_mine: (item as Loose).is_mine === true }] : []
    }),
  }
}

export function normaliseBrief(data: unknown, interviewId: number): MyInterviewBrief {
  if (!isObject(data)) throw new Error('This interview could not be read.')
  return {
    interview: normaliseFacts(data.interview, interviewId),
    candidate_pack: normalisePack(data.candidate_pack),
    my_scorecard: normaliseScorecard(data.my_scorecard),
    others: normaliseOthers(data.others),
    feedback_state: text(data.feedback_state) ?? 'not_available_yet',
  }
}

/* ------------------------------------------------------------------ *
 * The scorecard (wave 2): copied key by key, so a key a server adds by mistake is never held
 * ------------------------------------------------------------------ */

const RECOMMENDATIONS: readonly RecommendationValue[] = ['strong_no', 'no', 'yes', 'strong_yes']

const recommendationOf = (value: unknown): RecommendationValue | null => RECOMMENDATIONS.find((candidate) => candidate === value) ?? null

/** A level is a whole number from 1 to 5; anything else is "not assessed". */
const levelOf = (value: unknown): number | null => {
  const level = whole(value)
  return level !== null && level >= 1 && level <= 5 ? level : null
}

function normaliseCriterion(raw: unknown): ScorecardCriterion | null {
  if (!isObject(raw)) return null
  const key = text(raw.key)
  const name = text(raw.name)
  if (!key || !name) return null
  const anchors: Record<number, string> = {}
  if (isObject(raw.anchors)) {
    for (const [level, anchor] of Object.entries(raw.anchors)) {
      const number = levelOf(Number(level))
      const sentence = text(anchor)
      if (number !== null && sentence) anchors[number] = sentence
    }
  }
  return {
    key,
    name,
    level: levelOf(raw.level),
    required_level: whole(raw.required_level),
    note: typeof raw.note === 'string' ? raw.note : '',
    ...(Object.keys(anchors).length > 0 ? { anchors } : {}),
  }
}

/** The form of the person's own scorecard; null when the server has none (an older server, or one that cannot keep scorecards yet). */
export function normaliseScorecard(raw: unknown): MyScorecard | null {
  if (!isObject(raw)) return null
  const status = raw.status === 'draft' || raw.status === 'submitted' ? raw.status : 'none'
  const scale = (Array.isArray(raw.scale) ? raw.scale : []).flatMap((entry) => {
    const level = isObject(entry) ? levelOf(entry.level) : null
    const word = isObject(entry) ? text(entry.word) : null
    return level !== null && word ? [{ level, word }] : []
  })
  const recommendations = (Array.isArray(raw.recommendations) ? raw.recommendations : []).flatMap((entry) => {
    const value = isObject(entry) ? recommendationOf(entry.value) : null
    const label = isObject(entry) ? text(entry.label) : null
    return value && label ? [{ value, label }] : []
  })

  return {
    available: raw.available === true,
    reason: text(raw.reason),
    message: text(raw.message),
    status,
    scale,
    recommendations,
    criteria: (Array.isArray(raw.criteria) ? raw.criteria : []).map(normaliseCriterion).filter((item): item is ScorecardCriterion => item !== null),
    recommendation: recommendationOf(raw.recommendation),
    comments: typeof raw.comments === 'string' ? raw.comments : '',
    strengths: typeof raw.strengths === 'string' ? raw.strengths : '',
    concerns: typeof raw.concerns === 'string' ? raw.concerns : '',
    submitted_at: text(raw.submitted_at),
    edited: raw.edited === true,
    can_amend: raw.can_amend === true,
    locked: raw.locked === true,
    entered_by_hr: raw.entered_by_hr === true,
    min_comment: whole(raw.min_comment) ?? 10,
    edit_window_hours: whole(raw.edit_window_hours) ?? 24,
    feedback_due: raw.feedback_due === true,
    overdue: raw.overdue === true,
  }
}

function normaliseOther(raw: unknown): OtherScorecard | null {
  if (!isObject(raw)) return null
  const name = text(raw.name)
  if (!name) return null
  return {
    name,
    kind: text(raw.kind) ?? 'employee',
    recommendation: recommendationOf(raw.recommendation),
    recommendation_label: text(raw.recommendation_label),
    criteria: (Array.isArray(raw.criteria) ? raw.criteria : []).flatMap((entry) => {
      const label = isObject(entry) ? text(entry.name) : null
      return isObject(entry) && label
        ? [{ key: text(entry.key) ?? label, name: label, level: levelOf(entry.level), level_word: text(entry.level_word), required_level: whole(entry.required_level), note: typeof entry.note === 'string' ? entry.note : '' }]
        : []
    }),
    comments: typeof raw.comments === 'string' ? raw.comments : '',
    strengths: typeof raw.strengths === 'string' ? raw.strengths : '',
    concerns: typeof raw.concerns === 'string' ? raw.concerns : '',
    edited: raw.edited === true,
  }
}

/** The others: always a count; their scorecards only when the server sent them (`visible`). A count that makes no sense is no block at all. */
export function normaliseOthers(raw: unknown): OthersBlock | null {
  if (!isObject(raw)) return null
  const visible = raw.visible === true
  return {
    visible,
    submitted: Math.max(0, whole(raw.submitted) ?? 0),
    total: Math.max(0, whole(raw.total) ?? 0),
    scorecards: visible ? (Array.isArray(raw.scorecards) ? raw.scorecards : []).map(normaliseOther).filter((item): item is OtherScorecard => item !== null) : [],
  }
}

function assertInterview(interviewId: number): void {
  if (!Number.isInteger(interviewId) || interviewId <= 0) throw new Error('That interview could not be identified.')
}

/** The body of a save or a submission: the keys the server reads, nothing else (the name and the requirement of a criterion are the server's, never ours). */
export function scorecardBody(input: ScorecardInput): Record<string, unknown> {
  return {
    ratings: input.ratings.map((rating) => ({ key: rating.key, level: rating.level, note: rating.note })),
    recommendation: input.recommendation,
    comments: input.comments,
    strengths: input.strengths,
    concerns: input.concerns,
  }
}

/** What the three scorecard calls answer: the sentence to show, whether anything changed, and the form as it now stands. A refusal (422 / 409 / 404) is an ApiError carrying the server's own sentence. */
export function normaliseAnswer(response: MyEnvelope<unknown> | null | undefined): ScorecardAnswer {
  const data = unwrap(response as MyEnvelope<unknown>)
  const given: Loose = isObject(data) ? data : {}
  return {
    message: text(response?.message) ?? 'Saved.',
    changed: given.changed === true,
    scorecard: normaliseScorecard(given.scorecard),
  }
}

export const myInterviewsService = {
  /** GET /me/talent/interviews - every page, upcoming first and then earlier (the server's order). A 404 is a server that does not have the screen yet. */
  async list(): Promise<MyInterviewList> {
    const interviews: MyInterviewRow[] = []
    let total = 0
    let counts: MyInterviewList['counts'] = { upcoming: 0, earlier: 0 }
    let truncated = false

    for (let page = 1; page <= INTERVIEW_PAGES_MAX; page += 1) {
      const data = unwrap(await apiClient.get<MyEnvelope<Loose | null>>('/me/talent/interviews', page > 1 ? { page: String(page) } : undefined))
      if (!isObject(data)) break

      for (const raw of Array.isArray(data.interviews) ? data.interviews : []) {
        const row = normaliseRow(raw)
        if (row) interviews.push(row)
      }

      if (page === 1) {
        total = whole(data.total) ?? interviews.length
        const given = isObject(data.counts) ? data.counts : {}
        counts = { upcoming: whole(given.upcoming) ?? 0, earlier: whole(given.earlier) ?? 0, ...(whole(given.feedback_due) !== null ? { feedback_due: whole(given.feedback_due) ?? 0 } : {}) }
      }

      if (data.has_more !== true) break
      if (page === INTERVIEW_PAGES_MAX) truncated = true
    }

    return { interviews, total: Math.max(total, interviews.length), counts, truncated }
  },

  /** GET /me/talent/interviews/{id} - one brief. 404 for an interview that is not the person's and for one that does not exist (the same answer). */
  async brief(interviewId: number): Promise<MyInterviewBrief> {
    if (!Number.isInteger(interviewId) || interviewId <= 0) throw new Error('That interview could not be identified.')
    return normaliseBrief(unwrap(await apiClient.get<MyEnvelope<unknown>>(`/me/talent/interviews/${interviewId}`)), interviewId)
  },

  /** GET /me/talent/interviews/{id}/resume-link - a signed address that works for a few minutes. Asked for only when the person presses the button, and never kept. */
  async resumeLink(interviewId: number): Promise<InterviewResumeLink> {
    if (!Number.isInteger(interviewId) || interviewId <= 0) throw new Error('That interview could not be identified.')
    const data = unwrap(await apiClient.get<MyEnvelope<Loose | null>>(`/me/talent/interviews/${interviewId}/resume-link`))
    const given: Loose = isObject(data) ? data : {}
    const url = text(given.url)
    // only a web address is ever opened: anything else the server might send is refused here
    if (!url || !/^https?:\/\//i.test(url)) throw new Error('The resume could not be opened. Ask HR for it.')
    return { url, expires_at: text(given.expires_at) ?? '' }
  },

  /** PUT /me/talent/interviews/{id}/scorecard - save the person's draft (or an amendment inside the window). */
  async saveScorecard(interviewId: number, input: ScorecardInput): Promise<ScorecardAnswer> {
    assertInterview(interviewId)
    return normaliseAnswer(await apiClient.put<MyEnvelope<unknown>>(`/me/talent/interviews/${interviewId}/scorecard`, scorecardBody(input)))
  },

  /** POST /me/talent/interviews/{id}/scorecard/submit - submit it (the whole form is sent, so one press is enough). */
  async submitScorecard(interviewId: number, input: ScorecardInput): Promise<ScorecardAnswer> {
    assertInterview(interviewId)
    return normaliseAnswer(await apiClient.post<MyEnvelope<unknown>>(`/me/talent/interviews/${interviewId}/scorecard/submit`, scorecardBody(input)))
  },

  /** POST /me/talent/interviews/{id}/attendance - `attended` false: "I did not attend"; true: "I did attend after all". */
  async attendance(interviewId: number, attended: boolean): Promise<ScorecardAnswer> {
    assertInterview(interviewId)
    return normaliseAnswer(await apiClient.post<MyEnvelope<unknown>>(`/me/talent/interviews/${interviewId}/attendance`, { attended }))
  },

  /** The employee door as an InterviewTransport: what the shared scorecard form talks to. */
  transport(interviewId: number): InterviewTransport {
    return {
      save: (input) => myInterviewsService.saveScorecard(interviewId, input),
      submit: (input) => myInterviewsService.submitScorecard(interviewId, input),
      attendance: (attended) => myInterviewsService.attendance(interviewId, attended),
    }
  },
}
