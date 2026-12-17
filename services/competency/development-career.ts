/**
 * Development & Career Path Workspace service.
 *
 * Backed by the additive Laravel development-plan / career-path / learning
 * endpoints (token + sub_institute_id via withLaravelParams, JSON envelope
 * {status,message,data}):
 *
 *   Development plans
 *     GET    /competency/development-plans                       - list (+ filters/sort/paging)
 *     GET    /competency/development-plans/metrics               - the 5 KPI cards
 *     GET    /competency/development-plans/owners                - "Approver: All" options (the people who approve a plan)
 *     GET    /competency/employee-options                        - employee picker
 *     POST   /competency/development-plans                       - create (existing route)
 *     GET/PUT/DELETE /competency/development-plans/{id}          - detail / edit / delete
 *     POST   /competency/development-plans/{id}/decision         - approve / reject (PL2a)
 *     GET    /competency/development-plans/{id}/gaps             - Competency Gaps tab
 *     GET    /competency/development-plans/{id}/history          - Notes & History tab
 *     GET/POST /competency/development-plans/{id}/actions        - Actions tab
 *     PUT/DELETE /competency/development-plans/{id}/actions/{aid}
 *
 *   Career paths
 *     GET/POST /competency/career-paths                          - list / create
 *     GET/PUT/DELETE /competency/career-paths/{id}
 *     GET    /competency/career-paths/explorer                   - Career Path Explorer
 *     GET    /competency/career-paths/role-options               - step picker
 *
 *   Learning assignments (lms_assignments rows tagged source='competency')
 *     GET/POST /competency/learning-assignments
 *     PUT/DELETE /competency/learning-assignments/{id}
 *     GET    /competency/learning-assignments/courses            - course picker
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import { employeeOptionsService } from '@/services/competency/employee-options'
import type { CustomFieldsPayload } from '@/lib/fields/types'

export interface DevCareerApiResponse<T> {
  status: number
  message: string
  data: T
}

export interface DevCareerPagination {
  page: number
  per_page: number
  total: number
  last_page: number
}

export interface DevCareerListResponse<T> extends DevCareerApiResponse<T> {
  pagination: DevCareerPagination
}

/* ------------------------------------------------------------------ *
 * Development plans
 * ------------------------------------------------------------------ */

/** s_competency_development_plans.status - the raw values the API filters on. */
export type PlanStatus = 'active' | 'completed' | 'overdue' | 'on_hold'

export interface DevelopmentPlan {
  id: number
  title: string
  user_id: number | null
  employee_name: string | null
  employee_initials: string | null
  employee_no: string | null
  jobrole: string | null
  department_id: number | null
  department: string | null
  status: string
  /** Display label derived server-side: active -> "In Progress", etc. */
  status_label: string
  progress: number
  start_date: string | null
  due_date: string | null
  start_date_label: string | null
  due_date_label: string | null
  approver_id: number | null
  owner_name: string | null
  owner_initials: string | null
  approval_status: string | null
  competency_id: number | null
  framework_id: number | null
  career_path_id: number | null
  completed_at: string | null
  /*
   * PL1 - where the plan started, where it must get to, where it came from. ALL FIVE ARE OPTIONAL BECAUSE THEY ARE ABSENT FROM AN OLDER BACK END (and from a database whose
   * migration has not run): the server sends them together or not at all, so the PRESENCE of `starting_level` (even as null) is the proof that this server keeps them.
   * `null` then means "nothing recorded", never "zero".
   */
  /** The competency's name, resolved in this organisation (a legacy skill id is named from the skills table, never blank). */
  competency_name?: string | null
  /** Where that name came from: `skill` = an older plan whose saved number is a skill, not a competency. */
  competency_source?: 'competency' | 'skill' | null
  /** The person's level on the competency when the plan was made (1-5, up to two decimals), recorded by the server. */
  starting_level?: number | null
  /** The level the plan must reach (1-5). */
  target_level?: number | null
  /** Where the plan came from. */
  source?: string | null
}

export interface PlanMilestone {
  id: number
  title: string
  status: string
  due_date: string | null
}

