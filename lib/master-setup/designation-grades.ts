/**
 * Master setup: "Designations and grades" as its form edits it. Pure, so what counts as a change and what is sent can be tested without a browser.
 *
 * The area stores one thing and nothing else (the server refuses any other key): `grades`, the organisation's own ladder in order. Each row is `{code, grade, designation}`: the grade is
 * one to 20 characters ("G2"), the designation is up to 60 characters and may be left empty ("Executive"), and there are up to 30 rows. An empty list is not a mistake: it means "no list",
 * and Mobility offers the grades already typed on its jobs, exactly as it did before this area existed. Nothing is enforced: a grade typed anywhere else still saves.
 *
 * ── THE CODE IS THE SERVER'S ────────────────────────────────────────────────
 *
 * A step's `code` is what the server keeps a grade by, and the server makes it. A row that came from the server carries its code and sends it back as it came, so a grade that is renamed
 * ("G2" to "Grade 2") stays the same step. A row that was just added has none: it is sent with its words only, and the server gives it a code. This file never makes a code, never compares
 * one and never shows one: the codes are in the draft only so they can go back to the server.
 *
 * ── NOTHING DECIDES WHAT A GRADE MAY BE HERE ────────────────────────────────
 *
 * What the server says is wrong with a row (an empty grade, over 20 characters, a `<` or `>`, the same grade as another row, a designation over 60 characters) comes back as a sentence under
 * `grades.<row>.grade` or `grades.<row>.designation` and is shown under that row. The boxes only stop typing at the server's own length. A row is sent as it stands, even an empty one, so
 * the server's sentence for an empty row is the one a person reads.
 *
 * ── A RULE THAT HAS NOT BEEN SAVED YET ──────────────────────────────────────
 *
 * Before the first save there are no rows, which is what everybody already gets. A draft carries `fromDefaults`: true until the person changes something; it only decides whether the screen
 * says "Nothing is saved yet", and it is NOT a difference: with no rows, a form that has been touched and put back is the same as nothing saved, so Save stays off.
 */

import type { AreaSetting, PolicyPayload, PolicyPreset, PreviewResult } from '@/types/master-setup'

/** The key the server gives this area. */
export const DESIGNATION_GRADES_KEY = 'org.grades'

/** The paths the server uses for the setting (its sentences come back under them), for one row, and for the two boxes of a row. */
export const GRADES_PATH = 'grades'
export const rowPath = (index: number): string => `${GRADES_PATH}.${index}`
export const gradePath = (index: number): string => `${GRADES_PATH}.${index}.grade`
export const designationPath = (index: number): string => `${GRADES_PATH}.${index}.designation`

/** The most rows the ladder has. The server decides; this is where "Add a grade" stops when it says nothing else (a row asked for beyond it is refused in the server's words). */
export const GRADES_MAX = 30

/** The most characters a grade has. The server decides (`settings[grades].max`); this is where the grade box stops typing when it says nothing else. */
export const GRADE_MAX = 20

/** The most characters a designation has. The designation box stops typing here; a longer one is refused in the server's words. */
export const DESIGNATION_MAX = 60

export interface GradeRow {
  /** A name for the row on this screen only, so a row keeps its boxes when it moves. Never sent, never compared. */
  key: string
  /** The code the server gave the grade, or null for a row that was just added. Sent back exactly as it came; never made, shown or compared here. */
  code: string | null
  /** The grade, as typed ("G2"). */
  grade: string
  /** The designation that goes with the grade, as typed. Empty when there is none. */
  designation: string
}

