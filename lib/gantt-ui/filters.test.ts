import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { filterChips, type FilterNames } from '../../components/domain/gantt/filter-chips'
import {
  LENS_OPTIONS,
  NO_GANTT_FILTERS,
  activeFilterCount,
  foldedStatuses,
  mergeFilters,
  presetOf,
  presetRange,
  statusIsOn,
  toggled,
  toggledStatus,
  withRange,
  type GanttFilters,
} from '../../components/domain/gantt/filters'
import { PORTFOLIO_FEATURES, PROJECT_FEATURES, timelineParams } from '../../components/domain/gantt/timeline-body'
import { parseDay } from '../gantt/dates'
import { ganttFeedQuery } from '../gantt/feed-query'

/**
 * The filter model of the merged Gantt: how many are on, the in-progress choice that is one however it is spelt, the date range that cannot end before it starts, the two presets, the chips, and
 * what the filters ask of the server. Pure: no screen is drawn here (gantt-merged.test.tsx draws it).
 */

const day = (text: string): number => parseDay(text) as number
const context = { token: 't', subInstituteId: '6', syear: '2026', userId: '1', organizationId: '', orgType: '', profileId: '1' }
const names: FilterNames = {
  projects: new Map([['3', 'Alpha rollout'], ['9', 'Beta']]),
  workstreams: new Map([['14', 'Build']]),
  people: new Map([['12', 'Meera Joshi'], ['31', 'Ravi Shah'], ['40', 'Dev Patel']]),
  departments: new Map([['7', 'Team Alpha']]),
}
const with_ = (change: Partial<GanttFilters>): GanttFilters => ({ ...NO_GANTT_FILTERS, ...change })

describe('how many filters are on', () => {
  it('is nought for none, and one for each filter that is set however many values it holds', () => {
    assert.equal(activeFilterCount(NO_GANTT_FILTERS), 0)
    assert.equal(activeFilterCount(with_({ assigneeIds: ['1', '2', '3'] })), 1)
    assert.equal(activeFilterCount(with_({ projectIds: ['3', '9'], workstreamIds: ['14'], types: ['ticket', 'event'], statuses: ['PENDING'], assigneeIds: ['12'], departmentId: '7' })), 6)
    assert.equal(activeFilterCount(with_({ from: '2026-12-01', to: '2026-12-31' })), 1, 'the two ends are one filter')
    assert.equal(activeFilterCount(with_({ to: '2026-12-31' })), 1)
  })

  it('reads a host\'s own filters, which know nothing of the new fields, as they always counted', () => {
    assert.equal(activeFilterCount({ assigneeIds: ['9'], statuses: ['PENDING', 'COMPLETED'], departmentId: null }), 2)
  })
})

describe('in progress, however the server spells it', () => {
  it('is one choice: on for any spelling, written one way when it is turned on, and every spelling goes when it is turned off', () => {
    for (const spelling of ['IN-PROGRESS', 'IN PROGRESS', 'IN_PROGRESS', 'in-progress']) assert.equal(statusIsOn([spelling], 'IN-PROGRESS'), true, spelling)
    assert.equal(statusIsOn(['PENDING'], 'IN-PROGRESS'), false)
    assert.deepEqual(toggledStatus(['PENDING'], 'IN-PROGRESS'), ['PENDING', 'IN-PROGRESS'])
    assert.deepEqual(toggledStatus(['PENDING', 'IN PROGRESS', 'IN_PROGRESS'], 'IN-PROGRESS'), ['PENDING'])
    assert.deepEqual(toggledStatus(['PENDING'], 'PENDING'), [])
    assert.deepEqual(toggledStatus([], 'ON HOLD'), ['ON HOLD'])
  })

  it('is asked of the server once', () => {
    assert.deepEqual(foldedStatuses(['IN PROGRESS', 'PENDING', 'IN_PROGRESS', 'IN-PROGRESS']), ['IN-PROGRESS', 'PENDING'])
    assert.deepEqual(mergeFilters({ projectId: 5 }, with_({ statuses: ['IN PROGRESS', 'IN_PROGRESS'] })).statuses, ['IN-PROGRESS'])
  })
})

