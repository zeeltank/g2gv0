/**
 * KEYBOARD: WHAT A KEY MEANS ON A BAR AND IN THE TREE, AND WHAT IS SAID ABOUT IT (WP-B6; WCAG 2.1.1, 2.5.7; research C Part 3).
 *
 * Pure: a key goes in, a decision comes out. The screen does the focus, the fetch and the announcing.
 *
 * ── TWO PLACES FOR FOCUS ─────────────────────────────────────────────────────
 *
 * The left side is a TREEGRID (WAI-ARIA authoring practices): the rows of projects, workstreams and tasks, one focus stop at a time (a roving tabindex), arrow keys to move through it,
 * Right and Left to open and close a group. Research C is the source for these keys.
 *
 * A BAR on the timeline is a widget inside its row, reached with Tab from the row. While it has focus the arrow keys are ITS keys, because a grid's arrows would move focus away from the
 * thing being edited: Left and Right move it one day, Shift with them resizes the end, Alt and Shift together resize the start, Enter opens the date popover (the pointer-and-typing way,
 * WCAG 2.5.7), Escape cancels. Up and Down hand focus to the bar of the row above or below, so a keyboard user can go down a column of bars without leaving the widget. Tab leaves.
 *
 * Only EXACT modifier sets are taken. Alt with an arrow alone is the browser's Back and Forward on some systems, Ctrl and Meta with an arrow are word jumps and tab switches: those are
 * left to the browser (`none`), and so is every key this file does not know. A screen must `preventDefault` only for what is not `none`.
 */

import { civilFromDays, formatLong, formatShort, formatSpan, parseDay, type Day } from './dates'
import type { DragIntent, Plan } from './intents'
import type { DateWindow } from './model'

/** What the screen reads off a keydown event. Everything but `key` may be missing. */
export interface KeyLike {
  key: string
  shiftKey?: boolean
  altKey?: boolean
  ctrlKey?: boolean
  metaKey?: boolean
}

/* ────────────────────────────────────────────────────────────────────────
 * A bar
 * ──────────────────────────────────────────────────────────────────────── */

export type BarKeyResult =
  /** Move or resize by a day. The screen plans it like a drag and sends it. */
  | { type: 'intent'; intent: DragIntent }
  /** Open the date popover: Start, End, and "earlier or later by a day or a week". */
  | { type: 'open-popover' }
  /** Cancel what is under way: a drag, the popover, a pending key move. */
  | { type: 'cancel' }
  /** Focus the bar of the row above (-1) or below (+1). */
  | { type: 'focus-bar'; rowDelta: -1 | 1 }
  /** Not ours: do not prevent the default. */
  | { type: 'none' }

const NONE: BarKeyResult = { type: 'none' }

export function barKeyAction(event: KeyLike): BarKeyResult {
  const shift = event.shiftKey === true
  const alt = event.altKey === true
  const control = event.ctrlKey === true || event.metaKey === true
  if (control) return NONE

  switch (event.key) {
    case 'ArrowLeft':
    case 'ArrowRight': {
      const deltaDays = event.key === 'ArrowLeft' ? -1 : 1
      if (!shift && !alt) return { type: 'intent', intent: { kind: 'move', deltaDays } }
      if (shift && !alt) return { type: 'intent', intent: { kind: 'resize-end', deltaDays } }
      if (shift && alt) return { type: 'intent', intent: { kind: 'resize-start', deltaDays } }
      return NONE
    }
    case 'Enter':
      return !shift && !alt ? { type: 'open-popover' } : NONE
    case 'Escape':
    case 'Esc':
      return !shift && !alt ? { type: 'cancel' } : NONE
    case 'ArrowUp':
    case 'ArrowDown':
      return !shift && !alt ? { type: 'focus-bar', rowDelta: event.key === 'ArrowUp' ? -1 : 1 } : NONE
    default:
      return NONE
  }
}

/** What the on-screen help lists for a bar, in the same words as the map above. The test holds the two together. */
export const BAR_KEY_HELP: ReadonlyArray<{ keys: string; does: string }> = [
  { keys: 'Left, Right', does: 'Move one day earlier or later' },
  { keys: 'Shift + Left, Right', does: 'Make it end one day earlier or later' },
  { keys: 'Alt + Shift + Left, Right', does: 'Make it start one day earlier or later' },
  { keys: 'Enter', does: 'Open the dates to type or pick them' },
  { keys: 'Escape', does: 'Cancel' },
  { keys: 'Up, Down', does: 'Go to the bar above or below' },
]

/* ────────────────────────────────────────────────────────────────────────
 * The tree
 * ──────────────────────────────────────────────────────────────────────── */

