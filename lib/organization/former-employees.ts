/**
 * The Employee Directory's two tabs, "Employees" and "Ex-employees", as plain functions (S2, 31 Dec 2026).
 *
 * The list takes `former=hide|show|only`. The Employees tab asks for nothing extra (the server's answer is the current people), the Ex-employees tab asks for `former=only`, and the tab itself
 * is kept in the address as `?tab=ex`. Every row of an ex-employee may carry `is_former`, `last_working_day`, `former_reason`, `access`, `access_until`, `exit_type` and `exit_case_id`, and
 * `meta.counts` carries the numbers of the two tabs. All of them are absent on an older server: an absent member is "not known" and is drawn as such (a dash, no number), never as a
 * default that would say something the server did not.
 *
 * Nothing here calls the network or draws anything, so every word can be pinned in a test.
 */

import { formatDay } from '@/lib/talent/my-format'

/* ------------------------------------------------------------------ *
 * The tabs
 * ------------------------------------------------------------------ */

/** The two tabs of the Directory. */
export type DirectoryTab = 'employees' | 'ex'

export const DEFAULT_TAB: DirectoryTab = 'employees'

/** The address parameter that keeps the tab: `?tab=ex`. The first tab is the default and is left out of the address. */
export const TAB_PARAM = 'tab'

/** The tabs, in the order they are drawn. */
export const DIRECTORY_TABS: ReadonlyArray<{ id: DirectoryTab; label: string }> = [
  { id: 'employees', label: 'Employees' },
  { id: 'ex', label: 'Ex-employees' },
]

/** The tab an address names. `ex` is the only other value; anything else (a stale or mistyped link, nothing) is the Employees tab. */
export function tabFromAddress(value: unknown): DirectoryTab {
  return value === 'ex' ? 'ex' : DEFAULT_TAB
}

/** The part of the list's request a tab adds: nothing for Employees (the server's answer is the current people), `only` for Ex-employees. */
export function formerParam(tab: DirectoryTab): 'only' | undefined {
  return tab === 'ex' ? 'only' : undefined
}

/* ------------------------------------------------------------------ *
 * The numbers of the two tabs
 * ------------------------------------------------------------------ */

/** The number on each tab; null for a number the server did not send. */
export interface TabCounts {
  employees: number | null
  ex: number | null
}

function wholeNumber(value: unknown): number | null {
  const number = typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value) : value

  return typeof number === 'number' && Number.isInteger(number) && number >= 0 ? number : null
}

/** `meta.counts` as the two numbers of the tabs, whole organisation. Null when the server sent none (an older server): the tabs are then drawn without numbers. */
export function tabCounts(meta: { counts?: { current?: unknown; former?: unknown } | null } | null | undefined): TabCounts | null {
  const sent = meta?.counts

  if (!sent || typeof sent !== 'object') return null

  const counts = { employees: wholeNumber(sent.current), ex: wholeNumber(sent.former) }

  return counts.employees === null && counts.ex === null ? null : counts
}

/** The numbers once somebody was deactivated (one fewer employee, one more ex-employee) or restored (the other way round). A number that is not known stays unknown. */
export function countsAfter(counts: TabCounts | null, change: 'deactivated' | 'restored'): TabCounts | null {
  if (!counts) return null

  const step = change === 'deactivated' ? 1 : -1
  const move = (value: number | null, by: number) => (value === null ? null : Math.max(0, value + by))

  return { employees: move(counts.employees, -step), ex: move(counts.ex, step) }
}

/** What a screen reader hears for a tab: "Ex-employees 3", or just the name when the number is not known. */
export function tabName(label: string, count: number | null): string {
  return count === null ? label : `${label} ${count}`
}

/* ------------------------------------------------------------------ *
 * What a row says about leaving
 * ------------------------------------------------------------------ */

/** What a row of the directory says about leaving. Every member is absent on a server that does not send it yet. */
export interface FormerRow {
  is_former?: boolean | null
  last_working_day?: string | null
  former_reason?: string | null
  access?: string | null
  access_until?: string | null
  exit_type?: string | null
}

/** True only for a row the server says is an ex-employee. */
export function isFormer(row: FormerRow): boolean {
  return row.is_former === true
}

/** Said in "Left on" for a person with no leaving date. */
export const NOT_RECORDED = 'Not recorded'

/** Said for a fact the server did not send. */
export const UNKNOWN = '—'

/** "30 Aug 2026", or null when there is no usable day. */
export function leftOnDay(row: FormerRow): string | null {
  return formatDay(row.last_working_day)
}

