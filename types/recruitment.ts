export type LaravelId = number | string

export interface TalentListResponse<T> { message?: string; data: T[] }
export interface TalentItemResponse<T> {
  message?: string
  data: T
  status?: number | boolean
  success?: boolean
}

/**
 * One step of the organisation's ladder of grades and designations (Master setup > Designations and grades), as the posting list hands it over: `code` is the server's own name for
 * the step and never changes once saved; `grade` is the word of the grade; `designation` is the step's designation, or null when the step has none (that step can only be a grade).
 */
export interface GradeLadderStep {
  code: string
  grade: string
  designation: string | null
}

/** GET /job-postings: the rows, and beside them the caller's own ladder, which is EMPTY until the organisation saves one (and absent from a server that does not know it yet). */
export interface JobPostingListResponse extends TalentListResponse<JobPostingApi> {
  grade_ladder?: GradeLadderStep[]
}

export interface JobPostingApi {
  /** On-site, Hybrid or Remote. Null means not stated, never On-site. */
  work_mode?: string | null
  id: LaravelId
  title: string
  department_id: LaravelId
  department_name?: string | null
  location: string
  employment_type: string
  experience?: string | null
  education?: string | null
  priority_level?: string | null
  positions: number
  min_salary?: string | number | null
  max_salary?: string | number | null
  start_date?: string | null
  end_date?: string | null
  deadline?: string | null
  skills?: string | null
  certifications?: string | null
  benefits?: string | null
  description?: string | null
  /**
   * The column is ENUM('Active','Draft','Closed','Inactive','Requested') and the
   * server returns it CAPITALISED, while the write rule accepts only the lowercase
   * active|inactive|draft|closed. Read it case-insensitively (see
   * lib/recruitment-vocabulary.ts: normalisePostingStatus). 'Requested' is set only
   * by the approval chain and is never sent by a client.
   */
  status: string
  /** A tbluser id, nullable: who the hire will report to. Sent as hiring_manager_id on write. */
  hiring_manager_id?: number | string | null
  /**
   * The grade and the designation the hire is for (finish run D4, 24 Dec 2026). The two ids are CODES of steps of the organisation's ladder, strings and never numbers, null when the
   * posting states none; the two names are the words of those steps in the caller's own ladder, null when there is no code or the ladder no longer has that step.
   */
  designation_id?: string | null
  grade_id?: string | null
  designation_name?: string | null
  grade_name?: string | null
  created_at?: string | null
  updated_at?: string | null
  created_by?: LaravelId | null
}

export interface JobApplicationApi {
  id: LaravelId
  job_id: LaravelId
  first_name: string
  middle_name?: string | null
  last_name: string
  email: string
  mobile: string
  current_location?: string | null
  employment_type?: string | null
  experience?: string | null
  education?: string | null
  current_salary?: string | number | null
  expected_salary?: string | number | null
  skills?: string | null
  certifications?: string | null
  resume_path?: string | null
  photo?: string | null
  candidate_photo?: string | null
  profile_url?: string | null
  qualification?: string | null
  applied_date?: string | null
  status: string
  job_title?: string | null
  position?: string | null
  created_at?: string | null
  updated_at?: string | null
  created_by?: LaravelId | null
  source?: string | null
  recruiter_id?: LaravelId | null
  recruiter_name?: string | null
}

export type RecruitmentKanbanStage = 'Applied' | 'Screened' | 'Assessment' | 'Interview' | 'Offer' | 'Hired'

export interface CandidateKanbanApi extends JobApplicationApi {
  candidate_id: LaravelId
  candidate_name: string
  position_id?: LaravelId | null
  position?: string | null
  name?: string | null
  job?: { title?: string | null } | null
  job_posting?: { title?: string | null } | null
  job_title?: string | null
  department_id?: LaravelId | null
  department_name?: string | null
  recruiter_id?: LaravelId | null
  recruiter_name?: string | null
  source?: string | null
  avatar?: string | null
  stage: RecruitmentKanbanStage
  rating?: number | string | null
  screening_completed?: boolean | number
  competency_match?: number | null
  overall_fit_score?: number | null
  ranking_score?: number | null
  cultural_fit?: string | number | null
  predicted_success?: string | null
  interview_id?: LaravelId | null
  interview_date?: string | null
  interview_time?: string | null
  interview_status?: string | null
  offer_id?: LaravelId | null
  offer_status?: string | null
  offer_salary?: string | number | null
  joining_date?: string | null
  /**
   * Whether the candidate's consent to keep their details is on file (finish run D7, 24 Dec 2026): 'recorded' or 'not_recorded'. READ ONLY: this screen never writes, defaults or
   * assumes a consent. Absent from a server that does not know it yet, which is how the screen knows to leave the Consent filter out.
   */
  consent_status?: 'recorded' | 'not_recorded' | null
}