/** Where focus is in the tree: on row `row`, on the row itself (`cell` null) or on one of its cells. */
export interface TreeFocus {
  row: number
  cell: number | null
}

export interface TreeContext {
  rowCount: number
  /** The cells of a row, the bar cell included. */
  cellCount: number
  /** The row that has focus. */
  hasChildren: boolean
  expanded: boolean
  /** How many rows Page Up and Page Down jump. */
  pageSize?: number
}

export type TreeKeyResult =
  | { type: 'focus'; focus: TreeFocus }
  | { type: 'expand'; row: number }
  | { type: 'collapse'; row: number }
  /** Enter: the row's own action (open a task, fold a group): the screen knows which. */
  | { type: 'activate'; focus: TreeFocus }
  | { type: 'none' }

const DEFAULT_PAGE = 10

/**
 * The treegrid keys (WAI-ARIA authoring practices, as in research C). Focus is on a row, or on a cell of a row:
 *
 *   Down, Up      the next or previous row, the same cell
 *   Right         a collapsed row: open it. An open or a leaf row: its first cell. A cell: the next cell
 *   Left          an open row: close it. A cell: the previous cell, and from the first cell the row itself
 *   Home, End     a row: the first or last row. A cell: the first or last cell of the row
 *   Ctrl+Home/End the first or last row, same column
 *   Page Up/Down  a page of rows up or down, same column
 *   Enter         the row's action
 *
 * Nothing wraps: Down on the last row stays there. A key it does not know is `none`.
 */
export function treeKeyAction(event: KeyLike, focus: TreeFocus, context: TreeContext): TreeKeyResult {
  if (event.altKey === true || event.metaKey === true || event.shiftKey === true) return { type: 'none' }
  const control = event.ctrlKey === true
  const last = context.rowCount - 1
  const lastCell = context.cellCount - 1
  if (context.rowCount < 1 || focus.row < 0 || focus.row > last) return { type: 'none' }
  const page = Math.max(1, context.pageSize ?? DEFAULT_PAGE)
  const at = (row: number, cell: number | null = focus.cell): TreeKeyResult => (row === focus.row && cell === focus.cell ? { type: 'none' } : { type: 'focus', focus: { row, cell } })

  switch (event.key) {
    case 'ArrowDown':
      return control ? { type: 'none' } : at(Math.min(last, focus.row + 1))
    case 'ArrowUp':
      return control ? { type: 'none' } : at(Math.max(0, focus.row - 1))
    case 'ArrowRight': {
      if (control) return { type: 'none' }
      if (focus.cell === null) {
        if (context.hasChildren && !context.expanded) return { type: 'expand', row: focus.row }
        return context.cellCount > 0 ? at(focus.row, 0) : { type: 'none' }
      }
      return focus.cell < lastCell ? at(focus.row, focus.cell + 1) : { type: 'none' }
    }
    case 'ArrowLeft': {
      if (control) return { type: 'none' }
      if (focus.cell === null) return context.hasChildren && context.expanded ? { type: 'collapse', row: focus.row } : { type: 'none' }
      return focus.cell > 0 ? at(focus.row, focus.cell - 1) : at(focus.row, null)
    }
    case 'Home':
      if (control || focus.cell === null) return at(0)
      return at(focus.row, 0)
    case 'End':
      if (control || focus.cell === null) return at(last)
      return at(focus.row, lastCell)
    case 'PageDown':
      return control ? { type: 'none' } : at(Math.min(last, focus.row + page))
    case 'PageUp':
      return control ? { type: 'none' } : at(Math.max(0, focus.row - page))
    case 'Enter':
      return control ? { type: 'none' } : { type: 'activate', focus }
    default:
      return { type: 'none' }
  }
}

/**
 * The tabindex of a stop in the tree: 0 for the one place Tab arrives at, -1 for every other (a roving tabindex). When focus is on a cell, the cell is the stop and its row is not.
 * `active` null (nothing has focus yet) makes the first row the stop.
 */
export function rovingTabIndex(active: TreeFocus | null, row: number, cell: number | null): 0 | -1 {
  const current = active ?? { row: 0, cell: null }
  return current.row === row && current.cell === cell ? 0 : -1
}

/** Keep focus on a row that exists after rows were hidden, shown or removed: the same row if it is still there, else the last row; nothing at all for no rows. */
export function clampFocus(focus: TreeFocus, rowCount: number, cellCount: number): TreeFocus | null {
  if (rowCount < 1) return null
  const row = Math.min(Math.max(0, focus.row), rowCount - 1)
  const cell = focus.cell === null ? null : cellCount < 1 ? null : Math.min(Math.max(0, focus.cell), cellCount - 1)
  return { row, cell }
}

