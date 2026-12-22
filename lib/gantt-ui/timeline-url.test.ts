import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { NO_GANTT_FILTERS, type GanttFilters } from '../../components/domain/gantt/filters'
import { DEFAULT_SCALE, TASK_STATUS_WORDS, isUnfiltered, readTimeline, writeTimeline } from '../../components/domain/gantt/timeline-url'

/**
 * The address of a timeline: what `timeline-url.ts` reads and writes. Pure; the Next router is not involved. The old codec of the Support Projects timeline is tested in
 * lib/support-projects-ui/timeline-url.test.ts and keeps its own rules; this one has the same and the new filters.
 */

const read = (query: string) => readTimeline(new URLSearchParams(query))
const write = (filters: Partial<GanttFilters>, scale: 'day' | 'week' | 'month' = 'week', base = '') => writeTimeline(new URLSearchParams(base), { scale, filters: { ...NO_GANTT_FILTERS, ...filters } }).toString()

describe('reading the address', () => {
  it('reads nothing as the plain timeline: the default scale and no filter', () => {
    const state = read('')
    assert.equal(state.scale, DEFAULT_SCALE)
    assert.equal(DEFAULT_SCALE, 'week')
    assert.deepEqual(state.filters, { assigneeIds: [], statuses: [], departmentId: null, projectIds: [], workstreamIds: [], types: [], from: null, to: null })
    assert.equal(isUnfiltered(state.filters), true)
  })

  it('reads every filter of the merged Gantt', () => {
    const state = read('scale=month&projects=3,9&workstreams=14&people=12,31&types=ticket,event&status=pending,in-progress&from=2026-12-01&to=2027-02-28&department=7')
    assert.equal(state.scale, 'month')
    assert.deepEqual(state.filters, {
      assigneeIds: ['12', '31'], statuses: ['PENDING', 'IN-PROGRESS'], departmentId: '7',
      projectIds: ['3', '9'], workstreamIds: ['14'], types: ['ticket', 'event'], from: '2026-12-01', to: '2027-02-28',
    })
    assert.equal(isUnfiltered(state.filters), false)
  })

  it('reads in progress however it is spelt in a link, and every status as the server writes it', () => {
    for (const spelling of ['in-progress', 'in_progress', 'IN PROGRESS', 'In-Progress']) assert.deepEqual(read(`status=${encodeURIComponent(spelling)}`).filters.statuses, ['IN-PROGRESS'], spelling)
    assert.deepEqual(read('status=in-progress,in_progress,in%20progress').filters.statuses, ['IN-PROGRESS'], 'one choice however often it is named')
    assert.deepEqual(TASK_STATUS_WORDS.map((word) => word.server), ['PENDING', 'IN-PROGRESS', 'ON HOLD', 'COMPLETED'])
    assert.deepEqual(read('status=on-hold,completed,pending').filters.statuses, ['ON HOLD', 'COMPLETED', 'PENDING'])
  })

  it('drops what is not allowed instead of passing it on: ids that are not digits, words that are not statuses or lenses, days that are not days', () => {
    const state = read('scale=year&projects=3,abc,9;drop,-1&people=1,,2,1&workstreams=x&status=started,pending&types=everything,ticket&department=7a&from=2026-02-30&to=tomorrow')
    assert.equal(state.scale, DEFAULT_SCALE)
    assert.deepEqual(state.filters, { assigneeIds: ['1', '2'], statuses: ['PENDING'], departmentId: null, projectIds: ['3'], workstreamIds: [], types: ['ticket'], from: null, to: null })
  })

  it('reads a range that ends before it starts as no range, because the server would refuse it and the link would show an error', () => {
    const state = read('from=2026-12-31&to=2026-12-01')
    assert.deepEqual([state.filters.from, state.filters.to], [null, null])
    assert.deepEqual([read('from=2026-12-31').filters.from, read('to=2026-12-01').filters.to], ['2026-12-31', '2026-12-01'], 'one end alone is a range')
  })

  it('caps a list at what the server takes: 50 projects, 100 people', () => {
    const ids = (count: number) => Array.from({ length: count }, (_, index) => index + 1).join(',')
    assert.equal(read(`projects=${ids(80)}`).filters.projectIds?.length, 50)
    assert.equal(read(`people=${ids(150)}`).filters.assigneeIds.length, 100)
  })
})

describe('writing the address', () => {
  it('writes nothing for the plain timeline, so the plain page has a plain address', () => {
    assert.equal(write({}), '')
  })

  it('writes the filters that are set and the scale when it is not the default', () => {
    assert.equal(
      write({ projectIds: ['3', '9'], workstreamIds: ['14'], assigneeIds: ['12'], types: ['ticket', 'milestone'], statuses: ['IN-PROGRESS', 'ON HOLD'], departmentId: '7', from: '2026-12-01', to: '2026-12-31' }, 'month'),
      'scale=month&people=12&status=in-progress%2Con-hold&department=7&projects=3%2C9&workstreams=14&types=ticket%2Cmilestone&from=2026-12-01&to=2026-12-31',
    )
  })

  it('keeps the page\'s own parameters and replaces only its own', () => {
    const out = new URLSearchParams(write({ assigneeIds: ['5'], from: '2026-12-01' }, 'day', 'tab=timeline&view=timeline&project=31&scale=month&people=1,2&from=2026-01-01&to=2026-01-31'))
    assert.equal(out.get('tab'), 'timeline')
    assert.equal(out.get('view'), 'timeline')
    assert.equal(out.get('project'), '31')
    assert.equal(out.get('scale'), 'day')
    assert.equal(out.get('people'), '5')
    assert.equal(out.get('from'), '2026-12-01')
    assert.equal(out.get('to'), null, 'the old end is gone with the old range')
  })

  it('writes in progress as one word whichever spelling the filter holds, and leaves out what it cannot say', () => {
    assert.equal(new URLSearchParams(write({ statuses: ['IN PROGRESS', 'IN_PROGRESS'] })).get('status'), 'in-progress')
    assert.equal(new URLSearchParams(write({ statuses: ['PENDING', 'SOMETHING ELSE'] })).get('status'), 'pending')
    assert.equal(new URLSearchParams(write({ projectIds: ['3', 'x'], from: 'soon' })).get('projects'), '3')
    assert.equal(new URLSearchParams(write({ from: 'soon' })).has('from'), false)
  })

  it('never writes a range that ends before it starts', () => {
    assert.equal(write({ from: '2026-12-31', to: '2026-12-01' }), '')
  })

  it('round-trips: what is written is read back as the same filters', () => {
    const filters: GanttFilters = {
      assigneeIds: ['12', '31'], statuses: ['PENDING', 'IN-PROGRESS'], departmentId: '7', projectIds: ['3'], workstreamIds: ['14', '15'], types: ['project', 'personal'], from: '2026-12-01', to: '2027-02-28',
    }
    const back = readTimeline(writeTimeline(new URLSearchParams(), { scale: 'month', filters }))
    assert.equal(back.scale, 'month')
    assert.deepEqual(back.filters, filters)
  })
})