/**
 * The figures GET /candidate adds beside its rows (finish run D7). They count EVERY row of the list, before any filter, so they do not move when the Consent filter is switched.
 * The rows are per APPLICATION; `consent_not_recorded_people` is the per-PERSON figure (a candidate with three applications counts once), and may be absent.
 */
export interface CandidateConsentSummaryApi {
  total: number
  consent_not_recorded_count: number
  consent_recorded_count: number
  consent_not_recorded_people?: number
}

export interface CandidateKanbanResponse {
  success: boolean
  message?: string
  data: CandidateKanbanApi[]
  summary?: CandidateConsentSummaryApi
  stage_counts: Record<RecruitmentKanbanStage, number>
  total: number
  filters?: {
    jobs?: Array<{ id: LaravelId; label: string }>
    recruiters?: Array<{ id: LaravelId; label: string }>
    locations?: string[]
    sources?: string[]
  }
}

export interface InterviewApi {
  id: LaravelId
  job_id: LaravelId
  applicant_id: LaravelId
  round_no?: number | null
  interview_date?: string | null
  time?: string | null
  duration?: string | number | null
  location?: string | null
  interviewer_id?: LaravelId[] | string | null
  panel_id?: LaravelId | null
  panel_name?: string | null
  status: string
  title?: string | null
  candidate_name?: string | null
  first_name?: string | null
  last_name?: string | null
  additional_notes?: string | null
  /** Set on an interview HR cancelled (finish run D2): the status reads Cancelled, and these say why, by whom and when. Absent from a server that has not been given the columns. */
  cancel_reason?: string | null
  cancelled_by?: LaravelId | null
  cancelled_at?: string | null
  /** Wave 2 (the schedule form): how it is held (`in_person`, `video` or `phone`), where to join, and what HR tells the panel. Absent from a server that has not been given the columns. */
  mode?: string | null
  meeting_link?: string | null
  instructions?: string | null
  /** Wave 2: who is on the interview and where each stands on the scorecard. Absent from a server that cannot say. */
  participants?: InterviewParticipantApi[]
}

/** One person on an interview, as the Interviews list says it: a tick for a submitted scorecard, a dot for one still to come, a clock for one that is late. */
export interface InterviewParticipantApi {
  id: number
  name: string
  kind: string
  /** `submitted`, `pending`, `did_not_attend`, `waived`. */
  feedback_state: string
  overdue: boolean
  /** An outside guest only (wave 3): where their access stands (`active`, `locked`, `expired`, `revoked`) and whether they ever opened it. Nothing secret. */
  access_state?: string
  opened?: boolean
}

/** One interview of GET /pending-feedback on a server that can say who owes a scorecard: the schedule's own columns plus the people who owe one. */
export interface PendingInterviewApi {
  id: LaravelId
  applicant_id?: LaravelId | null
  job_id?: LaravelId | null
  panel_id?: LaravelId | null
  round_no?: number | null
  interview_date?: string | null
  time?: string | null
  status?: string | null
  job_title?: string | null
  candidate_name?: string | null
  panel_name?: string | null
  pending_interviewers: Array<{ participant_id: number; user_id: number | null; name: string; kind: string; overdue: boolean }>
  overdue: boolean
}

/** What POST /interview-schedules/{id}/cancel answers: the candidate goes back to Shortlisted only when this was their only interview on the calendar. */
export interface InterviewCancelResultApi {
  id: LaravelId
  status: string
  cancel_reason: string | null
  cancelled_at: string | null
  candidate_id: LaravelId
  candidate_status: string | null
  candidate_moved_back: boolean
}

/**
 * A draft offer's internal sign-off, when a platform approval chain is
 * active for `talent.recruitment.offer` — null for every offer with no
 * chain configured, which is most of them.
 */
export interface ApprovalStepStatus {
  pending: boolean
  step_name: string | null
  approver_role: string | null
  step: number | null
  of: number | null
}

export interface TalentOfferApi {
  id: LaravelId
  application_id: LaravelId
  job_id: LaravelId
  template_id?: LaravelId | null
  candidate_name?: string | null
  position?: string | null
  candidateEmail?: string | null
  salary?: string | number | null
  start_date?: string | null
  status: string
  /** The report manager: a tbluser id (sometimes a name). Never show it raw. */
  reportmanager?: string | LaravelId | null
  created_at?: string | null
  updated_at?: string | null
  offer_letter_url?: string | null
  approval?: ApprovalStepStatus | null
}