/** The "Left on" cell: the day, or "Not recorded". */
export function leftOnText(row: FormerRow): string {
  return leftOnDay(row) ?? NOT_RECORDED
}

/** "Resigned" for voluntary and resignation, "Ended by the company" for involuntary and termination, any other stored word in sentence case ("Retirement", "End of contract"); null for no word. */
export function exitWord(type: string | null | undefined): string | null {
  const stored = String(type ?? '').trim()

  if (stored === '') return null

  const key = stored.toLowerCase().replace(/[\s-]+/g, '_')

  if (key === 'voluntary' || key === 'resignation') return 'Resigned'
  if (key === 'involuntary' || key === 'termination') return 'Ended by the company'

  const words = stored.replace(/[_\s-]+/g, ' ').trim().toLowerCase()

  return words === '' ? null : words.charAt(0).toUpperCase() + words.slice(1)
}

/** The "Exit" cell: the word, or a dash. */
export function exitText(row: FormerRow): string {
  return exitWord(row.exit_type) ?? UNKNOWN
}

export const LOGIN_OFF = 'Login off'

/** "Login off" or "Payslips only until 30 Jan 2027" ("Payslips only" when the last day is not sent); null when the server did not say, or said something this screen has no words for. */
export function accessText(row: FormerRow): string | null {
  if (row.access === 'login_off') return LOGIN_OFF

  if (row.access === 'payslips_only') {
    const until = formatDay(row.access_until)

    return until === null ? 'Payslips only' : `Payslips only until ${until}`
  }

  return null
}

/** The "Access" cell: the sentence, or a dash. */
export function accessCell(row: FormerRow): string {
  return accessText(row) ?? UNKNOWN
}

/** The three facts of a person's card in the grid, one muted line each. */
export function exLines(row: FormerRow): string[] {
  return [`Left on: ${leftOnText(row)}`, `Exit: ${exitText(row)}`, `Access: ${accessCell(row)}`]
}

/** The banner at the top of an ex-employee's record: "Ex-employee: left on 30 Aug 2026. Login off." or, with no leaving date, "Deactivated. Login off." The access sentence is left out when it is not known. */
export function bannerText(row: FormerRow): string {
  const day = leftOnDay(row)
  const access = accessText(row)

  return `${day === null ? 'Deactivated.' : `Ex-employee: left on ${day}.`}${access === null ? '' : ` ${access}.`}`
}

/* ------------------------------------------------------------------ *
 * Deactivate and restore
 * ------------------------------------------------------------------ */

const nameOf = (name: string | null | undefined) => (String(name ?? '').trim() === '' ? 'this person' : String(name).trim())

/** What the confirmation says. `keep` is the button that changes nothing. */
export interface StatusQuestion {
  title: string
  body: string
  confirm: string
  keep: string
}

export function deactivateQuestion(name: string | null | undefined): StatusQuestion {
  return {
    title: `Deactivate ${nameOf(name)}?`,
    body: 'Their login switches off now and they move to Ex-employees. Nothing is deleted, and you can restore their access later.',
    confirm: 'Deactivate',
    keep: 'Keep',
  }
}

export function restoreQuestion(name: string | null | undefined): StatusQuestion {
  return {
    title: `Restore access for ${nameOf(name)}?`,
    body: 'Their login switches back on and they return to Employees.',
    confirm: 'Restore access',
    keep: 'Cancel',
  }
}

/** The notice after a deactivation. */
export function deactivatedNotice(name: string | null | undefined): string {
  return `${nameOf(name)} is deactivated and moved to Ex-employees.`
}

/** The notice after a restore when the server sent no sentence of its own (it normally does, and that sentence is shown as it is). */
export function restoredNotice(name: string | null | undefined): string {
  return `${nameOf(name)} has access again and is back in Employees.`
}

/* ------------------------------------------------------------------ *
 * The words of the list
 * ------------------------------------------------------------------ */

export const EX_EMPTY_TITLE = 'No ex-employees yet'
export const EX_EMPTY_LINE = 'Somebody appears here when they are deactivated or their exit closes their access.'
export const EX_EMPTY_FILTERED = 'No ex-employees match these filters.'

/** The line under the heading: "12 employees", "1 ex-employee", "3 matching employees" while a search or filter narrows the list. */
export function directorySubtitle(tab: DirectoryTab, count: number, narrowed: boolean): string {
  const noun = tab === 'ex' ? 'ex-employee' : 'employee'

  return `${count} ${narrowed ? 'matching ' : ''}${noun}${count === 1 ? '' : 's'}`
}