/**
 * PL2a - who decided a plan, when and why. The server sends it only for an approved or rejected plan whose decision it knows, so the KEY IS OPTIONAL (absent from an older back end,
 * and from a plan that is waiting or has no approver).
 */
export interface PlanDecision {
  by_id: number | null
  by_name: string | null
  /** The stamp as the server stored it. */
  at: string | null
  /** The same moment as the screen prints it, e.g. "07 Dec 2026". */
  at_label: string | null
  reason: string | null
}

/**
 * PL2b - what closing this plan means for the person looking at it. The server sends it ONLY while the organisation has switched on "a plan closes only when the gap is met", so the KEY
 * IS OPTIONAL (absent from an older back end and from every organisation that has not chosen it): absent means "draw nothing new". Every flag is the server's own answer for THIS caller.
 */
export interface PlanClosingView {
  /** The rule is on for this organisation. */
  on: boolean
  /** The plan names a competency, so there is something to re-measure (a plan with none completes by itself, as before). */
  applies: boolean
  /** Every action is done and the plan is not closed yet: it waits for a re-measure. */
  awaiting: boolean
  /** This caller may try to close it (the plan's manager tier or the named approver; never the plan's own person). */
  may_close: boolean
  /** This caller may close it with a reason when the capability does not show the gap as met (a people manager or HR). */
  may_override: boolean
}

export interface DevelopmentPlanDetail extends DevelopmentPlan {
  objective: string | null
  focus_areas: string[]
  career_path: { id: number; name: string; status: string } | null
  next_milestone: PlanMilestone | null
  action_counts: { total: number; completed: number }
  decision?: PlanDecision | null
  closing?: PlanClosingView | null
}

/** PL2b: the body of the close step. No reason = "close it if the capability shows the gap is met"; a reason = "close it anyway" (people managers and HR only; at most 500 characters). */
export interface PlanClosePayload {
  reason?: string
}

/** PL2a: the body of the approval step. A reason is required to reject (the server refuses without one) and is stored with the decision. */
export interface PlanDecisionPayload {
  decision: 'approve' | 'reject'
  reason?: string
}

export type PlanSortField = 'title' | 'status' | 'progress' | 'due_date' | 'created_at'

export interface DevelopmentPlanListParams {
  search?: string
  status?: string
  department_id?: string
  approver_id?: string
  jobrole?: string
  career_path_id?: string
  /** Drill-through from a competency's detail panel. */
  competency_id?: string
  /** Command Center drilldown: only plans awaiting approval. */
  pending_approval?: string
  sort?: PlanSortField
  direction?: 'asc' | 'desc'
  page?: number
  per_page?: number
}

/** PL1: where a plan came from. Only `manual` has a writer on screen today; the other words are for the career-path and assessment steps and other clients. */
export type PlanSource = 'manual' | 'gap' | 'career_path' | 'assessment'

export interface DevelopmentPlanPayload {
  title: string
  objective?: string
  focus_areas?: string[]
  /** The employee the plan is FOR. Distinct from the context user_id (the actor). */
  user_id_target?: number | string
  jobrole?: string
  department_id?: number | string
  approver_id?: number | string
  career_path_id?: number | string
  /** A number to link it; an empty string to unlink it (on an edit). Leave the key out to leave the plan's competency exactly as it is. */
  competency_id?: number | string
  framework_id?: number | string
  status?: PlanStatus
  progress?: number
  start_date?: string
  due_date?: string
  /** PL1: only on a create - an edit never changes where a plan came from. */
  source?: PlanSource
  /**
   * PL1: the server records these itself from the engine when a plan is made with a competency; send one only when you hold a real value (a screen that opens a plan from a known gap).
   * The plan form never sends them.
   */
  starting_level?: number
  target_level?: number
}

export interface PlanMetrics {
  active_plans: number
  active_plans_delta: number
  in_progress: number
  in_progress_percent: number
  completed: number
  completed_delta: number
  career_paths: number
  career_paths_delta: number
  learning_assigned: number
  learning_delta: number
  total_plans: number
  overdue: number
  on_hold: number
  pending_approval: number
}