/**
 * What HR gets back from accepting an offer. `invite_link` is set when the new
 * hire's invitation email did not go out (or mail is gated): it is then the ONLY
 * way the person can set a password, so HR must be shown it to hand it over.
 */
export interface OfferAcceptResultApi {
  employee_id?: number
  created?: boolean
  invite_delivered?: boolean
  invite_link?: string | null
  invite_expires_hours?: number | null
}

export interface RequisitionApi {
  id: LaravelId
  title?: string | null
  department_name?: string | null
  department?: string | null
  location?: string | null
  positions?: number | null
  /** What the endpoint actually sends: `hires` is the filled count and `job_level` the priority. `filled` and `priority_level` below are kept only as a fallback. */
  hires?: number | null
  job_level?: string | null
  filled?: number | null
  status?: string | null
  priority_level?: string | null
  /** A numeric user id, not a name. Resolve it against the people the screen already loads. */
  created_by?: string | number | null
  created_at?: string | null
  approval?: ApprovalStepStatus | null
}

export interface RequisitionPage {
  success: boolean
  page: number
  limit: number
  total: number
  data: RequisitionApi[]
}

export interface FunnelResponse {
  success: boolean
  data: Array<{ name: string; value: number }>
}

export interface ScreeningResultApi {
  id: LaravelId
  candidate_id: LaravelId
  competency_match?: number | null
  cultural_fit?: number | null
  skill_gaps?: string[] | null
  strengths?: string[] | null
  deepseek_analysis?: Record<string, unknown> | null
}

export interface CandidateScreeningResponse {
  success: boolean
  candidateId: LaravelId
  competency_match?: number | null
  cultural_fit?: string | number | null
  predicted_success?: string | null
  summary?: string | null
  skill_gaps?: string[]
  strengths?: string[]
  recommendation?: string | null
  ranking_score?: number | null
  skill_match_details?: Array<{
    competency?: string
    matched?: boolean
    extractedSkill?: string
    confidence?: number
    proficiency?: string
  }>
  scoringPipeline?: {
    bert_parsed_resume?: {
      totalSkillsFound?: number
      yearsExperience?: number
      educationLevel?: string
      extractionScore?: number
    }
    competency_scoring?: {
      overallFitScore?: number
      rankingScore?: number
      culturalFitIndex?: number | null
      matchedCompetencies?: number | null
      totalRequired?: number | null
    }
    deepseek_validation?: {
      competency_match?: number
      cultural_fit?: string | number
      predicted_success?: string
      summary?: string
      skill_gaps?: string[]
      strengths?: string[]
      recommendation?: string
      reasoning?: string
    }
    match_percentage?: number
    detailed_matches?: {
      skills_match?: number
      education_match?: number
      experience_match?: number
    } | null
  }
}

export interface CandidateProfileApi {
  application: JobApplicationApi
  screening: CandidateScreeningResponse
}

export interface InterviewPanelApi {
  id: LaravelId
  panel_name: string
  target_positions?: string | null
  description?: string | null
  available_interviewers?: string | LaravelId[] | null
  status: 'available' | 'assigned' | 'inactive' | 'active'
  schedules?: Array<{
    id: LaravelId
    interview_date?: string | null
    time?: string | null
    status?: string | null
  }>
}

export interface FeedbackPayload {
  job_id: LaravelId
  candidate_id: LaravelId
  panel_id: LaravelId
  evaluation_criteria: Array<{ name: string; score: number }>
  recommendation?: string
  key_strengths?: string
  areas_of_concern?: string
  additional_comments?: string
  notes?: string
  /**
   * The column is enum('draft','submitted','approved','rejected','Hired').
   * 'Hired' was missing here and holds the majority of rows - 69 of 124 on
   * the app database, 70 of 124 on live. Capitalised because that is how it
   * is stored; the inconsistent casing is the column's, not something a type
   * can fix.
   */
  status?: 'draft' | 'submitted' | 'approved' | 'rejected' | 'Hired'
}

export interface InterviewerApi {
  id: LaravelId
  name?: string | null
  first_name?: string | null
  last_name?: string | null
  jobrole?: string | null
  job_role?: string | null
  skills?: string[]
  /** Set when the person is an active member of the hiring team whose role can sit on interview panels (Administration > Hiring team); null for everybody else. */
  hiring_team?: { role: string } | null
}

export interface FeedbackApi extends FeedbackPayload {
  id: LaravelId
  candidate_name?: string | null
  job_title?: string | null
  panel_name?: string | null
  created_at?: string | null
  updated_at?: string | null
}

