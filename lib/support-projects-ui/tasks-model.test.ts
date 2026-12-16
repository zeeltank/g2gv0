import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { normalizeFeed } from '../gantt/model'
import { feed, project, task, workstream } from '../gantt/fixtures'
import { offTeam, taskTable, teamIdsOf, withMember } from '../../components/domain/support-projects/tasks-model'
import { detail } from './fixtures'

/** The Tasks tab as data: the feed of one project turned into the table a person reads. Today in the fixtures' feed is 15 Dec 2026. */

const PERSON = (id: string, name: string) => ({ id, name, department: 'Customer Support' })

const rows = () => feed([
  project(21, 'G2G – HRMS and Task Management Implementation', { project_kind: 'SUPPORT' }),
  workstream(101, 'Set-up and data', { parent: 'project:21', order: 0 }),
  task(501, 'Clean the source workbook', { parent: 'workstream:101', order: 0, status: 'COMPLETED', start: '2026-12-07', due: '2026-12-11', assignee: PERSON('31', 'Amit Rao') }),
  task(502, 'Create institutes and centres', { parent: 'workstream:101', order: 1, status: 'COMPLETED', start: '2026-12-10', due: '2026-12-15', assignee: PERSON('33', 'Neha Joshi') }),
  task(503, 'Dry run of the import', { parent: 'workstream:101', order: 2, status: 'IN-PROGRESS', start: '2026-12-14', due: '2026-12-17', assignee: PERSON('31', 'Amit Rao') }),
  workstream(102, 'Configuration', { parent: 'project:21', order: 1 }),
  task(504, 'Set reporting lines', { parent: 'workstream:102', order: 0, status: 'PENDING', start: '2026-12-09', due: '2026-12-12', overdue: true, assignee: PERSON('33', 'Neha Joshi') }),
  task(505, 'Roles and permissions', { parent: 'workstream:102', order: 1, status: 'PENDING', due: '2026-12-21', assignee: PERSON('99', 'Ravi Shah') }),
  task(506, 'Agree support hours', { parent: 'workstream:102', order: 2, status: 'PENDING', assignee: null }),
  task(507, 'A task straight under the project', { parent: 'project:21', order: 2, status: 'ON HOLD', due: '2027-01-08', assignee: null }),
])

const table = (show: Parameters<typeof taskTable>[1] = 'all') => taskTable(normalizeFeed(rows()), show)

describe('the table groups the tasks by workstream and counts them', () => {
  it('lists the workstreams in order, each with its tasks in order, and a last group for tasks that are in none', () => {
    const t = table()
    assert.deepEqual(t.groups.map((g) => g.name), ['Set-up and data', 'Configuration', 'Not in a workstream'])
    assert.deepEqual(t.groups[0].lines.map((l) => l.title), ['Clean the source workbook', 'Create institutes and centres', 'Dry run of the import'])
    assert.deepEqual(t.groups[1].lines.map((l) => l.taskId), ['504', '505', '506'])
    assert.equal(t.grouped, true)
  })

  it('says "done of all" for a group, and never changes its mind about a group because a filter is on', () => {
    assert.deepEqual(table().groups.map((g) => [g.done, g.total]), [[2, 3], [0, 3], [0, 1]])
    const late = table('late')
    assert.deepEqual(late.groups.map((g) => [g.name, g.done, g.total]), [['Configuration', 0, 3]], 'the group still says 0 of 3, not 0 of 1')
  })

  it('counts every task once: all, late, not done and done', () => {
    assert.deepEqual(table().counts, { all: 7, late: 1, open: 5, done: 2 })
    assert.deepEqual(table('done').counts, { all: 7, late: 1, open: 5, done: 2 }, 'the counts on the chips do not move with the chip')
  })

  it('filters: late shows only what the server calls late, not done shows everything unfinished, done shows what is finished', () => {
    assert.deepEqual(table('late').groups.flatMap((g) => g.lines.map((l) => l.taskId)), ['504'])
    assert.deepEqual(table('open').groups.flatMap((g) => g.lines.map((l) => l.taskId)), ['503', '504', '505', '506', '507'])
    assert.deepEqual(table('done').groups.flatMap((g) => g.lines.map((l) => l.taskId)), ['501', '502'])
    assert.deepEqual(table('all').groups.flatMap((g) => g.lines.map((l) => l.taskId)), ['501', '502', '503', '504', '505', '506', '507'])
  })

  it('draws no group names when every task is in no workstream, and none when there are no tasks', () => {
    const flat = taskTable(normalizeFeed(feed([project(21, 'P'), task(1, 'A', { parent: 'project:21' }), task(2, 'B', { parent: 'project:21' })])), 'all')
    assert.equal(flat.grouped, false)
    assert.equal(flat.groups.length, 1)
    const none = taskTable(normalizeFeed(feed([project(21, 'P')])), 'all')
    assert.deepEqual(none.groups, [])
    assert.deepEqual(none.counts, { all: 0, late: 0, open: 0, done: 0 })
  })

  it('drops a group whose tasks the filter removed, and lists a task that is filed twice once', () => {
    assert.ok(!table('done').groups.some((g) => g.name === 'Configuration'))
    const twice = taskTable(normalizeFeed(feed([project(21, 'P'), project(22, 'Q'), task(1, 'Shared', { parent: 'project:21' }), task(1, 'Shared', { parent: 'project:22' })])), 'all')
    assert.equal(twice.counts.all, 1)
  })
})

