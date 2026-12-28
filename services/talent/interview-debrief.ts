/**
 * The HR side of the interviewer programme (Talent interviewer programme, wave 2, 26 Dec 2026, slice S4): the debrief of ONE interview and what HR may do about a person's scorecard.
 *
 *   GET  /interview-schedules/{id}/brief                              who is on the interview, where each person stands, every submitted scorecard (admin, HR, recruiter)
 *   POST /interview-schedules/{id}/participants/{pid}/send-back       clear a submitted scorecard so its author can change it (they are blind again until they submit)
 *   POST /interview-schedules/{id}/participants/{pid}/waive           excuse a person from giving feedback on this interview
 *   POST /interview-schedules/{id}/participants/{pid}/resolve         ask a person who said they did not attend, or was excused, for a scorecard again
 *   POST /evaluation (with interview_id + participant_id)             HR types a scorecard FOR somebody on the panel: they stay the author, HR is the typist
 *
 * No subject is sent: the organisation and the person come from the bearer token apiClient adds. `recruitmentService` (services/talent/recruitment.ts) re-exports these under its own name
 * so the Recruitment screens have one service; this file holds the reading of the answers so that file stays small.
 *
 * Every answer is read key by key: a key a newer server adds is never held, and a server that is older (no such route, or the two database updates not applied: 404 / 409) is an
 * `ApiError` the screen turns into one plain sentence, never a blank page.
 */

import { apiClient } from '@/services/core'
import type {
  DebriefLegacyFeedback,
  DebriefParticipant,
  DebriefScorecard,
  InterviewDebrief,
  InterviewTransport,
  ParticipantAction,
  RecommendationValue,
  ScaleWord,
  ScorecardInput,
  ScorecardStatus,
} from '@/types/my-interviews'
import { normaliseAnswer } from './me'

type Loose = Record<string, unknown>

const isObject = (value: unknown): value is Loose => typeof value === 'object' && value !== null && !Array.isArray(value)
const text = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value.trim() : null)
const whole = (value: unknown): number | null => (typeof value === 'number' && Number.isFinite(value) ? Math.trunc(value) : null)
const listOf = (value: unknown): unknown[] => (Array.isArray(value) ? value : [])

const RECOMMENDATIONS: readonly RecommendationValue[] = ['strong_no', 'no', 'yes', 'strong_yes']
const recommendationOf = (value: unknown): RecommendationValue | null => RECOMMENDATIONS.find((candidate) => candidate === value) ?? null
const levelOf = (value: unknown): number | null => {
  const level = whole(value)
  return level !== null && level >= 1 && level <= 5 ? level : null
}

function participantOf(raw: unknown): DebriefParticipant | null {
  if (!isObject(raw)) return null
  const id = whole(raw.id)
  const name = text(raw.name)
  if (id === null || !name) return null
  const card = raw.scorecard === 'draft' || raw.scorecard === 'submitted' ? raw.scorecard : 'none'
  return {
    id,
    name,
    kind: text(raw.kind) ?? 'employee',
    state: text(raw.state) ?? 'active',
    state_note: text(raw.state_note),
    feedback_state: text(raw.feedback_state) ?? 'pending',
    overdue: raw.overdue === true,
    scorecard: card as ScorecardStatus,
    submitted_at: text(raw.submitted_at),
    edited: raw.edited === true,
  }
}

function scorecardOf(raw: unknown): DebriefScorecard | null {
  if (!isObject(raw)) return null
  const id = whole(raw.participant_id)
  const name = text(raw.name)
  if (id === null || !name) return null
  const submitted = raw.status === 'submitted'
  return {
    participant_id: id,
    name,
    kind: text(raw.kind) ?? 'employee',
    status: submitted ? 'submitted' : 'draft',
    // a draft carries no words: the server never sends them, and nothing here would read them
    ...(submitted
      ? {
          recommendation: recommendationOf(raw.recommendation),
          recommendation_label: text(raw.recommendation_label),
          criteria: listOf(raw.criteria).flatMap((entry) => {
            const label = isObject(entry) ? text(entry.name) : null
            return isObject(entry) && label
              ? [{ key: text(entry.key) ?? label, name: label, level: levelOf(entry.level), level_word: text(entry.level_word), required_level: whole(entry.required_level), note: typeof entry.note === 'string' ? entry.note : '' }]
              : []
          }),
          comments: typeof raw.comments === 'string' ? raw.comments : '',
          strengths: typeof raw.strengths === 'string' ? raw.strengths : '',
          concerns: typeof raw.concerns === 'string' ? raw.concerns : '',
          edited: raw.edited === true,
          submitted_at: text(raw.submitted_at),
          entered_by: text(raw.entered_by),
        }
      : {}),
  }
}

function legacyOf(raw: unknown): DebriefLegacyFeedback | null {
  if (!isObject(raw)) return null
  const id = whole(raw.id)
  if (id === null) return null
  return {
    id,
    author: text(raw.author) ?? 'Author not recorded',
    recommendation: text(raw.recommendation),
    recommendation_label: text(raw.recommendation_label),
    criteria: listOf(raw.criteria).flatMap((entry) => {
      const label = isObject(entry) ? text(entry.name) : null
      return isObject(entry) && label ? [{ name: label, score: typeof entry.score === 'number' ? entry.score : null, scale: whole(entry.scale) ?? 10 }] : []
    }),
    strengths: typeof raw.strengths === 'string' ? raw.strengths : '',
    concerns: typeof raw.concerns === 'string' ? raw.concerns : '',
    comments: typeof raw.comments === 'string' ? raw.comments : '',
    written_on: text(raw.written_on),
  }
}

