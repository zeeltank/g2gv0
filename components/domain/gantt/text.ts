/**
 * THE WORDS OF THE GANTT: names for a screen reader, short texts for the columns, the sentences of the notices.
 *
 * Pure: no DOM, no React. Sentence case, no exclamation marks, no raw ids, no technical words (a person reads these). The names follow research C ("Employee training, 12 to 16 Jan, 60 percent,
 * overdue 3 days, assigned to Ravi") and use the same words as the legend, so colour is never the only thing that says it (WCAG 1.4.1).
 */

import { civilFromDays, diffDays, formatSpan, parseDay, type Day } from '@/lib/gantt/dates'
import type { LayoutRow } from '@/lib/gantt/layout'
import { isGroup, taskOf, type GanttGroupRow, type GanttRow } from '@/lib/gantt/model'
import { STATUS_WORDS, statusKind, ticketStatusWord } from './status'

export function yearOf(day: Day): number {
  return civilFromDays(day).year
}

/** The title a row is read by. A ticket the viewer may not read has no title and no number, only the fact that it is a ticket. */
export function rowTitle(row: GanttRow): string {
  if (row.kind === 'ticket') {
    if (row.redacted) return 'Support ticket'
    return row.number ? `${row.number} ${row.title}` : row.title
  }
  return row.title
}

/** The days a task is late by, or null when it is not late (or when the feed says it is late but the dates shown say otherwise: then only the word is said). */
export function lateDaysOf(item: LayoutRow, today: Day): number | null {
  if (!item.overdue || !item.shown || item.shown.due === null) return null
  const due = parseDay(item.shown.due)
  if (due === null) return null
  const days = diffDays(due, today)
  return days > 0 ? days : null
}

/** `Late 3d`, written inside a late bar and beside a late marker; `Late` when the number cannot be worked out. Null when the row is not late. */
export function lateLabel(item: LayoutRow, today: Day): string | null {
  if (!item.overdue) return null
  const days = lateDaysOf(item, today)
  return days === null ? 'Late' : `Late ${days}d`
}

function overdueWords(item: LayoutRow, today: Day): string | null {
  if (!item.overdue) return null
  const days = lateDaysOf(item, today)
  return days === null ? 'overdue' : `overdue ${days} ${days === 1 ? 'day' : 'days'}`
}

/**
 * The accessible name of a bar, a deadline marker or a milestone flag: what it is, the days it covers, the state, how late, who. Each part only when it is true. The reasons a bar cannot be
 * moved are not here; they are the bar's description, so the name stays short.
 */
export function barName(item: LayoutRow, today: Day): string {
  const { row } = item
  const task = taskOf(row)
  const reference = yearOf(today)
  const parts: string[] = [rowTitle(row)]

  const shape = item.geometry
  if (shape.type === 'bar') parts.push(formatSpan(shape.startDay, shape.endDay, reference))
  else if (shape.type === 'deadline') parts.push(`due ${formatSpan(shape.day, shape.day, reference)}`)
  else if (shape.type === 'milestone') parts.push(`milestone, ${formatSpan(shape.day, shape.day, reference)}`)
  else if (shape.type === 'summary') parts.push(formatSpan(shape.startDay, shape.endDay, reference))
  else if (shape.type === 'event') parts.push(`event, ${formatSpan(shape.startDay, shape.endDay, reference)}`)

  if (task) {
    const kind = statusKind(task.status)
    parts.push(STATUS_WORDS[kind])
    if (kind === 'in-progress' && task.progress > 0 && task.progress < 100) parts.push(`${Math.round(task.progress)} percent`)
    const late = overdueWords(item, today)
    if (late) parts.push(late)
    if (task.assignee && task.assignee.name !== '') parts.push(`assigned to ${task.assignee.name}`)
    if (task.lock) parts.push(`locked: ${task.lock.reason}`)
  } else if (row.kind === 'milestone') {
    parts.push(row.status.toLowerCase() || 'upcoming')
  } else if (row.kind === 'event') {
    parts.push(`locked: ${row.lock.reason}`)
  }
  if (item.inverted) parts.push('the start is after the due date')
  if (item.outsideWindow) parts.push('outside the project dates')
  if (item.alsoIn.length > 0) parts.push(`also in ${item.alsoIn.map((project) => project.title ?? 'another project').join(', ')}`)
  return parts.join(', ')
}

