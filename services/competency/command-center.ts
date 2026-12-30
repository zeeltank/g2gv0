/**
 * Competency Command Center service.
 *
 * Backed by the Laravel /api/competency/* endpoints:
 *   GET  /competency/command-center          - full dashboard payload
 *   GET  /competency/command-center/calendar - dated things for the calendar (from, to, same filters and team view)
 *   GET  /competency/command-center/analytics - the figures behind the charts (ratings by month, rating levels, what falls due by month; same filters and team view)
 *   GET  /competency/command-center/courseless-top - the competencies people are below target on that have no working course, ranked (the whole organisation; no filter)
 *   GET  /competency/command-center/filters  - the filter dropdowns (departments, job roles, Centers)
 *
 * Every call carries the standard Laravel context (token, sub_institute_id,
 * user_id, syear) via withLaravelParams, exactly like services/hrms/leave.ts.
 *
 * There is deliberately no "create" call here any more. The dashboard used to POST
 * assessments, plans and certificates with no person attached, and a flat skill
 * row in place of a competency; creating those now happens on the screens that
 * do it properly (the dashboard's shortcuts open them).
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import { viewParams } from '@/lib/competency/team-scope'

/** Every /api/competency/* endpoint replies with this envelope. */
export interface CompetencyApiResponse<T> {
  status: number
  message: string
  data: T
}

/* ------------------------------------------------------------------ *
 * Dashboard payload
 * ------------------------------------------------------------------ */

/**
 * What the Center filter does to a figure.
 *  - institute: the same whichever Center is chosen (a definition has no Center)
 *  - center:    follows the Center filter (it is about people)
 *  - you:       personal to the signed-in user, never narrowed
 */
export type CommandCenterFigureScope = 'institute' | 'center' | 'you'

export interface CommandCenterSummaryTile {
  key: string
  label: string
  value: number
  desc: string
  total?: number
  scope?: CommandCenterFigureScope
}

export interface CommandCenterProgressRing {
  key: string
  title: string
  /** null = there is nothing to measure yet. It is NOT 0%. */
  percent: number | null
  current: number
  total: number
  sub: string
  scope?: CommandCenterFigureScope
}

export interface CommandCenterWorkQueue {
  key: string
  label: string
  count: number
  scope?: CommandCenterFigureScope
}

export interface CommandCenterActivity {
  id: number
  user: string
  action: string
  time: string
  timestamp: string | null
}

export interface CommandCenterCycle {
  id: number
  name: string
  status: string
  start_date: string | null
  end_date: string | null
  range_label: string | null
}

export interface CommandCenterCalendar {
  cycle: CommandCenterCycle | null
  upcoming_count: number
}

/**
 * Whose figures the Dashboard shows (DA4). 'organisation' is everybody and the default; 'my_reports' is the signed-in manager's direct reports only. It is a VIEW: it narrows what is
 * shown and changes nothing about what the person may open.
 */
export type DashboardView = 'organisation' | 'my_reports'

/** What the filters actually did - so the screen never has to guess. */
export interface CommandCenterScope {
  centers_ready: boolean
  location_id: number | null
  center: string | null
  people_in_scope: number | null
  /** True when a CENTER is chosen (not the team view). */
  filter_applied: boolean
  /** DA4: which people the figures are about. Absent on an older server, which then answers for the whole organisation. */
  view?: DashboardView
  /** DA4: how many active direct reports the signed-in person has, whatever view or filters are on. Absent on an older server (no team toggle is offered then). */
  my_reports_count?: number
}

export interface CapabilityPeople {
  in_scope: number
  with_role: number
  /** Their role states what the job needs (at least one requirement with a level). */
  assessable: number
  /** At least one required competency has been rated. */
  measured: number
  with_gap: number
  meeting_all: number
}

