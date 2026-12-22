import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { GanttFeedParams } from '@/types/gantt'
import { parseDay } from './dates'
import { GanttQueryError, ganttFeedQuery } from './feed-query'
import { eventRow, feed, personGroup, portfolioFeed, task, project } from './fixtures'
import { describeRow, layoutFeed } from './layout'
import { EVENT_LOCK_REASON, isGroup, normalizeFeed, taskOf, type GanttEventRow, type GanttGroupRow } from './model'
import { createTimeline } from './scale'

/**
 * The feed of the merged Gantt (Project Management contract 3.4): a person's group row, an event row, the lenses a task carries, the meta that says what was asked, and the query that asks.
 * Against an older back end none of this arrives, and everything below that is about a row is also about a feed that has none of them.
 */

const NOW = new Date(2026, 11, 15, 12, 0)
const d = (text: string): number => parseDay(text) as number
const context = { token: 't', subInstituteId: '6', syear: '2026', userId: '1', organizationId: '', orgType: '', profileId: '1' }

describe('a person\'s group row', () => {
  const model = normalizeFeed(portfolioFeed(), { now: NOW })

  it('is read as a plain group: its key, its title, no parent, the server\'s span and counts', () => {
    const group = model.byKey.get('group:person:12') as GanttGroupRow
    assert.equal(group.kind, 'group')
    assert.equal(group.title, 'Meera Joshi')
    assert.equal(group.parentKey, null)
    assert.equal(group.start, '2026-12-14')
    assert.equal(group.due, '2026-12-22')
    assert.deepEqual(group.counts, { tasks: 2, overdue: 0 })
    assert.equal(isGroup(group), true)
    assert.deepEqual(model.children.get('group:person:12'), ['task:901', 'task:902'])
  })

  it('keeps its tasks as ordinary task rows with their own dates and their lenses', () => {
    const row = model.byKey.get('task:902')
    assert.ok(row)
    const data = taskOf(row!)!
    assert.equal(data.start, '2026-12-18')
    assert.equal(data.due, '2026-12-22')
    assert.deepEqual(data.lenses, ['personal'])
    assert.deepEqual(taskOf(model.byKey.get('task:702')!)!.lenses, ['project', 'assigned'])
    assert.deepEqual(taskOf(model.byKey.get('ticket:900')!)!.lenses, ['project', 'ticket'], 'the task of a ticket carries its lenses too')
  })

  it('may come without an id: its key says whose it is', () => {
    const wire = feed([{ kind: 'group', key: 'group:person:31', parent: null, order: 0, title: 'Ravi Shah', start: null, due: null } as never, task(5, 'Alone', { parent: 'group:person:31', due: '2026-12-16' })])
    const read = normalizeFeed(wire, { now: NOW })
    assert.equal(read.problems.length, 0, read.problems.map((p) => p.message).join(' | '))
    assert.deepEqual(read.children.get('group:person:31'), ['task:5'])
  })

  it('is never what a bare id as a parent means: a project and a person of the same number stay apart', () => {
    const wire = feed([project(12, 'Twelve'), personGroup(12, 'Meera Joshi'), task(5, 'In the project', { parent: 12, due: '2026-12-16' })])
    const read = normalizeFeed(wire, { now: NOW })
    assert.equal(read.byKey.get('task:5')!.parentKey, 'project:12')
    assert.equal(read.problems.filter((p) => p.code === 'parent-ambiguous').length, 0)
  })

  it('is a header with a span: the layout draws the summary of its tasks, folded or not, and counts it', () => {
    const layout = layoutFeed(model, { timeline: createTimeline({ scale: 'day', startDay: d('2026-12-01'), endDay: d('2027-01-31') }), collapsed: new Set(['group:person:12']) })
    const row = layout.byKey.get('group:person:12')!
    assert.equal(row.geometry.type, 'summary')
    assert.equal(row.hasChildren, true)
    assert.equal(row.expanded, false)
    if (row.geometry.type === 'summary') {
      assert.equal(row.geometry.startDay, d('2026-12-14'))
      assert.equal(row.geometry.endDay, d('2026-12-22'))
    }
    assert.equal(layout.byKey.has('task:901'), false, 'its tasks are folded away with it')
    assert.equal(describeRow(row, d('2026-12-15')), 'Meera Joshi, 14 to 22 Dec')
  })
})