export interface OfferTemplateApi {
  id: LaravelId
  title: string
  module_name?: string | null
  content?: string | null
}

export interface TeamOverviewApi {
  open_positions?: number
  total_applications?: number
  interviews_scheduled?: number
  hired_candidates?: number
  [key: string]: string | number | null | undefined
}

/**
 * The candidate's assessment, as HR sees it on the Screening tab.
 *
 * `qualified` is TRI-STATE and must stay that way: true, false, and null for
 * "not judged yet" — a paper still awaiting human marking is not a fail.
 * Collapsing null to false would show a candidate as rejected while their
 * written answers are still being marked.
 */
export interface CandidateAssessmentResultApi {
  id: number
  status: 'invited' | 'started' | 'submitted' | 'graded' | string
  title: string | null
  score: number | null
  max_score: number | null
  percent: number | null
  /** The pass mark HR set, in MARKS not percent. */
  qualification_marks: number | null
  qualified: boolean | null
  /**
   * How closely the candidate's competency levels match what the role requires, 0 to 100. NULL until the paper is decided and for a paper written from the skills catalogue (it
   * cites no competency, so there is nothing to compare). Absent from a server that does not send it yet.
   */
  fit_percent?: number | null
  /** How the paper was written: from the role's own competencies, or from the skills catalogue. Absent / null: not recorded. */
  strategy?: AssessmentStrategy | null
  /** Per competency the paper measured, mandatory first. EMPTY for a catalogue paper and from a server that does not send it. */
  competencies?: CandidateAssessmentCompetencyApi[]
  invited_at: string | null
  submitted_at: string | null
  graded_at: string | null
  expires_at: string | null
  link_used: boolean
  answers: CandidateAssessmentAnswerApi[]
  /** Which test of the plan this is and the pass mark (in percent) it was held to. Sent by a server that has the round-wise tests. */
  round_no?: number
  attempt_no?: number
  pass_percent?: number | null
  kind?: AssessmentKind | null
  name?: string | null
}

/** How a hiring paper was written (decided when the invitation is sent). */
export type AssessmentStrategy = 'competency' | 'catalogue'

/**
 * One competency of a candidate's paper. `level` and `score_percent` are NULL when it could not be measured yet (an answer still waits for a mark): that is "not measured",
 * never a zero. `required_level` is the level the role asked for when the paper was written; NULL = the role set no bar.
 */
export interface CandidateAssessmentCompetencyApi {
  competency_id: number
  name: string
  required_level: number | null
  level: number | null
  score_percent: number | null
  measured_items: number
  is_mandatory: boolean
}

export interface CandidateAssessmentAnswerApi {
  question_id: number
  format: string
  question: string
  answer: string | null
  /** null means nobody has marked it yet — NOT a zero. */
  score: number | null
  max_score: number
  scored_by: 'auto' | 'ai' | 'human' | string | null
  /** The model's one-sentence reason, so a recruiter overriding a mark can see it. */
  ai_feedback: string | null
}

export interface AssessmentInviteApi {
  application_id: number
  test_id: number
  /** How the paper was written. Absent from a server that does not send it yet. */
  strategy?: AssessmentStrategy
  url: string
  expires_at: string
  email_sent: boolean
  email_error: string | null
  /** Sent by a server that has the round-wise tests: what the press did (a new sitting, a new link on the same one, or a retake) and which test and attempt it was. */
  sitting_id?: number
  mode?: 'new' | 'resend' | 'retake'
  blueprint_id?: number
  round_no?: number | null
  attempt_no?: number | null
  rounds_total?: number
}

/**
 * ROUND-WISE TESTS. A job role has a PLAN of tests (Test 1 of N, Test 2 of N). 'simple' = a paper HR writes (multiple choice); 'competency' = a paper written once from the role's
 * competencies. NULL = a template made before kinds existed (it is read as a competency test).
 */
export type AssessmentKind = 'simple' | 'competency'

/** What the plan card shows of a test's paper. */
export interface AssessmentPaperFiguresApi {
  status: string
  published: boolean
  question_count: number
  total_marks: number
  /** Candidates have been sent this paper: it can only be copied, never changed. */
  locked: boolean
}