/** The accessible name of a whole row: the bar's name for a row with a task, the title and the span for a group, the title for the rest. */
export function rowName(item: LayoutRow, today: Day): string {
  const { row } = item
  if (isGroup(row)) {
    const reference = yearOf(today)
    const parts: string[] = [row.title]
    if (item.geometry.type === 'summary') parts.push(formatSpan(item.geometry.startDay, item.geometry.endDay, reference))
    const count = groupCount(row)
    if (count) parts.push(count)
    return parts.join(', ')
  }
  if (row.kind === 'ticket' && !taskOf(row)) return `${rowTitle(row)}, ${ticketStatusWord(row.status)}, no task yet`
  return barName(item, today)
}

/** What the Due column shows: the due date (with its year when it is not this year), the ticket number for a ticket, nothing for a group. */
export function dueText(item: LayoutRow, today: Day): string {
  const { row } = item
  if (isGroup(row)) return ''
  if (row.kind === 'ticket') return row.redacted ? 'Ticket' : (row.number ?? 'Ticket')
  if (row.kind === 'event') {
    // An event has two days; the column says both when they differ.
    const from = row.start === null ? null : parseDay(row.start)
    const to = row.due === null ? from : parseDay(row.due)
    if (from === null && to === null) return 'No date'
    return formatSpan((from ?? to) as Day, (to ?? from) as Day, yearOf(today))
  }
  const due = row.kind === 'milestone' ? row.due : (item.shown?.due ?? null)
  const day = due === null ? null : parseDay(due)
  return day === null ? 'No date' : formatSpan(day, day, yearOf(today))
}

/** "2 of 6" (done of counted) from the server's own arithmetic; the number of tasks when that is all it says; null when it says nothing. A person's group has no progress, only a count. */
export function groupCount(row: GanttGroupRow): string | null {
  if (row.progressBasis && row.progressBasis.total > 0) return `${row.progressBasis.done} of ${row.progressBasis.total}`
  if (row.counts.tasks !== null && row.counts.tasks > 0) return `${row.counts.tasks} ${row.counts.tasks === 1 ? 'task' : 'tasks'}`
  return null
}

/** What the lock of an event says in the narrow column beside its title: where to change it. The full sentence is the title of the cell and the words of the popover. */
export function eventPlace(reason: string): string {
  return /task calendar/i.test(reason) ? 'Task Calendar' : 'Locked'
}

export function initialsOf(name: string): string {
  const letters = name
    .split(/\s+/)
    .filter((word) => word !== '')
    .slice(0, 2)
    .map((word) => word.charAt(0))
    .join('')
  return letters.toUpperCase()
}

export function firstNameOf(name: string): string {
  return name.split(/\s+/).find((word) => word !== '') ?? ''
}

/** The strip above the chart when edges are broken (the mock-up's wording). */
export function violationText(count: number): string {
  return count === 1 ? 'One task starts before the one it depends on.' : `${count} tasks start before the ones they depend on.`
}

export const EMPTY_TITLE = 'Nothing on this timeline yet'
export const EMPTY_BODY = 'Tasks you add and tickets you link appear here, as bars and deadline markers.'
export const LOADING_LABEL = 'Loading the timeline'
export const ERROR_TITLE = 'The timeline could not be loaded'
export const ERROR_HINT = 'Check your connection and try again.'

/** How a count of changes in flight reads, for the quiet "Saving" text beside the toolbar. */
export function savingText(count: number): string {
  return count === 1 ? 'Saving 1 change' : `Saving ${count} changes`
}