describe('an event row', () => {
  const model = normalizeFeed(portfolioFeed(), { now: NOW })
  const timeline = createTimeline({ scale: 'day', startDay: d('2026-12-01'), endDay: d('2027-01-31') })

  it('is read with its dates, under its project, locked with the sentence and not a task', () => {
    const event = model.byKey.get('event:55') as GanttEventRow
    assert.equal(event.kind, 'event')
    assert.equal(event.title, 'Kickoff meeting')
    assert.equal(event.parentKey, 'project:7')
    assert.equal(event.start, '2026-12-16')
    assert.equal(event.due, '2026-12-16')
    assert.equal(event.lock.reason, EVENT_LOCK_REASON)
    assert.equal(EVENT_LOCK_REASON, 'Change it in Task Calendar')
    assert.equal(taskOf(event), null)
    assert.equal(model.keysByTaskId.size, 6, 'the six tasks of the feed (one of them the task of a ticket), and no event among them')
    assert.deepEqual(model.unscheduled, [])
  })

  it('says why in the server\'s own sentence when it sends one, and is locked even when it sends no lock at all', () => {
    const wire = feed([project(7, 'P'), eventRow(1, 'Own words', '2026-12-16', '2026-12-17', { parent: 'project:7', lock: 'The Task Calendar owns this.' }), eventRow(2, 'No lock', '2026-12-16', null, { parent: 'project:7', lock: null })])
    const read = normalizeFeed(wire, { now: NOW })
    assert.equal((read.byKey.get('event:1') as GanttEventRow).lock.reason, 'The Task Calendar owns this.')
    assert.equal((read.byKey.get('event:2') as GanttEventRow).lock.reason, EVENT_LOCK_REASON)
  })

  it('is drawn as a locked bar over its days and cannot be moved: no task, a reason, no tray, no handles', () => {
    const layout = layoutFeed(model, { timeline })
    const row = layout.byKey.get('event:55')!
    assert.equal(row.geometry.type, 'event')
    assert.equal(row.taskId, null)
    assert.deepEqual(row.moveability, { canMove: false, reason: 'Change it in Task Calendar' })
    if (row.geometry.type === 'event') {
      assert.equal(row.geometry.rect.width, 40, 'one day is one 40 px column')
      assert.equal(row.geometry.rect.x, (d('2026-12-16') - d('2026-12-01')) * 40)
      assert.ok(row.geometry.hit.width >= 24)
      assert.equal('handles' in row.geometry, false)
    }
    assert.ok(row.anchors, 'it has an edge anchor like any shape')
    assert.equal(layout.unscheduled.length, 0)
    assert.equal(describeRow(row, d('2026-12-15')), 'Event Kickoff meeting, 16 Dec, locked: Change it in Task Calendar')
  })

  it('has no dates and is drawn as nothing rather than a bar from nowhere', () => {
    const wire = feed([project(7, 'P'), eventRow(3, 'Undated', null, null, { parent: 'project:7' })])
    const layout = layoutFeed(normalizeFeed(wire, { now: NOW }), { timeline })
    assert.deepEqual(layout.byKey.get('event:3')!.geometry, { type: 'none', reason: 'no-dates' })
  })

  it('counts in the days the chart must show: an event after the last task still has a column', () => {
    const wire = feed([project(7, 'P'), task(5, 'Early', { parent: 'project:7', due: '2026-12-16' }), eventRow(9, 'Much later', '2027-03-01', '2027-03-02', { parent: 'project:7' })])
    const layout = layoutFeed(normalizeFeed(wire, { now: NOW }), { timeline })
    assert.equal(layout.extent!.endDay, d('2027-03-02'))
  })

  it('appears once however often the server repeats it', () => {
    const wire = feed([project(7, 'P'), eventRow(1, 'Twice', '2026-12-16', '2026-12-16', { parent: 'project:7' }), eventRow(1, 'Twice', '2026-12-16', '2026-12-16', { parent: 'project:7' })])
    const read = normalizeFeed(wire, { now: NOW })
    assert.equal(read.rows.filter((row) => row.kind === 'event').length, 1)
    assert.ok(read.problems.some((p) => p.code === 'row-duplicate'))
  })
})

