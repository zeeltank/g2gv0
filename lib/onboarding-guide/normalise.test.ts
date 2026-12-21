import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normaliseJourney, normaliseOverview, normalisePeople } from './normalise'

/** The contract's own examples (CONTRACT.md section 6), word for word. */
const CONTRACT_OVERVIEW = {
  viewer: { role: 'hr_manager', roleLabel: 'HR manager', canManage: true, notice: null },
  journeys: [
    {
      module: 'hrms', title: 'HRMS', blurb: 'Leave, attendance, payroll', isNew: true,
      setup: { done: 3, total: 8, skipped: 0 },
      mine: { done: 1, total: 3, skipped: 0 },
      next: { key: 'hrms.holidays', title: 'Add your holidays', scope: 'org' },
    },
  ],
}

const CONTRACT_JOURNEY = {
  module: 'hrms', title: 'HRMS', blurb: 'Leave, attendance, payroll',
  steps: [{
    key: 'hrms.leave_types', kind: 'setup', scope: 'org',
    title: 'Add your leave types', why: 'Employees cannot apply for leave until a type exists.',
    doneWhen: 'At least one leave type exists',
    status: 'done', detail: '4 leave types', progress: { have: 4, need: 1 },
    action: { label: 'Open leave types', link: '/module/hrit-solutions/leave-management/leave-configuration' },
    waitingOn: null, canSkip: false, canAcknowledge: false, state: null,
  }],
}

describe('reading the overview', () => {
  it('keeps every field of the contract\'s example', () => {
    assert.deepEqual(normaliseOverview(CONTRACT_OVERVIEW), CONTRACT_OVERVIEW)
  })

  it('reads a person with no role as a notice and no journeys', () => {
    const read = normaliseOverview({ viewer: { role: '', roleLabel: '', canManage: false, notice: 'no_role' }, journeys: [] })

    assert.equal(read.viewer.notice, 'no_role')
    assert.deepEqual(read.journeys, [])
  })

  it('turns anything missing into the quiet value, and invents nothing', () => {
    const read = normaliseOverview({ journeys: [{ module: 'crm', title: 'Sales' }, { title: 'No module' }, 'junk', null] })

    assert.deepEqual(read.viewer, { role: '', roleLabel: '', canManage: false, notice: null })
    assert.equal(read.journeys.length, 1, 'a journey with no module is dropped')
    assert.deepEqual(read.journeys[0], {
      module: 'crm', title: 'Sales', blurb: '', isNew: false,
      setup: { done: 0, total: 0, skipped: 0 }, mine: { done: 0, total: 0, skipped: 0 }, next: null,
    })
    assert.deepEqual(normaliseOverview(null).journeys, [])
    assert.deepEqual(normaliseOverview({ journeys: 'nope' }).journeys, [])
  })

  it('does not trust a notice or a flag it does not know', () => {
    assert.equal(normaliseOverview({ viewer: { canManage: 'yes', notice: 'something_else' } }).viewer.canManage, false)
    assert.equal(normaliseOverview({ viewer: { canManage: 'yes', notice: 'something_else' } }).viewer.notice, null)
  })
})

describe('reading a journey', () => {
  it('keeps every field of the contract\'s example', () => {
    assert.deepEqual(normaliseJourney(CONTRACT_JOURNEY), CONTRACT_JOURNEY)
  })

  it('reads the manual state and what a waiting step waits on', () => {
    const read = normaliseJourney({
      module: 'hrms', title: 'HRMS', blurb: '',
      steps: [
        { ...CONTRACT_JOURNEY.steps[0], key: 'hrms.a', status: 'skipped', canSkip: true, state: { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' } },
        { ...CONTRACT_JOURNEY.steps[0], key: 'hrms.b', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'Add departments' } },
      ],
    })

    assert.deepEqual(read.steps[0].state, { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' })
    assert.equal(read.steps[0].canSkip, true)
    assert.deepEqual(read.steps[1].waitingOn, { key: 'hrms.a', title: 'Add departments' })
  })

  it('lets the contract\'s nullable fields be absent', () => {
    const { detail: _d, progress: _p, waitingOn: _w, state: _s, ...bare } = CONTRACT_JOURNEY.steps[0]
    const read = normaliseJourney({ module: 'hrms', title: 'HRMS', steps: [bare] })

    assert.equal(read.steps[0].detail, null)
    assert.equal(read.steps[0].progress, null)
    assert.equal(read.steps[0].waitingOn, null)
    assert.equal(read.steps[0].state, null)
    assert.equal(read.blurb, '')
  })

  it('drops a step it cannot name, and falls back to "to do" for a status it does not know rather than calling it done', () => {
    const read = normaliseJourney({
      module: 'hrms', title: 'HRMS',
      steps: [{ title: 'No key' }, { key: 'hrms.x' }, { ...CONTRACT_JOURNEY.steps[0], key: 'hrms.y', status: 'complete' }],
    })

    assert.deepEqual(read.steps.map((step) => step.key), ['hrms.y'])
    assert.equal(read.steps[0].status, 'todo')
  })

  it('ignores a manual state it does not know', () => {
    const read = normaliseJourney({ module: 'hrms', title: 'HRMS', steps: [{ ...CONTRACT_JOURNEY.steps[0], state: { status: 'done', by: 'x' } }] })

    assert.equal(read.steps[0].state, null)
  })
})

describe('reading the people page', () => {
  it('keeps the contract\'s example', () => {
    const example = { people: [{ id: 12, name: 'Asha Patel', roleLabel: 'Employee', done: 1, total: 3, next: 'Apply for your first leave' }], page: 1, pages: 3, total: 52 }

    assert.deepEqual(normalisePeople(example), example)
  })

  it('never reports fewer pages than the page it is on, and drops a row with no name', () => {
    const read = normalisePeople({ people: [{ id: 1 }, { id: 2, name: 'Ravi Shah', done: 2, total: 2, next: null }], page: 4, pages: 1, total: 160 })

    assert.equal(read.pages, 4)
    assert.deepEqual(read.people.map((p) => p.name), ['Ravi Shah'])
    assert.equal(read.people[0].next, null)
    assert.deepEqual(normalisePeople(undefined), { people: [], page: 1, pages: 1, total: 0 })
  })
})
