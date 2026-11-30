import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { EM_DASH, NOT_REPORTED, formatMetric, headlineCards, moduleHeading, orderEntities, overviewSections } from './overview-format'
import { LEFT_OUT_NOTE, NOT_TRACKED, RATE_NOTE, overviewPayload } from './overview-fixture'

/** How the group overview words each figure: a dash is not a zero, a rate's missing total keeps its note, a ratio shows its parts, and nothing is computed. */

const payload = overviewPayload()
const parent = payload.entities.find((e) => e.is_parent)!
const branchB = payload.entities.find((e) => e.id === 22)!

describe('formatMetric', () => {
  it('a count is its number, with no unit and no detail', () => {
    assert.deepEqual(formatMetric(parent.metrics.total_employees), { text: '12', detail: null, reason: null, note: null, measured: true })
  })

  it('a real zero reads 0 - it is a measurement, not a dash', () => {
    const zero = formatMetric(branchB.metrics.total_employees)
    assert.equal(zero.text, '0')
    assert.equal(zero.measured, true)
  })

  it('null is an em dash carrying the server\'s reason, and nothing else', () => {
    const none = formatMetric(parent.metrics.overdue_tasks)
    assert.equal(none.text, EM_DASH)
    assert.equal(none.reason, NOT_TRACKED)
    assert.equal(none.detail, null)
    assert.equal(none.measured, false)
  })

  it('null with no reason still says it could not be measured', () => {
    assert.equal(formatMetric({ kind: 'count', unit: null, value: null, numerator: null, denominator: null }).reason, 'Could not be measured')
  })

  it('a ratio is its value with its unit, and its parts as 5 / 7', () => {
    const ratio = formatMetric(parent.metrics.attendance_today)
    assert.equal(ratio.text, '71.4%')
    assert.equal(ratio.detail, '5 / 7')
  })

  it('the parts are left out when either is missing, and when there is no value at all', () => {
    assert.equal(formatMetric({ kind: 'ratio', unit: '%', value: 50, numerator: 1, denominator: null }).detail, null)
    assert.equal(formatMetric(branchB.metrics.attendance_today).detail, null)
  })

  it('a rate keeps its percent sign even if the server sent no unit', () => {
    assert.equal(formatMetric({ kind: 'percent', unit: null, value: 83.3, numerator: null, denominator: null }).text, '83.3%')
  })

  it('a group total that is null for a rate is a dash with the note, which is its reason too', () => {
    const rate = formatMetric(payload.totals.compliance_rate)
    assert.equal(rate.text, EM_DASH)
    assert.equal(rate.note, RATE_NOTE)
    assert.equal(rate.reason, RATE_NOTE)
    assert.equal(rate.measured, false)
  })

  it('a total that has a value keeps its note as a caption, and its parts', () => {
    const attendance = formatMetric(payload.totals.attendance_today)
    assert.equal(attendance.text, '66.7%')
    assert.equal(attendance.detail, '20 / 30')
    assert.equal(attendance.note, LEFT_OUT_NOTE)
  })

  it('a metric the institute was not sent at all is a dash, with a reason that says so', () => {
    const absent = formatMetric(undefined)
    assert.equal(absent.text, EM_DASH)
    assert.equal(absent.reason, NOT_REPORTED)
  })

  it('a number that arrives as text is read, and thousands are grouped', () => {
    assert.equal(formatMetric({ kind: 'ratio', unit: '%', value: '71.40' as never, numerator: null, denominator: null }).text, '71.4%')
    assert.equal(formatMetric({ kind: 'count', unit: null, value: 1234, numerator: null, denominator: null }).text, '1,234')
    assert.equal(formatMetric({ kind: 'count', unit: null, value: 'n/a' as never, numerator: null, denominator: null }).text, EM_DASH)
  })
})

describe('overviewSections', () => {
  const sections = overviewSections(payload)

  it('known modules come first in the page\'s own order, and an unknown one follows under its raw key', () => {
    assert.deepEqual(sections.map((s) => [s.module, s.heading]), [
      ['workforce', 'People'],
      ['tasks', 'Tasks'],
      ['learning', 'Learning'],
      ['newthing', 'newthing'],
    ])
  })

  it('the columns are whatever the server sent in that module, labelled by the server', () => {
    assert.deepEqual(sections[0].columns, [
      { key: 'total_employees', label: 'Total employees' },
      { key: 'compliance_rate', label: 'Compliance rate' },
      { key: 'attendance_today', label: 'Attendance today' },
    ])
    assert.deepEqual(sections[3].columns, [{ key: 'pilot_score', label: 'Pilot score' }])
  })

  it('a module with nothing in it has no section', () => {
    assert.deepEqual(overviewSections({ entities: [], totals: {} }), [])
  })

  it('every module key the page names has its heading', () => {
    assert.deepEqual(
      ['workforce', 'tasks', 'learning', 'organization', 'competency', 'talent', 'lms', 'hrit'].map(moduleHeading),
      ['People', 'Tasks', 'Learning', 'Organisation', 'Capability', 'Talent', 'Courses', 'Leave'],
    )
  })
})

describe('orderEntities and headlineCards', () => {
  it('the headquarters comes first whatever order the server sent, and the branches keep theirs', () => {
    assert.deepEqual(orderEntities(payload.entities).map((e) => e.id), [10, 21, 22])
  })

  it('the cards are the headline totals the server sent, in the page\'s order, and a missing one is skipped', () => {
    assert.deepEqual(headlineCards(payload.totals).map((c) => c.key), ['total_employees', 'attendance_today', 'overdue_tasks', 'course_completion'])
    assert.deepEqual(headlineCards(undefined), [])
  })
})
