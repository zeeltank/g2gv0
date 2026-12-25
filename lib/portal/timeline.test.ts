/* What each step of the customer's Gantt is drawn as, when it is late, and the days the chart spans. Made-up dates and names. */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { formatDay, parseDay } from '../gantt/dates'
import { MAX_PLAN_DAYS, buildPlan, datesText, rowSentence, type PlanSource, type PlanStepSource } from './timeline'

const TODAY = parseDay('2027-01-10')!

const step = (over: Partial<PlanStepSource>): PlanStepSource => ({ id: 1, title: 'Setup', note: null, state: 'upcoming', startDate: null, dueDate: null, doneOn: null, needsYou: 0, ...over })

const source = (over: Partial<PlanSource> = {}): PlanSource => ({
  status: 'in_progress', startDate: '2027-01-01', promisedDate: '2027-01-20', targetDate: '2027-01-20', wentLiveOn: null,
  steps: [step({ startDate: '2027-01-01', dueDate: '2027-01-05', state: 'done', doneOn: '2027-01-05' }), step({ id: 2, title: 'Data', startDate: '2027-01-06', dueDate: '2027-01-12', state: 'in_progress', needsYou: 1 })],
  ...over,
})

const spanOf = (plan: ReturnType<typeof buildPlan>) => [formatDay(plan!.first), formatDay(plan!.last)]

describe('what a step is drawn as', () => {
  it('is a bar with a start and a due date, a single mark with one, and only listed with none', () => {
    const plan = buildPlan(source({ steps: [
      step({ startDate: '2027-01-01', dueDate: '2027-01-05' }),
      step({ id: 2, dueDate: '2027-01-12' }),
      step({ id: 3 }),
      step({ id: 4, startDate: '2027-02-01', dueDate: '2027-01-12' }),
      step({ id: 5, state: 'done', doneOn: '2027-01-08' }),
    ] }), TODAY)!
    assert.deepEqual(plan.rows.map((row) => row.mark), ['bar', 'date', 'none', 'date', 'date'])
    assert.equal(plan.rows[3].start, null, 'a start after the due date is not a window')
    assert.equal(formatDay(plan.rows[4].end!), '2027-01-08', 'a done step with no due date is marked on the day it was done')
  })

  it('reads an older answer with no start date, and a date with a time', () => {
    const plan = buildPlan(source({ steps: [{ id: 1, title: 'Setup', note: null, state: 'upcoming', dueDate: '2027-01-12 00:00:00', doneOn: null, needsYou: 0 }] }), TODAY)!
    assert.deepEqual([plan.rows[0].mark, formatDay(plan.rows[0].end!)], ['date', '2027-01-12'])
  })

  it('has no chart at all when no step has a date', () => {
    assert.equal(buildPlan(source({ steps: [step({}), step({ id: 2 })] }), TODAY), null)
    assert.equal(buildPlan(source({ steps: [] }), TODAY), null)
  })

  it('does not draw a chart for a year typed by mistake', () => {
    assert.equal(buildPlan(source({ targetDate: '2207-01-01' }), TODAY), null)
    assert.ok(MAX_PLAN_DAYS > 365)
  })
})

describe('late', () => {
  const lateOf = (over: Partial<PlanSource>, one: Partial<PlanStepSource>) => buildPlan(source({ ...over, steps: [step({ dueDate: '2027-01-07', ...one })] }), TODAY)!.rows[0].lateDays

  it('is a step past its due date that is not done, while the product is being set up', () => {
    assert.equal(lateOf({}, {}), 3)
    assert.equal(lateOf({}, { dueDate: '2027-01-10' }), 0, 'due today is not late')
    assert.equal(lateOf({}, { state: 'done', doneOn: '2027-01-09' }), 0)
    assert.equal(lateOf({ status: 'live', wentLiveOn: '2027-01-09' }, {}), 0)
    assert.equal(lateOf({ status: 'cancelled' }, {}), 0)
  })
})

describe('go live', () => {
  const marks = (over: Partial<PlanSource>) => buildPlan(source(over), TODAY)!.milestones.map((mark) => [mark.kind, mark.label, formatDay(mark.day)])

  it('is one mark until the date moves, and then the promised date stays beside the new one', () => {
    assert.deepEqual(marks({}), [['go-live', 'Go live', '2027-01-20']])
    assert.deepEqual(marks({ targetDate: '2027-02-03' }), [['go-live', 'Go live', '2027-02-03'], ['promised', 'Promised', '2027-01-20']])
  })

  it('is the day it went live once it is live, and nothing once it is cancelled', () => {
    assert.deepEqual(marks({ status: 'live', wentLiveOn: '2027-01-18' }), [['go-live', 'Went live', '2027-01-18']])
    assert.deepEqual(marks({ status: 'cancelled' }), [])
  })
})

describe('the days drawn', () => {
  it('has a little room around the plan and reaches today only when the plan is near it', () => {
    assert.deepEqual(spanOf(buildPlan(source(), TODAY)), ['2026-12-30', '2027-01-24'])
    // Far in the future: today is not dragged in.
    assert.deepEqual(spanOf(buildPlan(source(), parseDay('2026-06-01')!)), ['2026-12-30', '2027-01-24'])
    // Run over, and still open: today belongs on the chart.
    assert.deepEqual(spanOf(buildPlan(source(), parseDay('2027-02-10')!)), ['2026-12-30', '2027-02-14'])
    assert.deepEqual(spanOf(buildPlan(source({ status: 'live', wentLiveOn: '2027-01-20' }), parseDay('2027-03-01')!)), ['2026-12-30', '2027-01-24'])
  })
})

describe('the words of a step', () => {
  it('says when, how late and whether it waits for the customer', () => {
    const [done, data] = buildPlan(source({ steps: [
      step({ startDate: '2027-01-01', dueDate: '2027-01-05', state: 'done', doneOn: '2027-01-05' }),
      step({ id: 2, title: 'Data', dueDate: '2027-01-07', needsYou: 1 }),
    ] }), TODAY)!.rows
    assert.equal(datesText(done).replace(/\u00a0/g, ' '), 'Planned 1 Jan 2027 to 5 Jan 2027')
    assert.equal(rowSentence(data).replace(/\u00a0/g, ' '), 'Data, Coming up, Due 7 Jan 2027, 3 days late, Needs you')
  })
})
