import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ScheduleExpected } from '@/types/support-projects'
import { formatDay, parseDay, type Day } from './dates'
import { feed, milestone, task } from './fixtures'
import { clampDue, clampStart, planIntent, planMilestoneMove, scheduleBody, writeFor, type DragIntent, type Plan, type PlanResult } from './intents'
import { normalizeFeed, taskOf, type DateWindow, type GanttMilestoneRow, type GanttTaskData } from './model'

/**
 * Intents (WP-B5, 15 Dec 2026): what a gesture means and the exact request it becomes: CONTRACT section 4, DT-01 .. DT-07 and DT-24.
 * The payloads of the real Task Calendar drags (SP-28, measured in a real browser on 15 Dec 2026) are the reference for DT-01, DT-02 and DT-03.
 */

const NOW = new Date(2026, 11, 15, 12, 0)
const d = (text: string): Day => parseDay(text) as number
const win = (start: string | null, due: string | null): DateWindow => ({ start, due })

/** A task as the model reads it, with the dates as its version. */
function taskWith(o: Parameters<typeof task>[2] = {}): GanttTaskData {
  const model = normalizeFeed(feed([task(1, 'T', o)]), { now: NOW })
  return taskOf(model.rows[0]) as GanttTaskData
}

const ok = (result: PlanResult): Plan => {
  assert.equal(result.ok, true, result.ok ? '' : `refused: ${result.code}: ${result.message}`)
  return result as Plan
}

const refused = (result: PlanResult) => {
  assert.equal(result.ok, false, 'expected a refusal')
  return result as Exclude<PlanResult, Plan>
}