/** met / gap / unmeasured as in the gap report; no_target = the role requirement has NO level (never counted as met). */
export interface CapabilityRequirements {
  total: number
  met: number
  gap: number
  unmeasured: number
  no_target: number
  /**
   * Requirement rows whose only ratings are the person's own. Present ONLY when the organisation has an engine switch on (FO1b); an older server, or an organisation with every switch
   * off, sends no such key, and the screen then says nothing about it.
   */
  unverified?: number
  /** Requirement rows whose newest rating is older than the organisation's window. Present only when a switch is on (FO1c). */
  stale?: number
}

/** The organisation's three engine switches (FO1a-c). All off by default; the capability block carries them ONLY when at least one is on. */
export interface CapabilityEngineSwitches {
  no_target_is_not_met: boolean
  self_rating_is_unverified: boolean
  /** 0 = a rating never goes stale. */
  stale_after_days: number
}

export interface CapabilityByCenter {
  /** null = people with no (active) center. */
  center_id: number | null
  center: string
  people: number
  assessable: number
  measured: number
  with_gap: number
  meeting_all: number
}

export interface CapabilityTopGap {
  competency_id: number
  name: string
  required: number | null
  mandatory: boolean
  people_below: number
  people_unmeasured: number
  worst_gap: number
  /** A live course is mapped to this competency, so the gap can be closed by assigning it. */
  has_course: boolean
}

export interface CapabilityEvidence {
  ratings: number
  self_reported: number
  assessor_rated: number
  last_rated_at: string | null
}

export interface CapabilityDiagnostics {
  people_without_role: number
  /** null = this institute has no centers, so "no center" is not a problem to report. */
  people_without_center: number | null
  roles_in_use_without_requirements: number
  requirements_without_level: number
}

export interface CapabilityHealth {
  people: CapabilityPeople
  requirements: CapabilityRequirements
  roles: { in_use: number; with_requirements: number }
  by_center: CapabilityByCenter[]
  top_gaps: CapabilityTopGap[]
  /** How many gaps there are in all, before `top_gaps` was cut to the biggest few. Absent on an older server (the screen then simply does not say). */
  top_gaps_total?: number
  evidence: CapabilityEvidence
  diagnostics: CapabilityDiagnostics
  /** Present only when at least one engine switch is on for this organisation (FO1d). Absent = today's behaviour. */
  engine?: CapabilityEngineSwitches
}

export interface CommandCenterData {
  scope: CommandCenterScope
  summary: CommandCenterSummaryTile[]
  progress: CommandCenterProgressRing[]
  /** null = the capability block could not be measured (the rest of the dashboard still loaded). */
  capability: CapabilityHealth | null
  work_queues: CommandCenterWorkQueue[]
  recent_activity: CommandCenterActivity[]
  /** The old one-line "calendar" (a cycle and a count). The Dashboard no longer draws it: the real calendar is the separate feed below. Kept so an older or newer server still parses. */
  assessment_calendar?: CommandCenterCalendar
}

/* ------------------------------------------------------------------ *
 * Calendar feed
 * ------------------------------------------------------------------ */

/** The kinds of dated thing the calendar feed can carry (the server decides which exist). */
export type CommandCenterCalendarKind =
  | 'assessment_due'
  | 'cycle_start'
  | 'cycle_end'
  | 'credential_expiry'
  | 'plan_due'
  | 'learning_due'

/** One row per day and kind. `label` is worded by the server and never names a person. */
export interface CommandCenterCalendarEvent {
  /** 'YYYY-MM-DD'. */
  date: string
  kind: CommandCenterCalendarKind | string
  count: number
  label: string
  /** Still open although the date has passed. */
  overdue: boolean
}

export interface CommandCenterCalendarFeed {
  from: string
  to: string
  events: CommandCenterCalendarEvent[]
}

/* ------------------------------------------------------------------ *
 * Analytics feed (the charts)
 * ------------------------------------------------------------------ */

/** Ratings given in one calendar month: by an assessor or a test (`checked`), and by the person about themselves (`self`). */
export interface CommandCenterRatingMonth {
  /** 'YYYY-MM'. */
  month: string
  checked: number
  self: number
}