export interface AssessmentBlueprintApi {
  id: number
  department_id: number | null
  department_name: string | null
  jobrole_id: number
  jobrole: string | null
  sector: string | null
  title: string | null
  test_types: string[]
  question_count: number
  total_marks: number
  qualification_marks: number
  time_limit_minutes: number | null
  is_active: boolean
  updated_at: string | null
  /** Competencies a paper for this role would be built on (those with skills defined). Absent from a server that does not send it yet. */
  competency_count?: number
  /** How a paper for this role would be written TODAY: 'none' = the role has neither competencies nor a catalogue link, so no exam can be written. */
  strategy_today?: AssessmentStrategy | 'none'
  /** Postings an invitation could match to this template (not deleted, carrying the role). 0 = it can never be used. */
  open_postings?: number
  /** The plan, from a server that has the round-wise tests. */
  round_no?: number
  tests_in_plan?: number
  kind?: AssessmentKind | null
  /** THE pass mark, in percent. */
  pass_percent?: number | null
  weight?: number
  /** "Move on automatically": a clear pass starts the next test. Nobody is rejected by it. */
  auto_advance?: boolean
  valid_days?: number
  paper_test_id?: number | null
  paper?: AssessmentPaperFiguresApi | null
  /** Candidates sent this test: once there are any it can be paused but not removed or moved. */
  sittings?: number
  open_sittings?: number
}

export interface AssessmentBlueprintPayload {
  id?: number
  department_id?: number | null
  jobrole_id: number
  title?: string | null
  test_types: string[]
  question_count: number
  total_marks: number
  /** The pass mark in MARKS (the old screen). A server that has the round-wise tests takes `pass_percent` instead and works the marks out. */
  qualification_marks?: number
  time_limit_minutes?: number | null
  is_active?: boolean
  round_no?: number
  kind?: AssessmentKind
  pass_percent?: number
  weight?: number
  auto_advance?: boolean
  valid_days?: number
}

/** One question of a hand-written paper, as the editor holds it and as the server stores it (multiple choice only). */
export interface AssessmentPaperQuestionApi {
  id?: number
  format?: string
  question_text: string
  options: string[]
  correct_option: string | null
  max_score: number
  /** What a question written from the role's competencies says it is about (null for one written by hand). */
  about?: { item: string; competency: string | null; required_level: number | null } | null
}

export interface AssessmentPaperApi {
  test_id: number
  title: string | null
  instructions: string | null
  status: string
  published: boolean
  written_by: 'person' | 'model'
  question_count: number
  total_marks: number
  test_total_marks: number
  /** The questions add up to the test's total marks: only then can the paper be published. */
  marks_match: boolean
  /** Sat by a candidate: immutable. Saving it makes a new version. */
  locked: boolean
  questions: AssessmentPaperQuestionApi[]
}

export interface AssessmentPaperResponseApi {
  blueprint_id: number
  round_no: number
  kind: AssessmentKind | null
  total_marks: number
  rounds_ready: boolean
  paper: AssessmentPaperApi | null
}

export interface AssessmentPaperSavePayload {
  title?: string
  instructions?: string
  questions: Array<{ question_text: string; options: string[]; correct_option: string; max_score: number }>
}

export interface AssessmentPaperResultApi {
  paper: AssessmentPaperApi | null
  copied?: boolean
  published?: boolean
  generated?: boolean
}

export interface AssessmentCopyPlanResultApi {
  blueprint_ids: number[]
  jobrole_id: number
  papers_copied: number
  papers_to_write: number
}

/** What HR can do with a row of the results: send the same link again, let them sit it again, or send the next test (a passed test whose next one has not gone out). */
export interface CandidateAssessmentRowActionsApi {
  resend: boolean
  retake: boolean
  next: { blueprint_id: number; round_no: number; title: string | null } | null
}

/** One row of the candidate-assessment report. */
export interface CandidateAssessmentRowApi {
  id: number
  application_id: number
  candidate: string
  email: string | null
  job_id: number | null
  job_title: string | null
  blueprint: string | null
  paper: string | null
  test_types: string[]
  status: string
  score: number | null
  max_score: number | null
  percent: number | null
  pass_mark: number | null
  /** Tri-state: true, false, and null for "still being marked". */
  qualified: boolean | null
  /** 0 to 100, or null: not decided yet or a catalogue paper. Absent from a server that does not send it yet. */
  fit_percent?: number | null
  strategy?: AssessmentStrategy | null
  invited_by: string | null
  invited_at: string | null
  submitted_at: string | null
  graded_at: string | null
  expires_at: string | null
  link_used: boolean
  application_status: string | null
  /** From a server that has the round-wise tests: which test and attempt the row is, the pass mark it was held to (percent), and what HR can do with it. */
  round_no?: number
  attempt_no?: number
  rounds_total?: number
  kind?: AssessmentKind | null
  blueprint_id?: number | null
  pass_percent?: number | null
  weight?: number | null
  replaced?: boolean
  actions?: CandidateAssessmentRowActionsApi
  /** The shortlist decision (a server that has it); `needs_decision`: a person has to decide (derived: a test not passed, or a pass whose next test was not sent). */
  decision?: { value: ShortlistDecision | null; label: string }
  needs_decision?: boolean
}

