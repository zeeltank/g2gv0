import { apiClient } from '@/services/core'
import { ApiError, buildApiUrl } from '@/services/core/api-client'
import { employeeDirectoryService, type ReferenceData } from '@/services/organization/employee-directory'
import { getLaravelContext, withLaravelParams } from '@/lib/laravel-context'
import { collectAllPages, type EmployeeOptionsPage } from '@/services/competency/employee-options'
import { readStageList } from '@/lib/master-setup/hiring-stages'
import type { HiringStagesResponse } from '@/types/master-setup'
import type { Role } from '@/types/role'
import type {
  CandidateKanbanResponse, CandidateProfileApi, CandidateScreeningResponse, FeedbackApi, FeedbackPayload, FunnelResponse, GradeLadderStep, InterviewApi, InterviewCancelResultApi, InterviewerApi, InterviewPanelApi,
  JobApplicationApi, JobPostingApi, JobPostingListResponse, LaravelId, RequisitionPage,
  OfferAcceptResultApi, OfferTemplateApi, ScreeningResultApi, TalentItemResponse, TalentListResponse, TalentOfferApi,
  TeamOverviewApi,
  AssessmentBlueprintApi, AssessmentBlueprintPayload, AssessmentCopyPlanResultApi, AssessmentInviteApi, AssessmentJobRoleApi, AssessmentPaperResponseApi, AssessmentPaperResultApi, AssessmentPaperSavePayload,
  CandidateAssessmentResultApi, EmployeeOptionApi,
  CandidateAssessmentReportApi, InvitableApplicationApi,
  CandidateReportApi, ShortlistDecisionPayload, ShortlistDecisionResultApi, PendingInterviewApi,
} from '@/types/recruitment'
import type { InterviewTransport, ParticipantAction } from '@/types/my-interviews'
import type { AssessmentComparisonApi, AssessmentRankingApi } from '@/types/recruitment' // slice S7A
import type { ApplicationResumeLinkApi } from '@/types/recruitment' // slice S8B
import type { AssessmentExtendResultApi } from '@/types/recruitment' // slice S7B
import { interviewDebriefService } from './interview-debrief'

function contextParams(extra?: Record<string, string>) {
  const context = getLaravelContext()
  if (!context.token || !context.subInstituteId) {
    throw new Error('Your session has expired. Please sign in again.')
  }
  return withLaravelParams(context, extra)
}

function bearerHeaders() {
  const { token } = getLaravelContext()
  if (!token) throw new Error('Your session has expired. Please sign in again.')
  return { Authorization: `Bearer ${token}` }
}

