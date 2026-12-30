import type { CourselessCompetency, CourselessTop } from '@/services/competency/command-center'
import { plural } from '@/lib/competency/dashboard-actions'
import { isHrAdmin, type Role } from '@/types/role'

/**
 * THE WORDS OF "COMPETENCIES WITHOUT A COURSE", with no screen in the way (so each sentence can be tested on its own).
 *
 * Nothing here is counted or estimated: every figure is one the server sent (CommandCenterService::courselessTop), and the only arithmetic is none. Copy: sentence case, plain words,
 * singular and plural agreeing, no exclamation marks, and every error says what to do next.
 */

const nf = (n: number) => n.toLocaleString()

/**
 * Who may add a course: the people the server's `profile:admin,hr` lets through (administrator, hr_manager, hr_executive), which is what `isHrAdmin` means. The server says 403 to anybody
 * else, so this only decides whether the button is drawn. It is asked here, in one place, so the screen and its test use the same rule.
 */
export function canAddCourse(role: Role | null | undefined): boolean {
  return isHrAdmin(role)
}

/** Under the summary: the list is the whole organisation's, whatever the choices at the top of the page say (none of them is sent to the server for it). */
export const COURSELESS_SCOPE_NOTE = 'This list covers the whole organisation; the choices at the top of the page do not change it.'

/** Above the confirm button of the dialog: what pressing it does beyond making the link (the server assigns and enrols the people who were waiting for a course on this competency). */
export const ADD_COURSE_CONSEQUENCE = 'People who asked HR for a course for this competency are given this course as soon as you add it.'

/**
 * The formula of one row, in the owner's words: "12 people are below the level their role needs; 3 roles need it".
 * A competency no live role lists says only the first half (the second would read "0 roles need it", which is not what the person is asking).
 */
export function courselessSentence(row: Pick<CourselessCompetency, 'people_below' | 'roles_needing'>): string {
  const below = `${nf(row.people_below)} ${plural(row.people_below, 'person is', 'people are')} below the level their role needs`

  return row.roles_needing > 0 ? `${below}; ${nf(row.roles_needing)} ${plural(row.roles_needing, 'role needs', 'roles need')} it` : below
}

/** What the section says about the list as a whole, under its title. */
export function courselessSummary(data: CourselessTop): string {
  const gaps = data.without_course_with_gap
  const shown = data.rows.length

  if (gaps === 0) return 'Where people are below the level their role needs and no course covers it yet.'

  const head = `${nf(gaps)} ${plural(gaps, 'competency with a gap has', 'competencies with a gap have')} no course yet.`

  return shown < gaps ? `${head} These ${nf(shown)} have the most people below the level.` : head
}

/** The empty list, in the owner's words, and what is behind it when other competencies still have no course. */
export function courselessEmpty(data: CourselessTop): string {
  const others = data.total_without_course
  const base = 'Every competency that people have a gap on already has a course.'

  if (others <= 0) return base

  return `${base} ${nf(others)} other ${plural(others, 'competency has', 'competencies have')} no course yet, but nobody who has been measured is below the level ${plural(others, 'it needs', 'they need')}.`
}

/** The confirmation after a course was added (or was there already). */
export function courseAddedMessage(input: { competency: string; course: string; alreadyLinked: boolean }): string {
  return input.alreadyLinked
    ? `“${input.course}” was already added to ${input.competency}. Nothing changed.`
    : `Course added. ${input.competency} now has “${input.course}”.`
}

/**
 * The sentence for a refused or failed "Add a course", with the next step. `status` is the HTTP status (null when the request never reached the server) and `message` the server's own
 * sentence, which for 404, 409 and 422 is already written for a person (the approval gate's, for one, names the competencies and what to do).
 */
export function addCourseError(status: number | null, message: string | null): string {
  const said = message && message.trim() !== '' ? message.trim() : null

  if (status === 403) return 'You do not have permission to add a course. Ask an administrator or HR to do it.'
  if (status === 404) {
    return said === 'Competency not found.'
      ? 'This competency no longer exists. Reload the page to see the current list.'
      : 'That course no longer exists. Pick another one.'
  }
  if (status === 409 || status === 422) return said ?? 'The course could not be added. Check the choice and try again.'

  return 'The course could not be added. Check your connection and try again.'
}

/** The sentence when the list itself could not be loaded. */
export function courselessLoadError(status: number | null): string {
  if (status === 403) return 'You do not have access to this list. Ask an administrator to give you access under Role & Permissions.'
  if (status === 404) return 'This list is not available on this server yet.'

  return 'The list could not be loaded. Check your connection and try again.'
}

/** The sentence under a list that IS on screen when asking for it again failed: the list is kept, and it may no longer be true (the course just added may still show as missing). */
export function courselessRefreshError(): string {
  return 'The list could not be refreshed, so it may be out of date. Check your connection and try again.'
}
