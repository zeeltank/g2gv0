import { assignmentDueState } from './assignment-due'

/**
 * The status chip on a My Learning course card.
 *
 * Seen on the live My Learning screen on 14 Dec 2026: a course at 0% with no lesson opened said "IN PROGRESS", because
 * every unfinished course got that label. A learner who has not started must read "Not started". The overdue test shares
 * the assignment screen's rule (by calendar day, so a course due today is not late yet).
 */
export type CourseCardTone = 'success' | 'error' | 'processing' | 'inactive'

export interface CourseCardStatus {
  label: string
  tone: CourseCardTone
}

export interface CourseCardFacts {
  enrollment_status?: string | null
  end_date?: string | null
  progress_percent?: number | string | null
  completed_content?: number | string | null
}

export function courseCardStatus(course: CourseCardFacts, now: Date = new Date()): CourseCardStatus {
  if (String(course.enrollment_status ?? '').trim().toLowerCase() === 'completed') {
    return { label: 'Completed', tone: 'success' }
  }

  if (assignmentDueState(course.end_date, course.enrollment_status, now).tone === 'overdue') {
    return { label: 'Overdue', tone: 'error' }
  }

  const percent = Number(course.progress_percent ?? 0)
  const lessons = Number(course.completed_content ?? 0)
  // The card shows "x/y lessons" and a percent; the label follows those figures, so "0%" can never read "In Progress".
  const started = percent > 0 || lessons > 0

  return started ? { label: 'In Progress', tone: 'processing' } : { label: 'Not Started', tone: 'inactive' }
}
