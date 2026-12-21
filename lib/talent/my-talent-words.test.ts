import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import '../scaffolds/dom-test-kit'
import { exitStatusWords, formatDay, isActiveExit, sentenceCase } from '../../components/domain/talent/my-talent-shared'
import { resignationErrors } from '../../components/domain/talent/offboarding/my-exit'
import { isTaskDone, splitTasks, taskStatusLabel } from '../../components/domain/talent/onboarding/my-onboarding'
import { nextTask } from '../../components/domain/talent/dashboard/my-talent'
import type { MyTask } from '../../types/my-talent'
import { ONBOARDING } from './my-talent-kit'

/** The small rules behind the three screens, as plain functions: how a date and a status read, and what the resignation form refuses. */

const task = (over: Partial<MyTask>): MyTask => ({ id: 1, title: 'A task', workstream: null, due_date: null, status: 'pending', is_overdue: false, mine: true, can_complete: true, ...over })

describe('how a date reads', () => {
  it('is "12 Jan 2027" for a date and for a date-time, and nothing for what is not a date', () => {
    assert.equal(formatDay('2027-01-12'), '12 Jan 2027')
    assert.equal(formatDay('2026-12-04 09:30:00'), '4 Dec 2026')
    assert.equal(formatDay('2027-01-31T00:00:00.000000Z'), '31 Jan 2027')
    for (const nothing of [null, undefined, '', 'soon', '2027-13-01', '2027-00-10', '0000-00-00']) assert.equal(formatDay(nothing), null, String(nothing))
  })

  it('does not move a day with the time zone', () => {
    assert.equal(formatDay('2027-03-01'), '1 Mar 2027', 'read from the text, never through a Date')
  })
})

describe('how a status reads', () => {
  it('turns a word the server sends into a sentence-case label', () => {
    assert.equal(sentenceCase('first_day'), 'First day')
    assert.equal(sentenceCase('in-progress'), 'In progress')
    assert.equal(sentenceCase(null), '')
  })

  it('reads the exit workflow in both of its spellings', () => {
    assert.equal(exitStatusWords('initiated').label, 'Submitted')
    assert.equal(exitStatusWords('Resignation Submitted').label, 'Submitted')
    assert.equal(exitStatusWords('notice-period').label, 'Serving notice')
    assert.equal(exitStatusWords('Notice Period').label, 'Serving notice')
    assert.equal(exitStatusWords('awaiting-fnf').label, 'Final settlement')
    assert.equal(exitStatusWords('Awaiting F&F').label, 'Final settlement')
    assert.match(exitStatusWords('cancelled').sentence ?? '', /employment continues/)
  })

  it('prints a status it does not know readably, never blank and never raw', () => {
    assert.deepEqual(exitStatusWords('on_hold_by_legal'), { label: 'On hold by legal', sentence: null })
    assert.equal(exitStatusWords(null).label, 'Not known')
  })

  it('an exit is active until it is closed or cancelled', () => {
    for (const status of ['initiated', 'notice-period', 'clearance', 'Exit Interview', 'awaiting-fnf']) assert.equal(isActiveExit(status), true, status)
    for (const status of ['closed', 'Closed', 'cancelled']) assert.equal(isActiveExit(status), false, status)
  })

  it('names a task status in plain English', () => {
    assert.equal(taskStatusLabel('pending'), 'Not started')
    assert.equal(taskStatusLabel('in_progress'), 'In progress')
    assert.equal(taskStatusLabel('completed'), 'Done')
    assert.equal(taskStatusLabel('blocked'), 'Blocked')
    assert.equal(isTaskDone({ status: 'completed' }), true)
    assert.equal(isTaskDone({ status: 'in_progress' }), false)
  })
})

describe('the resignation form', () => {
  const today = '2026-12-21'
  const good = { last_working_day: '2027-01-31', exit_reason: 'Relocation', notes: '' }

  it('passes with a day and a reason, and a note is optional', () => {
    assert.deepEqual(resignationErrors(good, today), {})
    assert.deepEqual(resignationErrors({ ...good, notes: 'Moving to Pune.' }, today), {})
  })

  it('asks for a last working day and a reason, in words', () => {
    assert.deepEqual(resignationErrors({ last_working_day: '', exit_reason: '', notes: '' }, today), {
      last_working_day: 'Choose your last working day.',
      exit_reason: 'Choose a reason for leaving.',
    })
  })

  it('accepts today and refuses yesterday', () => {
    assert.deepEqual(resignationErrors({ ...good, last_working_day: today }, today), {})
    assert.equal(resignationErrors({ ...good, last_working_day: '2026-12-20' }, today).last_working_day, 'Your last working day must be today or later.')
  })

  it('refuses a note longer than the server accepts', () => {
    assert.match(resignationErrors({ ...good, notes: 'x'.repeat(2001) }, today).notes ?? '', /2,000 characters or fewer/)
    assert.deepEqual(resignationErrors({ ...good, notes: 'x'.repeat(2000) }, today), {})
  })
})

describe('which tasks are mine, and which is next', () => {
  it('splits the person\'s own tasks from everybody else\'s, open first and soonest due first', () => {
    const { mine, others } = splitTasks(ONBOARDING.tasks as MyTask[])
    assert.deepEqual(mine.map((t) => t.id), [4101, 4102, 4103], 'overdue-and-earliest first, the finished one last')
    assert.deepEqual(others.map((t) => t.id), [4104, 4105])
  })

  it('puts a task with no due date after the dated ones', () => {
    const { mine } = splitTasks([task({ id: 1, due_date: null }), task({ id: 2, due_date: '2027-02-01' }), task({ id: 3, due_date: '2027-01-15' })])
    assert.deepEqual(mine.map((t) => t.id), [3, 2, 1])
  })

  it('the next task is the first of mine that is still open', () => {
    assert.equal(nextTask(ONBOARDING as never)?.id, 4101)
    assert.equal(nextTask(null), null)
    assert.equal(nextTask({ ...ONBOARDING, tasks: [task({ id: 5, status: 'completed' }), task({ id: 6, mine: false })] } as never), null, 'finished tasks and other people\'s tasks are never "next"')
  })
})