export interface CandidateAssessmentSummaryApi {
  total: number
  invited: number
  started: number
  submitted: number
  graded: number
  passed: number
  failed: number
  avg_percent: number | null
  /** How many CANDIDATES wait for a person. Absent from a server that does not derive it. */
  needs_decision?: number
}

export interface CandidateAssessmentReportApi {
  status: number
  data: CandidateAssessmentRowApi[]
  summary: CandidateAssessmentSummaryApi
  pagination: { page: number; per_page: number; total: number; last_page: number }
  statuses: string[]
  jobs: Array<{ id: number; title: string }>
  rounds_ready?: boolean
  queue_ready?: boolean
  decisions?: Array<{ value: ShortlistDecision; label: string }>
}

/** A candidate the assessment could be sent to, and what stops it if anything. */
export interface InvitableApplicationApi {
  id: number
  name: string
  email: string | null
  status: string | null
  applied_date: string | null
  job_id: number | null
  job_title: string | null
  has_assessment: boolean
  assessment_status: string | null
  jobrole_id: number | null
  blueprint_id: number | null
  blueprint_title: string | null
  /**
   * In the order an invite actually fails. `no_jobrole` and `no_blueprint` are
   * separate because they need different fixes, and only `no_email` and
   * `no_posting` are truly fatal - the other two can be worked around by
   * choosing a template by hand.
   */
  blocked_reason: 'no_email' | 'no_posting' | 'no_jobrole' | 'no_blueprint' | null
  /** From a server that has the round-wise tests: how many tests the role's plan has, and where this candidate stands in each. `blueprint_id` is then the NEXT test to send. */
  rounds_total?: number
  tests?: Array<{ blueprint_id: number; round_no: number; title: string | null; kind: AssessmentKind | null; status: string | null; qualified: boolean | null }>
}

/**
 * One job role of the ORGANISATION'S OWN library (`s_user_jobrole`), the only roles a template can be saved for. Every field after `jobrole` is optional because an older server
 * answered the global skills catalogue ({id, jobrole, sector, track}); a missing `competency_count` means "not known", and the screen then says nothing about it.
 */
export interface AssessmentJobRoleApi {
  id: number
  jobrole: string
  department?: string | null
  /** Usable competencies mapped to the role in Role Requirements (the number Competency's own assessment picker shows). */
  competency_count?: number
  /** The role names a role in the skills catalogue (the source of the catalogue strategy). */
  catalogue_linked?: boolean
  /** How an exam for this role would be written today; 'none' = no exam can be written for it. */
  strategy?: AssessmentStrategy | 'none'
  /** Postings an invitation could match to a template for this role. */
  open_postings?: number
  /** An active template already exists for the role. */
  has_template?: boolean
  /** How many tests the role has set up, paused ones included (a server that has the round-wise tests): "2 tests set up". */
  tests?: number
}

/** One row of the employee picker, from /competency/employee-options. */
export interface EmployeeOptionApi {
  id: LaravelId
  name?: string | null
  first_name?: string | null
  last_name?: string | null
  employee_no?: string | null
}

// ── The candidate report and the shortlist decision (Talent interviewer programme, wave 1, 26 Dec 2026) ─────────────────────────────────────────────────────────────────────────────────
// GET /talent/applications/{id}/report answers the HR audience of the candidate pack (hp_erp App\Services\Talent\CandidatePack). Readers ignore keys they do not know; every key that only HR
// receives is optional here, so the same types also describe the interviewer's pack.

/** What a person decides AFTER the tests. `null` (no decision yet) is a value of its own, never a fourth word. */
export type ShortlistDecision = 'advance' | 'hold' | 'decline'

/** How a test went against its pass mark: strong (15 points or more over), meets, borderline (up to 10 under), below, or pending (not marked yet). */
export type ReportBand = 'strong' | 'meets' | 'borderline' | 'below' | 'pending'

export interface CandidateReportCompetencyApi {
  competency_id: number
  name: string
  required_level: number | null
  /** NULL = not measured yet (an answer still waits for a mark), never a zero. */
  level: number | null
  /** The levels short of the requirement (0 = met); NULL when either side is not known. */
  gap: number | null
  mandatory: boolean
  score_percent?: number | null
  measured_items?: number
}

export interface CandidateReportProbeApi {
  competency: string
  topics: string[]
}

