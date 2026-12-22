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

export const PIPELINE_STAGES: { id: CandidateStage; label: string; color: string }[] = [
  { id: 'Applied', label: 'Applied', color: 'bg-muted-foreground/20' },
  { id: 'Screened', label: 'Screened', color: 'bg-primary/20' },
  { id: 'Assessment', label: 'Assessment', color: 'bg-warning/20' },
  { id: 'Interview', label: 'Interview', color: 'bg-primary/30' },
  { id: 'Offer', label: 'Offer', color: 'bg-success/20' },
  { id: 'Hired', label: 'Hired', color: 'bg-success/30' },
]

export function canProgressCandidate(candidate: Pick<Candidate, 'stage'>) {
  return candidate.stage !== 'Offer' && candidate.stage !== 'Hired'
}