describe('the date range', () => {
  it('keeps its two ends in order: the end that was not touched follows the one that was', () => {
    const set = withRange(NO_GANTT_FILTERS, { from: '2026-12-10', to: '2026-12-20' })
    assert.deepEqual([set.from, set.to], ['2026-12-10', '2026-12-20'])
    const later = withRange(set, { from: '2026-12-25' })
    assert.deepEqual([later.from, later.to], ['2026-12-25', '2026-12-25'], 'from moved past to: to goes with it')
    const earlier = withRange(set, { to: '2026-12-01' })
    assert.deepEqual([earlier.from, earlier.to], ['2026-12-01', '2026-12-01'], 'to moved before from: from goes with it')
    const one = withRange(NO_GANTT_FILTERS, { to: '2026-12-31' })
    assert.deepEqual([one.from, one.to], [null, '2026-12-31'], 'one end alone is a range')
  })

  it('reads a value that is not a day as no end, and clearing an end clears only that end', () => {
    const set = withRange(NO_GANTT_FILTERS, { from: '2026-12-10', to: '2026-12-20' })
    assert.deepEqual([withRange(set, { from: '10/12/2026' }).from, withRange(set, { from: '10/12/2026' }).to], [null, '2026-12-20'])
    assert.deepEqual([withRange(set, { to: null }).from, withRange(set, { to: null }).to], ['2026-12-10', null])
    assert.equal(withRange(set, { from: '2026-02-30' }).from, null)
  })

  it('has "This month" from the first to the last day of the month, in any month, in a leap year too', () => {
    assert.deepEqual(presetRange('this-month', day('2026-12-15')), { from: '2026-12-01', to: '2026-12-31' })
    assert.deepEqual(presetRange('this-month', day('2026-02-28')), { from: '2026-02-01', to: '2026-02-28' })
    assert.deepEqual(presetRange('this-month', day('2028-02-10')), { from: '2028-02-01', to: '2028-02-29' })
  })

  it('has "Next 3 months" from today to the end of the second month after this one, across a year', () => {
    assert.deepEqual(presetRange('next-3-months', day('2026-12-15')), { from: '2026-12-15', to: '2027-02-28' })
    assert.deepEqual(presetRange('next-3-months', day('2026-11-20')), { from: '2026-11-20', to: '2027-01-31' })
    assert.deepEqual(presetRange('next-3-months', day('2026-10-01')), { from: '2026-10-01', to: '2026-12-31' })
    assert.deepEqual(presetRange('next-3-months', day('2027-12-10')), { from: '2027-12-10', to: '2028-02-29' })
  })

  it('knows which preset a range is, only when it is exactly that', () => {
    const today = day('2026-12-15')
    assert.equal(presetOf(with_(presetRange('this-month', today)), today), 'this-month')
    assert.equal(presetOf(with_(presetRange('next-3-months', today)), today), 'next-3-months')
    assert.equal(presetOf(with_({ from: '2026-12-01', to: '2026-12-30' }), today), null)
    assert.equal(presetOf(NO_GANTT_FILTERS, today), null)
  })
})

describe('toggled', () => {
  it('adds a value at the end and takes it out again, keeping the order of choosing', () => {
    assert.deepEqual(toggled(['b'], 'a'), ['b', 'a'])
    assert.deepEqual(toggled(['b', 'a'], 'b'), ['a'])
  })
})

describe('the chips', () => {
  it('are none for no filter, and one for each filter that is set, in the order of the popover', () => {
    assert.deepEqual(filterChips(NO_GANTT_FILTERS, names), [])
    const chips = filterChips(with_({ projectIds: ['3'], workstreamIds: ['14'], assigneeIds: ['12'], types: ['ticket'], statuses: ['IN PROGRESS'], departmentId: '7', from: '2026-12-01', to: '2026-12-31' }), names, day('2026-12-15'))
    assert.deepEqual(chips.map((chip) => chip.field), ['project', 'workstream', 'person', 'type', 'status', 'department', 'dates'])
    assert.deepEqual(chips.map((chip) => chip.text), ['Project: Alpha rollout', 'Workstream: Build', 'Person: Meera Joshi', 'Type: Tickets', 'Status: In progress', 'Department: Team Alpha', 'Dates: 1 to 31 Dec'])
  })

  it('say the first two names and how many more, with every name in the title', () => {
    const [chip] = filterChips(with_({ assigneeIds: ['12', '31', '40'] }), names)
    assert.equal(chip.text, 'Person: Meera Joshi, Ravi Shah +1')
    assert.equal(chip.title, 'Person: Meera Joshi, Ravi Shah, Dev Patel')
    assert.equal(chip.removeLabel, 'Remove the Person filter')
  })

  it('name a choice whose name is not known yet as what it is, never as nothing', () => {
    const [chip] = filterChips(with_({ projectIds: ['3', '77'] }), names)
    assert.equal(chip.text, 'Project: Alpha rollout, Project 77')
  })

  it('write an open range as from or until, and the year only when it is not this one', () => {
    assert.equal(filterChips(with_({ from: '2026-12-01' }), names, day('2026-12-15'))[0].text, 'Dates: From 1 Dec')
    assert.equal(filterChips(with_({ to: '2027-02-28' }), names, day('2026-12-15'))[0].text, 'Dates: Until 28 Feb 2027')
  })

  it('remove only their own filter', () => {
    const filters = with_({ projectIds: ['3'], assigneeIds: ['12'], from: '2026-12-01', to: '2026-12-31', types: ['event'] })
    const chips = filterChips(filters, names)
    const without = (field: string) => chips.find((chip) => chip.field === field)!.clear(filters)
    assert.deepEqual(without('project').projectIds, [])
    assert.deepEqual(without('project').assigneeIds, ['12'])
    assert.deepEqual([without('dates').from, without('dates').to], [null, null])
    assert.deepEqual(without('dates').types, ['event'])
    assert.equal(activeFilterCount(without('person')), 3)
  })
})

