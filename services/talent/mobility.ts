import { apiClient } from '@/services/core'
import { getLaravelContext, withLaravelParams } from '@/lib/laravel-context'
import type { CompetencyGap } from '@/services/competency/gap'

export interface MobilityJob {
  id: number
  job_id: string
  title: string
  department_id: number | null
  department: string | null
  location: string
  grade: string
  job_type: string
  posted_on: string
  deadline: string | null
  hiring_manager_id: number | null
  hiring_manager_name: string | null
  current_incumbent: string | null
  vacancies: number
  relocation_required: string
  description: string | null
  status: 'Open' | 'In Review' | 'Closed'
  applications_count?: number
}

export interface MobilityApplication {
  id: number
  job_posting_id: number
  user_id: number
  applied_on: string
  status: 'Applied' | 'Screening' | 'Interviewing' | 'Offered' | 'Rejected' | 'Closed'
  remarks: string | null
  job?: MobilityJob
  applicant?: {
    id: number
    name: string
    employee_no: string | null
    email: string | null
    initials: string
    department: string | null
    designation: string | null
    image: string | null
  } | null
}

export interface MobilityTransfer {
  id: number
  user_id: number
  from_department_id: number | null
  from_department: string | null
  to_department_id: number
  to_department: string | null
  from_jobrole: string | null
  to_jobrole: string
  effective_date: string
  status: 'Pending' | 'Approved' | 'Completed' | 'Cancelled'
  remarks: string | null
  employee?: {
    id: number
    name: string
    employee_no: string | null
    initials: string
    department: string | null
    designation: string | null
    image: string | null
  } | null
  /** The internal sign-off, when talent.mobility.transfer has an active chain. */
  approval?: { pending: boolean; step_name: string | null; approver_role: string | null; step: number | null; of: number | null } | null
  /** Who recorded it and who last changed it (user ids), and when. The list sends them; the detail answer below replaces `updated_by` with the person. */
  created_by?: number | null
  updated_by?: number | null
  created_at?: string | null
  updated_at?: string | null
  /** The centers, only on a host that has the columns (the name stored when the transfer was recorded). */
  from_location?: string | null
  to_location?: string | null
}

/** One side of a transfer in the detail answer. `center_id` and `center` are present only on a host that has the center columns. */
export interface MobilityTransferSide {
  department_id: number | null
  department: string | null
  jobrole: string | null
  center_id?: number | null
  center?: string | null
}

/** One thing that happened to a transfer, derived by the server from the row itself (there is no event log for transfers). */
export interface MobilityTransferEvent {
  label: string
  /** An ISO timestamp. */
  at: string
  by?: string | null
}

/** One step of the approval chain frozen on a transfer (`talent.mobility.transfer`). */
export interface MobilityTransferStep {
  step: number
  step_name: string | null
  /** A role key such as `hr_manager`. */
  approver_role: string | null
  /** Who decided it; before a decision, the person the step names, when it names one. */
  approver_name: string | null
  /** pending | waiting | approved | rejected | sent_back | skipped */
  status: string | null
  decision: string | null
  comment: string | null
  decided_at: string | null
}

/**
 * `GET /mobility/transfers/{id}`: one transfer in full, for the drawer a row of the Transfers tab opens.
 *
 * `chain` is sent to the people who read the whole organisation (administrator, HR, executive, auditor) and is ABSENT for everybody else: an empty list means "no approval chain is set",
 * a missing key means "you may not read it". `updated_by` is the person here, not the bare id the list carries.
 */
export interface MobilityTransferDetail extends Omit<MobilityTransfer, 'updated_by'> {
  from: MobilityTransferSide
  to: MobilityTransferSide
  requested_by: { id: number; name: string } | null
  updated_by: { id: number; name: string } | null
  events: MobilityTransferEvent[]
  chain?: MobilityTransferStep[]
}