/** One test of the candidate, from its current sitting. */
export interface CandidateReportRoundApi {
  round_no: number
  name: string
  kind: 'simple' | 'competency' | string
  state: 'invited' | 'started' | 'submitted' | 'graded' | string
  band: ReportBand | string
  competencies: CandidateReportCompetencyApi[]
  probes: CandidateReportProbeApi[]
  sitting_id?: number
  attempt_no?: number
  score?: number | null
  max_score?: number | null
  percent?: number | null
  /** The bar this sitting was judged on, as a percent. NULL: no pass mark is known, so no pass or fail is claimed. */
  pass_percent?: number | null
  margin?: number | null
  /** TRI-STATE: passed, not passed, and NULL for "not decided yet". */
  qualified?: boolean | null
  qualification_marks?: number | null
  weight?: number
  fit_percent?: number | null
  invited_at?: string | null
  submitted_at?: string | null
  graded_at?: string | null
  expires_at?: string | null
  link_used?: boolean
  time_taken_s?: number | null
  overtime_s?: number | null
  marked_by?: { auto: number; ai: number; manual: number }
  /** Answers still waiting for a person's mark. */
  awaiting?: number
  flags?: string[]
}

export interface CandidateReportVerdictApi {
  value: ShortlistDecision | null
  /** The word of the decision: Move to interview, Hold, Do not move forward, or No decision yet. */
  label: string
  reason: string | null
  source?: string | null
  by?: string | null
  at?: string | null
  /** A person's decision is wanted: a test was not passed, or a pass is still waiting in Assessment, and nobody has decided. */
  needs_decision?: boolean
  why?: string[]
}

export interface CandidateReportInterviewApi {
  interview_no: number
  date: string | null
  time: string | null
  status: string
  is_mine: boolean
  interviewers?: Array<{ id: number; name: string | null }>
  feedback_count?: number
}

export interface CandidateReportApi {
  pack_version: number
  audience: 'hr' | 'interviewer' | string
  generated_at: string
  application: {
    id: number
    name: string
    job_title: string | null
    department: string | null
    applied_on: string | null
    /** The organisation's own word for the board stage. */
    stage: string
    status?: string | null
    stage_key?: string | null
  }
  resume?: { has_file: boolean }
  assessment: {
    rounds_total: number
    complete: boolean
    rounds: CandidateReportRoundApi[]
  }
  /** NULL on a server that has not got the decision columns yet: no decision can be shown or made. */
  verdict: CandidateReportVerdictApi | null
  interviews: CandidateReportInterviewApi[]
}

export interface ShortlistDecisionPayload {
  /** `null` clears the decision. */
  decision: ShortlistDecision | null
  reason?: string
}

export interface ShortlistDecisionResultApi {
  verdict: CandidateReportVerdictApi | null
  /** The stored decision or its reason changed. */
  changed: boolean
  /** The decision moved the application from Assessment to Interview Scheduled. */
  moved: boolean
  stage: string | null
}

// ---- BEGIN slice S7A (Talent interviewer programme, wave 4, 26 Dec 2026): the composite, the ranking and the comparison -------------------------------------------
// GET /talent/assessment/ranking?job_id= and GET /talent/assessment/compare?ids= (HR, a recruiter, the administrator). The server does every sum; nothing here is computed on this side.

/** Why a test is not part of a candidate's composite: the server's four words. */
export type CompositeMissingReason = 'not_sent' | 'in_progress' | 'awaiting_marks' | 'no_result'

export interface CompositePartApi {
  round_no: number
  name: string
  percent: number
  weight: number
}

export interface CompositeMissingApi {
  round_no: number
  name: string
  reason: CompositeMissingReason
}

/** The composite of one candidate's tests: SUM(percent x weight) / SUM(weight) over the tests that were decided. `percent` is null (never 0) when none was. */
export interface CompositeApi {
  percent: number | null
  /** Every test of the role's plan is decided. Only a complete candidate is given a rank. */
  complete: boolean
  parts: CompositePartApi[]
  missing: CompositeMissingApi[]
  /** The sum in words with the numbers: `(Aptitude 80% x 1 + Reasoning 100% x 2) / 3 = 93.3%`. */
  formula: string
}

export interface RankingRoundApi {
  round_no: number
  name: string
  state: 'invited' | 'started' | 'submitted' | 'graded'
  band: ReportBand
  /** TRI-STATE: passed, not passed, and NULL for "not decided yet". */
  qualified: boolean | null
  percent: number | null
  pass_percent: number | null
  weight: number
  attempt_no: number
}