describe('the rule of the keys: DT-01 .. DT-05 and DT-24', () => {
  it('DT-01: moving a due-only task sends the due date alone (the Calendar sent {"due_date":"2026-12-22"} for 18 to 22 Dec)', () => {
    const t = taskWith({ due: '2026-12-18' })
    const plan = ok(planIntent(t, win(null, '2026-12-18'), { kind: 'move', deltaDays: 4 }))
    assert.deepEqual(plan.write, { due_date: '2026-12-22' })
    assert.deepEqual(plan.target, win(null, '2026-12-22'))
    assert.equal(plan.clamped, false)
    assert.deepEqual(scheduleBody(plan.write, t.version), { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
  })

  it('DT-02: moving a task with both dates sends both (the Calendar sent start 23 and due 25 for 16 to 18 moved by 7)', () => {
    const t = taskWith({ start: '2026-12-16', due: '2026-12-18' })
    const plan = ok(planIntent(t, win('2026-12-16', '2026-12-18'), { kind: 'move', deltaDays: 7 }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-23', due_date: '2026-12-25' })
    assert.deepEqual(plan.target, win('2026-12-23', '2026-12-25'))
  })

  it('DT-03: resizing the end sends the due date and the start with it, unchanged (the Calendar sent both for 23 to 25 stretched to the 27th)', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
    const plan = ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-end', deltaDays: 2 }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-23', due_date: '2026-12-27' })
    assert.deepEqual(plan.target, win('2026-12-23', '2026-12-27'))
  })

  it('DT-04: resizing the start sends the start alone', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
    const plan = ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-start', deltaDays: -3 }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-20' })
    assert.deepEqual(plan.target, win('2026-12-20', '2026-12-25'))
  })

  it('DT-05: the left handle of a due-only task adds a start and sends the start alone; the due date is untouched', () => {
    const t = taskWith({ due: '2026-12-18' })
    for (const intent of [{ kind: 'add-start', deltaDays: -3 }, { kind: 'resize-start', deltaDays: -3 }] as DragIntent[]) {
      const plan = ok(planIntent(t, win(null, '2026-12-18'), intent))
      assert.deepEqual(plan.write, { planned_start_date: '2026-12-15' }, intent.kind)
      assert.deepEqual(plan.target, win('2026-12-15', '2026-12-18'))
    }
  })

  it('DT-05: a deadline marker has no start to shorten: dragging its left handle right (or not at all) changes nothing', () => {
    const t = taskWith({ due: '2026-12-18' })
    assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'add-start', deltaDays: 2 })).code, 'unchanged')
    assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'add-start', deltaDays: 0 })).code, 'unchanged')
    assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'resize-start', deltaDays: 1 })).code, 'unchanged')
  })

  it('add-start on a task that already has a start is a resize of that start', () => {
    const t = taskWith({ start: '2026-12-16', due: '2026-12-18' })
    const plan = ok(planIntent(t, win('2026-12-16', '2026-12-18'), { kind: 'add-start', deltaDays: -2 }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-14' })
  })

  it('resizing the end of a due-only task moves its due date, like a move', () => {
    const t = taskWith({ due: '2026-12-18' })
    const plan = ok(planIntent(t, win(null, '2026-12-18'), { kind: 'resize-end', deltaDays: 3 }))
    assert.deepEqual(plan.write, { due_date: '2026-12-21' })
    assert.deepEqual(plan.target, win(null, '2026-12-21'))
  })

  it('DT-24: dropping an unscheduled task on a day sets the due date alone and leaves the start empty', () => {
    const t = taskWith({})
    const plan = ok(planIntent(t, win(null, null), { kind: 'drop', day: d('2026-12-22') }))
    assert.deepEqual(plan.write, { due_date: '2026-12-22' })
    assert.deepEqual(plan.target, win(null, '2026-12-22'))
    assert.deepEqual(scheduleBody(plan.write, t.version), { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: null }, via: 'gantt' })
  })

  it('DT-24: a task that has a start and no due date gets its due date, and the start rides along unchanged', () => {
    const t = taskWith({ start: '2026-12-16' })
    const plan = ok(planIntent(t, win('2026-12-16', null), { kind: 'drop', day: d('2026-12-20') }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-16', due_date: '2026-12-20' })
    assert.deepEqual(plan.target, win('2026-12-16', '2026-12-20'))
    const same = ok(planIntent(t, win('2026-12-16', null), { kind: 'drop', day: d('2026-12-16') }))
    assert.deepEqual(same.target, win('2026-12-16', '2026-12-16'), 'a one-day task: due on its start')
  })

  it('DT-24: a drop before the start is refused with the date to pick from; a task that already has a due date is moved, not dropped', () => {
    const t = taskWith({ start: '2026-12-16' })
    const early = refused(planIntent(t, win('2026-12-16', null), { kind: 'drop', day: d('2026-12-15') }))
    assert.equal(early.code, 'before-start')
    assert.equal(early.message, 'The due date cannot be before the start date (16 Dec).')
    const dated = taskWith({ due: '2026-12-18' })
    assert.equal(refused(planIntent(dated, win(null, '2026-12-18'), { kind: 'drop', day: d('2026-12-22') })).code, 'already-scheduled')
  })
})

describe('DT-07: the body is date keys, expected and via, and nothing else', () => {
  const cases: Array<[string, GanttTaskData, DateWindow, DragIntent]> = [
    ['move, due only', taskWith({ due: '2026-12-18', has_time: true }), win(null, '2026-12-18'), { kind: 'move', deltaDays: 1 }],
    ['move, both dates', taskWith({ start: '2026-12-16', due: '2026-12-18', has_time: true }), win('2026-12-16', '2026-12-18'), { kind: 'move', deltaDays: -3 }],
    ['resize end', taskWith({ start: '2026-12-16', due: '2026-12-18', has_time: true }), win('2026-12-16', '2026-12-18'), { kind: 'resize-end', deltaDays: 2 }],
    ['resize start', taskWith({ start: '2026-12-16', due: '2026-12-18', has_time: true }), win('2026-12-16', '2026-12-18'), { kind: 'resize-start', deltaDays: -1 }],
    ['add start', taskWith({ due: '2026-12-18', has_time: true }), win(null, '2026-12-18'), { kind: 'add-start', deltaDays: -2 }],
    ['drop', taskWith({ has_time: true }), win(null, null), { kind: 'drop', day: d('2026-12-22') }],
    ['set', taskWith({ start: '2026-12-16', due: '2026-12-18', has_time: true }), win('2026-12-16', '2026-12-18'), { kind: 'set', start: d('2026-12-17'), due: d('2026-12-20') }],
  ]

  it('never carries a time of day, a status or anything but the allowed keys, even for a task that has a time', () => {
    for (const [name, t, shown, intent] of cases) {
      const body = scheduleBody(ok(planIntent(t, shown, intent)).write, t.version)
      for (const key of Object.keys(body)) assert.ok(['planned_start_date', 'due_date', 'expected', 'via'].includes(key), `${name}: ${key}`)
      assert.equal('time_start' in body, false, name)
      assert.equal('time_end' in body, false, name)
      assert.equal(body.via, 'gantt', name)
      assert.ok(Object.keys(body.expected as object).length === 2, `${name}: expected names both dates`)
    }
  })

  it('writes every date as strict yyyy-MM-dd (a timestamp with Z would land a day early east of Greenwich: DT-25)', () => {
    for (const [name, t, shown, intent] of cases) {
      const body = scheduleBody(ok(planIntent(t, shown, intent)).write, t.version)
      for (const key of ['planned_start_date', 'due_date'] as const) {
        const value = body[key]
        if (value !== undefined) assert.match(value, /^\d{4}-\d{2}-\d{2}$/, `${name}: ${key}`)
      }
    }
  })
})

describe('the expected dates', () => {
  it('names both dates, with null for "I believe it is empty", and copies them (a later change to the version does not reach a body already built)', () => {
    const expected: ScheduleExpected = { planned_start_date: null, due_date: '2026-12-18' }
    const body = scheduleBody({ due_date: '2026-12-22' }, expected)
    assert.deepEqual(body.expected, { planned_start_date: null, due_date: '2026-12-18' })
    expected.due_date = '2030-01-01'
    assert.equal(body.expected?.due_date, '2026-12-18')
    assert.notEqual(body.expected, expected)
  })

  it('keeps via on every body and puts the keys that change first, in no particular order the server depends on', () => {
    const body = scheduleBody({ planned_start_date: '2026-12-20' }, { planned_start_date: '2026-12-23', due_date: '2026-12-25' })
    assert.deepEqual(body, { planned_start_date: '2026-12-20', expected: { planned_start_date: '2026-12-23', due_date: '2026-12-25' }, via: 'gantt' })
  })
})

describe('writeFor: the rule of the keys on its own', () => {
  it('is a key whose date changed, plus the start whenever the due date is sent', () => {
    const table: Array<[DateWindow, DateWindow, object]> = [
      [win(null, '2026-12-18'), win(null, '2026-12-22'), { due_date: '2026-12-22' }],
      [win('2026-12-16', '2026-12-18'), win('2026-12-23', '2026-12-25'), { planned_start_date: '2026-12-23', due_date: '2026-12-25' }],
      [win('2026-12-23', '2026-12-25'), win('2026-12-23', '2026-12-27'), { planned_start_date: '2026-12-23', due_date: '2026-12-27' }],
      [win('2026-12-23', '2026-12-25'), win('2026-12-20', '2026-12-25'), { planned_start_date: '2026-12-20' }],
      [win(null, '2026-12-18'), win('2026-12-15', '2026-12-18'), { planned_start_date: '2026-12-15' }],
      [win(null, null), win(null, '2026-12-22'), { due_date: '2026-12-22' }],
      [win('2026-12-16', null), win('2026-12-16', '2026-12-20'), { planned_start_date: '2026-12-16', due_date: '2026-12-20' }],
      [win('2026-12-16', '2026-12-18'), win('2026-12-16', '2026-12-18'), {}],
    ]
    for (const [from, target, expected] of table) assert.deepEqual(writeFor(from, target), expected, `${JSON.stringify(from)} -> ${JSON.stringify(target)}`)
  })
})

describe('clamps: a drag stops at one day', () => {
  it('clampStart and clampDue are the two ends of the same rule', () => {
    assert.equal(clampStart(d('2026-12-20'), d('2026-12-25')), d('2026-12-20'))
    assert.equal(clampStart(d('2026-12-25'), d('2026-12-25')), d('2026-12-25'), 'a start on the due date is a one-day bar')
    assert.equal(clampStart(d('2026-12-30'), d('2026-12-25')), d('2026-12-25'))
    assert.equal(clampDue(d('2026-12-30'), d('2026-12-25')), d('2026-12-30'))
    assert.equal(clampDue(d('2026-12-25'), d('2026-12-25')), d('2026-12-25'))
    assert.equal(clampDue(d('2026-12-20'), d('2026-12-25')), d('2026-12-25'))
  })

  it('a start dragged past the due date stops on the due date and says it was cut back', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
    const plan = ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-start', deltaDays: 5 }))
    assert.deepEqual(plan.target, win('2026-12-25', '2026-12-25'))
    assert.equal(plan.clamped, true)
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-25' })
  })

  it('a due date dragged before the start stops on the start, and the start rides along', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
    const plan = ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-end', deltaDays: -9 }))
    assert.deepEqual(plan.target, win('2026-12-23', '2026-12-23'))
    assert.equal(plan.clamped, true)
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-23', due_date: '2026-12-23' })
  })

  it('a drag that the clamp turns into no change is no change at all: nothing is sent', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-23' })
    assert.equal(refused(planIntent(t, win('2026-12-23', '2026-12-23'), { kind: 'resize-end', deltaDays: -4 })).code, 'unchanged')
    assert.equal(refused(planIntent(t, win('2026-12-23', '2026-12-23'), { kind: 'resize-start', deltaDays: 4 })).code, 'unchanged')
  })

  it('an unclamped drag says so', () => {
    const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
    assert.equal(ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-start', deltaDays: 2 })).clamped, false, 'the start lands on the due date exactly: not cut back')
    assert.equal(ok(planIntent(t, win('2026-12-23', '2026-12-25'), { kind: 'resize-end', deltaDays: -2 })).clamped, false)
  })
})