describe('a kind this code has never heard of', () => {
  it('is left out and counted, never thrown at, and the rest of the feed is drawn; its children come to the top', () => {
    const wire = feed([
      project(7, 'P'),
      { id: 4, key: 'swimlane:4', kind: 'swimlane', parent: 'project:7', order: 1, title: 'A later back end' } as never,
      task(5, 'Still here', { parent: 'project:7', due: '2026-12-16' }),
      task(6, 'Under the unknown', { parent: 'swimlane:4', due: '2026-12-17' }),
    ])
    const read = normalizeFeed(wire, { now: NOW })
    assert.deepEqual(read.rows.map((row) => row.key), ['project:7', 'task:5', 'task:6'])
    assert.equal(read.byKey.get('task:6')!.parentKey, null)
    assert.deepEqual(read.problems.map((p) => p.code).sort(), ['parent-missing', 'row-kind'])
    assert.doesNotThrow(() => layoutFeed(read, { timeline: createTimeline({ scale: 'week', startDay: d('2026-12-01'), endDay: d('2027-01-31') }) }))
  })

  it('and a feed from an older back end, with none of the new rows, meta keys or lenses, reads as it always did', () => {
    const read = normalizeFeed(feed([project(7, 'P'), task(5, 'Old', { parent: 'project:7', due: '2026-12-16' })]), { now: NOW })
    assert.equal(read.meta.scope, null)
    assert.equal(read.meta.capped, false)
    assert.deepEqual(taskOf(read.byKey.get('task:5')!)!.lenses, [])
    assert.deepEqual(read.problems, [])
  })
})

describe('the meta of the merged feed', () => {
  it('says what was asked and whether it was cut', () => {
    const read = normalizeFeed(portfolioFeed(), { now: NOW })
    assert.equal(read.meta.scope, 'all_visible')
    assert.equal(read.meta.capped, false)
    assert.deepEqual(read.meta.range, { startDay: d('2026-11-15'), endDay: d('2027-04-14') })
    const odd = normalizeFeed({ meta: { today: '2026-12-15', scope: 'everything', capped: 1 }, rows: [] }, { now: NOW })
    assert.equal(odd.meta.scope, null, 'a scope it does not know is no scope')
    assert.equal(odd.meta.capped, true)
  })
})

describe('the query of the merged feed', () => {
  const ask = (params: GanttFeedParams) => ganttFeedQuery(context, params)

  it('writes all_visible, the workstreams and the lenses in the contract\'s names, the lenses in a fixed order and without repeats', () => {
    assert.deepEqual(ask({ allVisible: true, workstreamIds: [14, '15', 14], types: ['milestone', 'project', 'ticket', 'project'] }), {
      token: 't', sub_institute_id: '6', syear: '2026',
      all_visible: '1',
      'workstream_id[0]': '14', 'workstream_id[1]': '15',
      'types[0]': 'project', 'types[1]': 'ticket', 'types[2]': 'milestone',
    })
  })

  it('writes unfiled and events into include after the three the server always knew, in one fixed order', () => {
    assert.equal(ask({ include: ['events', 'tickets', 'unfiled', 'dependencies', 'milestones'] }).include, 'tickets,milestones,dependencies,unfiled,events')
    assert.equal(ask({ include: ['events'] }).include, 'events')
    assert.equal(ask({ include: [] }).include, 'none')
  })

  it('sends nothing new for a request that asks for nothing new: today\'s calls are today\'s calls', () => {
    assert.deepEqual(ask({ projectId: 31, includeChildren: true }), { token: 't', sub_institute_id: '6', syear: '2026', project_id: '31', include_children: '1' })
    assert.deepEqual(ask({ types: [], workstreamIds: [], allVisible: false }), { token: 't', sub_institute_id: '6', syear: '2026' })
  })

  it('refuses a lens or a workstream that is not one, instead of sending something else', () => {
    assert.throws(() => ask({ types: ['everything' as never] }), GanttQueryError)
    assert.throws(() => ask({ workstreamIds: ['7; drop'] }), GanttQueryError)
    assert.throws(() => ask({ include: ['spreadsheets' as never] }), GanttQueryError)
  })
})