function localDateKey(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

/** Job availability is derived from its closing date, not its stored status. */
export function isOpenJobPosting(job: JobPostingApi) {
  if (job.status?.toLowerCase() !== 'active') return false
  const closingDate = job.deadline ?? job.end_date
  if (!closingDate) return true

  const closingDateKey = closingDate.slice(0, 10)
  return /^\d{4}-\d{2}-\d{2}$/.test(closingDateKey)
    ? localDateKey(new Date()) <= closingDateKey
    : new Date() <= new Date(closingDate)
}

/**
 * THE SERVER SAID NO (HTTP 403), as opposed to "it broke" (network, 500).
 *
 * A refusal is not retryable: pressing Try again on it only repeats the refusal,
 * so the screens show the permission message and no retry button. Anything else
 * keeps its Try again.
 */
export function isAccessDenied(cause: unknown): boolean {
  return Boolean(cause) && typeof cause === 'object' && (cause as { status?: unknown }).status === 403
}

/** The same test for a caller that only kept the message text (useTalentDashboard exposes just that). */
export function isAccessDeniedMessage(message: string | null | undefined): boolean {
  return /does not have permission|do not have permission|not have permission|forbidden|not authori[sz]ed|\b403\b/i.test(message ?? '')
}

/**
 * THE CANDIDATE REPORT IS "NOT AVAILABLE HERE" (not a failure to retry): the server has not got the route yet (404), this host is not ready for the decision (409) or this person is refused
 * (403). The screen then draws nothing new and the block it always had stays.
 */
export function isCandidateReportUnavailable(cause: unknown): boolean {
  return cause instanceof ApiError && (cause.status === 404 || cause.status === 409 || cause.status === 403)
}

export const RECRUITMENT_ACCESS_DENIED_MESSAGE =
  'You do not have access to Recruitment. Ask an administrator for the Recruitment permission.'

/**
 * Who the server answers on the Candidate assessments routes (`/talent/assessment/*` and `/talent/applications/{id}/assessment*` carry `profile:admin,hr,recruiter`
 * in hp_erp routes/api.php): the administrator, both HR roles and the recruiter. Anyone else would only meet a refusal on every request, so the Recruitment screen
 * does not draw the tab for them. A role that is not known yet is let through: the server stays the authority and says no in its own words.
 */
export const CANDIDATE_ASSESSMENT_ROLES: readonly Role[] = ['administrator', 'hr_manager', 'hr_executive', 'recruiter']

export function canUseCandidateAssessments(role: Role | null | undefined): boolean {
  return !role || CANDIDATE_ASSESSMENT_ROLES.includes(role)
}

/**
 * Who may cancel an interview (finish run D2, 24 Dec 2026): the people who may schedule one. The server's interview routes carry `profile:admin,hr,recruiter`
 * (hp_erp routes/api.php), which is these four roles; "Cancel interview" is drawn for them only. A role that is not known yet does NOT get the action: it cancels something, and
 * the server would only answer it with a refusal.
 */
export const INTERVIEW_CANCEL_ROLES: readonly Role[] = ['administrator', 'hr_manager', 'hr_executive', 'recruiter']

export function canCancelInterviews(role: Role | null | undefined): boolean {
  return !!role && INTERVIEW_CANCEL_ROLES.includes(role)
}

/**
 * The ladder of grades and designations as the posting list hands it over (finish run D4), kept to the steps that can be used: a step needs a code and a grade word, and a
 * designation that is not a word is none. Anything else (a server that does not send the field, an answer of another shape) is an EMPTY ladder, which draws no boxes.
 */
export function readGradeLadder(value: unknown): GradeLadderStep[] {
  if (!Array.isArray(value)) return []
  const steps: GradeLadderStep[] = []
  for (const entry of value) {
    if (!entry || typeof entry !== 'object') continue
    const { code, grade, designation } = entry as Record<string, unknown>
    if (typeof code !== 'string' || code.trim() === '' || typeof grade !== 'string' || grade.trim() === '') continue
    steps.push({ code, grade, designation: typeof designation === 'string' && designation.trim() !== '' ? designation : null })
  }
  return steps
}

export const recruitmentService = {
  async getJobs() {
    return (await apiClient.get<JobPostingListResponse>('/job-postings', contextParams())).data ?? []
  },
  /**
   * The organisation's ladder of grades and designations, from the same list route that holds the postings (the only place the server answers it): `[{code, grade, designation}]`,
   * EMPTY until the organisation has saved one, and from a server that does not know the field yet. The posting form builds its Grade and Designation boxes from it when it opens.
   * `getJobs` is left as it was (it hands back the rows only), because the screens and their tests read the rows from it.
   */
  async getGradeLadder() {
    return readGradeLadder((await apiClient.get<JobPostingListResponse>('/job-postings', contextParams()))?.grade_ladder)
  },
  async getOpenJobs() {
    return (await this.getJobs()).filter(isOpenJobPosting)
  },
  createJob(data: Omit<JobPostingApi, 'id'>) {
    return apiClient.post<TalentItemResponse<JobPostingApi>>('/job-postings', { ...data, ...contextParams() })
  },
  updateJob(id: LaravelId, data: Partial<JobPostingApi>) {
    return apiClient.put<TalentItemResponse<JobPostingApi>>(`/job-postings/${id}`, { ...data, ...contextParams() })
  },
  createJobForm(data: FormData) {
    const params = contextParams()
    Object.entries(params).forEach(([key, value]) => data.set(key, value))
    const context = getLaravelContext()
    data.set('created_by', String(context.userId ?? '1'))
    data.set('updated_at', '')
    data.set('skip_updated_at', 'true')
    return apiClient.postForm<TalentItemResponse<JobPostingApi>>('/job-postings', data)
  },
  updateJobForm(id: LaravelId, data: FormData) {
    const params = contextParams()
    Object.entries(params).forEach(([key, value]) => data.set(key, value))
    const context = getLaravelContext()
    data.set('updated_by', String(context.userId ?? '1'))
    return apiClient.putForm<TalentItemResponse<JobPostingApi>>(`/job-postings/${id}`, data)
  },
  deleteJob(id: LaravelId) {
    return apiClient.delete<{ message: string }>(`/job-postings/${id}`, contextParams())
  },
  async getApplications() {
    return (await apiClient.get<TalentListResponse<JobApplicationApi>>('/job-applications', contextParams())).data ?? []
  },
  getCandidateKanban(filters?: Record<string, string>) {
    return apiClient.get<CandidateKanbanResponse>('/candidate', contextParams(filters))
  },
  getApplication(id: LaravelId) {
    return apiClient.get<TalentItemResponse<JobApplicationApi>>(`/job-applications/${id}`, contextParams())
  },
  createApplication(data: FormData) {
    const params = contextParams()
    Object.entries(params).forEach(([key, value]) => data.set(key, value))
    return apiClient.postForm<TalentItemResponse<JobApplicationApi>>(('/job-applications'), data)
  },
  updateApplication(id: LaravelId, data: Partial<JobApplicationApi>) {
    return apiClient.put<TalentItemResponse<JobApplicationApi>>(`/job-applications/${id}`, { ...data, ...contextParams() })
  },
  moveCandidate(id: LaravelId, stage: string) {
    const statusByStage: Record<string, string> = {
      Applied: 'Pending Review',
      Screened: 'Shortlisted',
      Assessment: 'Assessment',
      Interview: 'Interview Scheduled',
      Offer: 'Offered',
      Hired: 'Hired',
      Rejected: 'Rejected',
    }
    return this.updateApplication(id, { status: statusByStage[stage] ?? stage })
  },
  async getInterviews() {
    return (await apiClient.get<{ data?: InterviewApi[] }>('/interview-details', contextParams())).data ?? []
  },
  createInterview(data: Partial<InterviewApi>) {
    return apiClient.post<TalentItemResponse<InterviewApi>>('/interview-schedules', { ...data, ...contextParams() })
  },
  updateInterview(id: LaravelId, data: Partial<InterviewApi>) {
    return apiClient.put<TalentItemResponse<InterviewApi>>(`/interview-schedules/${id}`, { ...data, ...contextParams() })
  },
  /**
   * HR calls off an interview that has not started (finish run D2, 24 Dec 2026). The reason is required (3 to 500 characters) and is kept on the interview, which stays in the lists as
   * Cancelled; the candidate goes back to Shortlisted when this was their only interview. An interview that has started or passed, is completed or is already cancelled is refused with
   * one plain sentence (422): the caller shows it as it is.
   */
  cancelInterview(id: LaravelId, reason: string) {
    return apiClient.post<{ status: number; message: string; data?: InterviewCancelResultApi }>(`/interview-schedules/${id}/cancel`, { reason, ...contextParams() })
  },
  async getOffers() {
    const result = await apiClient.get<TalentListResponse<TalentOfferApi> | TalentOfferApi[]>('/offers', contextParams())
    return Array.isArray(result) ? result : result.data ?? []
  },
  createOffer(data: Record<string, unknown>) {
    return apiClient.post<TalentItemResponse<TalentOfferApi>>('/talent-offers', { ...data, ...contextParams() })
  },
  rejectOffer(id: LaravelId) {
    return apiClient.post<TalentItemResponse<TalentOfferApi>>(`/talent-offers/${id}/reject`, contextParams())
  },
  /**
   * The internal sign-off `talent.recruitment.offer` declares — distinct
   * from acceptOffer()/rejectOffer() above, which are the CANDIDATE's own
   * answer. Only does anything when a real approval step is open for this
   * offer (offer.approval?.pending); the backend 403s anyone who isn't the
   * step's approver regardless of what this screen shows.
   */
  decideOffer(id: LaravelId, decision: 'approve' | 'reject', remarks?: string) {
    return apiClient.post<{ status: number; message: string; data?: TalentOfferApi }>(
      `/talent-offers/${id}/decision`,
      { decision, remarks, ...contextParams() },
    )
  },
  /**
   * The other half of the decision, and the point the hire becomes a person.
   *
   * The backend records the acceptance, creates the tbluser row from the
   * application and links the two, so nobody retypes the candidate into the
   * Employee Directory. Idempotent: accepting twice returns the same employee.
   */
  acceptOffer(id: LaravelId) {
    return apiClient.post<Omit<TalentItemResponse<TalentOfferApi>, 'data'> & { data?: OfferAcceptResultApi }>(
      `/talent-offers/${id}/accept`,
      contextParams(),
    )
  },
  offerLetterUrl(id: LaravelId) {
    return buildApiUrl(`/talent-offer-letter/${id}`, contextParams())
  },
  /**
   * Mint (or re-issue) the link a candidate uses to accept or decline, with no
   * login. Returns the URL whether or not the email went out — outbound mail is
   * gated per organisation, so the recruiter can always paste it themselves.
   *
   * Re-issuing invalidates the previous link.
   */
  candidateLink(id: LaravelId) {
    return apiClient.post<{
      status: number
      message: string
      data: { url: string; expires_at: string; email_sent: boolean; email_error: string | null }
    }>(`/talent-offers/${id}/candidate-link`, contextParams())
  },
  getScreeningResult(candidateId: LaravelId) {
    return apiClient.get<CandidateScreeningResponse>(`/talent-screening-results/candidate/${candidateId}`, contextParams())
  },
  async getCandidateProfile(candidateId: LaravelId): Promise<CandidateProfileApi> {
    const [screening, applications] = await Promise.all([
      this.getScreeningResult(candidateId),
      this.getApplications(),
    ])
    const application = applications.find((item) => String(item.id) === String(candidateId))
    if (!application) {
      const error = new Error('Candidate application not found')
      Object.assign(error, { status: 404 })
      throw error
    }
    return { screening, application }
  },
  storeScreeningResult(data: Record<string, unknown>) {
    return apiClient.post<TalentItemResponse<ScreeningResultApi>>('/talent-screening-results', {
      ...data, ...contextParams(),
    })
  },
  async getPanels() {
    return (await apiClient.get<{ status: boolean; data: InterviewPanelApi[] }>('/interview-panel/list', contextParams())).data ?? []
  },
  /**
   * The organisation's people and departments, from the Employee Directory's own
   * reference-data call. It is the one place names for a user id come from on
   * this screen - recruitment has no list of its own - so a requisition's
   * creator, an offer's report manager and an interviewer can be shown by name.
   * Never throws: a missing list degrades to em dashes, not to a broken screen.
   */
  async getReferenceData(): Promise<Pick<ReferenceData, 'managers' | 'departments'>> {
    try {
      const response = await employeeDirectoryService.referenceData(getLaravelContext())
      return { managers: response?.data?.managers ?? [], departments: response?.data?.departments ?? [] }
    } catch {
      return { managers: [], departments: [] }
    }
  },
  async getInterviewers() {
    return (await apiClient.get<{ status: boolean; data: InterviewerApi[] }>('/interview-panel/users', contextParams())).data ?? []
  },
  createPanel(data: Omit<InterviewPanelApi, 'id'>) {
    return apiClient.post<TalentItemResponse<InterviewPanelApi>>('/interview-panel/store', { ...data, ...contextParams() })
  },
  updatePanel(id: LaravelId, data: Partial<InterviewPanelApi>) {
    return apiClient.put<TalentItemResponse<InterviewPanelApi>>(`/interview-panel/update/${id}`, { ...data, ...contextParams() })
  },
  deletePanel(id: LaravelId) {
    return apiClient.delete<{ message: string }>(`/interview-panel/delete/${id}`, contextParams())
  },
  createFeedback(data: FeedbackPayload) {
    return apiClient.post<{ status: boolean; message: string }>('/evaluation', { ...data, ...contextParams() })
  },
  /**
   * Every piece of feedback of the organisation. The server answers 404 "No feedback found" for an organisation that has none yet: that is an EMPTY list, not a failure (it used to
   * break the interview drawer's Promise.all, which loads the panels, the interviewers and this together, for a tenant with no feedback).
   */
  async getFeedback() {
    try {
      return (await apiClient.get<{ status: boolean; data?: FeedbackApi[] }>('/feedback', contextParams())).data ?? []
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) return []
      throw cause
    }
  },
  getCandidateFeedback(candidateId: LaravelId) {
    return apiClient.get<{ status: boolean; data?: FeedbackApi }>(`/feedback/${candidateId}`, contextParams())
  },
  updateFeedback(id: LaravelId, data: FeedbackPayload) {
    return apiClient.put<{ status: boolean; message: string }>(`/feedback/${id}`, {
      ...data, ...contextParams(),
    })
  },
  deleteFeedback(id: LaravelId) {
    return apiClient.delete<{ status: boolean; message: string }>(`/feedback/${id}`, contextParams())
  },
  async getPendingFeedback() {
    try {
      const result = await apiClient.get<{ status: boolean; count: number; data?: FeedbackApi[] }>('/pending-feedback', contextParams())
      return result.data ?? []
    } catch (cause) {
      if (cause instanceof Error && 'status' in cause && cause.status === 404) return []
      throw cause
    }
  },
  /**
   * The interviews that have somebody who still owes a scorecard (wave 2: one row per interview, with `pending_interviewers`). `null` when the server is the older kind that lists every
   * interview that is not Completed and cannot say who owes what (it never says `tracks_scorecards`, and answers 404 for "none"): the drawer then keeps the form it always had. An empty
   * list from a server that DOES say it can tell is "nobody owes anything".
   */
  async getPendingScorecards(): Promise<PendingInterviewApi[] | null> {
    try {
      const result = await apiClient.get<{ status: boolean; data?: unknown[]; tracks_scorecards?: boolean }>('/pending-feedback', contextParams())
      if (result.tracks_scorecards !== true) return null
      return (Array.isArray(result.data) ? result.data : []) as PendingInterviewApi[]
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) return null
      throw cause
    }
  },
  /** The debrief of one interview for HR: who is on it, where each person stands, every submitted scorecard (GET /interview-schedules/{id}/brief). */
  getInterviewDebrief(interviewId: number) {
    return interviewDebriefService.get(interviewId)
  },
  /** HR acts on one person's scorecard: send it back, excuse the person, or ask them again. */
  actOnInterviewer(interviewId: number, participantId: number, action: ParticipantAction, note?: string) {
    return interviewDebriefService.act(interviewId, participantId, action, note)
  },
  /** HR typing a scorecard for somebody on the panel, as a transport for the shared form. */
  scorecardTransportFor(interviewId: number, participantId: number): InterviewTransport {
    return interviewDebriefService.transportFor(interviewId, participantId)
  },
  recordDecision(interviewId: LaravelId, decision: 'hired' | 'rejected', notes?: string) {
    return apiClient.post<{ status: boolean; message: string }>(`/interviews/${interviewId}/decision`, {
      decision, notes, ...contextParams(),
    })
  },
  getRequisitions(page = 1, limit = 10) {
    const params = contextParams()
    return apiClient.post<RequisitionPage>('/talent-acquisition/requisitions', {
      ...params, page, limit, sortBy: 'age', order: 'desc',
    }, { headers: bearerHeaders() })
  },
  /**
   * The internal sign-off `talent.recruitment.requisition` declares, for a
   * posting a platform chain has gated before it can go live. Only does
   * anything when a real approval step is open (requisition.approval?.pending)
   * — the backend 403s anyone who isn't that step's approver regardless of
   * what this screen shows.
   */
  decideRequisition(id: LaravelId, decision: 'approve' | 'reject', remarks?: string) {
    return apiClient.post<{ status: number; message: string; data?: JobPostingApi }>(
      `/job-postings/${id}/decision`,
      { decision, remarks, ...contextParams() },
    )
  },
  getFunnel() {
    const params = contextParams()
    return apiClient.post<FunnelResponse>('/talent-acquisition/funnel', params, { headers: bearerHeaders() })
  },
  async getTemplates() {
    const result = await apiClient.get<TalentListResponse<OfferTemplateApi> | OfferTemplateApi[]>('/talent-templates', contextParams())
    return Array.isArray(result) ? result : result.data ?? []
  },
  async getTeamOverview() {
    const result = await apiClient.get<{ data: TeamOverviewApi; recent_team_updates?: string[] }>('/talent/team-overview', contextParams())
    return result
  },
  /**
   * The seven hiring stages in their fixed order (Master setup > Hiring stages): each with the organisation's word for it, the standard word, the stored statuses that fall in it and
   * the status a move into it writes. `null` when the answer holds no list that can be read, so the screens keep their own rules and words.
   *
   * NO SUBJECT IS SENT. The organisation and the person come from the bearer token apiClient adds, as in services/talent/recruitment-bulk.ts.
   */
  async getHiringStages() {
    return readStageList(await apiClient.get<HiringStagesResponse>('/talent/hiring-stages'))
  },

  /**
   * The candidate's assessment result, for the Screening tab.
   *
   * Returns null when they have not been invited — a normal state, not an
   * error, so the caller renders an invite prompt rather than a failure.
   */
  async getAssessment(applicationId: LaravelId, roundNo?: number) {
    const result = await apiClient.get<{ status: number; data: CandidateAssessmentResultApi | null }>(
      `/talent/applications/${applicationId}/assessment`,
      contextParams(roundNo ? { round_no: String(roundNo) } : undefined),
    )
    return result.data ?? null
  },

  /**
   * THE WHOLE PICTURE OF ONE CANDIDATE, for HR, a recruiter and the administrator: every test with its result, the shortlist decision and the interviews (the candidate pack, HR audience).
   *
   * `null` means "not available here" (see isCandidateReportUnavailable): an older server, a host that is not ready, or a person who is refused. Any other failure is thrown, so the screen
   * can say it and offer Try again.
   */
  async getCandidateReport(applicationId: LaravelId): Promise<CandidateReportApi | null> {
    try {
      const result = await apiClient.get<{ status: number; data: CandidateReportApi | null }>(
        `/talent/applications/${applicationId}/report`,
        contextParams(),
      )
      return result.data ?? null
    } catch (cause) {
      if (isCandidateReportUnavailable(cause)) return null
      throw cause
    }
  },

  /**
   * Decide: Move to interview, Hold or Do not move forward; or clear the decision with `decision: null`. The organisation and the person come from the token, never from here. A refusal
   * (the decision columns are not on this host yet: 409; a reason that is too long: 422) is thrown with the server's own plain sentence.
   */
  async setShortlistDecision(applicationId: LaravelId, payload: ShortlistDecisionPayload) {
    const reason = payload.reason?.trim()
    return apiClient.post<{ status: number; message: string; data: ShortlistDecisionResultApi }>(
      `/talent/applications/${applicationId}/shortlist`,
      { ...contextParams(), decision: payload.decision, reason: payload.decision && reason ? reason : null },
    )
  },

  /**
   * Generate a paper for this candidate, mint their link and email it.
   *
   * Slow by nature — the model writes the questions before this returns — so
   * callers must show progress rather than assume it is instant.
   */
  async inviteAssessment(applicationId: LaravelId, blueprintId?: number, options?: { retake?: boolean }) {
    return apiClient.post<{ status: number; message: string; data: AssessmentInviteApi }>(
      `/talent/applications/${applicationId}/assessment/invite`,
      { ...contextParams(), ...(blueprintId ? { blueprint_id: blueprintId } : {}), ...(options?.retake ? { retake: true } : {}) },
    )
  },

  /**
   * The report behind the Candidate Assessments tab: rows, tiles and the filter
   * options, in one call. The tiles are counted server-side over the same
   * filtered set as the rows, so the two can never disagree.
   */
  async getCandidateAssessments(params?: {
    status?: string
    outcome?: string
    job_id?: string
    search?: string
    page?: number
    per_page?: number
    /** Test 1, Test 2 ... (round-wise tests). */
    round_no?: string
    /** `needs_decision`: only the candidates a person has to decide for. */
    queue?: string
    /** `none` | `advance` | `hold` | `decline`. */
    decision?: string
  }) {
    const query: Record<string, string> = {}
    if (params?.status) query.status = params.status
    if (params?.outcome) query.outcome = params.outcome
    if (params?.job_id) query.job_id = params.job_id
    if (params?.round_no) query.round_no = params.round_no
    if (params?.queue) query.queue = params.queue
    if (params?.decision) query.decision = params.decision
    if (params?.search) query.search = params.search
    if (params?.page) query.page = String(params.page)
    if (params?.per_page) query.per_page = String(params.per_page)

    return apiClient.get<CandidateAssessmentReportApi>(
      '/talent/assessment/candidates',
      contextParams(query),
    )
  },

  /** Candidates an assessment can be sent to, each carrying its own blocker. */
  async getInvitableApplications(params?: { search?: string; without_assessment?: boolean }) {
    const query: Record<string, string> = {}
    if (params?.search) query.search = params.search
    if (params?.without_assessment) query.without_assessment = '1'

    return apiClient.get<{ status: number; data: InvitableApplicationApi[] }>(
      '/talent/assessment/applications',
      contextParams(query),
    )
  },

  async getAssessmentBlueprints() {
    return apiClient.get<{ status: number; data: AssessmentBlueprintApi[]; test_types: Record<string, string>; rounds_ready?: boolean; max_tests?: number }>(
      '/talent/assessment/blueprints',
      contextParams(),
    )
  },

  async saveAssessmentBlueprint(payload: AssessmentBlueprintPayload) {
    return apiClient.post<{ status: number; message: string; data: { id: number } }>(
      '/talent/assessment/blueprints',
      { ...payload, ...contextParams() },
    )
  },

  /** Remove a test; one that candidates were sent is PAUSED instead and the answer says so (`data.paused`). */
  async deleteAssessmentBlueprint(id: number) {
    return apiClient.delete<{ status: number; message: string; data?: { id: number; paused?: boolean; removed?: boolean } }>(
      `/talent/assessment/blueprints/${id}`,
      contextParams(),
    )
  },

  /** Pause a test (nobody new is sent it) or resume it. */
  async pauseAssessmentBlueprint(id: number, paused: boolean) {
    return apiClient.post<{ status: number; message: string; data: { id: number; is_active: boolean } }>(
      `/talent/assessment/blueprints/${id}/pause`,
      { ...contextParams(), paused },
    )
  },

  /** Put a role's tests in a new order (every test once). Refused once candidates were sent any test of the plan. */
  async reorderAssessmentPlan(jobroleId: number, order: number[]) {
    return apiClient.post<{ status: number; message: string; data: { jobrole_id: number; order: number[] } }>(
      '/talent/assessment/blueprints/reorder',
      { ...contextParams(), jobrole_id: jobroleId, order },
    )
  },

  /** The paper of a test (HR only: it carries the answer key). `paper` is null when the test has none yet. */
  async getAssessmentPaper(blueprintId: number) {
    return apiClient.get<{ status: number; data: AssessmentPaperResponseApi }>(
      `/talent/assessment/blueprints/${blueprintId}/paper`,
      contextParams(),
    )
  },

  /** Save the paper HR wrote as a DRAFT (a paper candidates have sat is saved as a new version: `data.copied`). */
  async saveAssessmentPaper(blueprintId: number, payload: AssessmentPaperSavePayload) {
    return apiClient.post<{ status: number; message: string; data: AssessmentPaperResultApi }>(
      `/talent/assessment/blueprints/${blueprintId}/paper`,
      { ...payload, ...contextParams() },
    )
  },

  /** Write ONE paper for a competency test now, from the role's competencies (one model call), so HR can review it before candidates are sent it. */
  async generateAssessmentPaper(blueprintId: number) {
    return apiClient.post<{ status: number; message: string; data: AssessmentPaperResultApi }>(
      `/talent/assessment/blueprints/${blueprintId}/paper`,
      { ...contextParams(), generate: true },
    )
  },

  /** Publish the paper: from now on it is the one every candidate of the test sits. The marks must add up to the test's total. */
  async publishAssessmentPaper(blueprintId: number) {
    return apiClient.post<{ status: number; message: string; data: AssessmentPaperResultApi }>(
      `/talent/assessment/blueprints/${blueprintId}/paper/publish`,
      contextParams(),
    )
  },

  /** Copy a role's whole plan, papers included, to another role of the organisation that has no test yet. */
  async copyAssessmentPlan(blueprintId: number, toJobroleId: number) {
    return apiClient.post<{ status: number; message: string; data: AssessmentCopyPlanResultApi }>(
      `/talent/assessment/blueprints/${blueprintId}/copy-plan`,
      { ...contextParams(), to_jobrole_id: toJobroleId },
    )
  },

  /** Decide a finished sitting again, with the pass mark frozen on it (audited). */
  async reevaluateAssessment(sittingId: number) {
    return apiClient.post<{ status: number; message: string; data: { sitting_id: number; status: string; qualified: boolean | null; percent: number | null; pass_percent: number | null; awaiting: number; follow_up: string | null } }>(
      `/talent/assessment/sittings/${sittingId}/re-evaluate`,
      contextParams(),
    )
  },

  /**
   * Employees for a person-picker, tenant-scoped by the caller's token.
   *
   * Reuses the existing /competency/employee-options rather than adding a
   * recruitment-specific list: it already returns id, name and employee_no for
   * this organisation, capped at 500 and searchable. A second endpoint doing the
   * same thing is how two lists end up disagreeing about who works here.
   */
  async getEmployeeOptions(search?: string) {
    // every page, not the first 500 (P1, owner decision 3)
    const data = await collectAllPages((page) =>
      apiClient.get<EmployeeOptionsPage>('/competency/employee-options', contextParams({ ...(search ? { search } : {}), page: String(page), per_page: '500' })),
    )
    return { status: 1, data: data as unknown as EmployeeOptionApi[] }
  },

  /**
   * The organisation's OWN job roles - the library a template can really be saved for - each with what an exam for it would stand on (competencies mapped, a skills-catalogue link,
   * postings, an existing template). `q` searches the role name and the department on the server; nothing is capped. It used to read the global skills catalogue (the first 200 of 3,347
   * roles), whose ids the save refused. An older server still answers that: its rows read the same, the extra fields are simply absent.
   */
  async getAssessmentJobRoles(params?: { q?: string }) {
    return apiClient.get<{ status: number; data: AssessmentJobRoleApi[]; total?: number; sectors?: string[] }>(
      '/talent/assessment/jobroles',
      contextParams(params?.q ? { q: params.q } : undefined),
    )
  },

  // ---- BEGIN slice S7A (wave 4): the ranking and the comparison -------------------------------------------------------------------------------------------------
  /**
   * THE CANDIDATES OF ONE POSTING WHO SAT ITS TESTS, ranked by the composite of their tests (HR, a recruiter, the administrator): rows with the composite, the rank, each test and the decision.
   *
   * `null` means "not available here" (a server that has not got the route yet, or a posting it does not know): the screen says so quietly and does not offer Try again. A refusal (403) and any
   * other failure are thrown, so the screen can say it.
   */
  async getAssessmentRanking(jobId: LaravelId): Promise<AssessmentRankingApi | null> {
    try {
      const result = await apiClient.get<{ status: number; data: AssessmentRankingApi | null }>('/talent/assessment/ranking', contextParams({ job_id: String(jobId) }))
      return result.data ?? null
    } catch (cause) {
      if (cause instanceof ApiError && cause.status === 404) return null
      throw cause
    }
  },

  /** TWO TO FIVE CANDIDATES OF ONE POSTING side by side. The server's own sentence is thrown when it refuses (fewer than two, more than five, two postings, somebody not found). */
  async compareAssessmentCandidates(applicationIds: ReadonlyArray<number>): Promise<AssessmentComparisonApi> {
    const result = await apiClient.get<{ status: number; data: AssessmentComparisonApi }>('/talent/assessment/compare', contextParams({ ids: applicationIds.join(',') }))
    return result.data
  },
  // ---- END slice S7A ----

  // ---- BEGIN slice S8B (wave 4): HR's signed link to a resume -----------------------------------------------------------------------------------------------------
  /**
   * A SHORT-LIVED SIGNED ADDRESS OF ONE CANDIDATE'S RESUME (HR, a recruiter, the administrator): GET /talent/applications/{id}/resume-link, `{url, expires_at, file_name}`. The address works for
   * about five minutes and is made on the server, so the files can be private and HR can still open them. It is asked for when somebody presses "Open resume" and is NEVER kept.
   *
   * It THROWS when no address can be handed out: a server that has not got the route yet (404, the older kind), a refusal (403), the server's own 404 "The resume could not be opened. It may not
   * be on file.", a failed call, and an answer that is not a web address (only http and https are ever opened). The screens then fall back to the stored address, as they always did
   * (components/domain/talent/recruitment/open-application-resume.ts).
   */
  async getApplicationResumeLink(applicationId: LaravelId): Promise<ApplicationResumeLinkApi> {
    const id = Number(applicationId)
    if (!Number.isInteger(id) || id <= 0) throw new Error('That application could not be identified.')

    const result = await apiClient.get<{ status?: number; data?: Partial<ApplicationResumeLinkApi> | null }>(`/talent/applications/${id}/resume-link`, contextParams())
    const given = result?.data ?? null
    const url = typeof given?.url === 'string' ? given.url.trim() : ''
    // only a web address is ever opened: anything else the server might send is refused here
    if (!/^https?:\/\//i.test(url)) throw new Error('The resume could not be opened. It may not be on file.')

    return { url, expires_at: typeof given?.expires_at === 'string' ? given.expires_at : '', file_name: typeof given?.file_name === 'string' ? given.file_name : '' }
  },
  // ---- END slice S8B ----

  // ---- BEGIN slice S7B (wave 4): give a candidate more time -------------------------------------------------------------------------------------------------------
  /**
   * GIVE A CANDIDATE MORE TIME on a test that has started (HR, a recruiter, the administrator): POST /talent/assessment/sittings/{id}/extend with `{minutes: 5..240, reason: 1..200 characters}`.
   * The candidate keeps the same link; the server moves the deadline later from the later of now and the old deadline, lengthens the link when it would end first, and writes an audit line with
   * the minutes and the reason. `{id}` is the id of the SITTING (a row of Results), not of the application.
   *
   * It THROWS the server's own sentence when it refuses: 422 "Say why more time is being given." (no reason), the minutes outside 5 to 240, and 409 for a test that was handed in, was replaced by a
   * retake, has no time limit, has not started, or on a host that has not been updated. `message` of the answer is "The candidate now has N more minutes."
   */
  async extendSittingTime(sittingId: number, minutes: number, reason: string) {
    return apiClient.post<{ status: number; message: string; data: AssessmentExtendResultApi }>(
      `/talent/assessment/sittings/${sittingId}/extend`,
      { ...contextParams(), minutes, reason },
    )
  },
  // ---- END slice S7B ----
}