export interface DesignationGradesDraft {
  rows: GradeRow[]
  /** Nothing is saved yet: no rows is where the form starts, not a choice. Says whether the screen shows its "Nothing is saved yet" note. Not sent, not compared. */
  fromDefaults: boolean
  /** Whether the server lists the setting. A box the server does not list is not drawn and not sent. */
  listed: boolean
  /** The most characters a grade has, from what the server lists. Not sent, not compared. */
  gradeMax: number
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

/** Words from what the server sent: a string with something in it. Anything else is not a grade. */
function wordsOf(value: unknown): string | null {
  if (typeof value !== 'string') return null

  return value.trim() === '' ? null : value
}

/** A whole number above 0 from what the server sent (a number or a numeric string), or null. */
function positive(value: unknown): number | null {
  const found = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN

  return Number.isInteger(found) && found > 0 ? found : null
}

function settingOf(settings: readonly AreaSetting[]): AreaSetting | undefined {
  return settings.find((setting) => setting.key === GRADES_PATH)
}

/** True when the server lists the setting the form can draw. */
export function isListed(settings: readonly AreaSetting[]): boolean {
  return settingOf(settings) !== undefined
}

/** The most characters a grade has: what the server lists for the setting, else 20. */
export function gradeMax(settings: readonly AreaSetting[]): number {
  return positive(settingOf(settings)?.max) ?? GRADE_MAX
}

/** The steps in a list the server sent (`[{code, grade, designation}]`), as rows. A member that is not a grade is left out. */
function rowsOf(list: unknown): GradeRow[] {
  if (!Array.isArray(list)) return []

  const rows: GradeRow[] = []

  for (const entry of list) {
    if (!isRecord(entry)) continue

    const grade = wordsOf(entry.grade)
    if (grade === null) continue

    const code = typeof entry.code === 'string' && entry.code.trim() !== '' ? entry.code : null
    const designation = wordsOf(entry.designation) ?? ''

    // A name by place, so reading the same rule twice gives the same rows (a code is never put in a name: it is not drawn, not even in the page's attributes).
    rows.push({ key: `r${rows.length}`, code, grade, designation })
  }

  return rows
}

/** The form's copy of a rule the server sent, or of nothing (no rows). */
export function readDraft(raw: PolicyPayload | null, settings: readonly AreaSetting[]): DesignationGradesDraft {
  const common = { listed: isListed(settings), gradeMax: gradeMax(settings) }

  if (raw === null) return { rows: [], fromDefaults: true, ...common }

  return { rows: rowsOf(raw[GRADES_PATH]), fromDefaults: false, ...common }
}

/** What is sent to the server and compared with what was saved: the rows as they stand (a code goes back as it came, a new row has none; an empty designation is sent as none), if the server lists the setting. */
export function cleanDraft(draft: DesignationGradesDraft): PolicyPayload {
  if (!draft.listed) return {}

  return {
    [GRADES_PATH]: draft.rows.map((row) => {
      const designation = row.designation.trim()

      return { ...(row.code === null ? {} : { code: row.code }), grade: row.grade.trim(), designation: designation === '' ? null : designation }
    }),
  }
}

/** True when two drafts say the same thing. Whether the form is still the starting one is not a difference: saving no rows when nothing is saved changes nothing. */
export function sameDraft(a: DesignationGradesDraft, b: DesignationGradesDraft): boolean {
  return JSON.stringify(cleanDraft(a)) === JSON.stringify(cleanDraft(b))
}

/** The grade of a row as a person says its name: what is typed, or "grade 3" while the box is empty. Used for the names of its buttons and its other box. */
export function nameOf(row: GradeRow, index: number, fallback: (position: number) => string): string {
  const words = row.grade.trim()

  return words === '' ? fallback(index + 1) : words
}

/** A grade with its designation as a person reads it, in the one way the preview and the grade drop-downs of Mobility say it: "G2 - Executive", or "G2" when there is none. */
export function gradeText(grade: string, designation: string | null | undefined): string {
  const words = (designation ?? '').trim()

  return words === '' ? grade : `${grade} - ${words}`
}

// ── Changing the rows ──────────────────────────────────────────────────────

let added = 0

/** One more row, empty, at the end: a row with no code, which the server will give one. The same draft when the list is full. */
export function addRow(draft: DesignationGradesDraft): DesignationGradesDraft {
  if (!canAdd(draft)) return draft

  added += 1

  return { ...draft, rows: [...draft.rows, { key: `new:${added}`, code: null, grade: '', designation: '' }], fromDefaults: false }
}

/** True while the list has room for one more row. */
export function canAdd(draft: DesignationGradesDraft): boolean {
  return draft.rows.length < GRADES_MAX
}

/** The grade of one row changed. The row keeps its code: renaming a grade is not making a new one. */
export function withGrade(draft: DesignationGradesDraft, index: number, text: string): DesignationGradesDraft {
  if (index < 0 || index >= draft.rows.length) return draft

  return { ...draft, rows: draft.rows.map((row, at) => (at === index ? { ...row, grade: text } : row)), fromDefaults: false }
}

/** The designation of one row changed. */
export function withDesignation(draft: DesignationGradesDraft, index: number, text: string): DesignationGradesDraft {
  if (index < 0 || index >= draft.rows.length) return draft

  return { ...draft, rows: draft.rows.map((row, at) => (at === index ? { ...row, designation: text } : row)), fromDefaults: false }
}

/** One row taken out. */
export function removeRow(draft: DesignationGradesDraft, index: number): DesignationGradesDraft {
  if (index < 0 || index >= draft.rows.length) return draft

  return { ...draft, rows: draft.rows.filter((_, at) => at !== index), fromDefaults: false }
}

/** One row one place up (-1) or down (1). The same draft when it cannot go that way. */
export function moveRow(draft: DesignationGradesDraft, index: number, by: -1 | 1): DesignationGradesDraft {
  const to = index + by
  if (index < 0 || index >= draft.rows.length || to < 0 || to >= draft.rows.length) return draft

  const rows = [...draft.rows]
  const [row] = rows.splice(index, 1)
  rows.splice(to, 0, row)

  return { ...draft, rows, fromDefaults: false }
}

/**
 * "Start from an example": the rows the server's example lists replace the rows (each with the code the example gives it, usually none). Nothing is saved: the person checks the rows, then
 * saves. When the example would change nothing, the same draft comes back: nothing was chosen.
 */
export function applyPreset(draft: DesignationGradesDraft, preset: PolicyPreset): DesignationGradesDraft {
  const rules: Record<string, unknown> = isRecord(preset.rules) ? preset.rules : {}
  if (!draft.listed) return draft

  const next: DesignationGradesDraft = { ...draft, rows: rowsOf(rules[GRADES_PATH]), fromDefaults: false }

  return JSON.stringify(cleanDraft(next)) === JSON.stringify(cleanDraft(draft)) && !draft.fromDefaults ? draft : next
}

// ── What the server says is wrong with a row ───────────────────────────────

/** The sentence the server wrote about the grade of one row, or null. */
export function gradeMessage(errors: Readonly<Record<string, string>>, index: number): string | null {
  const message = errors[gradePath(index)]

  return typeof message === 'string' && message !== '' ? message : null
}

/** The sentence the server wrote about the designation of one row, or null. */
export function designationMessage(errors: Readonly<Record<string, string>>, index: number): string | null {
  const message = errors[designationPath(index)]

  return typeof message === 'string' && message !== '' ? message : null
}

/** The sentence the server wrote about one row as a whole, or null. */
export function wholeRowMessage(errors: Readonly<Record<string, string>>, index: number): string | null {
  const message = errors[rowPath(index)]

  return typeof message === 'string' && message !== '' ? message : null
}

/** The sentences the server wrote about one row, in the order they are shown: its grade, its designation, then the row as a whole. */
export function rowMessages(errors: Readonly<Record<string, string>>, index: number): string[] {
  return [gradeMessage(errors, index), designationMessage(errors, index), wholeRowMessage(errors, index)].filter((message): message is string => message !== null)
}

// ── What the server's preview says ─────────────────────────────────────────

export interface DesignationGradesPreview {
  /** The grades Mobility will offer, in order, each with its designation (null when there is none), as the server worked them out. The codes are never shown. */
  steps: Array<{ grade: string; designation: string | null }>
}

/** The ladder of a preview, read defensively: a member the server did not send, or sent in a shape that is not a grade, is simply not shown. */
export function readPreview(result: PreviewResult): DesignationGradesPreview {
  const source = result.person

  return { steps: rowsOf(source.steps).map((row) => ({ grade: row.grade, designation: row.designation === '' ? null : row.designation })) }
}