export interface CommandCenterAssessmentMonth {
  month: string
  completed: number
}

/** How many ratings sit at one level (1 to 5). */
export interface CommandCenterLevelCount {
  level: number
  count: number
}

/** What falls due in one calendar month, by kind. Counts only: never a person, never a title. */
export interface CommandCenterDueMonth {
  month: string
  assessments: number
  credentials: number
  plans: number
  learning: number
}

/**
 * The figures behind the dashboard's charts. Each section fails on its own: a section that could not be measured is null (and the others are still sent), so one broken source
 * blanks one chart, never the page.
 */
export interface CommandCenterAnalytics {
  /** The six months ending with the current one, oldest first ('YYYY-MM'). */
  months_back: string[]
  /** The six months starting with the current one ('YYYY-MM'). */
  months_ahead: string[]
  ratings_by_month: CommandCenterRatingMonth[] | null
  assessments_by_month: CommandCenterAssessmentMonth[] | null
  levels: CommandCenterLevelCount[] | null
  due_by_month: CommandCenterDueMonth[] | null
}

/* ------------------------------------------------------------------ *
 * Competencies without a course (the Dashboard's "Add a course" list)
 * ------------------------------------------------------------------ */

/** One competency that people are below target on and that no working course covers. A competency nobody is below target on is never in the list. */
export interface CourselessCompetency {
  competency_id: number
  name: string
  /** The highest level any job role needs; null when no role states one. */
  required: number | null
  /** At least one job role needs it as a mandatory requirement. */
  mandatory: boolean
  /** Measured people below the level their role needs. */
  people_below: number
  people_unmeasured: number
  worst_gap: number
  /** Live job roles of the organisation that list it as a requirement. */
  roles_needing: number
}

export interface CourselessTop {
  /** The top of the list, most people below first (a mandatory requirement before an optional one with the same number). */
  rows: CourselessCompetency[]
  /** Every competency of the organisation that has no working course, with or without a gap. */
  total_without_course: number
  /** Of those, how many somebody is below target on: the length of the list before it was cut. */
  without_course_with_gap: number
}

/* ------------------------------------------------------------------ *
 * Filters
 * ------------------------------------------------------------------ */

export interface CompetencyFilterOption {
  value: string
  label: string
}

/**
 * What the Dashboard's three filters offer. The server still sends the free-text lists it always sent (role locations, business units, job families), but the Dashboard no
 * longer shows them: they filter by a free-text column on job roles, which nobody could tell apart from a real place or business unit.
 */
export interface CompetencyFilterOptions {
  departments: CompetencyFilterOption[]
  jobroles: CompetencyFilterOption[]
  /** Real places inside the institute that people are assigned to (Organization Setup > Centers). */
  centers?: CompetencyFilterOption[]
  centers_available?: boolean
  centers_reason?: string | null
}

export interface CompetencyFilters {
  department_id?: string
  jobrole?: string
  /** A Center (tbluser.location_id). */
  location_id?: string
}

/** Drops 'all' / '0' / empty so Laravel's filled() checks skip the param. */
function competencyFilter(value?: string | null) {
  if (value === undefined || value === null) return undefined
  const normalized = String(value).trim()
  return normalized === '' || normalized === '0' || normalized === 'all' ? undefined : normalized
}

function optionalParam(key: string, value?: string | null) {
  const normalized = competencyFilter(value)
  return normalized ? { [key]: normalized } : {}
}

function filterParams(filters?: CompetencyFilters) {
  if (!filters) return {}
  return {
    ...optionalParam('department_id', filters.department_id),
    ...optionalParam('jobrole', filters.jobrole),
    ...optionalParam('location_id', filters.location_id),
  }
}

/* ------------------------------------------------------------------ *
 * What is waiting for THIS person to decide (the Dashboard's "Waiting for your decision")
 * ------------------------------------------------------------------ */