export interface MobilityPromotion {
  id: number
  user_id: number
  current_grade: string | null
  proposed_grade: string
  current_designation: string | null
  proposed_designation: string
  effective_date: string
  status: 'Pending' | 'Approved' | 'Completed' | 'Cancelled'
  remarks: string | null
  employee?: {
    id: number
    name: string
    employee_no: string | null
    initials: string
    department: string | null
    designation: string | null
    image: string | null
  } | null
}

export interface MobilitySuccessionPlan {
  id: number
  critical_jobrole_id: number
  critical_jobrole_name: string
  successor_user_id: number
  readiness: 'Ready Now' | 'Ready in 1-2 Years' | 'Ready in 2+ Years'
  emergency_successor: boolean
  status: 'Active' | 'Inactive'
  successor?: {
    id: number
    name: string
    employee_no: string | null
    initials: string
    department: string | null
    designation: string | null
    image: string | null
  } | null
}

export interface MobilityTalentPool {
  id: number
  name: string
  description: string | null
  status: 'Active' | 'Inactive'
  members_count?: number
}

export interface TalentPoolMember {
  id: number
  pool_id: number
  user_id: number
  added_on: string
  user_details?: {
    id: number
    name: string
    employee_no: string | null
    initials: string
    department: string | null
    designation: string | null
    image: string | null
  } | null
}

export interface MobilityJobMatchCandidate {
  rank: number
  user_id: number
  name: string
  application_status: MobilityApplication['status']
  applied_on: string
  gap_summary: CompetencyGap
}

/**
 * `GET /mobility/jobs/{id}/explain` - graph-grounded explanation of why the
 * candidates for one internal posting are ordered as they are (Phase 7.4).
 * The order itself is the existing recruitment pipeline stage, read - not
 * recomputed - by the backend; `explanation` only narrates it.
 */
export interface MobilityJobMatchExplanation {
  job_id: number
  title: string
  jobrole_id: number | null
  candidates: MobilityJobMatchCandidate[]
  /** NULL is a normal state (no active applicants, or no AI model configured) - never render it as an error. */
  explanation: string | null
}

export interface MobilitySuccessionCandidate {
  rank: number
  successor_user_id: number
  name: string
  readiness: MobilitySuccessionPlan['readiness']
  emergency_successor: boolean
  gap_summary: CompetencyGap
}

/**
 * `GET /mobility/successions/{criticalJobroleId}/explain` - same Phase 7.4
 * pattern as the job-match explanation above, for a critical role's
 * succession slate. The readiness ranking is read, never recomputed.
 */
export interface MobilitySuccessionExplanation {
  critical_jobrole_id: number
  successors: MobilitySuccessionCandidate[]
  explanation: string | null
}

export interface MobilityOverviewData {
  kpis: {
    open_jobs: number
    applications: number
    in_review: number
    transfers_in_progress: number
    promotions_in_progress: number
    critical_roles: number
  }
  charts: {
    movement_summary: {
      transfers: number
      promotions: number
      lateral_moves: number
    }
    succession_coverage: {
      ready_now: number
      ready_1_2_years: number
      ready_2_plus_years: number
      no_successor: number
    }
    top_departments: {
      department: string
      count: number
    }[]
  }
}

function contextParams(extra?: Record<string, string>) {
  const context = getLaravelContext()
  if (!context.token || !context.subInstituteId) {
    throw new Error('Your session has expired. Please sign in again.')
  }
  return withLaravelParams(context, extra)
}

export type MobilityOption = { value: string; label: string }

/** One step of the organisation's own ladder of grades (Master Setup > Designations and grades): the grade as it is stored ("G2") and the designation that goes with it, or null. */
export type MobilityGradeStep = { grade: string; designation: string | null }

