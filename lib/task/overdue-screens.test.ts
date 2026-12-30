import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { WorkspaceTask } from '@/types/task-management'
import { mapTaskToEvent } from '../../components/domain/task/calendar-event-mapping'
import { dueBadge, localDay } from '../../components/domain/task/task-detail/date-utils'
import { parseDay, type Day } from '../gantt/dates'
import { isOverdueOn } from '../gantt/layout'

/**
 * S1 (30 Dec 2026): the screens that draw lateness use the ONE overdue rule (lib/task/overdue.ts, boundary table in overdue.test.ts). Before it, the calendar border let ON HOLD off, the "Overdue 3d" chip
 * did not, and the Gantt had its own list of words; a paused task was red on one screen and quiet on the next. Here the same task is put in front of all three.
 */

const colours = { chip: 'c', dot: 'd', solid: 's' }
const task = (over: Record<string, unknown>) => ({
  id: '5', title: 'Send the offer letters', description: '', project_id: null, project: 'Unassigned', department_id: null, department: '', assignee_id: '9', assignee: 'Maria',
  owner_id: '1', owner: 'Raj', status: 'PENDING', status_label: null, priority: null, planned_start_date: null, due_date: localDay(-10), time_start: null, time_end: null,
  remarks: null, recurrence_id: null, approved: false, approved_on: null, approve_status: null, approve_remarks: null, created_at: null, updated_at: null, attachment: null,
  source: null, ...over,
}) as unknown as WorkspaceTask

const border = (over: Record<string, unknown>) => (mapTaskToEvent(task(over), () => colours, new Map(), '9')?.extendedProps as { cardStatus: string }).cardStatus

describe('the calendar border', () => {
  it('is red for an open task whose due date has passed', () => {
    assert.equal(border({}), 'overdue')
    assert.equal(border({ status: '' }), 'overdue', 'a blank status is open work')
    assert.equal(border({ status: 'IN-PROGRESS' }), 'overdue')
  })

  it('is not red for a finished, a paused or a not-yet-due task', () => {
    assert.equal(border({ status: 'COMPLETED' }), 'completed')
    assert.equal(border({ status: 'ON HOLD' }), 'pending')
    assert.equal(border({ status: 'on-hold' }), 'pending')
    assert.equal(border({ due_date: localDay(0) }), 'pending', 'due today is not late yet')
    assert.equal(border({ due_date: localDay(3) }), 'pending')
  })

  it('is not red for a task with only a planned start: a start is not a deadline', () => {
    assert.equal(border({ due_date: null, planned_start_date: localDay(-10) }), 'pending')
  })
})

describe('the due chip', () => {
  it('says Overdue and the days for an open task', () => {
    assert.deepEqual(dueBadge(localDay(-3), false), { label: 'Overdue 3d', tone: 'overdue' })
  })

  it('says On hold, not Overdue, for a paused task whose date has passed', () => {
    assert.deepEqual(dueBadge(localDay(-3), false, true), { label: 'On hold', tone: 'later' })
  })

  it('leaves a paused task that is not yet due, and a finished one, as they were', () => {
    assert.deepEqual(dueBadge(localDay(2), false, true), { label: 'Due in 2d', tone: 'soon' })
    assert.deepEqual(dueBadge(localDay(-3), true, false), { label: 'Done', tone: 'done' })
  })
})

describe('the Gantt after a drag', () => {
  const today = parseDay('2026-12-30') as Day

  it('uses the same words: done, complete, closed and on hold are never late', () => {
    for (const status of ['COMPLETED', 'completed', 'DONE', 'COMPLETE', 'CLOSED', 'ON HOLD', 'on-hold']) {
      assert.equal(isOverdueOn(status, { start: null, due: '2026-12-01' }, today), false, status)
    }
    for (const status of ['PENDING', 'IN-PROGRESS', '', 'WAITING']) {
      assert.equal(isOverdueOn(status, { start: null, due: '2026-12-01' }, today), true, status)
    }
  })
})