export interface FilterOption {
  value: string
  label: string
}

export interface EmployeeOption {
  id: number
  name: string
  initials: string
  employee_no: string | null
  jobrole: string | null
  jobrole_id: number | null
  department_id: number | null
}

/* -- Plan detail tabs -- */

/**
 * TWO ARMS, AND THEY ARE NOT THE SAME QUESTION.
 *
 * This tab used to render ONE list under a heading that said "Competency",
 * built from the SKILL library, in which an unrated item was scored 0 and
 * therefore shown as a shortfall. Measured on live: **3,274 of the 3,643 rows
 * it presented as shortfalls (89.9%) were items nobody had ever assessed**, and
 * 55 of 164 plans displayed a person failing everything.
 *
 *   competency_gaps - the ASSESSMENT arm, from the one server-side gap engine
 *   skill_gaps      - the GUIDANCE arm, kept because it is what 161 of 164
 *                     plans actually have
 *
 * NO ARITHMETIC IN THE CLIENT. Every level and every state is decided by the
 * server; this module shapes types.
 */

/** Measured verdicts vs the states that are NOT findings about the person. */
export type GapItemState = 'met' | 'gap' | 'not_assessed' | 'unmeasured' | 'no_target' | 'unverified' | 'stale'

interface PlanGapItemBase {
  name: string
  required: number | null
  /** NULL means NOT ASSESSED — never render this as 0. */
  current: number | null
  /** Only present where something was measured AND a target exists. */
  gap: number | null
  state: GapItemState
  is_focus: boolean
}

/** The assessment arm. `competency_id` is a real competency id. */
export interface CompetencyGapItem extends PlanGapItemBase {
  competency_id: number
  code: string | null
  is_mandatory: boolean
  /** 0–1. How much of the competency's weight the level speaks for. */
  coverage: number
}

/**
 * The guidance arm. Carries `skill_id`, NOT `competency_id` — the old shape
 * named this field for one id-space and filled it from another, and those ids
 * were then saved onto plan actions. 61 rows on live held a skill id in a
 * competency column because of it.
 */
export interface SkillGapItem extends PlanGapItemBase {
  skill_id: number | null
  category: string | null
  /** The stored text, shown where it is not a number (live holds "Advanced"). */
  required_raw: string
  last_assessed: string | null
}

export interface GapSummary {
  total: number
  met: number
  gaps: number
  /** Its own number. Neither a pass nor a shortfall. */
  not_assessed: number
  /** Requirements whose level is not a number on the scale. */
  no_target: number
  /**
   * FO1d: rows only the person has rated, and rows whose newest rating is old. The server sends each ONLY when there is one (a capability-engine switch is on), so both are optional:
   * absent means zero. They are in `total` and in neither `met` nor `gaps` nor `measured`.
   */
  unverified?: number
  stale?: number
  measured: number
  /** Share of what was MEASURED, so unassessed items cannot inflate it. */
  met_percent: number
}

export interface MandatoryItemBelow {
  competency_id: number
  competency_name: string
  kasba_item_id: number
  kasba_type: string
  item_label: string | null
  rating: number
  required: number
}

export interface PlanGaps {
  jobrole: string | null
  jobrole_id: number | null
  competency_gaps: {
    items: CompetencyGapItem[]
    summary: GapSummary
    mandatory_below_required: MandatoryItemBelow[]
    /** Distinguishes "no requirements set" from "everything met". */
    has_requirements: boolean
    /** False when the plan's role name matches several roles, or none. */
    jobrole_resolved: boolean
  }
  skill_gaps: {
    items: SkillGapItem[]
    summary: GapSummary
  }
  /** @deprecated Legacy mirror of `skill_gaps`. Use the named arms. */
  items: SkillGapItem[]
  /** @deprecated Legacy mirror of `skill_gaps.summary`. */
  summary: GapSummary
}

export type PlanActionType = 'milestone' | 'training' | 'mentoring' | 'project' | 'reading' | 'other'
export type PlanActionStatus = 'pending' | 'in_progress' | 'completed' | 'blocked'

