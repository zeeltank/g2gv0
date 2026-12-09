/**
 * Team Learning Service (S5, owner decision D6)
 *
 * Backed by /api/lms/team/* (App\Http\Controllers\Api\LmsTeamLearningController, rules in App\Services\Lms\TeamLearning).
 *
 * WHO IS IN SCOPE IS DECIDED BY THE SERVER from the caller's role and token: a reporting manager sees direct reports, a department head the department, HR
 * and administrators the organization. Nothing here sends a scope, a role or an organization; the department id is a filter that can only narrow what the
 * server already allows. The caller never appears in their own team (their own learning is My Learning).
 *
 * Refusals the screen handles, with the server's own sentence:
 *   403 "You do not manage anyone."                      -> the screen is not for this role
 *   403 "Your role sees the organisation totals only..." -> executive: the summary works, every per-person endpoint refuses (summary says `can_see_people: false`)
 *   404 "That person is not on your team."               -> outside the scope or the organization
 *   409 duplicate                                        -> the course is already assigned, pending or completed
 *   429 reminder limit                                   -> one reminder per person per course per day
 *
 * Reminders are in-app notifications only. Nothing here sends e-mail or SMS.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface TeamApiResponse<T> {
  status: boolean
  message?: string
  data: T
}

/** team = direct reports, department = the caller's department, organization = everyone (HR, administrators, executives). */
export type TeamScope = 'team' | 'department' | 'organization' | string

export type TeamPeopleFilterId = 'all' | 'overdue' | 'due_soon' | 'not_started' | 'in_progress' | 'completed'

/**
 * GET /api/lms/team/summary
 *
 * People counts (a person is counted in every state they have at least one assignment in, so the four state counts can add up to more than
 * `with_assignments`): people, with_assignments, not_started, in_progress, completed, overdue. Assignment count: due_in_7_days. Certificate count:
 * certificates_expiring_30_days. Overdue = not completed and due before today.
 */
export interface TeamSummary {
  scope: TeamScope
  people: number
  with_assignments: number
  not_started: number
  in_progress: number
  completed: number
  overdue: number
  due_in_7_days: number
  certificates_expiring_30_days: number
  /** False for an executive: totals only, every per-person endpoint answers 403. Absent on an older server, which means true. */
  can_see_people?: boolean
  /** True for HR and administrators: they may assign a course directly. Absent on an older server. */
  can_assign_directly?: boolean
  /** The server's own "today" (yyyy-MM-dd), the day overdue was measured against. */
  as_of?: string
}

export interface TeamPersonRow {
  user_id: number
  name: string
  employee_no: string | null
  department: string | null
  assigned: number
  not_started: number
  in_progress: number
  completed: number
  overdue: number
  /** The earliest due date among the person's open assignments. */
  next_due_date: string | null
  last_activity_at: string | null
}

export interface TeamPeopleMeta {
  page: number
  per_page: number
  total: number
  last_page: number
  filter?: string
  scope?: TeamScope
}

export interface TeamPeopleResponse {
  status: boolean
  data: TeamPersonRow[]
  meta?: Partial<TeamPeopleMeta>
}

export type TeamCourseStatus = 'not_started' | 'in_progress' | 'completed' | 'pending_approval'

export interface TeamCourse {
  course_id: number
  title: string | null
  assignment_id?: number
  assignment_type: string | null
  due_date: string | null
  status: TeamCourseStatus | string
  overdue?: boolean
  days_overdue?: number | null
  progress: number
  approval_status?: string | null
  source?: string | null
  /** For a request still waiting for HR: who asked. */
  requested_by?: string | null
  last_activity_at: string | null
  certificate: { id: number; expires_at: string | null } | null
  /** "Completed on version 1; version 2 is current: ..." when the person finished an older version. */
  version_note: string | null
}

export interface TeamPersonTotals {
  assigned: number
  not_started: number
  in_progress: number
  completed: number
  overdue: number
  pending_approval: number
}

export interface TeamPersonDetail {
  user_id: number
  name: string
  employee_no: string | null
  department: string | null
  totals?: Partial<TeamPersonTotals>
  courses: TeamCourse[]
}

export interface TeamPeopleQuery {
  filter?: TeamPeopleFilterId
  search?: string
  page?: number
  perPage?: number
  departmentId?: number | null
}

export interface TeamRemindPayload {
  /** Omit for one reminder about everything that is due. */
  course_id?: number
  /** Up to 300 characters. The server writes a plain sentence when this is left out. */
  message?: string
}

export interface TeamReminderResult {
  notification_id: number
  user_id: number
  course_id: number | null
  person: string
}

export interface TeamRequestCoursePayload {
  user_id: number
  course_id: number
  /** yyyy-MM-dd, today or later. */
  due_date?: string
  /** Up to 500 characters; HR sees it with the request. */
  note?: string
  /** HR and administrators only: assign now instead of asking HR. Anyone else sending it is refused with 403. */
  approve?: boolean
  /** Only used with `approve`: Mandatory, Optional or Recommended. */
  assignment_type?: 'Mandatory' | 'Optional' | 'Recommended'
}

export interface TeamRequestCourseResult {
  assignment_id: number
  user_id: number
  course_id: number
  course: string | null
  /** 'pending' = waiting in the Assignments approval queue; 'approved' = assigned now. */
  approval_status: 'pending' | 'approved' | string
  due_date: string | null
  person: string
}

function params(context: LaravelContext, extra?: Record<string, string>) {
  return withLaravelParams(context, extra) as Record<string, string>
}

export const lmsTeamService = {
  /** GET /api/lms/team/summary */
  summary: (context: LaravelContext, departmentId?: number | null) =>
    apiClient.get<TeamApiResponse<TeamSummary>>(
      '/lms/team/summary',
      params(context, departmentId ? { department_id: String(departmentId) } : undefined),
    ),

  /** GET /api/lms/team/people — paged, overdue first, then the nearest due date. */
  people: (context: LaravelContext, query: TeamPeopleQuery = {}) =>
    apiClient.get<TeamPeopleResponse>(
      '/lms/team/people',
      params(context, {
        filter: query.filter ?? 'all',
        page: String(query.page ?? 1),
        per_page: String(query.perPage ?? 25),
        ...(query.search ? { search: query.search } : {}),
        ...(query.departmentId ? { department_id: String(query.departmentId) } : {}),
      }),
    ),

  /** GET /api/lms/team/people/{userId} — 404 when the person is outside the caller's scope. */
  person: (context: LaravelContext, userId: number) =>
    apiClient.get<TeamApiResponse<TeamPersonDetail>>(`/lms/team/people/${userId}`, params(context)),

  /** POST /api/lms/team/people/{userId}/remind — an in-app note, never an e-mail; 429 on the second one the same day. */
  remind: (context: LaravelContext, userId: number, payload: TeamRemindPayload = {}) =>
    apiClient.post<TeamApiResponse<TeamReminderResult>>(`/lms/team/people/${userId}/remind`, {
      ...params(context),
      ...payload,
    }),

  /**
   * POST /api/lms/team/request-course
   *
   * `user_id` here is the PERSON the course is for. The body helper also stamps the caller's id under the same key, so the payload is spread last: its
   * `user_id` wins. The server ignores the caller's id in the body and reads the caller from the token.
   */
  requestCourse: (context: LaravelContext, payload: TeamRequestCoursePayload) =>
    apiClient.post<TeamApiResponse<TeamRequestCourseResult>>('/lms/team/request-course', {
      ...params(context),
      ...payload,
    }),
}
