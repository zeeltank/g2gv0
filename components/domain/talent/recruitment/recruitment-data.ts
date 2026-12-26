import { DEFAULT_WORDS, type HiringStageEntry } from '@/lib/master-setup/hiring-stages'
import type { HiringStageKey } from '@/types/master-setup'

export type CandidateStage = 'Applied' | 'Screened' | 'Assessment' | 'Interview' | 'Offer' | 'Hired' | 'Rejected'
export type RequisitionStatus = 'Open' | 'Pending' | 'Closed'
export type JobStatus = 'Open' | 'Closed'
export type InterviewStatus = 'Scheduled' | 'Completed' | 'Cancelled'
export type OfferStatus = 'Draft' | 'Sent' | 'Accepted' | 'Declined' | 'Expired'

export interface Candidate {
  id: string
  jobId?: string
  name: string
  role: string
  jobOpening: string
  stage: CandidateStage
  source: string
  recruiter: string
  recruiterInitials: string
  location: string
  experience: string
  noticePeriod: string
  expectedCtc: string
  resume: string
  appliedOn: string
  lastUpdated: string
  starred: boolean
  email: string
  phone: string
  avatar?: string
  rating?: number | string
  skills?: string
  status?: string
  department?: string
  /**
   * The recruiter assigned to this application (Assign recruiter on the Candidates table): their user id and their NAME, both null when nobody is. This is not
   * `recruiter` above, which is what the screen prints: on a server that has no assignment yet, that falls back to the job's creator.
   */
  recruiterId: string | null
  recruiterName: string | null
  /** The tags put on this application (Add tag on the Candidates table); an empty list when there are none. */
  tags: string[]
  /**
   * Whether this candidate's consent to keep their details is on file, as the server's own list says (finish run D7). READ ONLY: never written, defaulted or assumed here. Null is a row
   * the server said nothing about (a server that does not know the field, or a row that came only from the application list).
   */
  consentStatus?: 'recorded' | 'not_recorded' | null
}

export interface Requisition {
  id: string
  title: string
  department: string
  location: string
  headcount: number
  filled: number
  status: RequisitionStatus
  /** The creator's NAME, or an em dash when the id could not be resolved. */
  createdBy: string
  createdOn: string
  /** 'Not set' when the posting states no priority: an unstated priority is not Medium. */
  priority: 'Critical' | 'High' | 'Medium' | 'Low' | 'Not set'
  /** The internal sign-off, when talent.recruitment.requisition has an active chain. */
  approval?: { pending: boolean; step_name: string | null; approver_role: string | null; step: number | null; of: number | null } | null
}

export interface JobOpening {
  id: string
  title: string
  department: string
  location: string
  /** The posting's own employment type (Full-Time, Contract...), not a constant. */
  employmentType: string
  status: JobStatus
  applications: number
  postedOn: string
  closingDate: string
}

export interface Interview {
  id: string
  candidateName: string
  jobTitle: string
  /** Interviewer NAMES (an em dash where an id could not be resolved), never user ids. */
  interviewers: string[]
  scheduledAt: string
  duration: string
  /** Where it happens: the room, address or meeting link that was entered. */
  location: string
  status: InterviewStatus
  /** From the schedule's own round_no; null when the row carries none. */
  round: number | null
  /** Why HR cancelled it (finish run D2): set only on a Cancelled interview, null otherwise or when the server has not kept it. */
  cancelReason: string | null
  /** Wave 2: who is on it and where each stands on the scorecard; empty from a server that cannot say. */
  participants: Array<{ id: number; name: string; kind: string; feedbackState: string; overdue: boolean; accessState: string | null; opened: boolean }>
  /** Wave 2: how many of the people who are asked have submitted, and how many are asked. Null when the server cannot say. */
  scorecards: { submitted: number; total: number } | null
}

export interface Offer {
  id: string
  candidateName: string
  jobTitle: string
  ctc: string
  joiningDate: string
  status: OfferStatus
  /** The report manager's NAME (an em dash when unknown). It is NOT the approver. */
  reportsTo: string
  sentOn: string
  /** The internal sign-off, when talent.recruitment.offer has an active chain. */
  approval?: { pending: boolean; step_name: string | null; approver_role: string | null; step: number | null; of: number | null } | null
}

/**
 * The columns of the board, in their fixed order. The label of each is the DEFAULT word (the owner's seven, from Master setup > Hiring stages): the organisation's own words come from
 * the server and override these (`stageLabelsOf` and `pipelineStagesWith` below), and a server that does not answer leaves exactly these on screen.
 */
