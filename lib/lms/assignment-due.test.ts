import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { assignmentDueState } from './assignment-due'

// A fixed "now" in the middle of the afternoon, so "today" must not read as past just because it is after midnight.
const NOW = new Date(2026, 11, 14, 15, 30, 0)

describe('assignmentDueState', () => {
  it('never calls a completed assignment overdue, whatever its date', () => {
    assert.deepEqual(assignmentDueState('2026-12-10', 'Completed', NOW), { text: '', tone: 'done' })
    assert.deepEqual(assignmentDueState('2026-12-10', 'completed', NOW), { text: '', tone: 'done' })
  })

  it('calls an assignment due today "Due today", not overdue', () => {
    assert.deepEqual(assignmentDueState('2026-12-14', 'Not Started', NOW), { text: 'Due today', tone: 'due-soon' })
    assert.deepEqual(assignmentDueState('2026-12-14T00:00:00.000000Z', 'In Progress', NOW), { text: 'Due today', tone: 'due-soon' })
  })

  it('calls an unfinished assignment from an earlier day overdue', () => {
    assert.deepEqual(assignmentDueState('2026-12-13', 'Not Started', NOW), { text: 'Overdue', tone: 'overdue' })
  })

  it('counts the days left by calendar day', () => {
    assert.deepEqual(assignmentDueState('2026-12-15', 'assigned', NOW), { text: '1 day left', tone: 'due-soon' })
    assert.deepEqual(assignmentDueState('2027-01-09', 'assigned', NOW), { text: '26 days left', tone: 'due-soon' })
  })

  it('says nothing when there is no usable date', () => {
    assert.deepEqual(assignmentDueState(null, 'assigned', NOW), { text: '', tone: 'none' })
    assert.deepEqual(assignmentDueState('not a date', 'assigned', NOW), { text: '', tone: 'none' })
  })
})