describe('DT-06: typed dates are refused, not changed', () => {
  const t = taskWith({ start: '2026-12-20', due: '2026-12-22' })
  const shown = win('2026-12-20', '2026-12-22')

  it('refuses a start after the due date with the server\'s own sentence', () => {
    const r = refused(planIntent(t, shown, { kind: 'set', start: d('2026-12-25') }))
    assert.equal(r.code, 'after-due')
    assert.equal(r.message, 'The start date cannot be after the due date.')
    assert.equal(refused(planIntent(t, shown, { kind: 'set', due: d('2026-12-18') })).code, 'after-due')
    assert.equal(refused(planIntent(t, shown, { kind: 'set', start: d('2026-12-25'), due: d('2026-12-24') })).code, 'after-due')
  })

  it('accepts a start on the due date, and sets what was typed', () => {
    const plan = ok(planIntent(t, shown, { kind: 'set', start: d('2026-12-22'), due: d('2026-12-22') }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-22' })
    assert.deepEqual(plan.target, win('2026-12-22', '2026-12-22'))
    const both = ok(planIntent(t, shown, { kind: 'set', start: d('2026-12-10'), due: d('2026-12-30') }))
    assert.deepEqual(both.write, { planned_start_date: '2026-12-10', due_date: '2026-12-30' })
  })

  it('leaves alone a date that was not typed, and gives the start along with a changed due date', () => {
    const plan = ok(planIntent(t, shown, { kind: 'set', due: d('2026-12-29') }))
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-20', due_date: '2026-12-29' })
  })

  it('says unchanged for what is already there', () => {
    assert.equal(refused(planIntent(t, shown, { kind: 'set', start: d('2026-12-20'), due: d('2026-12-22') })).code, 'unchanged')
    assert.equal(refused(planIntent(t, shown, { kind: 'set' })).code, 'unchanged')
  })

  it('can give a due-only task a start, or an undated task its dates', () => {
    const dueOnly = taskWith({ due: '2026-12-18' })
    assert.deepEqual(ok(planIntent(dueOnly, win(null, '2026-12-18'), { kind: 'set', start: d('2026-12-16') })).write, { planned_start_date: '2026-12-16' })
    const none = taskWith({})
    assert.deepEqual(ok(planIntent(none, win(null, null), { kind: 'set', start: d('2026-12-16'), due: d('2026-12-18') })).write, { planned_start_date: '2026-12-16', due_date: '2026-12-18' })
  })

  it('can mend a task whose stored start is after its due date, which a drag cannot', () => {
    const odd = taskWith({ start: '2026-12-20', due: '2026-12-10' })
    const shownOdd = win('2026-12-20', '2026-12-10')
    assert.equal(refused(planIntent(odd, shownOdd, { kind: 'move', deltaDays: 1 })).code, 'inverted')
    assert.equal(refused(planIntent(odd, shownOdd, { kind: 'resize-end', deltaDays: 1 })).code, 'inverted')
    assert.equal(refused(planIntent(odd, shownOdd, { kind: 'resize-start', deltaDays: 1 })).code, 'inverted')
    const mended = ok(planIntent(odd, shownOdd, { kind: 'set', start: d('2026-12-10'), due: d('2026-12-20') }))
    assert.deepEqual(mended.write, { planned_start_date: '2026-12-10', due_date: '2026-12-20' })
  })
})

describe('what may not be moved: DT-08, DT-11, DT-13', () => {
  const move: DragIntent = { kind: 'move', deltaDays: 1 }

  it('DT-13: a completed task is refused with the sentence that says how to move it', () => {
    const t = taskWith({ due: '2026-12-18', status: 'COMPLETED' })
    const r = refused(planIntent(t, win(null, '2026-12-18'), move))
    assert.equal(r.code, 'completed')
    assert.equal(r.message, 'This task is completed. Reopen it first to change its dates.')
  })

  it('a task that is both finished and locked says it is finished first: that is what a person can do something about', () => {
    const t = taskWith({ due: '2026-12-18', status: 'COMPLETED', lock: { reason: 'The date is set by a calendar event.' } })
    const r = refused(planIntent(t, win(null, '2026-12-18'), move))
    assert.equal(r.code, 'completed')
    assert.equal(r.message, 'This task is completed. Reopen it first to change its dates.')
  })

  it('DT-11: a task whose date something else owns is refused with the reason the server gave', () => {
    const t = taskWith({ due: '2026-12-18', lock: { reason: 'The date is set by a calendar event.' } })
    const r = refused(planIntent(t, win(null, '2026-12-18'), move))
    assert.equal(r.code, 'locked')
    assert.equal(r.message, 'The date is set by a calendar event.')
  })

  it('DT-08: a person who may not move it is refused, whatever the gesture', () => {
    const t = taskWith({ due: '2026-12-18', can: { move: false, edit: true, link: true } })
    const intents: DragIntent[] = [move, { kind: 'resize-end', deltaDays: 1 }, { kind: 'resize-start', deltaDays: -1 }, { kind: 'add-start', deltaDays: -1 }, { kind: 'set', due: d('2026-12-20') }]
    for (const intent of intents) {
      const r = refused(planIntent(t, win(null, '2026-12-18'), intent))
      assert.equal(r.code, 'no-permission', intent.kind)
      assert.equal(r.message, 'You cannot change the dates of this task.')
    }
    assert.equal(refused(planIntent(taskWith({ can: { move: false, edit: true, link: true } }), win(null, null), { kind: 'drop', day: d('2026-12-22') })).code, 'no-permission')
  })

  it('a task with no due date cannot be moved, only dropped on a day', () => {
    const t = taskWith({})
    for (const intent of [move, { kind: 'resize-end', deltaDays: 1 }, { kind: 'resize-start', deltaDays: -1 }, { kind: 'add-start', deltaDays: -1 }] as DragIntent[]) {
      assert.equal(refused(planIntent(t, win(null, null), intent)).code, 'no-dates', intent.kind)
    }
    assert.equal(refused(planIntent(taskWith({ start: '2026-12-16' }), win('2026-12-16', null), move)).code, 'no-dates')
  })
})

describe('dates that cannot be written', () => {
  it('refuses a move that leaves the years the calendar covers, and a drop on no day', () => {
    const t = taskWith({ due: '2026-12-18' })
    assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'move', deltaDays: 4_000_000 })).code, 'out-of-range')
    assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'move', deltaDays: -4_000_000 })).code, 'out-of-range')
    assert.equal(refused(planIntent(taskWith({}), win(null, null), { kind: 'drop', day: Number.NaN })).code, 'out-of-range')
    assert.equal(refused(planIntent(taskWith({}), win(null, null), { kind: 'drop', day: 1.5 })).code, 'out-of-range')
  })

  it('reads a broken pointer delta as no change', () => {
    const t = taskWith({ due: '2026-12-18' })
    for (const deltaDays of [Number.NaN, 1.5, Number.POSITIVE_INFINITY]) assert.equal(refused(planIntent(t, win(null, '2026-12-18'), { kind: 'move', deltaDays })).code, 'unchanged', String(deltaDays))
  })

  it('refuses dates it was shown that are not days', () => {
    const t = taskWith({ due: '2026-12-18' })
    assert.equal(refused(planIntent(t, { start: 'soon', due: '2026-12-18' }, { kind: 'move', deltaDays: 1 })).code, 'bad-dates')
    assert.equal(refused(planIntent(t, { start: null, due: '2026-12-18T00:00:00Z' }, { kind: 'move', deltaDays: 1 })).code, 'bad-dates')
  })
})

