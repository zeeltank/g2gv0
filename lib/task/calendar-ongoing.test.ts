import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { WorkspaceTask } from '@/types/task-management'
import { mapTaskToEvent, taskSpan } from '../../components/domain/task/calendar-event-mapping'

/**
 * An ongoing responsibility is never drawn on a day (Track F2, 8 Dec 2026, CONTRACT C9: "never a day cell").
 *
 * The server does not send one for a date window (it has no date), but one that arrives anyway - a start date somebody wrote, an older back end - must still not become a
 * one-day chip: the calendar would then show a responsibility as work due that day.
 */

const colours = { chip: 'c', dot: 'd', solid: 's' }
const task = (over: Record<string, unknown>) => ({
  id: '5', title: 'Look after ABC', description: '', project_id: null, project: 'Unassigned', department_id: null, department: '', assignee_id: '9', assignee: 'Maria',
  owner_id: '1', owner: 'Raj', status: 'PENDING', status_label: null, priority: null, planned_start_date: null, due_date: '2026-12-10', time_start: null, time_end: null,
  remarks: null, recurrence_id: null, approved: false, approved_on: null, approve_status: null, approve_remarks: null, created_at: null, updated_at: null, attachment: null,
  source: null, ...over,
}) as unknown as WorkspaceTask

const ongoingSource = { type: 'organization', id: 7, label: 'Organization responsibility', url: null, kind: 'ongoing' }

describe('the calendar and a responsibility', () => {
  it('still draws an ordinary dated task', () => {
    assert.notEqual(taskSpan(task({})), null)
    assert.notEqual(mapTaskToEvent(task({}), () => colours, new Map(), '9'), null)
  })

  it('draws an action from a CRM record like any other task', () => {
    const action = task({ source: { type: 'lead', id: 4, label: 'Lead', url: null, kind: 'action' } })
    assert.notEqual(mapTaskToEvent(action, () => colours, new Map(), '9'), null)
  })

  it('gives an ongoing task no span, even when a date was written on it', () => {
    assert.equal(taskSpan(task({ source: ongoingSource })), null)
    assert.equal(taskSpan(task({ source: ongoingSource, planned_start_date: '2026-12-01' })), null)
  })

  it('gives an ongoing task no calendar event', () => {
    assert.equal(mapTaskToEvent(task({ source: ongoingSource }), () => colours, new Map(), '9'), null)
  })
})
