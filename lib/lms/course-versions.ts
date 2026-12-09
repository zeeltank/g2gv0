/**
 * Course versions: the rules the Course Builder and My Learning share (S2, 9 Dec 2026, owner decision D1: "the same course gets a version, the learner levels up").
 *
 * Pure on purpose, so each rule is tested where it is written (course-versions.test.ts) and the screens only draw it:
 *
 *   - which status a SAVE writes (LMS-198: "Continue" and "Save as draft" used to turn a published course into a draft),
 *   - whether a course needs a lesson before it is published (a product card does not),
 *   - the change note and the "days to finish" rules, in the same limits the server enforces,
 *   - the words of the publish dialog, the version badge, the refresher banner and the "completed on" line.
 *
 * Nothing here imports the API client or React.
 */

import { format } from 'date-fns'

/** What a new version does to people who already completed the course. */
export type AfterCompletion = 'none' | 'refresher' | 'require'

/** subject_category of the two product-website cards: no lessons by design. Mirrors App\Services\Lms\CourseVersions::PRODUCT_CATEGORY. */
export const PRODUCT_LEARNING_CATEGORY = 'Product Learning'

export const NOTE_MIN = 5
export const NOTE_MAX = 500
export const DEFAULT_DUE_DAYS = 30
export const MAX_DUE_DAYS = 365

/* ─── Saving never changes the status ──────────────────────────────────────── */

/** What the person asked for: a plain save, the explicit publish, or the explicit unpublish. */
export type SaveIntent = 'keep' | 'publish' | 'unpublish'

/**
 * The `status` a save writes (0 = draft, 1 = published).
 *
 * A plain save KEEPS what is stored: a published course stays published, a draft stays a draft, a course that has never been saved starts as a draft.
 * Only the explicit publish and unpublish actions change it (LMS-198).
 */
export function statusToSave(saved: number | null | undefined, intent: SaveIntent): 0 | 1 {
  if (intent === 'publish') return 1
  if (intent === 'unpublish') return 0
  return saved === 1 ? 1 : 0
}

/** The label of the plain save button: it says "draft" only when the course is one. */
export function saveButtonLabel(saved: number | null | undefined): string {
  return saved === 1 ? 'Save changes' : 'Save as draft'
}

/** The sentence after a plain save. A published course says it stayed published, so nobody wonders. */
export function savedMessage(saved: number | null | undefined, wizardStep: boolean): string {
  if (saved === 1) return wizardStep ? 'Progress saved. The course stays published.' : 'Changes saved. The course stays published.'
  return wizardStep ? 'Progress saved.' : 'Draft saved.'
}

export function publishButtonLabel(saved: number | null | undefined): string {
  return saved === 1 ? 'Publish changes' : 'Publish course'
}

/* ─── The lesson rule ──────────────────────────────────────────────────────── */

/** A course needs a lesson before it is published, except a product card (it opens an external product page). */
export function lessonRequired(subjectCategory: string | null | undefined): boolean {
  return (subjectCategory ?? '').trim().toLowerCase() !== PRODUCT_LEARNING_CATEGORY.toLowerCase()
}

/**
 * A quiet hint on the Publish step when the course has no lesson yet. Never for a product card. The server refuses a lesson-less course in any case; this only saves the trip.
 */
export function noLessonHint(contentCount: number, subjectCategory: string | null | undefined): string | null {
  if (!lessonRequired(subjectCategory) || contentCount > 0) return null
  return 'Add at least one lesson in Content & Modules before you publish.'
}

/* ─── What the server says about a publish ─────────────────────────────────── */

/** The dry run of POST /lms/courses/{id}/publish?preview=1. */
export interface CoursePublishFacts {
  changed: boolean
  first_publish: boolean
  completed_learners: number
  lesson_count: number
  lesson_required: boolean
  product_card: boolean
  version_current: number | null
  version_next: number
  needs_note: boolean
  assessment_changed: boolean
  status: number
  versioning: boolean
}

/** The dialog opens only when a material change is being published: that is when the server demands a note and an effect. */
export function needsDialog(facts: Pick<CoursePublishFacts, 'changed' | 'versioning'>): boolean {
  return facts.versioning && facts.changed
}

/* ─── Note and days ────────────────────────────────────────────────────────── */

/** Why this change note cannot be sent, or null. Counts characters, as the server does. */
export function noteProblem(note: string): string | null {
  const length = Array.from(note.trim()).length
  if (length === 0) return 'Say what changed.'
  if (length < NOTE_MIN) return `Use at least ${NOTE_MIN} characters.`
  if (length > NOTE_MAX) return `Keep it under ${NOTE_MAX} characters.`
  return null
}