export interface PlanAction {
  id: number
  title: string
  description: string | null
  action_type: string
  status: string
  competency_id: number | null
  competency_name: string | null
  owner_id: number | null
  owner_name: string | null
  due_date: string | null
  due_date_label: string | null
  completed_at: string | null
  sequence: number
}

export interface PlanActionPayload {
  title: string
  description?: string
  action_type?: PlanActionType
  status?: PlanActionStatus
  competency_id?: number
  owner_id?: number
  due_date?: string
  sequence?: number
}

export interface PlanHistoryEntry {
  id: number
  action: string
  description: string | null
  by: string
  date: string | null
}

/* ------------------------------------------------------------------ *
 * Career paths
 * ------------------------------------------------------------------ */

export interface CareerPathSummary {
  id: number
  name: string
  description: string | null
  department_id: number | null
  department: string | null
  job_family: string | null
  status: string
  step_count: number
  roles: string[]
  linked_plans: number
  created_at: string | null
  /** PL3: how many of the path's steps have requirements. Absent from an older back end. */
  requirements_summary?: RequirementsSummary
}

/** PL3: a path's steps against their requirements, with the sentence that says it (the server's own words). */
export interface RequirementsSummary {
  steps: number
  with_requirements: number
  without_requirements: number
  sentence: string
}

export interface CareerPathStep {
  id?: number
  jobrole: string
  jobrole_id: number | null
  job_level: string | null
  step_order: number
  step_type: string
  description: string | null
  /** PL3: how many requirement rows the step's role has (0 = none, or the role is unknown). Absent from an older back end. */
  requirement_count?: number
}

export interface CareerPathDetail {
  id: number
  name: string
  description: string | null
  department_id: number | null
  department: string | null
  job_family: string | null
  status: string
  steps: CareerPathStep[]
  /** PL3. Absent from an older back end. */
  requirements_summary?: RequirementsSummary
}

export interface CareerPathPayload {
  name: string
  description?: string
  department_id?: number | string
  department?: string
  job_family?: string
  status?: 'draft' | 'active' | 'archived'
  steps?: Array<{ jobrole: string; jobrole_id?: number | null; job_level?: string | null; step_type?: string }>
  custom_fields?: CustomFieldsPayload
}

/**
 * Readiness for a target role, on ONE arm.
 *
 * `percent` is the share of what was MEASURED, and `coverage` says how much of
 * the requirement that speaks for. The two travel together because the percent
 * alone is misleading: on live, one employee read "3% ready" under the old
 * formula because 16 of 17 requirements were unassessed and counted as zeros —
 * they had in fact met the only one anybody had looked at.
 */
export interface RoleMatch {
  /** NULL means nothing was measured — "unknown", not "none of it". */
  percent: number | null
  /** 0–1. Share of the requirement that has actually been assessed. */
  coverage: number
  measured: number
  required: number
}

export interface ExplorerNode extends CareerPathStep {
  is_current: boolean
  /** The ASSESSMENT arm — competencies, via the one gap engine. NULL if none set. */
  competency_match: RoleMatch | null
  /** The GUIDANCE arm — skills. NULL if the role has no skill requirements. */
  skill_match: RoleMatch | null
  /**
   * The skill percent, kept for callers that read a single number.
   * NULL where nothing was measured — it used to be a confident 0.
   */
  match_percent: number | null
  required_skills: number
  /** PL3: requirement rows of the step's role. Absent from an older back end. */
  requirement_count?: number
}

export interface ExplorerLateralRole {
  jobrole: string
  jobrole_id: number
  job_level: string | null
  skill_match: RoleMatch | null
  match_percent: number | null
}

