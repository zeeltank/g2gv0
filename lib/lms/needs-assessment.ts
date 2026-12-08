/**
 * "Needs an assessment" — the Capability Gap Inbox's fourth tab (Track EV-B, 7 Dec 2026).
 *
 * A course that has lessons and no valid assessment is one row here: a person who finishes it cannot be certified, so HR and administrators are
 * asked to create an assessment, link an existing one, or say why none is wanted. The rows come from `GET /competency/course-requests?kind=assessment`.
 *
 * Pure helpers only: the words the rows use, the link that opens the Course Builder on its assessment step, and the filter of the tab. Nothing here
 * fetches or renders, so the same rules are tested without a screen.
 */

export type AssessmentAlertStatus = 'open' | 'resolved' | 'dismissed'

export interface AssessmentAlertLike {
  id: number
  course_id: number
  course_name: string
  reason: string
  reason_label?: string | null
  next_step?: string | null
  status: AssessmentAlertStatus
  learners_waiting: number
  days_open: number
  dismissed_reason?: string | null
}

/** The Course Builder's third step is "Assessments and Quizzes" (create-course-page.tsx). */
export const BUILDER_ASSESSMENT_STEP = 3

/** The query value that opens the Capability Gap Inbox on this tab (the in-app notice links to it). */
export const NEEDS_ASSESSMENT_QUERY = 'assessment'

/** Words for the reasons the server can send, used when an older server sends the code only. */
const FALLBACK_REASON: Record<string, string> = {
  no_paper: 'No assessment has been added',
  no_questions: 'The assessment has no questions',
  hidden: 'The assessment is hidden from learners',
  no_pass_mark: 'The course has no pass mark',
  other_organisation: 'The assessment belongs to another organisation',
  course_inactive: 'The course is not active',
  course_removed: 'The course was removed',
  no_lessons: 'The course has no lessons',
}

export function reasonText(row: Pick<AssessmentAlertLike, 'reason' | 'reason_label'>): string {
  const label = (row.reason_label ?? '').trim()
  if (label) return label
  return FALLBACK_REASON[row.reason] ?? row.reason.replace(/_/g, ' ')
}

export function waitingText(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return 'No one yet'
  return count === 1 ? '1 learner' : `${count} learners`
}

export function daysOpenText(days: number): string {
  if (!Number.isFinite(days) || days <= 0) return 'Today'
  return days === 1 ? '1 day' : `${days} days`
}

export const STATUS_TEXT: Record<AssessmentAlertStatus, string> = {
  open: 'Needs an assessment',
  resolved: 'Resolved',
  dismissed: 'Dismissed',
}

export function filterAlerts<T extends Pick<AssessmentAlertLike, 'status'>>(rows: readonly T[], filter: AssessmentAlertStatus | 'all'): T[] {
  return filter === 'all' ? [...rows] : rows.filter((row) => row.status === filter)
}

/** The Course Builder, opened on its assessment step for this course. `builderRoute` may already carry a query. */
export function assessmentBuilderHref(builderRoute: string, courseId: number): string {
  const joiner = builderRoute.includes('?') ? '&' : '?'
  return `${builderRoute}${joiner}course_id=${courseId}&step=${BUILDER_ASSESSMENT_STEP}`
}

/** `?step=` of the Course Builder: a whole number from 1 to `max`, or null (anything else is ignored, never clamped to a step nobody asked for). */
export function parseBuilderStep(value: string | null | undefined, max = 5): number | null {
  if (value === null || value === undefined || !/^\d+$/.test(value.trim())) return null
  const step = Number(value.trim())
  return step >= 1 && step <= max ? step : null
}

/** Does `?tab=` ask for this tab? */
export function opensNeedsAssessmentTab(value: string | null | undefined): boolean {
  return (value ?? '').trim().toLowerCase() === NEEDS_ASSESSMENT_QUERY
}
