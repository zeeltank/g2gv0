/**
 * "Exit closes the doors" on an exit case, as plain functions: the words of the card, what the buttons ask, how the handover list is read, and how a refusal is told to a person.
 *
 * Nothing here calls the network or draws anything, so every sentence can be pinned in a test. Everything is a translation of what the server sent: the card's dates are written the way a
 * person reads them ("31 Dec 2026"), a name is the server's, and what is not sent is not made up. A person is always "they" and "their".
 */

import { formatDay } from '@/lib/talent/my-format'
import type {
  AccessAction,
  ExitAccess,
  ExitHandover,
  HandoverItem,
  HandoverRow,
  LoginDoor,
  TaskHandOverResult,
  WorkAccessDoor,
} from '@/services/talent/exit-access'

/** Said when this server has not got what closing access needs yet. The card then has no buttons. */
export const NOT_SET_UP = 'Closing access is not set up on this server yet.'

/** Said when the card or the list is refused to the person looking at it. */
export const NO_PERMISSION_ACCESS = 'You do not have permission to see the access for this exit.'
export const NO_PERMISSION_HANDOVER = 'You do not have permission to see what is waiting on this person.'

/** Said when a button is refused and the server gave no sentence of its own. */
export const NO_PERMISSION_PRESS = 'You do not have permission to do this.'

export const UNREACHABLE = 'The server could not be reached. Check the connection and try again.'

/** The list when every row is empty: one calm sentence instead of four "nothing waiting" rows. */
export const NOTHING_WAITING_AT_ALL = 'Nothing is waiting on this person.'

/** One empty row, said quietly. */
export const NOTHING_WAITING = 'Nothing waiting'

/* ------------------------------------------------------------------ *
 * The two doors
 * ------------------------------------------------------------------ */

/** How a door is drawn: `neutral` is the way things are meant to be, `warning` is a door that should already have closed, `quiet` is one that is done. */
export type DoorTone = 'neutral' | 'warning' | 'quiet'

export interface DoorLine {
  key: 'work' | 'login'
  /** The door's name. */
  title: string
  /** The state in one or two words. */
  word: string
  tone: DoorTone
  /** The state in a sentence, with the dates a person reads. */
  sentence: string
  /** One quiet line under the sentence, when the server has one to say (the Login door's payroll note). Absent when there is none. */
  note?: string
}

function on(value: string | null | undefined): string {
  const day = formatDay(value)

  return day === null ? '' : ` on ${day}`
}

function by(value: string | null | undefined): string {
  const who = (value ?? '').trim()

  return who === '' ? '' : ` by ${who}`
}

/** A state this file has no sentence for, shown as the server wrote it ("pending review" for "pending_review"), so a new state never disappears from the card. */
function readable(value: string): string {
  const text = value.replace(/[_-]+/g, ' ').trim().toLowerCase()

  return text === '' ? 'Unknown' : text.charAt(0).toUpperCase() + text.slice(1)
}

export function workDoorLine(door: WorkAccessDoor): DoorLine {
  const title = 'Work access'

  switch (door.state) {
    case 'open': {
      const day = formatDay(door.closes_after)

      return { key: 'work', title, word: 'Open', tone: 'neutral', sentence: day === null ? 'Open until a last working day is set' : `Closes after ${day}` }
    }
    case 'due':
      return { key: 'work', title, word: 'Ready to close', tone: 'warning', sentence: 'The last working day has passed. Close it when you are ready.' }
    case 'closed':
      return { key: 'work', title, word: 'Closed', tone: 'quiet', sentence: `Closed${on(door.closed_at)}${by(door.closed_by)}` }
    default:
      return { key: 'work', title, word: readable(String(door.state)), tone: 'neutral', sentence: '' }
  }
}

export function loginDoorLine(door: LoginDoor): DoorLine {
  const title = 'Login'

  switch (door.state) {
    case 'on': {
      const day = formatDay(door.switches_off_after)

      return { key: 'login', title, word: 'On', tone: 'neutral', sentence: day === null ? 'Stays on' : `Switches off after ${day}` }
    }
    case 'due':
      return { key: 'login', title, word: 'Ready to switch off', tone: 'warning', sentence: 'The days after the last working day are over. Switch the login off when you are ready.' }
    case 'off':
      return { key: 'login', title, word: 'Off', tone: 'quiet', sentence: `Switched off${on(door.closed_at)}${by(door.closed_by)}` }
    default:
      return { key: 'login', title, word: readable(String(door.state)), tone: 'neutral', sentence: '' }
  }
}