export const PIPELINE_STAGES: { id: CandidateStage; label: string; color: string }[] = [
  { id: 'Applied', label: DEFAULT_WORDS.applied, color: 'bg-muted-foreground/20' },
  { id: 'Screened', label: DEFAULT_WORDS.screened, color: 'bg-primary/20' },
  { id: 'Assessment', label: DEFAULT_WORDS.assessment, color: 'bg-warning/20' },
  { id: 'Interview', label: DEFAULT_WORDS.interview, color: 'bg-primary/30' },
  { id: 'Offer', label: DEFAULT_WORDS.offer, color: 'bg-success/20' },
  { id: 'Hired', label: DEFAULT_WORDS.hired, color: 'bg-success/30' },
]

export function canProgressCandidate(candidate: Pick<Candidate, 'stage'>) {
  return candidate.stage !== 'Offer' && candidate.stage !== 'Hired'
}

/**
 * The stages this screen names (`Applied`, `Screened`, ...) and the key the server gives each one (`applied`, `screened`, ...). The stages, their order and what each one means are
 * fixed; only the WORD on a column, a badge or a count is the organisation's.
 */
export const STAGE_KEY_OF: Readonly<Record<CandidateStage, HiringStageKey>> = {
  Applied: 'applied',
  Screened: 'screened',
  Assessment: 'assessment',
  Interview: 'interview',
  Offer: 'offer',
  Hired: 'hired',
  Rejected: 'rejected',
}

export const STAGE_OF_KEY: Readonly<Record<HiringStageKey, CandidateStage>> = {
  applied: 'Applied',
  screened: 'Screened',
  assessment: 'Assessment',
  interview: 'Interview',
  offer: 'Offer',
  hired: 'Hired',
  rejected: 'Rejected',
}

/** The word each stage is shown with. */
export type StageLabels = Readonly<Record<CandidateStage, string>>

/** The words in use until the server says otherwise: the owner's seven. A call that fails leaves exactly these on screen. */
export const DEFAULT_STAGE_LABELS: StageLabels = {
  Applied: DEFAULT_WORDS.applied,
  Screened: DEFAULT_WORDS.screened,
  Assessment: DEFAULT_WORDS.assessment,
  Interview: DEFAULT_WORDS.interview,
  Offer: DEFAULT_WORDS.offer,
  Hired: DEFAULT_WORDS.hired,
  Rejected: DEFAULT_WORDS.rejected,
}

/** The word of each stage from the server's list; a stage the list gives no word for, or no list at all, keeps its default word. With every word at its default it is `DEFAULT_STAGE_LABELS` itself. */
export function stageLabelsOf(entries: readonly HiringStageEntry[] | null | undefined): StageLabels {
  if (!entries) return DEFAULT_STAGE_LABELS

  const words: Record<CandidateStage, string> = { ...DEFAULT_STAGE_LABELS }

  for (const entry of entries) words[STAGE_OF_KEY[entry.key]] = entry.label

  return (Object.keys(words) as CandidateStage[]).every((stage) => words[stage] === DEFAULT_STAGE_LABELS[stage]) ? DEFAULT_STAGE_LABELS : words
}

/** `PIPELINE_STAGES` with the organisation's words on its columns. With the default words it is `PIPELINE_STAGES` itself. */
export function pipelineStagesWith(labels: StageLabels = DEFAULT_STAGE_LABELS): typeof PIPELINE_STAGES {
  return labels === DEFAULT_STAGE_LABELS ? PIPELINE_STAGES : PIPELINE_STAGES.map((stage) => ({ ...stage, label: labels[stage.id] }))
}

/** The line under "Applications": today's wording while the first stage keeps its standard word, else the count by the organisation's own word ("5 in New"). */
export function newlyAppliedLine(count: number, labels: StageLabels): string {
  return labels.Applied === DEFAULT_STAGE_LABELS.Applied ? `${count} newly applied` : `${count} in ${labels.Applied}`
}

/** The line under "In Pipeline": today's wording while the interview stage keeps its standard word, else the count by the organisation's own word ("2 in Meeting"). */
export function interviewingLine(count: number, labels: StageLabels): string {
  return labels.Interview === DEFAULT_STAGE_LABELS.Interview ? `${count} interviewing` : `${count} in ${labels.Interview}`
}