describe('what the filters ask of the server', () => {
  it('leaves the host\'s own query alone when nothing is chosen, and replaces what it pinned when something is', () => {
    assert.deepEqual(mergeFilters({ projectId: 31, includeChildren: true }, NO_GANTT_FILTERS), { projectId: 31, includeChildren: true })
    assert.deepEqual(mergeFilters({ projectId: 31, statuses: ['PENDING'] }, with_({ statuses: ['COMPLETED'] })).statuses, ['COMPLETED'])
    assert.deepEqual(mergeFilters({ projectId: 31 }, with_({ assigneeIds: ['9'], departmentId: '3', workstreamIds: ['14'], types: ['ticket'], from: '2026-12-01', to: '2026-12-31' })), {
      projectId: 31, assigneeIds: ['9'], departmentId: '3', workstreamIds: ['14'], types: ['ticket'], from: '2026-12-01', to: '2026-12-31',
    })
  })

  it('asks for the projects chosen instead of every project, and not for the loose tasks of people, unless that is what was chosen', () => {
    const portfolio = timelineParams('portfolio', null)
    assert.equal(portfolio.allVisible, true)
    const narrowed = mergeFilters(portfolio, with_({ projectIds: ['3', '9'] }))
    assert.deepEqual(narrowed.projectIds, ['3', '9'])
    assert.equal(narrowed.allVisible, undefined)
    assert.deepEqual(narrowed.include, ['tickets', 'milestones', 'dependencies', 'events'])
    const personal = mergeFilters(portfolio, with_({ projectIds: ['3'], types: ['personal'] }))
    assert.deepEqual(personal.include, ['tickets', 'milestones', 'dependencies', 'unfiled', 'events'])
  })

  it('adds the source a lens needs to what is asked for, so that choosing Events can never come back empty for want of the word', () => {
    const asked = mergeFilters(timelineParams('project', '31'), with_({ types: ['event'] }))
    assert.deepEqual(asked.include, ['tickets', 'milestones', 'dependencies', 'events'])
    assert.deepEqual(mergeFilters({ projectId: 31 }, with_({ types: ['event', 'personal'] })).include, ['tickets', 'milestones', 'dependencies', 'events', 'unfiled'])
    assert.equal(mergeFilters({ projectId: 31 }, with_({ types: ['ticket', 'milestone', 'project'] })).include, undefined, 'a lens the server always sends needs nothing')
    assert.deepEqual(mergeFilters({ projectId: 31, include: ['tickets'] }, with_({ types: ['milestone'] })).include, ['tickets'], 'a host that listed its own sources is not widened by a lens that needs none')
  })

  it('writes the whole portfolio request: all_visible, the sources, and no project, person or date when none is chosen', () => {
    assert.deepEqual(ganttFeedQuery(context, mergeFilters(timelineParams('portfolio', null), NO_GANTT_FILTERS)), {
      token: 't', sub_institute_id: '6', syear: '2026', all_visible: '1', include: 'tickets,milestones,dependencies,unfiled,events',
    })
  })

  it('writes the whole one-project request: project_id, include_children, the three sources, then the filters', () => {
    const query = ganttFeedQuery(context, mergeFilters(timelineParams('project', '31'), with_({ workstreamIds: ['14'], types: ['ticket', 'event'], assigneeIds: ['12'], statuses: ['IN PROGRESS'], from: '2026-12-01', to: '2026-12-31' })))
    assert.deepEqual(query, {
      token: 't', sub_institute_id: '6', syear: '2026', project_id: '31', include_children: '1',
      'workstream_id[0]': '14', 'types[0]': 'ticket', 'types[1]': 'event',
      'assignee_id[0]': '12', 'status[0]': 'IN-PROGRESS', from: '2026-12-01', to: '2026-12-31',
      include: 'tickets,milestones,dependencies,events',
    })
  })
})

describe('what each timeline offers', () => {
  it('offers the Project filter on the portfolio only, and the Personal lens on the portfolio only', () => {
    assert.equal(PORTFOLIO_FEATURES.projects, true)
    assert.equal(PROJECT_FEATURES.projects, undefined)
    assert.ok(PORTFOLIO_FEATURES.types?.includes('personal'))
    assert.ok(!PROJECT_FEATURES.types?.includes('personal'))
    assert.deepEqual(PORTFOLIO_FEATURES.types, LENS_OPTIONS.map((option) => option.value), 'the portfolio offers all six, in the order of the popover')
    assert.equal(PROJECT_FEATURES.workstreams, 'always')
    assert.equal(PORTFOLIO_FEATURES.workstreams, 'with-project')
  })
})