/**
 * What a person can still open after the last working day, and for how long, as one short line under the two doors. With no days at all the login goes the day after the last working day,
 * so there is nothing left to open.
 */
export function ruleLine(graceDays: number | null | undefined): string {
  const open = 'After the last working day, a person can only open their own payslips and documents'

  if (typeof graceDays !== 'number' || !Number.isFinite(graceDays)) return `${open}.`
  if (graceDays <= 0) return 'After the last working day, a person cannot sign in.'

  return `${open}, for ${graceDays} ${graceDays === 1 ? 'day' : 'days'}. After that their login is switched off.`
}

export interface AccessLines {
  work: DoorLine | null
  login: DoorLine | null
  rule: string
}

/**
 * The server's sentence about payroll, as it wrote it, trimmed; null when it sent none (null, nothing, an empty text or something that is not text). It is not rebuilt from dates here: the
 * server knows which month's payroll and which day, and the screen only says it.
 */
export function payrollNote(card: Pick<ExitAccess, 'payroll_note'>): string | null {
  const note: unknown = card.payroll_note

  return typeof note === 'string' && note.trim() !== '' ? note.trim() : null
}

/**
 * The card as the three plain lines the screen shows: the first door, the second door, and the rule under both. A door the server did not send is not made up. The payroll note is one quiet line
 * of the Login door, since it is about when the login goes.
 */
export function accessLines(card: ExitAccess): AccessLines {
  const note = payrollNote(card)

  return {
    work: card.work_access ? workDoorLine(card.work_access) : null,
    login: card.login ? { ...loginDoorLine(card.login), ...(note !== null ? { note } : {}) } : null,
    rule: ruleLine(card.grace_days),
  }
}

/** The day access was given back, as a quiet line, or null when it never was. */
export function restoredLine(card: ExitAccess): string | null {
  const day = formatDay(card.restored_at)

  return day === null ? null : `Access was restored on ${day}.`
}

/* ------------------------------------------------------------------ *
 * The three buttons
 * ------------------------------------------------------------------ */

export const ACTIONS: readonly AccessAction[] = ['close_work', 'switch_off_login', 'restore']

export const ACTION_LABEL: Record<AccessAction, string> = {
  close_work: 'Close work access',
  switch_off_login: 'Switch off login',
  restore: 'Restore access',
}

/** What the person is called in a question: their name, or "this person". */
export function personName(card: Pick<ExitAccess, 'person'>): string {
  const name = (card.person?.name ?? '').trim()

  return name === '' ? 'this person' : name
}

export interface ActionState {
  /** The server says the signed-in person may press it now. */
  allowed: boolean
  /** The server's sentence for why not, when it wrote one and the button is not allowed. */
  why: string | null
}

export function actionState(card: ExitAccess, action: AccessAction): ActionState {
  const allowed = card.can?.[action] === true
  const why = (card.why_not?.[action] ?? '').trim()

  return { allowed, why: !allowed && why !== '' ? why : null }
}

export interface Question {
  title: string
  description: string
  confirmLabel: string
  tone: 'destructive' | 'default'
}

/** The one plain-words question each button asks before it does anything. */
export function confirmWords(action: AccessAction, name: string): Question {
  switch (action) {
    case 'close_work':
      return { title: `Close work access for ${name}?`, description: 'They will keep only their own payslips and documents.', confirmLabel: ACTION_LABEL.close_work, tone: 'destructive' }
    case 'switch_off_login':
      return { title: `Switch off the login of ${name}?`, description: 'They will not be able to sign in. Nothing is deleted.', confirmLabel: ACTION_LABEL.switch_off_login, tone: 'destructive' }
    case 'restore':
      return { title: `Restore access for ${name}?`, description: 'They will be able to sign in again.', confirmLabel: ACTION_LABEL.restore, tone: 'default' }
  }
}

/* ------------------------------------------------------------------ *
 * A refusal, told to a person
 * ------------------------------------------------------------------ */

export interface FailureView {
  kind: 'permission' | 'missing' | 'other'
  sentence: string
}

/** The server's own sentence from an error, or '' when the error carries none (the API client's "API Error: 500 ..." is a status line, not a sentence for a person). */
export function serverWords(error: unknown): string {
  const text = error instanceof Error ? error.message.trim() : ''

  return text === '' || /^API Error:/i.test(text) ? '' : text
}