export interface CareerExplorer {
  career_path_id: number | null
  name: string
  current_role: string | null
  employee_id: number | null
  /** career_path | career_journey | related | department | none */
  source: string
  nodes: ExplorerNode[]
  lateral_roles: ExplorerLateralRole[]
  /**
   * PL3 (all three absent from an older back end). `on_path`: null while nobody is in scope, true / false once somebody is (is their own job role a step of this path?).
   * `next_role`: the reading of the step after theirs - null when they are not on the path, or it is the last step. `requirements_summary`: only for an authored path.
   */
  on_path?: boolean | null
  next_role?: ExplorerNextRole | null
  requirements_summary?: RequirementsSummary | null
}

/** One requirement of the next role that the person does not meet (worst first). `state` is the engine's: gap, unmeasured, or - once an organisation turns a switch on - no_target, unverified, stale. */
export interface NextRoleRequirement {
  competency_id: number
  competency_name: string
  /** NULL: the role states no level. */
  required_level: number | null
  /** NULL: nobody has rated it. */
  measured_level: number | null
  gap: number | null
  state: string
  is_mandatory: boolean
}

/**
 * PL3: the reading of the NEXT step of a path for the person the explorer was asked for. `readiness` is computed on the server from what the one engine measured: ready (Ready now), close
 * (Close), developing (Still developing), not_enough_information (Not enough information). It carries no time and is not a promotion decision (`note` says so).
 */
export interface ExplorerNextRole {
  jobrole_id: number | null
  jobrole: string
  job_level: string | null
  readiness: string
  label: string
  /** no_role | no_requirements | little_measured - only while the reading is "not enough information". */
  reason: string | null
  sentence: string
  note: string
  requirement_count: number
  measured_count: number
  met_count: number
  unmet_count: number
  not_met: NextRoleRequirement[]
  source: string
  career_path_id: number | null
  /** R4 automatic readiness; optional for compatibility with older APIs. */
  automatic_readiness?: {
    key: 'ready' | 'almost_ready' | 'not_ready' | string
    label: string
    score: number
    requirement_count: number
    met_count: number
    mandatory_more_than_one_short: boolean
  }
  requirements_source?: 'defined' | 'derived' | string
  requirements_note?: string | null
}

export interface RoleOption {
  id: number
  jobrole: string
  job_level: string | null
  department: string | null
  department_id: number | null
  /** PL3: requirement rows of this role. Absent from an older back end. */
  requirement_count?: number
}

/* ------------------------------------------------------------------ *
 * Learning assignments
 * ------------------------------------------------------------------ */

export type LearningStatus = 'Not Started' | 'In Progress' | 'Completed' | 'Overdue'
export type LearningType = 'Mandatory' | 'Optional' | 'Recommended'

export interface LearningAssignment {
  id: number
  user_id: number
  employee_name: string | null
  employee_initials: string | null
  course_id: number
  course_name: string | null
  course_type: string | null
  course_category: string | null
  assignment_type: string
  status: string
  progress: number
  approval_status: string
  due_date: string | null
  due_date_label: string | null
  assigned_by: string | null
  assigned_on: string | null
  development_plan_id: number | null
  plan_title: string | null
  competency_id: number | null
  competency_name: string | null
}

export interface LearningAssignmentListParams {
  search?: string
  status?: string
  assignment_type?: string
  development_plan_id?: string
  employee_id?: string
  /** Drill-through from a competency's detail panel. */
  competency_id?: string
  page?: number
  per_page?: number
}

export interface LearningAssignmentPayload {
  course_id: number
  user_ids: number[]
  assignment_type?: LearningType
  status?: LearningStatus
  due_date?: string
  development_plan_id?: number
  competency_id?: number
}

export interface CourseOption {
  id: number
  name: string
  type: string | null
  category: string | null
}

/* ------------------------------------------------------------------ *
 * Helpers
 * ------------------------------------------------------------------ */

/** Serialise a mixed param bag into the string map apiClient.get expects, dropping blanks and 'all'. */
function toStringParams(input: Record<string, string | number | undefined | null>): Record<string, string> {
  const out: Record<string, string> = {}
  for (const [key, value] of Object.entries(input)) {
    if (value === undefined || value === null) continue
    const normalized = String(value).trim()
    if (normalized === '' || normalized === 'all') continue
    out[key] = normalized
  }
  return out
}