/* ────────────────────────────────────────────────────────────────────────
 * What is said (an aria-live="polite" region; a failure goes in role="alert")
 * ──────────────────────────────────────────────────────────────────────── */

export type Outcome =
  /** A gesture was planned: the bar is already where it was dropped. */
  | { type: 'planned'; plan: Plan }
  /** The server answered 200. */
  | { type: 'saved' }
  /** The server refused or did not answer. `restoredTo` is where the bar is now. */
  | { type: 'failed'; message: string; restoredTo?: DateWindow | null }
  /** Somebody else's dates are stored (409). */
  | { type: 'conflict'; message: string; current: DateWindow; updatedBy?: string | null }
  /** The gesture was not allowed: the sentence `planIntent` gave. `unchanged` is silent. */
  | { type: 'refused'; code: string; message: string }
  | { type: 'cancelled' }
  | { type: 'expanded'; title: string; rows: number }
  | { type: 'collapsed'; title: string }

export interface SayOptions {
  /** The task's name, put in front when focus is not on its bar. */
  title?: string
  /** The year being looked at: a date in another year is written with its year. */
  referenceYear?: number
}

function spanOf(window: DateWindow, referenceYear?: number): string | null {
  const due = window.due === null ? null : parseDay(window.due)
  const start = window.start === null ? null : parseDay(window.start)
  if (due === null && start === null) return null
  const first: Day = start ?? (due as Day)
  const second: Day = due ?? (start as Day)
  return formatSpan(first, second, referenceYear)
}

/** One day in words, with its year when it is not the year being looked at. */
function dayText(value: string | null, referenceYear?: number): string {
  const day = value === null ? null : parseDay(value)
  if (day === null) return ''
  return referenceYear !== undefined && civilFromDays(day).year !== referenceYear ? formatLong(day) : formatShort(day)
}

/** The sentence for a plan that has just been made. No full stop on a single short sentence, as "Moved to 22 Dec" is written in the brief; a second sentence follows after one. */
export function describePlan(plan: Plan, referenceYear?: number): string {
  const { target, intent } = plan
  const whole = spanOf(target, referenceYear) ?? ''
  const shortest = plan.clamped && target.start !== null && target.start === target.due ? '. One day is the shortest.' : ''
  switch (intent.kind) {
    case 'move':
      return `Moved to ${whole}`
    case 'resize-end':
      return target.start === null ? `Moved to ${whole}` : `Ends ${dayText(target.due, referenceYear)}${shortest}`
    case 'resize-start':
    case 'add-start': {
      if (plan.from.start === null) return `Start added: ${whole}`
      return `Starts ${dayText(target.start, referenceYear)}${shortest}`
    }
    case 'drop':
      return `Scheduled for ${whole}`
    case 'set':
      return `Dates set to ${whole}`
  }
}

/** A sentence that ends in a full stop, so another can follow it. */
function sentence(text: string): string {
  const trimmed = text.trim()
  if (trimmed === '') return 'The server did not say why.'
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`
}

/**
 * What to say for an outcome, or null for nothing. A message is one short sentence, in the words the legend and the dialogs use; "Could not save" always carries the server's own sentence
 * (D10) and where the bar is now.
 */
export function liveMessage(outcome: Outcome, options: SayOptions = {}): string | null {
  const lead = (text: string): string => (options.title ? `${options.title}. ${text}` : text)
  switch (outcome.type) {
    case 'planned':
      return lead(describePlan(outcome.plan, options.referenceYear))
    case 'saved':
      return lead('Saved')
    case 'failed': {
      const back = outcome.restoredTo ? spanOf(outcome.restoredTo, options.referenceYear) : null
      return lead(`Could not save: ${sentence(outcome.message)}${back ? ` It is back on ${back}.` : ''}`)
    }
    case 'conflict': {
      const theirs = spanOf(outcome.current, options.referenceYear)
      const by = outcome.updatedBy ? outcome.updatedBy : 'Someone'
      return lead(`${by} changed the dates${theirs ? ` to ${theirs}` : ''} while you were moving it. Choose Use mine or Keep theirs.`)
    }
    case 'refused':
      return outcome.code === 'unchanged' ? null : lead(outcome.message)
    case 'cancelled':
      return lead('Cancelled. Nothing changed.')
    case 'expanded':
      return `${outcome.title} expanded, ${outcome.rows} ${outcome.rows === 1 ? 'row' : 'rows'} shown`
    case 'collapsed':
      return `${outcome.title} collapsed`
  }
}