/** What went wrong, in the server's own sentence where it gave one: a refusal for no permission (403), a case that is not there (404), or anything else with the fallback. */
export function failureView(error: unknown, fallback: string): FailureView {
  const status = typeof (error as { status?: unknown } | null)?.status === 'number' ? (error as { status: number }).status : null
  const words = serverWords(error)

  if (status === 403) return { kind: 'permission', sentence: words || NO_PERMISSION_PRESS }
  if (status === 404) return { kind: 'missing', sentence: words || 'This exit case could not be found.' }
  if (error instanceof TypeError) return { kind: 'other', sentence: UNREACHABLE }

  return { kind: 'other', sentence: words || fallback }
}

/* ------------------------------------------------------------------ *
 * What is waiting on the person
 * ------------------------------------------------------------------ */

/** How many items of a row are listed on screen; the rest are counted ("and 7 more"). */
export const SHOWN_ITEMS = 5

/** The rows that have a "Hand over" button: the other two are changed where they live. */
const HAND_OVER_KEYS: readonly string[] = ['tasks', 'reports']

export interface ItemLine {
  id: string
  title: string
  /** "Due 5 Sep 2026" or "On 10 Sep 2026", or null. */
  detail: string | null
}

export function itemLine(item: HandoverItem): ItemLine {
  const due = formatDay(item.due)
  const when = formatDay(item.when)
  const title = (item.title ?? '').trim()

  return { id: String(item.id), title: title === '' ? 'Untitled' : title, detail: due !== null ? `Due ${due}` : when !== null ? `On ${when}` : null }
}

export interface RowView {
  key: string
  title: string
  /** The real total. */
  count: number
  /** The first few, for the list. */
  items: ItemLine[]
  /** "and 7 more" when the total is longer than the list, else null. */
  more: string | null
  /** The row has something waiting and the server says it can be handed over from here. */
  canHandOver: boolean
  /** Every id the button hands over. */
  ids: Array<number | string>
  /** The titles of the items the server listed, by id, so a refused one can be named. */
  titles: ReadonlyMap<string, string>
  /** What to do instead, for a row that cannot be handed over from here. */
  note: string | null
  /** Nothing waiting: drawn quietly. */
  quiet: boolean
}

function whole(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? Math.floor(value) : 0
}

export function rowView(row: HandoverRow): RowView {
  const items = Array.isArray(row.items) ? row.items : []
  const ids = Array.isArray(row.ids) ? row.ids : []
  const count = Math.max(whole(row.count), 0)
  const shown = items.slice(0, SHOWN_ITEMS).map(itemLine)
  const note = (row.note ?? '').trim()
  const canHandOver = row.can_reassign === true && count > 0 && ids.length > 0 && HAND_OVER_KEYS.includes(String(row.key))

  return {
    key: String(row.key),
    title: (row.title ?? '').trim() || String(row.key),
    count,
    items: shown,
    more: count > shown.length && shown.length > 0 ? `and ${count - shown.length} more` : null,
    canHandOver,
    ids,
    titles: titlesOf(row),
    note: note === '' || row.can_reassign === true ? null : note,
    quiet: count === 0,
  }
}

export interface HandoverView {
  rows: RowView[]
  /** Every row is empty (or there are no rows): one sentence says so. */
  nothingWaiting: boolean
}

