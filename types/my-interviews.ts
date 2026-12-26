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
}

/** The whole list, every page of it. */
export interface MyInterviewList {
  interviews: MyInterviewRow[]
  total: number
  counts: { upcoming: number; earlier: number }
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

/** The shortlist decision, label only (the reason and who decided are not sent in this release). */
export interface BriefVerdict {
  value: 'advance' | 'hold' | 'decline' | null
  label: string | null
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

/** GET /me/talent/interviews/{id}. The two scorecard places stay null until the scorecard arrives. */
export interface MyInterviewBrief {
  interview: InterviewFacts
  candidate_pack: InterviewerPack
  my_scorecard: null
  others: null
  feedback_state: string
}

/** GET /me/talent/interviews/{id}/resume-link: a signed address that works for a few minutes. */
export interface InterviewResumeLink {
  url: string
  expires_at: string
}