describe('across the edges of the calendar', () => {
  it('moves over a year end, a leap day and a month end', () => {
    const t = taskWith({ start: '2026-12-30', due: '2026-12-31' })
    assert.deepEqual(ok(planIntent(t, win('2026-12-30', '2026-12-31'), { kind: 'move', deltaDays: 5 })).target, win('2027-01-04', '2027-01-05'))
    const leap = taskWith({ due: '2028-02-28' })
    assert.deepEqual(ok(planIntent(leap, win(null, '2028-02-28'), { kind: 'move', deltaDays: 1 })).target, win(null, '2028-02-29'))
    const plain = taskWith({ due: '2027-02-28' })
    assert.deepEqual(ok(planIntent(plain, win(null, '2027-02-28'), { kind: 'move', deltaDays: 1 })).target, win(null, '2027-03-01'))
    assert.deepEqual(ok(planIntent(plain, win(null, '2027-02-28'), { kind: 'move', deltaDays: -59 })).target, win(null, '2026-12-31'))
  })

  it('is the same in every time zone: nothing here reads the clock or a Date', () => {
    // dates.test.ts runs the day arithmetic in three zones; this one asserts the plan has no zone in it by moving across the days where the zones change their clocks.
    const t = taskWith({ due: '2026-03-07' })
    assert.deepEqual(ok(planIntent(t, win(null, '2026-03-07'), { kind: 'move', deltaDays: 2 })).target, win(null, '2026-03-09'), 'over the start of daylight saving in the United States')
    const u = taskWith({ due: '2026-10-31' })
    assert.deepEqual(ok(planIntent(u, win(null, '2026-10-31'), { kind: 'move', deltaDays: 2 })).target, win(null, '2026-11-02'), 'over its end')
  })
})