export type MobilityFilterOptions = {
  departments: MobilityOption[]
  employees: MobilityOption[]
  jobroles: MobilityOption[]
  locations: MobilityOption[]
  /** With a ladder saved: the ladder's grades, in its order. Without one: the grades already typed on this organisation's jobs. */
  grades: MobilityOption[]
  job_types: MobilityOption[]
  /** Only when the organisation has saved a ladder of grades: each grade with its designation, in order. Absent otherwise (an older server never sends it). */
  grade_ladder?: MobilityGradeStep[]
  /**
   * D5, for the people who may read the succession slate only (an older server, or anybody else, never sends the two keys): the job roles to offer in "Add successor". ONLY the roles
   * marked critical once at least one is marked, otherwise every role (the same list as `jobroles`).
   */
  critical_jobroles?: MobilityOption[]
  /** True once at least one role of the organisation is marked critical (so `critical_jobroles` is a narrowing, not the whole list). */
  critical_roles_flagged?: boolean
}

/** The answer of `PUT /mobility/jobroles/{id}/critical`. */
export interface MobilityCriticalRoleResult {
  id: number
  jobrole: string
  is_critical: boolean
  /** Whether any role of the organisation is marked critical now. */
  critical_roles_flagged: boolean
}

export const mobilityService = {
  getOverview() {
    return apiClient.get<{ status: number; data: MobilityOverviewData }>('/mobility/overview', contextParams())
  },
  /**
   * Filter options, all DERIVED FROM THIS TENANT'S DATA.
   *
   * locations / grades / job_types were not served at all and the client kept
   * its own fixed lists (five Indian cities, a grade ladder), none of which
   * matched what the tenant actually stores - so every option returned nothing.
   * An option now exists exactly when a row matches it, which also means the
   * lists are legitimately EMPTY when there are no internal openings yet.
   */
  getFilters() {
    return apiClient.get<{ status: number; data: MobilityFilterOptions }>('/mobility/filters', contextParams())
  },
  /**
   * HR marks one job role as critical for succession, or takes the mark away (D5). 200 `{status:1, message, data}`; 404 "Job role not found"; 503 "Critical roles are not available on this
   * host yet." (before the server's migration): the client throws an Error with the server's own sentence for each, which the screen shows as it is.
   */
  setCriticalRole(jobroleId: number, isCritical: boolean) {
    return apiClient.put<{ status: number; message?: string; data: MobilityCriticalRoleResult }>(
      `/mobility/jobroles/${jobroleId}/critical`,
      { ...contextParams(), is_critical: isCritical },
    )
  },


  getJobs(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilityJob[]; total: number }>('/mobility/jobs', contextParams(filters))
  },
  createJob(data: Partial<MobilityJob>) {
    return apiClient.post<{ status: number; data: MobilityJob }>('/mobility/jobs', { ...contextParams(), ...data })
  },
  updateJob(id: number, data: Partial<MobilityJob>) {
    return apiClient.put<{ status: number; data: MobilityJob }>(`/mobility/jobs/${id}`, { ...contextParams(), ...data })
  },
  deleteJob(id: number) {
    return apiClient.delete<{ status: number }>(`/mobility/jobs/${id}`, contextParams())
  },

  getApplications(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilityApplication[]; total: number }>('/mobility/applications', contextParams(filters))
  },
  createApplication(data: { job_posting_id: number; user_id?: number; remarks?: string }) {
    return apiClient.post<{ status: number; data: MobilityApplication }>('/mobility/applications', { ...contextParams(), ...data })
  },
  updateApplication(id: number, data: { status: string; remarks?: string }) {
    return apiClient.put<{ status: number; data: MobilityApplication }>(`/mobility/applications/${id}`, { ...contextParams(), ...data })
  },

  getTransfers(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilityTransfer[]; total: number }>('/mobility/transfers', contextParams(filters))
  },
  /** One transfer in full (404 "Transfer record not found" for one that is not the caller's to read, of another organisation, deleted or unknown: the client throws an Error with that sentence). */
  getTransfer(id: number) {
    return apiClient.get<{ status: number; message?: string; data: MobilityTransferDetail }>(`/mobility/transfers/${id}`, contextParams())
  },
  createTransfer(data: Partial<MobilityTransfer>) {
    return apiClient.post<{ status: number; data: MobilityTransfer }>('/mobility/transfers', { ...contextParams(), ...data })
  },
  updateTransfer(id: number, data: { status: string; remarks?: string }) {
    return apiClient.put<{ status: number; data: MobilityTransfer }>(`/mobility/transfers/${id}`, { ...contextParams(), ...data })
  },
  /**
   * The internal sign-off `talent.mobility.transfer` declares, for
   * completing a transfer a platform chain has gated. Only does anything
   * when a real approval step is open (transfer.approval?.pending) — the
   * backend 403s anyone who isn't that step's approver regardless of what
   * this screen shows.
   */
  decideTransfer(id: number, decision: 'approve' | 'reject', remarks?: string) {
    return apiClient.post<{ status: number; message: string; data?: MobilityTransfer }>(
      `/mobility/transfers/${id}/completion-decision`,
      { ...contextParams(), decision, remarks },
    )
  },

  getPromotions(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilityPromotion[]; total: number }>('/mobility/promotions', contextParams(filters))
  },
  createPromotion(data: Partial<MobilityPromotion>) {
    return apiClient.post<{ status: number; data: MobilityPromotion }>('/mobility/promotions', { ...contextParams(), ...data })
  },
  updatePromotion(id: number, data: { status: string; remarks?: string }) {
    return apiClient.put<{ status: number; data: MobilityPromotion }>(`/mobility/promotions/${id}`, { ...contextParams(), ...data })
  },

  getSuccessions(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilitySuccessionPlan[]; total: number }>('/mobility/successions', contextParams(filters))
  },
  createSuccession(data: Partial<MobilitySuccessionPlan>) {
    return apiClient.post<{ status: number; data: MobilitySuccessionPlan }>('/mobility/successions', { ...contextParams(), ...data })
  },
  updateSuccession(id: number, data: Partial<MobilitySuccessionPlan>) {
    return apiClient.put<{ status: number; data: MobilitySuccessionPlan }>(`/mobility/successions/${id}`, { ...contextParams(), ...data })
  },
  deleteSuccession(id: number) {
    return apiClient.delete<{ status: number }>(`/mobility/successions/${id}`, contextParams())
  },

  getPools(filters?: Record<string, string>) {
    return apiClient.get<{ status: number; data: MobilityTalentPool[]; total: number }>('/mobility/pools', contextParams(filters))
  },
  createPool(data: Partial<MobilityTalentPool>) {
    return apiClient.post<{ status: number; data: MobilityTalentPool }>('/mobility/pools', { ...contextParams(), ...data })
  },
  getPoolMembers(poolId: number) {
    return apiClient.get<{ status: number; data: TalentPoolMember[] }>(`/mobility/pools/${poolId}/members`, contextParams())
  },
  addPoolMember(poolId: number, userId: number) {
    return apiClient.post<{ status: number; data: TalentPoolMember }>(`/mobility/pools/${poolId}/members`, { ...contextParams(), user_id: userId })
  },
  removePoolMember(poolId: number, userId: number) {
    return apiClient.delete<{ status: number }>(`/mobility/pools/${poolId}/members/${userId}`, contextParams())
  },

  /**
   * CAN FAIL WHERE THE POSTING ITSELF LOADS FINE - no AI model configured
   * (503), or generation failing (502). Callers should treat that as "no
   * explanation available", never as "the candidate order is wrong".
   */
  explainJobMatch(jobId: number) {
    return apiClient.get<{ status: number; message?: string; data: MobilityJobMatchExplanation }>(
      `/mobility/jobs/${jobId}/explain`,
      contextParams(),
    )
  },

  /** Same failure shape as explainJobMatch() above - a missing explanation is never an error about the slate itself. */
  explainSuccession(criticalJobroleId: number) {
    return apiClient.get<{ status: number; message?: string; data: MobilitySuccessionExplanation }>(
      `/mobility/successions/${criticalJobroleId}/explain`,
      contextParams(),
    )
  },
}