/** The debrief as the screen draws it: copied key by key. */
export function normaliseDebrief(data: unknown, interviewId: number): InterviewDebrief {
  if (!isObject(data)) throw new Error('This interview could not be read.')
  const interview: Loose = isObject(data.interview) ? data.interview : {}
  const pack: Loose = isObject(data.candidate_pack) ? data.candidate_pack : {}
  const application: Loose = isObject(pack.application) ? pack.application : {}
  const counts: Loose = isObject(data.counts) ? data.counts : {}
  const scale: ScaleWord[] = listOf(data.scale).flatMap((entry) => {
    const level = isObject(entry) ? levelOf(entry.level) : null
    const word = isObject(entry) ? text(entry.word) : null
    return level !== null && word ? [{ level, word }] : []
  })

  return {
    ready: data.ready === true,
    interview: {
      id: whole(interview.id) ?? interviewId,
      interview_no: whole(interview.interview_no),
      date: text(interview.date),
      time: text(interview.time),
      duration_minutes: whole(interview.duration_minutes),
      status: text(interview.status) ?? 'Scheduled',
      status_key: interview.status_key === 'cancelled' || interview.status_key === 'completed' ? interview.status_key : 'scheduled',
      location: text(interview.location),
      panel: [],
      mode: text(interview.mode),
      meeting_link: text(interview.meeting_link),
      instructions: text(interview.instructions),
    },
    candidate: { name: text(application.name) ?? 'Candidate', job_title: text(application.job_title) },
    participants: listOf(data.participants).map(participantOf).filter((item): item is DebriefParticipant => item !== null),
    scorecards: listOf(data.scorecards).map(scorecardOf).filter((item): item is DebriefScorecard => item !== null),
    criteria: listOf(data.criteria).flatMap((entry) => {
      const key = isObject(entry) ? text(entry.key) : null
      const name = isObject(entry) ? text(entry.name) : null
      return isObject(entry) && key && name ? [{ key, name, required_level: whole(entry.required_level) }] : []
    }),
    legacy_feedback: listOf(data.legacy_feedback).map(legacyOf).filter((item): item is DebriefLegacyFeedback => item !== null),
    counts: { expected: whole(counts.expected) ?? 0, submitted: whole(counts.submitted) ?? 0, pending: whole(counts.pending) ?? 0, overdue: whole(counts.overdue) ?? 0 },
    scale,
  }
}

function assertIds(...ids: number[]): void {
  for (const id of ids) if (!Number.isInteger(id) || id <= 0) throw new Error('That interview could not be identified.')
}

/** The body HR sends to POST /evaluation for a scorecard FOR somebody: the names the old route knows, plus the interview and the person. */
function onBehalfBody(interviewId: number, participantId: number, status: 'draft' | 'submitted', input: ScorecardInput): Record<string, unknown> {
  return {
    interview_id: interviewId,
    participant_id: participantId,
    status,
    ratings: input.ratings.map((rating) => ({ key: rating.key, level: rating.level, note: rating.note })),
    recommendation: input.recommendation,
    comments: input.comments,
    strengths: input.strengths,
    concerns: input.concerns,
  }
}

export const interviewDebriefService = {
  /** GET /interview-schedules/{id}/brief - 404 for an interview of another organisation (the one not-found), 403 for a person HR routes refuse. */
  async get(interviewId: number): Promise<InterviewDebrief> {
    assertIds(interviewId)
    const response = await apiClient.get<{ status: boolean | number; message?: string; data?: unknown }>(`/interview-schedules/${interviewId}/brief`)
    if (!response || response.status === false || response.status === 0) throw new Error(response?.message || 'The server did not accept that request.')
    return normaliseDebrief(response.data, interviewId)
  },

  /** One of the three actions on a person; the server's own sentence comes back ("Sent back. The interviewer can change it and submit it again."). */
  async act(interviewId: number, participantId: number, action: ParticipantAction, note?: string): Promise<{ message: string; changed: boolean }> {
    assertIds(interviewId, participantId)
    const body = action === 'waive' && note && note.trim() !== '' ? { note: note.trim() } : {}
    const response = await apiClient.post<{ status: boolean | number; message?: string; data?: { changed?: boolean } }>(`/interview-schedules/${interviewId}/participants/${participantId}/${action}`, body)
    if (!response || response.status === false || response.status === 0) throw new Error(response?.message || 'The server did not accept that request.')
    return { message: response.message ?? 'Done.', changed: response.data?.changed === true }
  },

  /** HR typing a scorecard FOR a person on the panel, as an InterviewTransport (the person stays the author; HR is the typist). Autosave is off for this door: HR presses the buttons. */
  transportFor(interviewId: number, participantId: number): InterviewTransport {
    return {
      save: async (input) => normaliseAnswer(await apiClient.post('/evaluation', onBehalfBody(interviewId, participantId, 'draft', input))),
      submit: async (input) => normaliseAnswer(await apiClient.post('/evaluation', onBehalfBody(interviewId, participantId, 'submitted', input))),
    }
  },
}
