/**
 * "My interviews": the interviews an employee is on, and the brief of each (Talent interviewer programme, wave 1, 26 Dec 2026).
 *
 * Mirrors GET /api/me/talent/interviews, /interviews/{id} and /interviews/{id}/resume-link (hp_erp App\Http\Controllers\Api\Me\MyTalentInterviewsController, App\Services\Talent\InterviewBrief).
 * The candidate part is the INTERVIEWER pack of App\Services\Talent\CandidatePack: a band, the gaps and the probes, never a mark. There is no salary, e-mail, mobile, offer, note, recruiter or
 * another interviewer's scorecard anywhere in these shapes, because the server does not send them; nothing here reads a field that would carry one.
 *
 * Every key a newer server may add is optional on purpose: the screens print what is there and draw nothing for what is not, and an older server (no `interviews` route, no `verdict`) is an
 * empty or "not available" state, never a crash.
 */

/** What the interviewer is told about an interview's state. The hiring side's own words (Selected, Rejected ...) never reach them: the server turns them into `completed`. */
export type InterviewStatusKey = 'scheduled' | 'completed' | 'cancelled'

/** `upcoming` is still to come (not cancelled, not finished, today or later); everything else is `earlier`. */
export type InterviewGroup = 'upcoming' | 'earlier'

/** One row of the list. */
export interface MyInterviewRow {
  interview_id: number
  candidate_name: string
  job_title: string | null
  /** "2027-01-12", or null for an interview with no date yet. */
  date: string | null
  /** "10:30" (24-hour), or null. */
  time: string | null
  /** "Scheduled", "Completed" or "Cancelled": the words to print. */
  status: string
  status_key: InterviewStatusKey
  /** "Interview N": the interview counter of this candidate. */
  interview_no: number | null
  group: InterviewGroup
  /** Wave 2: where the person stands on it (`pending`, `submitted`, `did_not_attend`, `waived`); absent from a server that cannot say. */
  feedback_state?: string
  /** The interview is over and the person's scorecard is not in. */
  feedback_due?: boolean
  /** ...and it ended more than a day ago. */
  overdue?: boolean
}

/** The whole list, every page of it. */
export interface MyInterviewList {
  interviews: MyInterviewRow[]
  total: number
  counts: { upcoming: number; earlier: number; feedback_due?: number }
  /** True when the server had more pages than this screen asks for in one go. */
  truncated: boolean
}

/** A person on the panel, by display name only. */
export interface InterviewPanelMember {
  name: string
  is_me: boolean
}

/** The interview's own facts. */
export interface InterviewFacts {
  id: number
  interview_no: number | null
  date: string | null
  time: string | null
  duration_minutes: number | null
  status: string
  status_key: InterviewStatusKey
  location: string | null
  panel: InterviewPanelMember[]
  /** Wave 2 (the schedule form): `in_person`, `video` or `phone`; null before then. */
  mode?: string | null
  meeting_link?: string | null
  /** What HR wrote for the panel; null before wave 2. */
  instructions?: string | null
}

/** How a test went, in a word: the server turns the marks into one of these. */
export type RoundBand = 'strong' | 'meets' | 'borderline' | 'below' | 'pending'

export interface BriefCompetency {
  competency_id: number
  name: string
  required_level: number | null
  level: number | null
  /** How many levels short of the requirement (0 = met); null = not measured yet or no requirement. */
  gap: number | null
  mandatory: boolean
}

/** Topics to explore for a competency the candidate is below the requirement on. */
export interface BriefProbe {
  competency: string
  topics: string[]
}

export interface BriefRound {
  round_no: number
  name: string
  kind: 'simple' | 'competency' | string
  /** `invited`, `started`, `submitted` or `graded`. */
  state: string
  band: RoundBand
  competencies: BriefCompetency[]
  probes: BriefProbe[]
}

export interface BriefProfile {
  experience: string | null
  education: string | null
  skills: string[]
  certifications: string[]
  current_location: string | null
  employment_type: string | null
}