describe('properties of every plan', () => {
  it('on random tasks and gestures: a plan keeps start <= due unless it is a typed set that said otherwise, writes only days, and writes exactly what it shows', () => {
    let seed = 4242
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const base = d('2026-12-01')
    for (let round = 0; round < 1500; round++) {
      const kind = (['move', 'resize-start', 'resize-end', 'add-start', 'drop'] as const)[Math.floor(random() * 5)]
      const hasStart = random() < 0.5
      const hasDue = kind === 'drop' ? false : random() < 0.9
      const start = base + Math.floor(random() * 40)
      const due = hasStart ? start + Math.floor(random() * 10) : base + Math.floor(random() * 40)
      const shown = win(hasStart ? formatDay(start) : null, hasDue ? formatDay(due) : null)
      const t = taskWith({ start: shown.start, due: shown.due })
      const delta = Math.floor(random() * 41) - 20
      const intent: DragIntent = kind === 'drop' ? { kind, day: base + Math.floor(random() * 60) } : { kind, deltaDays: delta }
      const result = planIntent(t, shown, intent)
      if (!result.ok) continue
      const { target, write } = result
      if (target.start !== null && target.due !== null) assert.ok(d(target.start) <= d(target.due), `round ${round}: ${kind} ${JSON.stringify(shown)} -> ${JSON.stringify(target)}`)
      for (const [key, value] of Object.entries(write)) {
        assert.match(value, /^\d{4}-\d{2}-\d{2}$/)
        assert.equal(value, key === 'due_date' ? target.due : target.start, `round ${round}: ${key} is what the bar will show`)
      }
      assert.ok(Object.keys(write).length > 0, `round ${round}: a plan changes something`)
      assert.notDeepEqual(target, shown, `round ${round}: a plan is a change`)
      if (write.due_date !== undefined && target.start !== null) assert.equal(write.planned_start_date, target.start, `round ${round}: the start rides along with a due date`)
    }
  })

  it('moving by n and then by -n puts a task back where it was, for every shape of task', () => {
    for (const shown of [win(null, '2026-12-18'), win('2026-12-16', '2026-12-18'), win('2026-12-18', '2026-12-18')]) {
      const t = taskWith({ start: shown.start, due: shown.due })
      for (const n of [1, 3, 31, 400]) {
        const there = ok(planIntent(t, shown, { kind: 'move', deltaDays: n }))
        const back = ok(planIntent(t, there.target, { kind: 'move', deltaDays: -n }))
        assert.deepEqual(back.target, shown)
      }
    }
  })
})