/** Whole days from the text box; null when it is empty (the default applies) or not a whole number. */
export function parseDays(value: string): number | null {
  const trimmed = value.trim()
  if (!/^\d+$/.test(trimmed)) return null
  return Number(trimmed)
}

/** Why the "days to finish" box cannot be sent, or null. Empty is fine: the server uses the default. */
export function daysProblem(value: string): string | null {
  if (!value.trim()) return null
  const days = parseDays(value)
  if (days === null || days < 1 || days > MAX_DUE_DAYS) return `Use a whole number from 1 to ${MAX_DUE_DAYS}.`
  return null
}

/* ─── The publish dialog's words ───────────────────────────────────────────── */

export function completedPeopleLine(count: number): string {
  if (count <= 0) return 'Nobody has completed this course yet, so this choice reaches no one.'
  if (count === 1) return '1 person has completed this course.'
  return `${count.toLocaleString('en-US')} people have completed this course.`
}

export interface EffectChoice {
  value: AfterCompletion
  label: string
  hint: string
}

/** The three choices, each with what it does in plain words. `days` is the due period the "require" choice will use. */
export function effectChoices(completed: number, days: number = DEFAULT_DUE_DAYS): EffectChoice[] {
  const people = completed === 1 ? '1 completed person' : `${completed.toLocaleString('en-US')} completed people`
  return [
    {
      value: 'none',
      label: 'Leave them as they are',
      hint: 'They keep their completion and nobody is told. Choose this for small fixes.',
    },
    {
      value: 'refresher',
      label: 'Offer a refresher',
      hint: 'They see that a new version is available in My Learning and can take it when they choose. Nothing changes for them until then.',
    },
    {
      value: 'require',
      label: 'Require the new version',
      hint:
        completed > 0
          ? `The course opens again for ${people}. Anyone with nothing new to do is completed again at once; everyone else gets an assignment due in ${days} days. Their earlier completion and certificate are kept.`
          : `The course would open again for people who completed it. Their earlier completion and certificate are kept.`,
    },
  ]
}

/** One line under the choices when the assessment paper itself was replaced. */
export function assessmentChangedLine(changed: boolean): string | null {
  return changed ? 'The assessment paper was replaced. People who are re-opened must pass the new one.' : null
}

/* ─── Badge, dates ─────────────────────────────────────────────────────────── */

/** "v3": the short badge, in tabular numerals wherever it is drawn. */
export function versionBadge(version: number | null | undefined): string | null {
  return version && version > 0 ? `v${version}` : null
}

function parseDate(value: string | null | undefined): Date | null {
  if (!value) return null
  const parsed = new Date(value.includes('T') ? value : value.replace(' ', 'T'))
  return Number.isNaN(parsed.getTime()) ? null : parsed
}

/** "9 Dec", or "9 Dec 2025" when it is not this year. Null for no date or a date that does not parse. */
export function shortDate(value: string | null | undefined, now: Date = new Date()): string | null {
  const parsed = parseDate(value)
  if (!parsed) return null
  return parsed.getFullYear() === now.getFullYear() ? format(parsed, 'd MMM') : format(parsed, 'd MMM yyyy')
}

/** "Version 3, published 9 Dec", "Version 3" when the date is not known, "Not published yet" for a course with no version. */
export function versionLine(version: number | null | undefined, publishedAt: string | null | undefined, now: Date = new Date()): string {
  if (!version || version < 1) return 'Not published yet'
  const date = shortDate(publishedAt, now)
  return date ? `Version ${version}, published ${date}` : `Version ${version}`
}

/** What a version's effect is called in the history list. */
export function effectLabel(effect: string | null | undefined): string {
  if (effect === 'require') return 'Required for completed learners'
  if (effect === 'refresher') return 'Refresher offered'
  return 'No effect on completed learners'
}

/* ─── My Learning ──────────────────────────────────────────────────────────── */

/** One course of GET /lms/learning/course-versions (the caller's own data). */
export interface LearnerVersion {
  course_id: number
  content_version: number
  completed_version: number | null
  status: string
  new_version_available: boolean
  reopened: boolean
  version: number | null
  change_note: string | null
  published_at: string | null
  after_completion: AfterCompletion | null
  left_to_do: { lessons: number; sessions: number } | null
}