/** The shortlist decision: its word, and (only once the person's OWN scorecard is submitted) why, who decided it and when. */
export interface BriefVerdict {
  value: 'advance' | 'hold' | 'decline' | null
  label: string | null
  reason?: string | null
  decided_by?: string | null
  decided_on?: string | null
}

export interface BriefOtherInterview {
  interview_no: number
  date: string | null
  time: string | null
  status: string
  is_mine: boolean
}

/** The candidate pack for the interviewer audience, as the brief carries it. */
export interface InterviewerPack {
  pack_version?: number
  audience?: string
  generated_at?: string
  application: {
    id: number
    name: string
    job_title: string | null
    department: string | null
    applied_on: string | null
    stage: string | null
    profile: BriefProfile
  }
  resume: { has_file: boolean }
  screening: { summary: { strengths: string[]; gaps: string[] } }
  assessment: { rounds_total: number; complete: boolean; rounds: BriefRound[] }
  /** null on a server that has no shortlist decision yet. */
  verdict: BriefVerdict | null
  interviews: BriefOtherInterview[]
}

/** GET /me/talent/interviews/{id}. `my_scorecard`, `others` and `feedback_state` are what wave 2 fills: null / "not_available_yet" on a server that cannot keep scorecards yet. */
export interface MyInterviewBrief {
  interview: InterviewFacts
  candidate_pack: InterviewerPack
  my_scorecard: MyScorecard | null
  others: OthersBlock | null
  feedback_state: string
}

/* ------------------------------------------------------------------ *
 * The scorecard (Talent interviewer programme, wave 2, slice S4)
 * ------------------------------------------------------------------ */

/** The overall recommendation: four labelled choices, stored as these words. */
export type RecommendationValue = 'strong_no' | 'no' | 'yes' | 'strong_yes'

/** `none`: nothing saved yet; `draft`: saved, not submitted; `submitted`: it is in (it can be amended for a while, then it is locked). */
export type ScorecardStatus = 'none' | 'draft' | 'submitted'

/** One thing to rate. `level` is 1 to 5 in the organisation's own words (`scale`), or null for "Not assessed". */
export interface ScorecardCriterion {
  key: string
  name: string
  level: number | null
  /** The level the role asks for, when the criterion is a competency of the role. */
  required_level: number | null
  note: string
  /** What each level looks like for THIS competency, in the organisation's own words (only for a competency criterion that has them). */
  anchors?: Record<number, string>
}

/** The organisation's word for a level. */
export interface ScaleWord {
  level: number
  word: string
}

export interface RecommendationChoice {
  value: RecommendationValue
  label: string
}

/** The form a person fills in for ONE interview, and where it stands. */
export interface MyScorecard {
  /** May they write now? Not before the interview starts, not for a cancelled one, not if they said they did not attend or were excused. */
  available: boolean
  /** Why not: `not_started`, `no_date`, `cancelled`, `did_not_attend`, `waived`, `removed`, `locked` or `not_ready`. */
  reason: string | null
  message: string | null
  status: ScorecardStatus
  scale: ScaleWord[]
  recommendations: RecommendationChoice[]
  criteria: ScorecardCriterion[]
  recommendation: RecommendationValue | null
  comments: string
  strengths: string
  concerns: string
  submitted_at: string | null
  /** True after a change inside the amend window: the screen says "Edited". */
  edited: boolean
  can_amend: boolean
  locked: boolean
  /** Somebody in HR typed it for them. */
  entered_by_hr: boolean
  min_comment: number
  edit_window_hours: number
  /** The interview is over and nothing of theirs is in. */
  feedback_due: boolean
  /** ...and it ended more than a day ago. */
  overdue: boolean
}

/** One of the OTHER interviewers' submitted scorecards, drawn only when the server sends it (after the person's own is in). Names and words, never an id or an address. */
export interface OtherScorecard {
  name: string
  kind: string
  recommendation: RecommendationValue | null
  recommendation_label: string | null
  criteria: Array<{ key: string; name: string; level: number | null; level_word: string | null; required_level: number | null; note: string }>
  comments: string
  strengths: string
  concerns: string
  edited: boolean
}

