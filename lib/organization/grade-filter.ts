/**
 * The Grade in the Employee Directory list (S1, 30 Dec 2026), as plain functions.
 *
 * HR and administrators are handed the organisation's grade ladder (`ReferenceData.grades`) and, on each row of the list, the grade the person holds (`grade_code`, `grade`). The list can then be
 * narrowed to one grade, or to the people who hold none. An organisation with no ladder, or a viewer who is not handed it, gets no Grade filter and no Grade column at all: the same rule as the
 * Grade box on the Add and Edit forms, so the three places never disagree about whether grades exist.
 */

import type { GradeStep } from '@/services/organization/employee-directory'

/**
 * What the list is asked for to get the people who hold no step of the ladder (`?grade=_none`). The server never makes a code that starts with an underscore, so it can never be somebody's grade.
 */
export const NO_GRADE = '_none'

export type GradeFilterOption = { id: string; label: string; value: string }

/**
 * The options of the Grade filter: "No grade" first, then each step in the order the ladder is written, the way the grade box says it ("G2 · Executive"). An empty list when there is nothing to
 * filter by, so the screen draws no filter.
 */
export function gradeFilterOptions(grades: readonly GradeStep[] | undefined): GradeFilterOption[] {
  if (!grades || grades.length === 0) return []

  return [
    { id: 'none', label: 'No grade', value: NO_GRADE },
    ...grades.map((step) => ({ id: step.code, label: step.designation ? `${step.grade} · ${step.designation}` : step.grade, value: step.code })),
  ]
}

/** Whether the Grade column (and the Grade line of a card, and the Grade column of the download) is drawn: the viewer is handed a ladder. */
export function showsGrade(grades: readonly GradeStep[] | undefined): boolean {
  return (grades?.length ?? 0) > 0
}

/** What the Grade column says for one person: the words of their step ("G2"), or a dash when they hold none (or hold words that are on no step). */
export function gradeCellText(row: { grade_words?: string | null }): string {
  const words = row.grade_words?.trim()

  return words ? words : '—'
}
