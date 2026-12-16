/**
 * The Tasks tab as data: the Gantt feed of one project turned into the table a person reads, grouped by workstream, filtered, and checked against the team. Pure, tested in
 * lib/support-projects-ui/tasks-model.test.ts.
 *
 * The rows come from the one feed endpoint, the same answer the timeline draws, so the table and the chart cannot disagree about who a task belongs to, what state it is in or whether it is late:
 * "late" is the server's own `overdue` (it knows today and what an ongoing duty is), and "today" for counting the days is the feed's own `meta.today`.
 */

import type { GanttFeed, GanttTaskRow } from '@/lib/gantt/model'
import type { SupportProjectDetail } from '@/types/support-projects'
import type { TaskShow } from './timeline-url'
import { dayText, lateDays, taskMark, type TaskMark } from './words'

export interface TaskLine {
  /** The task's own id: what the editor opens. */
  taskId: string
  title: string
  mark: TaskMark
  /** Days past due for a late task; null when it is not late or has no due day. */
  late: number | null
  assigneeId: string | null
  assigneeName: string | null
  /** `31 Mar 2027`, or a dash when the task has no due day. */
  due: string
  hasDue: boolean
  /** Where the task came from when it did not start here ("From ticket TKT-0041"), else null. */
  from: string | null
}

export interface TaskGroup {
  /** The workstream's row key; null for tasks that are in no workstream. */
  key: string | null
  name: string
  /** What the filter leaves of it. */
  lines: TaskLine[]
  /** Done of all in the group, before the filter: a group header never changes its mind about the group. */
  done: number
  total: number
}

export interface TaskTable {
  groups: TaskGroup[]
  counts: { all: number; late: number; open: number; done: number }
  /** More than one group, or one that is a workstream: the group names are worth drawing. */
  grouped: boolean
}

const matches = (show: TaskShow, mark: TaskMark): boolean => {
  if (show === 'late') return mark === 'late'
  if (show === 'open') return mark !== 'done'
  if (show === 'done') return mark === 'done'
  return true
}

function lineOf(row: GanttTaskRow, today: number): TaskLine {
  const task = row.task
  const mark = taskMark(task.status, task.overdue)
  return {
    taskId: task.taskId,
    title: row.title.trim() === '' ? 'Untitled task' : row.title,
    mark,
    late: mark === 'late' ? lateDays(today, task.due) : null,
    assigneeId: task.assignee?.id ?? null,
    assigneeName: task.assignee?.name ?? null,
    due: dayText(task.due),
    hasDue: task.due !== null,
    from: task.source && task.source.kind !== 'ongoing' && task.source.label.trim() !== '' ? task.source.label : null,
  }
}

export function taskTable(feed: GanttFeed, show: TaskShow): TaskTable {
  const order: Array<string | null> = []
  const byGroup = new Map<string | null, { name: string; all: TaskLine[] }>()
  const seen = new Set<string>()

  for (const row of feed.rows) {
    if (row.kind !== 'task') continue
    // A task filed in two projects is two rows with one set of dates: listed once.
    if (seen.has(row.task.taskId)) continue
    seen.add(row.task.taskId)
    const parent = row.parentKey ? feed.byKey.get(row.parentKey) : undefined
    const group = parent && parent.kind === 'workstream' ? parent : null
    const key = group ? group.key : null
    if (!byGroup.has(key)) {
      byGroup.set(key, { name: group ? group.title : 'Not in a workstream', all: [] })
      order.push(key)
    }
    byGroup.get(key)!.all.push(lineOf(row, feed.meta.today))
  }

  const everything = [...byGroup.values()].flatMap((group) => group.all)
  const counts = {
    all: everything.length,
    late: everything.filter((line) => line.mark === 'late').length,
    open: everything.filter((line) => line.mark !== 'done').length,
    done: everything.filter((line) => line.mark === 'done').length,
  }

  const groups: TaskGroup[] = order
    .map((key) => {
      const group = byGroup.get(key)!
      return { key, name: group.name, lines: group.all.filter((line) => matches(show, line.mark)), done: group.all.filter((line) => line.mark === 'done').length, total: group.all.length }
    })
    .filter((group) => group.lines.length > 0)

  return { groups, counts, grouped: order.length > 1 || (order.length === 1 && order[0] !== null) }
}

/** The people who are on this project's team: its members, its manager and its sponsor (the people who run it are never "not on the team"). */
export function teamIdsOf(project: Pick<SupportProjectDetail, 'members' | 'manager' | 'sponsor'>): Set<string> {
  const ids = new Set<string>()
  for (const member of project.members ?? []) ids.add(String(member.id))
  if (project.manager) ids.add(String(project.manager.id))
  if (project.sponsor) ids.add(String(project.sponsor.id))
  return ids
}

/** A task is given to someone who is not on the team: flagged, with one click to add them. A task nobody has is not flagged. */
export function offTeam(line: Pick<TaskLine, 'assigneeId'>, team: ReadonlySet<string>): boolean {
  return line.assigneeId !== null && !team.has(line.assigneeId)
}

/** The ids to send when one more person joins: the team as the server holds it (its members), plus the one. */
export function withMember(project: Pick<SupportProjectDetail, 'members'>, personId: string): string[] {
  const ids = (project.members ?? []).map((member) => String(member.id))
  return ids.includes(personId) ? ids : [...ids, personId]
}