/**
 * GET /competency/approvals cuts each of its two lists (approval requests, role-mapping reviews) at this many rows (ApprovalController::index, `limit(200)`, read in source 15 Dec 2026).
 * A count that reaches it is "at least this many", and the Dashboard says so with a plus sign instead of claiming an exact figure.
 */
export const APPROVAL_LIST_LIMIT = 200

/** The part of an approval row this count reads. */
export interface ApprovalRowForCount {
  source: string
  status: string
}

export interface DecisionCount {
  count: number
  /** True when the server's list was cut: there may be more than `count`. */
  capped: boolean
}

/**
 * How many pending requests THIS person can decide on the Approvals tab. Read in source (ApprovalController, routes/api.php, 15 Dec 2026):
 *   - the queue is READ by the record readers but DECIDED (approve, reject, approve all) only by the record owners (`subject:record_owners`: administrator, HR manager, HR executive).
 *     The caller asks this only for an owner; a reader who is not an owner has nothing to decide, so none is counted and none is asked for.
 *   - only `source: 'approval'` rows (a competency or a framework) are decided there. A role-mapping review (`source: 'mapping-review'`) is listed for completeness but is decided on the
 *     Frameworks & Requirements screen, so it is not counted here (it would be a figure the person cannot act on from the screen the figure opens).
 *   - only a PENDING row waits for a decision.
 */
export function competencyRequestsToDecide(rows: readonly ApprovalRowForCount[]): DecisionCount {
  const count = rows.filter((row) => row.source === 'approval' && row.status === 'pending').length
  return { count, capped: count >= APPROVAL_LIST_LIMIT }
}

export const competencyCommandCenterService = {
  /** `view` 'my_reports' asks for the figures of the caller's direct reports only (DA4); anything else is the whole organisation and sends nothing extra, exactly as before. */
  getCommandCenter: (context: LaravelContext, filters?: CompetencyFilters, view?: DashboardView) =>
    apiClient.get<CompetencyApiResponse<CommandCenterData>>(
      '/competency/command-center',
      withLaravelParams(context, { ...filterParams(filters), ...viewParams(view) }),
    ),

  /**
   * The dated things on the calendar between `from` and `to` (both 'YYYY-MM-DD', at most 120 days apart), narrowed exactly like the figures: the same filters and, for a manager, the same
   * team view. A server without this route answers 404, and the Dashboard then says the calendar is unavailable instead of failing.
   */
  getCalendar: (context: LaravelContext, range: { from: string; to: string }, filters?: CompetencyFilters, view?: DashboardView) =>
    apiClient.get<CompetencyApiResponse<CommandCenterCalendarFeed>>(
      '/competency/command-center/calendar',
      withLaravelParams(context, { ...filterParams(filters), ...viewParams(view), from: range.from, to: range.to }),
    ),

  /**
   * The figures behind the charts, narrowed exactly like the figures: the same filters and, for a manager, the same team view. A server without this route answers 404, and the
   * charts then say they are not available yet instead of failing.
   */
  getAnalytics: (context: LaravelContext, filters?: CompetencyFilters, view?: DashboardView) =>
    apiClient.get<CompetencyApiResponse<CommandCenterAnalytics>>(
      '/competency/command-center/analytics',
      withLaravelParams(context, { ...filterParams(filters), ...viewParams(view) }),
    ),

  /**
   * The competencies people are below target on that have no working course, ranked. It covers the whole organisation (a course for a competency helps everybody, so no filter applies).
   * A server without this route answers 404, and the Dashboard then says the list is not available yet instead of failing.
   */
  getCourselessTop: (context: LaravelContext) =>
    apiClient.get<CompetencyApiResponse<CourselessTop>>(
      '/competency/command-center/courseless-top',
      withLaravelParams(context),
    ),

  getFilters: (context: LaravelContext) =>
    apiClient.get<CompetencyApiResponse<CompetencyFilterOptions>>(
      '/competency/command-center/filters',
      withLaravelParams(context),
    ),
}