/** A column of the table: one test of the posting's job role. A test candidates sat that the plan no longer has comes with `in_plan: false`. */
export interface RankingTestApi {
  round_no: number
  name: string
  weight: number
  pass_percent: number | null
  in_plan: boolean
}

export interface RankingRowApi {
  application_id: number
  candidate: string
  status: string | null
  /** The organisation's own word for the board stage. */
  stage: string
  /** NULL: not ranked (a test is still to do). Ties share a rank (1, 1, 3). */
  rank: number | null
  tied: boolean
  composite: CompositeApi
  rounds: RankingRoundApi[]
  /** NULL on a server that has not got the decision columns. */
  verdict: { value: ShortlistDecision | null; label: string } | null
}

export interface AssessmentRankingJobApi {
  id: number
  title: string
  jobrole_id: number | null
}

export interface AssessmentRankingApi {
  job: AssessmentRankingJobApi
  tests: RankingTestApi[]
  rows: RankingRowApi[]
  summary: { candidates: number; ranked: number; not_ranked: number }
  /** Every candidate of the posting who sat a test; `rows` is cut at `limit` (500) and `truncated` says so. */
  total: number
  limit: number
  truncated: boolean
}

export interface CompareCompetencyApi {
  competency_id: number
  name: string
  required_level: number | null
  /** NULL: the candidate was not measured on it. */
  level: number | null
  gap: number | null
  mandatory: boolean
}

/** The interview side of a candidate as counts only, never a word of a scorecard. */
export interface CompareInterviewsApi {
  count: number
  scorecards_in: number
  recommendations: { strong_yes: number; yes: number; no: number; strong_no: number }
}

export interface CompareCandidateApi extends RankingRowApi {
  /** The same competencies in the same order for every candidate of the comparison. */
  competencies: CompareCompetencyApi[]
  interviews: CompareInterviewsApi
}

export interface AssessmentComparisonApi {
  job: AssessmentRankingJobApi
  tests: RankingTestApi[]
  /** In the order of the ranking. */
  candidates: CompareCandidateApi[]
  /** How many candidates of the posting are ranked (a rank reads "2 of 7"). */
  ranked: number
}
// ---- END slice S7A ----

// ---- BEGIN slice S8B (Talent interviewer programme, wave 4, 28 Dec 2026): HR's signed link to a resume ------------------------------------------------------------
// GET /talent/applications/{id}/resume-link (HR, a recruiter, the administrator): `{status: 1, data: {url, expires_at, file_name}}`. The address works for 5 minutes and is made on the
// server; it is asked for when somebody presses "Open resume" and is never kept.

export interface ApplicationResumeLinkApi {
  /** A web address that works for a few minutes. */
  url: string
  /** When it stops working (ISO 8601). Empty from a server that does not say. */
  expires_at: string
  /** The name of the file in the store, for the screens that print one. */
  file_name: string
}
// ---- END slice S8B ----

// ---- BEGIN slice S7B (Talent interviewer programme, wave 4, 28 Dec 2026): the server's clock and the integrity hints, as HR reads them ----------------------------------
// These keys are declared HERE, in the slice's own block, and merge with the interfaces above (an interface declared twice in one module is one interface). Every one is optional: a
// server that has not got the clock sends none of them, and then the screens show nothing of it.

/** How many times the candidate's page lost focus and how many times something was pasted into an answer: HINTS for a person to read, never a verdict. */
export interface AssessmentIntegrityApi {
  left_page: number
  pasted: number
}

/** A test of the candidate report (HR audience only). */
export interface CandidateReportRoundApi {
  integrity?: AssessmentIntegrityApi
  /**
   * The time the test allowed, in minutes. NOT sent by the server at the time of writing (the pack carries the time taken and the time over, not the limit): the screen reads it when a
   * newer server sends it, and otherwise works the allowed time out from the two it has when the test ran over.
   */
  time_limit_minutes?: number | null
}

/** A row of the Results list (`GET talent/assessment/candidates`). The server always sends all three on a host that has the clock. */
export interface CandidateAssessmentRowApi {
  integrity?: AssessmentIntegrityApi
  /** When a started, timed test ends (ISO 8601, UTC); null before it starts, and for an untimed one. */
  deadline_at?: string | null
  /** HR may give this candidate more time: the test has started, is timed, and was not replaced by a retake. */
  can_extend?: boolean
}

/** What `POST talent/assessment/sittings/{id}/extend` answers: the new end of the test and of the link. */
export interface AssessmentExtendResultApi {
  deadline_at: string | null
  token_expires_at: string | null
}
// ---- END slice S7B ----