export function handoverView(data: ExitHandover): HandoverView {
  const rows = (Array.isArray(data.rows) ? data.rows : []).map(rowView)

  return { rows, nothingWaiting: rows.every((row) => row.count === 0) }
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export interface HandOverWords {
  /** The title of the box with the people picker. */
  dialogTitle: string
  /** What the box asks, under its title. */
  dialogHelp: string
  /** The name of the picker. */
  pickerLabel: string
  /** The question asked before anything is moved. */
  question: Question
}

/**
 * The words of one "Hand over" button: the box that asks who takes over, and the question that asks before anything moves. `who` is the person chosen, `from` the one leaving. When the
 * button can only hand over part of the list (the server sends at most 500 ids), the question says so.
 */
export function handOverWords(row: RowView, from: string, who: string): HandOverWords {
  const count = row.count
  const moved = row.ids.length
  const partial = moved < count ? ` This moves the first ${moved} of ${count}. Do it again for the rest.` : ''

  if (row.key === 'reports') {
    return {
      dialogTitle: 'Change who they report to',
      dialogHelp: `${count} ${plural(count, 'person reports', 'people report')} to ${from}. Choose the manager they report to from now on.`,
      pickerLabel: 'New manager',
      question: {
        title: `Make ${who} the manager of ${moved} ${plural(moved, 'person', 'people')}?`,
        description: `Their reporting line changes now. Nothing else about them changes.${partial}`,
        confirmLabel: 'Hand over',
        tone: 'default',
      },
    }
  }

  return {
    dialogTitle: 'Hand over open tasks',
    dialogHelp: `${from} has ${count} open ${plural(count, 'task', 'tasks')}. Choose who takes over.`,
    pickerLabel: 'Who takes over',
    question: {
      title: `Hand over ${moved} open ${plural(moved, 'task', 'tasks')} to ${who}?`,
      description: `${who} becomes responsible for ${moved === 1 ? 'the task' : 'each task'}. If a task cannot be moved, you will see which one and why.${partial}`,
      confirmLabel: 'Hand over',
      tone: 'default',
    },
  }
}

export interface HandOverFailure {
  id: string
  title: string | null
  reason: string
}

export interface HandOverOutcome {
  /** How many were handed over. */
  done: number
  /** How many were asked for. */
  total: number
  /** The ones the server refused, each with its own reason. */
  failed: HandOverFailure[]
  /** The result in one sentence. */
  sentence: string
}

/** Said for a task the server refused without saying why. */
const NO_REASON = 'It could not be handed over.'

/**
 * The answer of the task endpoint as a sentence and a list of the ones that failed. The endpoint's answer is read whether it comes in `data` or at the top; a missing summary is counted from
 * the lines. A task's title is the one the list showed, when it showed that task.
 */
export function taskOutcome(
  response: { data?: Partial<TaskHandOverResult> | null } & Partial<TaskHandOverResult>,
  asked: ReadonlyArray<number | string>,
  titles: ReadonlyMap<string, string>,
  who: string,
): HandOverOutcome {
  const wrapped = response.data
  const body: Partial<TaskHandOverResult> = wrapped && (wrapped.results || wrapped.summary) ? wrapped : response
  const results = Array.isArray(body.results) ? body.results : []
  const failed = results
    .filter((line) => line && line.ok === false)
    .map((line) => ({ id: String(line.task_id), title: titles.get(String(line.task_id)) ?? null, reason: (line.reason ?? '').trim() || NO_REASON }))
  const done = typeof body.summary?.succeeded === 'number' ? body.summary.succeeded : results.filter((line) => line && line.ok === true).length
  const total = asked.length

  const sentence =
    failed.length === 0
      ? `Handed over ${done} ${plural(done, 'task', 'tasks')} to ${who}.`
      : `Handed over ${done} of ${total} ${plural(total, 'task', 'tasks')} to ${who}. ${failed.length} could not be handed over.`

  return { done, total, failed, sentence }
}

/** The answer of the reporting-line endpoint as a sentence. It is read for its own lines when it sends them; otherwise a good answer means all of them. */
export function reportsOutcome(response: unknown, asked: ReadonlyArray<number | string>, who: string): HandOverOutcome {
  const source = response as { data?: { results?: unknown[]; failed?: unknown[] } } | null
  const lines = [...(Array.isArray(source?.data?.results) ? source.data.results : []), ...(Array.isArray(source?.data?.failed) ? source.data.failed : [])] as Array<{ user_id?: number | string; ok?: boolean; reason?: string | null }>
  const failed = lines
    .filter((line) => line && line.ok === false)
    .map((line) => ({ id: String(line.user_id ?? ''), title: null, reason: (line.reason ?? '').trim() || NO_REASON }))
  const total = asked.length
  const done = Math.max(total - failed.length, 0)

  const sentence =
    failed.length === 0
      ? `${done} ${plural(done, 'person now reports', 'people now report')} to ${who}.`
      : `${done} of ${total} ${plural(total, 'person now reports', 'people now report')} to ${who}. ${failed.length} could not be moved.`

  return { done, total, failed, sentence }
}

/** The line for one refused item: "Prepare Q3 hiring plan: HR may not hand over this task." A task the list did not show is called by its number. */
export function failureLine(failure: HandOverFailure, noun = 'Task'): string {
  return `${failure.title ?? `${noun} ${failure.id}`}: ${failure.reason}`
}

/** The titles of the items a row showed, by id, so a refused task can be named. */
export function titlesOf(row: HandoverRow): Map<string, string> {
  return new Map((Array.isArray(row.items) ? row.items : []).map((item) => [String(item.id), (item.title ?? '').trim()] as const).filter(([, title]) => title !== ''))
}