export type VersionBanner =
  | { kind: 'refresher'; title: string; note: string | null }
  | { kind: 'reopened'; title: string; note: string | null; left: string | null }

/** "1 lesson", "2 lessons and 1 session", or null when nothing is left. */
export function leftToDoLine(left: LearnerVersion['left_to_do']): string | null {
  if (!left) return null
  const part = (count: number, one: string) => (count === 1 ? `1 ${one}` : `${count} ${one}s`)
  const lessons = left.lessons > 0 ? part(left.lessons, 'lesson') : null
  const sessions = left.sessions > 0 ? part(left.sessions, 'session') : null
  const joined = [lessons, sessions].filter(Boolean).join(' and ')
  return joined ? `${joined} left` : null
}

/**
 * The banner for a course, or null. A re-opened course ("require") always shows (it asks something of the person); a refresher shows until the learner says "Not now" in
 * this browser session (`dismissed`).
 */
export function bannerFor(row: LearnerVersion | null | undefined, dismissed: boolean): VersionBanner | null {
  if (!row) return null
  const note = row.change_note?.trim() || null
  if (row.reopened) {
    return { kind: 'reopened', title: 'Updated course', note, left: leftToDoLine(row.left_to_do) }
  }
  if (row.new_version_available && !dismissed) {
    return { kind: 'refresher', title: 'A new version of this course is available', note }
  }
  return null
}

/** The refresher sentence as one line, "A new version of this course is available: <note>"; without a note, the title alone. */
export function refresherSentence(note: string | null): string {
  return note ? `A new version of this course is available: ${note}` : 'A new version of this course is available'
}

/** The re-opened sentence, "Updated course: <note>". */
export function reopenedSentence(note: string | null): string {
  return note ? `Updated course: ${note}` : 'Updated course'
}

/** "Completed on version 2": only for a completed course that knows its version. */
export function completedOnLabel(row: LearnerVersion | null | undefined): string | null {
  if (!row || row.status !== 'completed' || !row.completed_version) return null
  return `Completed on version ${row.completed_version}`
}

/** The small marker on a course card in the picker, or null. */
export function cardMarker(row: LearnerVersion | null | undefined): string | null {
  if (!row) return null
  if (row.reopened) return 'Updated, finish what is new'
  if (row.new_version_available) return 'New version available'
  return null
}

/** The key under which "Not now" is remembered for one version of one course in this browser session. */
export function dismissKey(courseId: number, version: number | null | undefined): string {
  return `lms.refresher.dismissed:${courseId}:${version ?? 0}`
}

/* ─── What publishing just did ─────────────────────────────────────────────── */

/** The fields of a publish answer that the sentence is made from. */
export interface PublishedFields {
  content_version: number
  version_created: boolean
  first_publish: boolean
  after_completion: AfterCompletion | null
  versioning: boolean
  reopened?: number
  recompleted?: number
  assigned?: number
  failed?: number
}

function people(count: number): string {
  return count === 1 ? '1 person' : `${count.toLocaleString('en-US')} people`
}

/**
 * The line shown after Publish succeeded: which version, and what it did to the people who had completed the course.
 *
 * Says what happened in numbers the author can check against the Assignments screen, and says plainly when some people could not be re-opened (they are not lost: the server
 * still offers them the refresher).
 */
export function publishedSentence(result: PublishedFields): string {
  if (!result.versioning || !result.version_created) return 'Course published.'
  if (result.first_publish) return 'Course published as version 1.'

  const head = `Version ${result.content_version} published.`

  if (result.after_completion === 'refresher') return `${head} People who completed the course can take a refresher.`
  if (result.after_completion !== 'require') return head

  const reopened = result.reopened ?? 0
  const recompleted = result.recompleted ?? 0
  const assigned = result.assigned ?? 0
  const failed = result.failed ?? 0

  const parts: string[] = []
  if (reopened === 0) {
    parts.push('Nobody had completed the course, so nobody was re-opened.')
  } else {
    const detail = [
      recompleted > 0 ? `${recompleted.toLocaleString('en-US')} up to date at once` : null,
      assigned > 0 ? `${assigned.toLocaleString('en-US')} given an assignment` : null,
    ].filter(Boolean)
    parts.push(`${people(reopened)} re-opened${detail.length ? `: ${detail.join(', ')}` : ''}.`)
  }
  if (failed > 0) parts.push(`${people(failed)} could not be re-opened and will be offered the refresher instead.`)

  return `${head} ${parts.join(' ')}`
}