describe('DT-26: a milestone moved by days (the plan only; the route is not decided)', () => {
  const milestoneRow = (o: Parameters<typeof milestone>[3] = {}, due: string | null = '2027-01-15'): GanttMilestoneRow => {
    const row = normalizeFeed(feed([milestone(21, 'Go live', due, o)]), { now: NOW }).rows[0]
    assert.equal(row.kind, 'milestone')
    return row as GanttMilestoneRow
  }

  it('says where it lands, across a month and a year end, and what it was', () => {
    assert.deepEqual(planMilestoneMove(milestoneRow(), 3), { ok: true, milestoneId: '21', from: '2027-01-15', target: '2027-01-18' })
    assert.deepEqual(planMilestoneMove(milestoneRow(), -15), { ok: true, milestoneId: '21', from: '2027-01-15', target: '2026-12-31' })
    assert.deepEqual(planMilestoneMove(milestoneRow({}, '2026-12-30'), 5), { ok: true, milestoneId: '21', from: '2026-12-30', target: '2027-01-04' })
  })

  it('refuses a milestone that is completed, locked or that the viewer may not move, with the sentence a person reads', () => {
    const done = planMilestoneMove(milestoneRow({ status: 'COMPLETED' }), 1)
    assert.deepEqual(done, { ok: false, code: 'completed', message: 'This milestone is completed. Reopen it first to change its date.' })
    const fixed = planMilestoneMove(milestoneRow({ move: false }), 1)
    assert.deepEqual(fixed, { ok: false, code: 'no-permission', message: 'You cannot change the date of this milestone.' })
    const locked = { ...milestoneRow(), lock: { reason: 'The date comes from the contract.' } }
    assert.deepEqual(planMilestoneMove(locked, 1), { ok: false, code: 'locked', message: 'The date comes from the contract.' })
  })

  it('refuses no date, no change and a date out of the calendar', () => {
    assert.equal((planMilestoneMove(milestoneRow({}, null), 1) as { code: string }).code, 'no-dates')
    for (const days of [0, Number.NaN, 1.5]) assert.equal((planMilestoneMove(milestoneRow(), days) as { code: string }).code, 'unchanged', String(days))
    assert.equal((planMilestoneMove(milestoneRow(), 4_000_000) as { code: string }).code, 'out-of-range')
  })
})