/** What the person may know of the others: always a count; the scorecards only when `visible`. */
export interface OthersBlock {
  visible: boolean
  submitted: number
  total: number
  scorecards: OtherScorecard[]
}

/** What the form sends, whole, for a draft and for a submission. */
export interface ScorecardInput {
  ratings: Array<{ key: string; level: number | null; note: string }>
  recommendation: RecommendationValue | null
  comments: string
  strengths: string
  concerns: string
}

/** What a save, a submission or an attendance answer returns: the sentence to show and the form as it now stands. */
export interface ScorecardAnswer {
  message: string
  changed: boolean
  scorecard: MyScorecard | null
}

/** How the shared form talks to a server: the employee door (`/me/talent/interviews/...`), HR on behalf of somebody, and later an outside guest. The components know nothing of the transport. */
export interface InterviewTransport {
  save(input: ScorecardInput): Promise<ScorecardAnswer>
  submit(input: ScorecardInput): Promise<ScorecardAnswer>
  /** `attended` false: "I did not attend"; true: "I did attend after all". Absent where the door has no such thing. */
  attendance?(attended: boolean): Promise<ScorecardAnswer>
}

/** GET /me/talent/interviews/{id}/resume-link: a signed address that works for a few minutes. */
export interface InterviewResumeLink {
  url: string
  expires_at: string
}

/* ------------------------------------------------------------------ *
 * The HR side: the debrief of one interview (GET /interview-schedules/{id}/brief, admin / HR / recruiter)
 * ------------------------------------------------------------------ */

/** One person on an interview and where they stand. `scorecard` says whether anything is saved; a draft's words are never sent, even to HR. */
export interface DebriefParticipant {
  id: number
  name: string
  kind: string
  /** The person's own state: `active`, `did_not_attend`, `waived` or `removed`. */
  state: string
  state_note: string | null
  /** `submitted`, `pending`, `did_not_attend`, `waived` or `removed`. */
  feedback_state: string
  overdue: boolean
  scorecard: ScorecardStatus
  submitted_at: string | null
  edited: boolean
}

/** A scorecard as HR reads it: the others' shape, with the participant it belongs to (a draft carries no words at all). */
export interface DebriefScorecard extends Omit<OtherScorecard, 'criteria' | 'recommendation_label' | 'recommendation' | 'comments' | 'strengths' | 'concerns' | 'edited'> {
  participant_id: number
  status: 'submitted' | 'draft'
  recommendation?: RecommendationValue | null
  recommendation_label?: string | null
  criteria?: OtherScorecard['criteria']
  comments?: string
  strengths?: string
  concerns?: string
  edited?: boolean
  submitted_at?: string | null
  /** The name of the person who typed it for the author, when somebody did. */
  entered_by?: string | null
}

/** Feedback from before scorecards had an author: read-only, "Author not recorded". */
export interface DebriefLegacyFeedback {
  id: number
  author: string
  recommendation: string | null
  recommendation_label: string | null
  criteria: Array<{ name: string; score: number | null; scale: number }>
  strengths: string
  concerns: string
  comments: string
  written_on: string | null
}

export interface InterviewDebrief {
  /** False on a server that has not run the two database updates: the facts and the candidate are there, the rest is empty. */
  ready: boolean
  interview: InterviewFacts
  /** The candidate, as HR reads them. Only the name and the role are drawn here. */
  candidate: { name: string; job_title: string | null }
  participants: DebriefParticipant[]
  scorecards: DebriefScorecard[]
  /** The rows of the matrix: the criteria of the scorecards, in the order they were first seen. */
  criteria: Array<{ key: string; name: string; required_level: number | null }>
  legacy_feedback: DebriefLegacyFeedback[]
  counts: { expected: number; submitted: number; pending: number; overdue: number }
  scale: ScaleWord[]
}

/** The three things HR may do about one person's scorecard. */
export type ParticipantAction = 'send-back' | 'waive' | 'resolve'