describe('what a line says', () => {
  const line = (taskId: string) => table().groups.flatMap((g) => g.lines).find((l) => l.taskId === taskId)!

  it('gives one mark: done, late, in progress, on hold or pending, and says how many days late from the feed\'s own today', () => {
    assert.equal(line('501').mark, 'done')
    assert.equal(line('504').mark, 'late')
    assert.equal(line('504').late, 3, '12 Dec to 15 Dec')
    assert.equal(line('503').mark, 'progress')
    assert.equal(line('503').late, null, 'only a late task has days late')
    assert.equal(line('507').mark, 'hold')
    assert.equal(line('505').mark, 'pending')
  })

  it('writes the due date in words, and says so when there is none', () => {
    assert.equal(line('505').due, '21 Dec 2026')
    assert.equal(line('505').hasDue, true)
    assert.equal(line('506').due, '—')
    assert.equal(line('506').hasDue, false)
  })

  it('carries who the task is given to, or nobody', () => {
    assert.deepEqual([line('501').assigneeId, line('501').assigneeName], ['31', 'Amit Rao'])
    assert.deepEqual([line('506').assigneeId, line('506').assigneeName], [null, null])
  })

  it('gives a task with no title a name rather than a blank', () => {
    const t = taskTable(normalizeFeed(feed([project(21, 'P'), task(1, '   ', { parent: 'project:21' })])), 'all')
    assert.equal(t.groups[0].lines[0].title, 'Untitled task')
  })
})

describe('who is on the team', () => {
  const p = detail({ members: [{ id: '28', name: 'Priya Shah', role: 'MANAGER' }, { id: '31', name: 'Amit Rao', role: 'MEMBER' }], manager: { id: '28', name: 'Priya Shah' }, sponsor: { id: '44', name: 'Meera Nair' } })

  it('counts the members, the manager and the sponsor as the team', () => {
    assert.deepEqual([...teamIdsOf(p)].sort(), ['28', '31', '44'])
    assert.deepEqual([...teamIdsOf({ members: undefined, manager: null, sponsor: null })], [])
  })

  it('flags a task given to someone outside the team, and nothing else', () => {
    const team = teamIdsOf(p)
    const lines = table().groups.flatMap((g) => g.lines)
    assert.deepEqual(lines.filter((l) => offTeam(l, team)).map((l) => l.assigneeName), ['Neha Joshi', 'Neha Joshi', 'Ravi Shah'], 'Amit is a member, nobody-assigned is not flagged')
    assert.equal(offTeam({ assigneeId: null }, team), false, 'a task nobody has is not "not on the team"')
    assert.equal(offTeam({ assigneeId: '28' }, team), false, 'the manager is on the team')
    assert.equal(offTeam({ assigneeId: '44' }, team), false, 'so is the sponsor')
  })

  it('adds one person to the members as the server holds them, once', () => {
    assert.deepEqual(withMember(p, '33'), ['28', '31', '33'])
    assert.deepEqual(withMember(p, '31'), ['28', '31'], 'already a member: nothing added twice')
    assert.deepEqual(withMember({ members: undefined }, '33'), ['33'])
  })
})