/** Laravel reads focus_areas as a comma-separated string; arrays are joined here. */
function serializePayload(payload: object): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [key, value] of Object.entries(payload)) {
    if (value === undefined) continue
    out[key] = Array.isArray(value) ? value.join(',') : value
  }
  return out
}

export const developmentCareerService = {
  /* -- Development plans -- */
  listPlans: (context: LaravelContext, params?: DevelopmentPlanListParams) =>
    apiClient.get<DevCareerListResponse<DevelopmentPlan[]>>(
      '/competency/development-plans',
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  getMetrics: (context: LaravelContext) =>
    apiClient.get<DevCareerApiResponse<PlanMetrics>>(
      '/competency/development-plans/metrics',
      withLaravelParams(context),
    ),

  getOwners: (context: LaravelContext) =>
    apiClient.get<DevCareerApiResponse<FilterOption[]>>(
      '/competency/development-plans/owners',
      withLaravelParams(context),
    ),

  // every page of the picker (P1); the row type here has a required `jobrole_id`, the shared reader's is optional
  getEmployees: (context: LaravelContext, search?: string) =>
    employeeOptionsService.all(context, search).then((res) => ({ ...res, data: res.data.map((row) => ({ ...row, jobrole_id: row.jobrole_id ?? null })) })),

  getPlan: (context: LaravelContext, id: number) =>
    apiClient.get<DevCareerApiResponse<DevelopmentPlanDetail>>(
      `/competency/development-plans/${id}`,
      withLaravelParams(context),
    ),

  createPlan: (context: LaravelContext, payload: DevelopmentPlanPayload) =>
    apiClient.post<DevCareerApiResponse<{ id: number }>>('/competency/development-plans', {
      ...withLaravelParams(context),
      ...serializePayload(payload),
    }),

  updatePlan: (context: LaravelContext, id: number, payload: Partial<DevelopmentPlanPayload>) =>
    apiClient.put<DevCareerApiResponse<{ id: number }>>(`/competency/development-plans/${id}`, {
      ...withLaravelParams(context),
      ...serializePayload(payload),
    }),

  deletePlan: (context: LaravelContext, id: number) =>
    apiClient.delete<DevCareerApiResponse<null>>(
      `/competency/development-plans/${id}`,
      withLaravelParams(context),
    ),

  /** PL2a: approve or reject a plan. The server decides who may; a rejection needs a reason. */
  decidePlan: (context: LaravelContext, id: number, payload: PlanDecisionPayload) =>
    apiClient.post<DevCareerApiResponse<{ id: number; approval_status: string | null; decision: PlanDecision | null }>>(
      `/competency/development-plans/${id}/decision`,
      { ...withLaravelParams(context), ...payload },
    ),

  /**
   * PL2b: close a plan. Without a reason the server closes it only when the capability shows the gap is met and otherwise answers 409 with the engine's own sentence (and the word in
   * `errors.capability`); with a reason a people manager or HR closes it anyway. Only reachable while the organisation has switched the rule on.
   */
  closePlan: (context: LaravelContext, id: number, payload: PlanClosePayload) =>
    apiClient.post<DevCareerApiResponse<{ id: number; status: string; closed_with_reason: boolean }>>(
      `/competency/development-plans/${id}/close`,
      { ...withLaravelParams(context), ...payload },
    ),

  /* -- Plan detail tabs -- */
  getGaps: (context: LaravelContext, id: number) =>
    apiClient.get<DevCareerApiResponse<PlanGaps>>(
      `/competency/development-plans/${id}/gaps`,
      withLaravelParams(context),
    ),

  getActions: (context: LaravelContext, id: number) =>
    apiClient.get<DevCareerApiResponse<PlanAction[]>>(
      `/competency/development-plans/${id}/actions`,
      withLaravelParams(context),
    ),

  createAction: (context: LaravelContext, id: number, payload: PlanActionPayload) =>
    apiClient.post<DevCareerApiResponse<{ id: number; plan_progress: number | null }>>(
      `/competency/development-plans/${id}/actions`,
      { ...withLaravelParams(context), ...serializePayload(payload) },
    ),

  updateAction: (context: LaravelContext, id: number, actionId: number, payload: Partial<PlanActionPayload>) =>
    apiClient.put<DevCareerApiResponse<{ id: number; plan_progress: number | null }>>(
      `/competency/development-plans/${id}/actions/${actionId}`,
      { ...withLaravelParams(context), ...serializePayload(payload) },
    ),

  deleteAction: (context: LaravelContext, id: number, actionId: number) =>
    apiClient.delete<DevCareerApiResponse<{ plan_progress: number | null }>>(
      `/competency/development-plans/${id}/actions/${actionId}`,
      withLaravelParams(context),
    ),

  getHistory: (context: LaravelContext, id: number) =>
    apiClient.get<DevCareerApiResponse<PlanHistoryEntry[]>>(
      `/competency/development-plans/${id}/history`,
      withLaravelParams(context),
    ),

  /* -- Career paths -- */
  listCareerPaths: (context: LaravelContext, params?: { search?: string; status?: string; page?: number; per_page?: number }) =>
    apiClient.get<DevCareerListResponse<CareerPathSummary[]>>(
      '/competency/career-paths',
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  getCareerPath: (context: LaravelContext, id: number) =>
    apiClient.get<DevCareerApiResponse<CareerPathDetail>>(
      `/competency/career-paths/${id}`,
      withLaravelParams(context),
    ),

  createCareerPath: (context: LaravelContext, payload: CareerPathPayload) =>
    apiClient.post<DevCareerApiResponse<{ id: number }>>('/competency/career-paths', {
      ...withLaravelParams(context),
      ...payload,
    }),

  updateCareerPath: (context: LaravelContext, id: number, payload: Partial<CareerPathPayload>) =>
    apiClient.put<DevCareerApiResponse<{ id: number }>>(`/competency/career-paths/${id}`, {
      ...withLaravelParams(context),
      ...payload,
    }),

  deleteCareerPath: (context: LaravelContext, id: number) =>
    apiClient.delete<DevCareerApiResponse<null>>(
      `/competency/career-paths/${id}`,
      withLaravelParams(context),
    ),

  getExplorer: (context: LaravelContext, params?: { plan_id?: number; career_path_id?: number; employee_id?: number }) =>
    apiClient.get<DevCareerApiResponse<CareerExplorer>>(
      '/competency/career-paths/explorer',
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  getRoleOptions: (context: LaravelContext, search?: string) =>
    apiClient.get<DevCareerApiResponse<RoleOption[]>>(
      '/competency/career-paths/role-options',
      withLaravelParams(context, toStringParams({ search })),
    ),

  /* -- Learning assignments -- */
  listLearning: (context: LaravelContext, params?: LearningAssignmentListParams) =>
    apiClient.get<DevCareerListResponse<LearningAssignment[]>>(
      '/competency/learning-assignments',
      withLaravelParams(context, toStringParams({ ...params })),
    ),

  assignLearning: (context: LaravelContext, payload: LearningAssignmentPayload) =>
    apiClient.post<DevCareerApiResponse<{ assigned: number }>>('/competency/learning-assignments', {
      ...withLaravelParams(context),
      ...payload,
    }),

  updateLearning: (
    context: LaravelContext,
    id: number,
    payload: { status?: LearningStatus; progress?: number; due_date?: string; assignment_type?: LearningType },
  ) =>
    apiClient.put<DevCareerApiResponse<{ id: number }>>(`/competency/learning-assignments/${id}`, {
      ...withLaravelParams(context),
      ...payload,
    }),

  deleteLearning: (context: LaravelContext, id: number) =>
    apiClient.delete<DevCareerApiResponse<null>>(
      `/competency/learning-assignments/${id}`,
      withLaravelParams(context),
    ),

  getCourses: (context: LaravelContext, search?: string) =>
    apiClient.get<DevCareerApiResponse<CourseOption[]>>(
      '/competency/learning-assignments/courses',
      withLaravelParams(context, toStringParams({ search })),
    ),
}
