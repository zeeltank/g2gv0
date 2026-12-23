import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay } from './dates'
import { edge, feed, milestone, producerFeed, project, scenarioFeed, task, taskFields, ticket, workstream, TODAY } from './fixtures'
import { GanttFeedError, isCompleted, isGroup, normalizeFeed, rowKeyOf, taskOf, taskWindows, toId, type GanttFeed, type ProblemCode } from './model'

/**
 * The model: what a feed becomes before anything else reads it (WP-B1/B3, 15 Dec 2026).
 * The feeds are built from CONTRACT section 5 (see fixtures.ts): no server answers yet.
 */

const NOW = new Date(2026, 11, 15, 12, 0)

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

function codes(model: GanttFeed): ProblemCode[] {
  return model.problems.map((p) => p.code)
}

/** Every key reachable from the top level, in tree order. */
function walk(model: GanttFeed): string[] {
  const out: string[] = []
  const visit = (key: string) => {
    out.push(key)
    for (const child of model.children.get(key) ?? []) visit(child)
  }
  for (const top of model.children.get(null) ?? []) visit(top)
  return out
}

function read(rows: unknown[], extra: Record<string, unknown> = {}): GanttFeed {
  return normalizeFeed({ meta: feed([]).meta, rows, ...extra }, { now: NOW })
}

describe('the scenario feed of CONTRACT section 9', () => {
  const model = normalizeFeed(scenarioFeed(), { now: NOW })

  it('is read without a single problem', () => {
    assert.deepEqual(model.problems, [])
  })

  it('keeps every row, each under a unique key; a task filed twice keeps both rows', () => {
    assert.equal(model.rows.length, 19)
    assert.equal(new Set(model.rows.map((r) => r.key)).size, 19)
    for (const key of ['project:7', 'project:31', 'workstream:101', 'task:501', 'milestone:21', 'ticket:900', 'ticket:901', 'task:520', 'task:520#2']) {
      assert.ok(model.byKey.has(key), key)
    }
    assert.deepEqual(model.keysByTaskId.get('520'), ['task:520', 'task:520#2'])
    assert.deepEqual(model.keysByTaskId.get('901'), ['ticket:900'], 'the ticket row carries its linked task\'s bar')
    assert.equal(model.keysByTaskId.has('900'), false, 'a ticket id is not a task id')
  })

  it('builds the tree from parent and order, with ties kept in feed order', () => {
    assert.deepEqual(model.children.get(null), ['project:7'])
    assert.deepEqual(model.children.get('project:7'), ['project:31', 'task:520#2'])
    assert.deepEqual(model.children.get('project:31'), ['workstream:101', 'workstream:102'])
    assert.deepEqual(model.children.get('workstream:101'), ['task:501', 'task:502', 'task:503', 'task:504', 'task:505', 'task:510', 'task:520'])
    assert.deepEqual(model.children.get('workstream:102'), ['task:506', 'task:507', 'task:508', 'task:509', 'milestone:21', 'ticket:900', 'ticket:901'])
    assert.equal(walk(model).length, 19, 'every row is reachable exactly once')
  })

  it('reads a number in `order` (the contract\'s wording) as the sibling order when a row has no `position`, whatever order the list arrives in', () => {
    const rows = [
      project(7, 'Main'),
      task(3, 'Third', { parent: 'project:7', order: 3 }),
      task(1, 'First', { parent: 'project:7', order: 1 }),
      task(2, 'Second', { parent: 'project:7', order: 2 }),
      task(4, 'Tied with the second', { parent: 'project:7', order: 2 }),
    ]
    const sorted = read(rows)
    assert.deepEqual(sorted.children.get('project:7'), ['task:1', 'task:2', 'task:4', 'task:3'], 'by order, and the tie keeps the order the list gave')
    assert.equal(sorted.byKey.get('task:3')!.order, 3)
  })

  it('reads the meta: the server\'s today, Monday, a Saturday-Sunday weekend (0 = Sunday), the viewer and the switch', () => {
    assert.deepEqual(model.meta, {
      today: parseDay(TODAY),
      weekStart: 1,
      weekendDays: [0, 6],
      range: { startDay: parseDay('2026-12-01'), endDay: parseDay('2027-01-15') },
      viewerId: '63',
      viewerPrivileged: null,
      taskLinksEnabled: false,
      scope: null,
      capped: false,
    })
  })

  it('reads a task\'s bar fields: dates, status, progress, who, what it may do, and the version a write sends back', () => {
    const row = model.byKey.get('task:502')!
    assert.equal(row.kind, 'task')
    const t = taskOf(row)!
    assert.equal(t.taskId, '502')
    assert.equal(t.start, '2026-12-07')
    assert.equal(t.due, '2026-12-11')
    assert.equal(t.status, 'IN-PROGRESS')
    assert.equal(t.progress, 40)
    assert.equal(t.overdue, true)
    assert.equal(t.hasTime, true)
    assert.deepEqual(t.assignee, { id: '9', name: 'Ravi Shah', department: 'Team Alpha' })
    assert.deepEqual(t.can, { move: true, edit: true, link: true })
    assert.deepEqual(t.version, { planned_start_date: '2026-12-07', due_date: '2026-12-11' })
    assert.deepEqual(t.projectIds, [])
    assert.deepEqual(taskOf(model.byKey.get('task:520')!)!.projectIds, ['31', '7'])
  })

  it('reads a locked task\'s reason and its source, and keeps the chip\'s link only when it is a path on this site', () => {
    const t = taskOf(model.byKey.get('task:509')!)!
    assert.deepEqual(t.lock, { reason: 'The date is set by a calendar event.' })
    assert.deepEqual(t.source, { kind: 'action', type: 'calendar_event', label: 'Calendar event', url: '/module/task-management/task-calendar' })
    assert.deepEqual(t.can, { move: false, edit: true, link: true })
  })

  it('reads a ticket row with its linked task, and a ticket without one', () => {
    const withTask = model.byKey.get('ticket:900')!
    assert.equal(withTask.kind, 'ticket')
    assert.equal(taskOf(withTask)!.taskId, '901')
    assert.equal(taskOf(withTask)!.due, '2026-12-17')
    assert.equal(taskOf(model.byKey.get('ticket:901')!), null)
    assert.equal((model.byKey.get('ticket:900') as { number: string | null }).number, 'T-900')
  })

  it('reads the group rows: window, the server\'s percentage, kind and customer of a Support Project', () => {
    const support = model.byKey.get('project:31')!
    assert.ok(isGroup(support))
    if (isGroup(support)) {
      assert.equal(support.projectKind, 'SUPPORT')
      assert.deepEqual(support.customer, { id: '77', name: 'Org A' })
      assert.equal(support.progress, 20, 'the {percent, done, total} object is read as its percent')
      assert.equal(support.start, '2026-12-01')
      assert.equal(support.due, '2027-02-26')
    }
    const main = model.byKey.get('project:7')
    assert.ok(main && isGroup(main) && main.projectKind === 'STANDARD' && main.progress === null)
  })

  it('reads the milestone as a point on its date', () => {
    const m = model.byKey.get('milestone:21')!
    assert.ok(m.kind === 'milestone' && m.due === '2027-01-15' && m.canMove === true)
  })

  it('reads the dependencies with ids as strings, the lag and the implied date', () => {
    assert.equal(model.edges.length, 7)
    assert.deepEqual(model.edges[5], { id: '6', type: 'FS', lagDays: 0, predecessorTaskId: '505', successorTaskId: '510', state: 'violated', impliedDate: '2026-12-31' })
    assert.deepEqual(model.edges[4], { id: '5', type: 'SS', lagDays: 6, predecessorTaskId: '502', successorTaskId: '505', state: 'ok', impliedDate: '2026-12-13' })
  })

  it('puts the tasks that have no due date in the tray: the one with no date and the one that only has a start', () => {
    assert.deepEqual(model.unscheduled, ['task:507', 'task:508'])
  })

  it('does not change what it was given', () => {
    assert.doesNotThrow(() => normalizeFeed(deepFreeze(scenarioFeed()), { now: NOW }))
  })

  it('lists the dates of every task by task id, once for a task on two rows, and none for a ticket without a task', () => {
    const windows = taskWindows(model)
    assert.equal(windows.size, 12)
    assert.deepEqual([...windows.keys()].sort(), ['501', '502', '503', '504', '505', '506', '507', '508', '509', '510', '520', '901'])
    assert.deepEqual(windows.get('502'), { start: '2026-12-07', due: '2026-12-11' })
    assert.deepEqual(windows.get('503'), { start: null, due: '2026-12-14' })
    assert.deepEqual(windows.get('508'), { start: '2027-01-11', due: null })
    assert.deepEqual(windows.get('901'), { start: null, due: '2026-12-17' }, 'the task of a ticket')
    assert.equal(windows.has('900'), false, 'a ticket is not a task')
  })
})

describe('ids, keys and text', () => {
  it('turns ids into strings: numbers and strings are the same id, nothing else is one', () => {
    assert.equal(toId(42), '42')
    assert.equal(toId('42'), '42')
    assert.equal(toId(' 42 '), '42')
    assert.equal(toId(0), '0')
    for (const bad of [null, undefined, '', '  ', -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, {}, [], true, 2 ** 60]) assert.equal(toId(bad), null, String(bad))
    assert.equal(rowKeyOf('task', '42'), 'task:42')
  })

  it('reads a numeric id and a string id as one row', () => {
    const model = read([project(7, 'P'), { ...task(5, 'T', { parent: 7 }), id: '5' }])
    assert.deepEqual(model.rows.map((r) => r.key), ['project:7', 'task:5'])
  })

  it('knows a completed status in any case', () => {
    assert.equal(isCompleted('COMPLETED'), true)
    assert.equal(isCompleted('completed'), true)
    assert.equal(isCompleted(' Completed '), true)
    assert.equal(isCompleted('IN-PROGRESS'), false)
    assert.equal(isCompleted(null), false)
    assert.equal(isCompleted(undefined), false)
  })

  it('gives a row without a title a name rather than a blank', () => {
    const model = read([{ ...project(7, ''), title: '' }, { ...task(5, ''), title: '   ' }])
    assert.deepEqual(model.rows.map((r) => r.title), ['Untitled project', 'Untitled task'])
  })
})

describe('dates are strict, and a bad one is reported, never guessed', () => {
  it('reads a timestamp, a zero date and a day that does not exist as no date, with a problem each', () => {
    const clean = { planned_start_date: null, due_date: null }
    const rows = [
      task(1, 'timestamp', { due: '2026-12-22T18:30:00.000Z', version: clean }),
      task(2, 'zero', { due: '0000-00-00', version: clean }),
      task(3, 'nonexistent', { due: '2026-02-30', version: clean }),
      task(4, 'text', { start: 'next week', due: '2026-12-22', version: { planned_start_date: null, due_date: '2026-12-22' } }),
    ]
    const model = read(rows)
    assert.deepEqual(model.rows.map((r) => taskOf(r)!.due), [null, null, null, '2026-12-22'])
    assert.equal(taskOf(model.rows[3])!.start, null)
    assert.deepEqual(model.problems.map((p) => [p.code, p.rowKey]), [['bad-date', 'task:1'], ['bad-date', 'task:2'], ['bad-date', 'task:3'], ['bad-date', 'task:4']])
    assert.ok(model.problems.every((p) => p.message.length > 10))
  })

  it('does not report an empty date: null and the empty string are "no date"', () => {
    const model = read([{ ...task(1, 'a'), due: '', start: null }])
    assert.deepEqual(model.problems, [])
    assert.equal(taskOf(model.rows[0])!.due, null)
  })

  it('reports a start after the due date but keeps the row as it is (the layout draws it swapped and flags it)', () => {
    const model = read([task(1, 'inverted', { start: '2026-12-20', due: '2026-12-10' })])
    assert.deepEqual(codes(model), ['inverted-dates'])
    assert.equal(taskOf(model.rows[0])!.start, '2026-12-20')
    assert.equal(taskOf(model.rows[0])!.due, '2026-12-10')
  })

  it('reads the dates of the version as strictly as the shown ones', () => {
    const raw = { ...task(1, 'a', { due: '2026-12-10' }), version: { planned_start_date: null, due_date: '2026-12-10T00:00:00Z' } }
    const model = read([raw])
    assert.equal(taskOf(model.rows[0])!.version.due_date, null)
    assert.deepEqual(codes(model), ['bad-date'])
  })
})

describe('what a row may not be: left out or read as read-only, and said so', () => {
  it('reads a missing version as the shown dates, and says so', () => {
    const raw: Record<string, unknown> = { ...task(1, 'a', { start: '2026-12-01', due: '2026-12-04' }) }
    delete raw.version
    const model = read([raw])
    assert.deepEqual(taskOf(model.rows[0])!.version, { planned_start_date: '2026-12-01', due_date: '2026-12-04' })
    assert.deepEqual(codes(model), ['no-version'])
  })

  it('reads missing permissions as none: a feed that says nothing about what may be done allows nothing', () => {
    const raw: Record<string, unknown> = { ...task(1, 'a', { due: '2026-12-04' }) }
    delete raw.can
    const model = read([raw])
    assert.deepEqual(taskOf(model.rows[0])!.can, { move: false, edit: false, link: false })
    assert.deepEqual(codes(model), ['no-permissions'])
  })

  it('reads a permission that is not exactly true as false', () => {
    const raw = { ...task(1, 'a', { due: '2026-12-04' }), can: { move: 'yes', edit: 1, link: true } }
    const model = read([raw])
    assert.deepEqual(taskOf(model.rows[0])!.can, { move: false, edit: true, link: true })
  })

  it('leaves out a row of an unknown kind, a row without an id and a row that is not an object', () => {
    const model = read([project(7, 'P'), { id: 1, kind: 'epic', title: 'x' }, { kind: 'task', title: 'no id' }, 'text', null, task(5, 'ok', { parent: 7 })])
    assert.deepEqual(model.rows.map((r) => r.key), ['project:7', 'task:5'])
    assert.deepEqual(codes(model), ['row-kind', 'row-id', 'row-kind', 'row-kind'])
  })

  it('leaves out an ongoing responsibility (DT-10), also as the task of a ticket', () => {
    const ongoing = { kind: 'ongoing' as const, type: 'crm_owner', label: 'Customer owner', url: null }
    const model = read([
      task(1, 'responsibility', { source: ongoing as never }),
      task(2, 'real', { due: '2026-12-10' }),
      ticket(3, 'T', { task: taskFields(4, { due: '2026-12-10', source: ongoing as never }) }),
    ])
    assert.deepEqual(model.rows.map((r) => r.key), ['task:2', 'ticket:3'])
    assert.equal(taskOf(model.rows[1]), null)
    assert.deepEqual(codes(model), ['row-ongoing', 'row-ongoing'])
  })

  it('keeps a task\'s source only as far as the server said it; a link that is not a path on this site is dropped', () => {
    const model = read([task(1, 'a', { due: '2026-12-10', source: { kind: 'action', type: 'ticket', label: 'Support ticket', url: 'https://evil.example/x' } as never })])
    assert.deepEqual(taskOf(model.rows[0])!.source, { kind: 'action', type: 'ticket', label: 'Support ticket', url: null })
  })

  it('clamps progress to 0..100 and reads a broken one as 0', () => {
    const model = read([task(1, 'a', { progress: 250 }), task(2, 'b', { progress: -5 }), { ...task(3, 'c'), progress: 'half' }, { ...task(4, 'd'), progress: Number.NaN }])
    assert.deepEqual(model.rows.map((r) => taskOf(r)!.progress), [100, 0, 0, 0])
  })

  it('keeps a task\'s lock only as an object, and gives it a reason when the server gave none', () => {
    const model = read([task(1, 'a', { lock: { reason: '' } }), { ...task(2, 'b'), lock: 'yes' }])
    assert.deepEqual(taskOf(model.rows[0])!.lock, { reason: 'Something else sets these dates.' })
    assert.equal(taskOf(model.rows[1])!.lock, null)
  })
})

describe('parents: every kept row ends up in the tree exactly once', () => {
  it('reads a parent as a row key', () => {
    const model = read([project(7, 'P'), workstream(12, 'W', { parent: 'project:7' }), task(5, 'T', { parent: 'workstream:12' })])
    assert.equal(model.byKey.get('task:5')!.parentKey, 'workstream:12')
    assert.equal(model.byKey.get('workstream:12')!.parentKey, 'project:7')
    assert.deepEqual(model.problems, [])
  })

  it('reads a bare id as the parent when exactly one project or workstream has it', () => {
    const model = read([project(7, 'P'), workstream(12, 'W', { parent: 7 }), task(5, 'T', { parent: '12' })])
    assert.equal(model.byKey.get('workstream:12')!.parentKey, 'project:7')
    assert.equal(model.byKey.get('task:5')!.parentKey, 'workstream:12')
    assert.deepEqual(model.problems, [])
  })

  it('does not guess between a project and a workstream that share an id: the row goes to the top level and it is reported', () => {
    const model = read([project(7, 'P'), workstream(7, 'W', { parent: 'project:7' }), task(5, 'T', { parent: 7 })])
    assert.equal(model.byKey.get('task:5')!.parentKey, null)
    assert.deepEqual(codes(model), ['parent-ambiguous'])
    assert.equal(walk(model).length, 3)
  })

  it('shows a row whose parent is not in the feed at the top level and reports it (a filter can cut a project out)', () => {
    const model = read([task(5, 'T', { parent: 'workstream:99' }), task(6, 'U', { parent: 404 })])
    assert.deepEqual(model.children.get(null), ['task:5', 'task:6'])
    assert.deepEqual(codes(model), ['parent-missing', 'parent-missing'])
  })

  it('refuses a task or a ticket as a parent', () => {
    const model = read([task(5, 'T'), task(6, 'U', { parent: 'task:5' })])
    assert.equal(model.byKey.get('task:6')!.parentKey, null)
    assert.deepEqual(codes(model), ['parent-not-group'])
  })

  it('breaks a row that is its own parent', () => {
    const model = read([project(7, 'P', { parent: 'project:7' })])
    assert.equal(model.byKey.get('project:7')!.parentKey, null)
    assert.deepEqual(codes(model), ['parent-cycle'])
  })

  it('breaks a loop at its first member and leaves the rows that lead into it where they are', () => {
    // A -> B -> A is a loop; X hangs under A. The loop is broken once, at A (first in the feed); X stays under A.
    const model = read([
      project(1, 'A', { parent: 'project:2' }),
      project(2, 'B', { parent: 'project:1' }),
      task(9, 'X', { parent: 'project:1' }),
    ])
    assert.equal(model.byKey.get('project:1')!.parentKey, null, 'A is the member that came first')
    assert.equal(model.byKey.get('project:2')!.parentKey, 'project:1')
    assert.equal(model.byKey.get('task:9')!.parentKey, 'project:1', 'a row that only led into the loop is not moved')
    assert.deepEqual(codes(model), ['parent-cycle'])
    assert.deepEqual(walk(model), ['project:1', 'project:2', 'task:9'])
  })

  it('keeps a task that appears twice as two rows, and drops a group that appears twice', () => {
    const model = read([project(7, 'P'), project(7, 'P again'), workstream(1, 'W', { parent: 7 }), task(5, 'T', { parent: 7 }), task(5, 'T', { parent: 'workstream:1' })])
    assert.deepEqual(model.rows.map((r) => r.key), ['project:7', 'workstream:1', 'task:5', 'task:5#2'])
    assert.deepEqual(codes(model), ['row-duplicate'])
  })

  it('every row of a randomly broken feed appears in the tree exactly once, whatever its parents say', () => {
    // A seeded generator (mulberry32) so a failure can be replayed: the feeds are loops, orphans, self-parents, kinds as parents, bare ids and duplicates.
    let seed = 20261215
    const random = () => {
      seed |= 0
      seed = (seed + 0x6d2b79f5) | 0
      let t = Math.imul(seed ^ (seed >>> 15), 1 | seed)
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296
    }
    for (let round = 0; round < 300; round++) {
      const size = 2 + Math.floor(random() * 14)
      const parents: unknown[] = ['project:1', 'project:2', 'workstream:3', 'workstream:4', 'task:5', 'task:6', 1, 2, 3, 4, 5, 99, 'nonsense', null, null, 'project:99']
      const rows: unknown[] = []
      for (let i = 0; i < size; i++) {
        const pick = parents[Math.floor(random() * parents.length)]
        const id = 1 + Math.floor(random() * 6)
        const kind = random() < 0.5 ? 'project' : random() < 0.5 ? 'workstream' : 'task'
        const row = kind === 'task' ? task(id, `t${i}`, { parent: pick as never, order: Math.floor(random() * 3) }) : kind === 'project' ? project(id, `p${i}`, { parent: pick as never, order: Math.floor(random() * 3) }) : workstream(id, `w${i}`, { parent: pick as never, order: Math.floor(random() * 3) })
        rows.push(row)
      }
      const model = read(rows)
      const visited = walk(model)
      assert.equal(visited.length, model.rows.length, `round ${round}: ${model.rows.length} rows, ${visited.length} reached`)
      assert.equal(new Set(visited).size, visited.length, `round ${round}: a row appears twice`)
      assert.equal(new Set(model.rows.map((r) => r.key)).size, model.rows.length, `round ${round}: keys are unique`)
    }
  })
})

describe('the meta', () => {
  it('falls back to Monday, a Saturday-Sunday weekend and this browser\'s day, and says so', () => {
    const model = normalizeFeed({ rows: [] }, { now: new Date(2026, 11, 22, 23, 30) })
    assert.deepEqual(model.meta, { today: parseDay('2026-12-22'), weekStart: 1, weekendDays: [0, 6], range: null, viewerId: null, viewerPrivileged: null, taskLinksEnabled: false, scope: null, capped: false })
    assert.deepEqual(codes(model), ['meta'])
  })

  it('reads an ISO-numbered weekend and an ISO Sunday week start', () => {
    const model = normalizeFeed({ meta: { today: TODAY, week_start: 7, weekend_days: [6, 7] }, rows: [] })
    assert.equal(model.meta.weekStart, 0)
    assert.deepEqual(model.meta.weekendDays, [0, 6])
    assert.deepEqual(model.problems, [])
  })

  it('reads a weekend that is Friday and Saturday', () => {
    const model = normalizeFeed({ meta: { today: TODAY, weekend_days: [5, 6] }, rows: [] })
    assert.deepEqual(model.meta.weekendDays, [5, 6])
  })

  it('does not accept a today that is not a day, a week start that is not a weekday or a weekend with nothing in it', () => {
    const model = normalizeFeed({ meta: { today: '2026-12-15T00:00:00Z', week_start: 9, weekend_days: ['x'] }, rows: [] }, { now: new Date(2026, 11, 15, 8, 0) })
    assert.equal(model.meta.today, parseDay('2026-12-15'))
    assert.equal(model.meta.weekStart, 1)
    assert.deepEqual(model.meta.weekendDays, [0, 6])
    assert.equal(model.problems.filter((p) => p.code === 'meta').length, 3)
  })

  it('treats the feed\'s switch as on only when it is exactly on', () => {
    assert.equal(normalizeFeed({ meta: { today: TODAY, task_links_enabled: true }, rows: [] }).meta.taskLinksEnabled, true)
    assert.equal(normalizeFeed({ meta: { today: TODAY, task_links_enabled: 'true' }, rows: [] }).meta.taskLinksEnabled, false)
  })
})

describe('an answer that is not a feed', () => {
  it('throws, once, for an answer with no rows or no object at all; a bad row never throws', () => {
    assert.throws(() => normalizeFeed(null), GanttFeedError)
    assert.throws(() => normalizeFeed('rows'), GanttFeedError)
    assert.throws(() => normalizeFeed([]), GanttFeedError)
    assert.throws(() => normalizeFeed({ meta: {} }), GanttFeedError)
    assert.throws(() => normalizeFeed({ rows: {} }), GanttFeedError)
    assert.doesNotThrow(() => normalizeFeed({ rows: [] }))
    assert.doesNotThrow(() => normalizeFeed({ rows: [null, 1, 'x', {}, { kind: 'task' }] }))
  })
})

describe('dependencies', () => {
  const rows = [task(1, 'a', { due: '2026-12-10' }), task(2, 'b', { due: '2026-12-12' })]

  it('reads the endpoints as ids or as objects with an id (the existing routes send objects)', () => {
    const model = read(rows, { dependencies: [{ id: 1, type: 'FS', lag_days: 0, predecessor: { id: 1, title: 'a' }, successor: '2', state: 'ok', implied_date: null }] })
    assert.deepEqual(model.edges, [{ id: '1', type: 'FS', lagDays: 0, predecessorTaskId: '1', successorTaskId: '2', state: 'ok', impliedDate: null }])
  })

  it('reads a lag as a whole number, from a number or a numeric string, negative included', () => {
    const model = read(rows, { dependencies: [
      { id: 1, type: 'FS', lag_days: -2, predecessor: 1, successor: 2, state: 'ok' },
      { id: 2, type: 'ss', lag_days: '3', predecessor: 1, successor: 2, state: 'ok' },
      { id: 3, type: 'FF', lag_days: 1.5, predecessor: 1, successor: 2, state: 'ok' },
    ] })
    assert.deepEqual(model.edges.map((e) => [e.type, e.lagDays]), [['FS', -2], ['SS', 3], ['FF', 0]])
    assert.deepEqual(codes(model), ['edge'])
  })

  it('leaves out an edge with no usable type or endpoint, a self edge and a repeated id', () => {
    const model = read(rows, { dependencies: [
      { id: 1, type: 'XX', predecessor: 1, successor: 2, state: 'ok' },
      { id: 2, type: 'FS', predecessor: 1, state: 'ok' },
      { id: 3, type: 'FS', predecessor: 1, successor: 1, state: 'ok' },
      edge(4, 'FS', 1, 2, 'ok'),
      edge(4, 'FS', 2, 1, 'ok'),
      'nonsense',
    ] })
    assert.deepEqual(model.edges.map((e) => e.id), ['4'])
    assert.equal(codes(model).filter((c) => c === 'edge').length, 5)
  })

  it('draws an edge whose state is unknown as incomplete, never as ok', () => {
    const model = read(rows, { dependencies: [{ id: 1, type: 'FS', predecessor: 1, successor: 2, state: 'fine' }] })
    assert.equal(model.edges[0].state, 'incomplete')
    assert.deepEqual(codes(model), ['edge'])
  })

  it('has no edges when the request did not ask for them', () => {
    assert.deepEqual(read(rows).edges, [])
    assert.deepEqual(codes(read(rows, { dependencies: 'many' })), ['edge'])
  })

  it('reads an implied date only when it is a day', () => {
    const model = read(rows, { dependencies: [{ id: 1, type: 'FS', predecessor: 1, successor: 2, state: 'violated', implied_date: '2026-12-31T00:00:00Z' }] })
    assert.equal(model.edges[0].impliedDate, null)
  })
})

describe('the tray: tasks with no due date', () => {
  it('holds the tasks without a due date, in the order the rows came, and not the finished ones', () => {
    const model = read([
      task(1, 'no dates'),
      task(2, 'dated', { due: '2026-12-10' }),
      task(3, 'start only', { start: '2026-12-10' }),
      task(4, 'done and undated', { status: 'COMPLETED' }),
      ticket(5, 'T', { task: taskFields(6, {}) }),
    ])
    assert.deepEqual(model.unscheduled, ['task:1', 'task:3', 'ticket:5'])
  })

  it('merges the server\'s own list with the rows without repeating anyone, ids as numbers or strings', () => {
    const model = read([task(1, 'a'), task(2, 'b', { due: '2026-12-10' }), task(3, 'c')], { unscheduled: [3, '1', 3] })
    assert.deepEqual(model.unscheduled, ['task:3', 'task:1'], 'the server\'s order first, then any row it did not name')
  })

  it('keeps a task the server lists as unscheduled even though its row carries a due date (the server decides what is on the tray)', () => {
    const model = read([task(2, 'b', { due: '2026-12-10' })], { unscheduled: [2] })
    assert.deepEqual(model.unscheduled, ['task:2'])
  })

  it('adds a task that only the unscheduled list carries to the rows, so it has a place in the tree and a card in the tray', () => {
    const model = read([workstream(12, 'W')], { unscheduled: [{ ...task(77, 'only in the list', { parent: 'workstream:12' }) }] })
    assert.ok(model.byKey.has('task:77'))
    assert.equal(model.byKey.get('task:77')!.parentKey, 'workstream:12')
    assert.deepEqual(model.unscheduled, ['task:77'])
    assert.deepEqual(codes(model), ['unscheduled'])
  })

  it('reports an entry of the list that is nowhere', () => {
    const model = read([task(1, 'a', { due: '2026-12-10' })], { unscheduled: [404, 'nope'] })
    assert.deepEqual(model.unscheduled, [])
    assert.deepEqual(codes(model), ['unscheduled', 'unscheduled'])
  })
})

describe('the producer\'s own shape: GanttFeedService of 15 Dec 2026, field for field', () => {
  const model = normalizeFeed(producerFeed(), { now: NOW })

  it('is read without a single problem, with every row kept once', () => {
    assert.deepEqual(model.problems, [])
    assert.deepEqual(model.rows.map((r) => r.key), [
      'project:7', 'task:520', 'project:31', 'workstream:101', 'task:501', 'task:502', 'task:503', 'task:504', 'task:505', 'task:510',
      'workstream:102', 'task:506', 'task:507', 'task:508', 'task:509', 'ticket:900', 'ticket:901', 'milestone:21',
    ])
  })

  it('builds the tree from the key in `parent` and the number in `position`; the word in `order` (the kind) is not a number and changes nothing', () => {
    assert.deepEqual(model.children.get(null), ['project:7'])
    assert.deepEqual(model.children.get('project:7'), ['task:520', 'project:31'], 'a project\'s own tasks come before its Support Projects, as the producer lists them')
    assert.deepEqual(model.children.get('project:31'), ['workstream:101', 'workstream:102', 'ticket:900', 'ticket:901'])
    assert.deepEqual(model.children.get('workstream:101'), ['task:501', 'task:502', 'task:503', 'task:504', 'task:505', 'task:510'])
    assert.deepEqual(model.children.get('workstream:102'), ['task:506', 'task:507', 'task:508', 'task:509', 'milestone:21'], 'a milestone hangs under the workstream the producer names')
    assert.deepEqual(model.rows.map((r) => r.order), model.rows.map((_, position) => position), 'the order of a row is its position')
  })

  it('takes the key the row says it has, and the `parent` of a child finds its parent by that key, not by kind and id', () => {
    const rows = [
      { ...project(7, 'Main'), key: 'project:main' },
      { ...task(5, 'Under the main project', { parent: 'project:main' }), key: 'task:main-5' },
    ]
    const model = read(rows)
    assert.deepEqual(model.rows.map((r) => r.key), ['project:main', 'task:main-5'])
    assert.equal(model.byKey.get('task:main-5')!.parentKey, 'project:main')
    assert.deepEqual(model.problems, [])
    assert.deepEqual(model.keysByTaskId.get('5'), ['task:main-5'])
  })

  it('puts rows in the order of `position` even when the list arrives shuffled', () => {
    const feedData = producerFeed()
    const shuffled = { ...feedData, rows: [...feedData.rows].reverse() }
    const again = normalizeFeed(shuffled, { now: NOW })
    assert.deepEqual(again.problems.filter((p) => p.code !== 'parent-missing'), [])
    assert.deepEqual(again.children.get('project:31'), ['workstream:101', 'workstream:102', 'ticket:900', 'ticket:901'])
    assert.deepEqual(again.children.get('project:7'), ['task:520', 'project:31'])
  })

  it('reads the meta: an ISO weekend [6, 7] is Saturday and Sunday, the viewer is privileged, the range is the dated extent, Monday starts the week', () => {
    assert.deepEqual(model.meta, {
      today: parseDay(TODAY),
      weekStart: 1,
      weekendDays: [0, 6],
      range: { startDay: parseDay('2026-07-13'), endDay: parseDay('2027-02-26') },
      viewerId: '63',
      viewerPrivileged: true,
      taskLinksEnabled: false,
      scope: null,
      capped: false,
    })
  })

  it('reads a task filed in two projects as ONE row, under its home, with the other project named', () => {
    const row = model.byKey.get('task:520')!
    assert.equal(row.parentKey, 'project:7')
    const t = taskOf(row)!
    assert.deepEqual(t.projectIds, ['7', '31'])
    assert.deepEqual(t.alsoIn, [{ projectId: '31', name: 'HRMS & Task Management Implementation' }])
    assert.equal(t.homeProjectId, '7')
    assert.equal(t.workstreamId, null)
    assert.deepEqual(model.keysByTaskId.get('520'), ['task:520'])
    assert.equal(taskOf(model.byKey.get('task:502')!)!.workstreamId, '101')
    assert.equal(taskOf(model.byKey.get('task:502')!)!.homeProjectId, '31')
  })

  it('reads what a project and a workstream say about themselves: code, counts, the arithmetic of the percentage, late, archived, customer', () => {
    const main = model.byKey.get('project:7')!
    const support = model.byKey.get('project:31')!
    const ws = model.byKey.get('workstream:101')!
    assert.ok(isGroup(main) && isGroup(support) && isGroup(ws))
    if (isGroup(main) && isGroup(support) && isGroup(ws)) {
      assert.deepEqual([main.code, main.overdue, main.archived, main.projectKind, main.customer], ['PRJ-00007', true, false, 'STANDARD', null], 'the main project is past its window')
      assert.deepEqual([support.code, support.overdue, support.progress, support.progressBasis, support.counts], ['PRJ-00031', false, 10, { done: 1, total: 10 }, { tasks: 10, overdue: 2 }])
      assert.deepEqual(support.customer, { id: '77', name: 'Org A' })
      assert.deepEqual([ws.progress, ws.progressBasis, ws.counts, ws.start, ws.due], [17, { done: 1, total: 6 }, { tasks: 6, overdue: null }, '2026-12-01', '2026-12-31'])
      assert.equal(support.canEdit, true)
      assert.equal(ws.canEdit, false)
    }
  })

  it('reads a ticket with its number, organisation and linked task (the row repeats the task\'s dates; the task is the source)', () => {
    const row = model.byKey.get('ticket:900')!
    assert.ok(row.kind === 'ticket')
    if (row.kind === 'ticket') {
      assert.deepEqual([row.title, row.number, row.redacted, row.customer, row.priority], ['Branch switch says the delegate record is inconsistent', 'T-900', false, { id: '77', name: 'Org A' }, 'Medium'])
    }
    const t = taskOf(row)!
    assert.deepEqual([t.taskId, t.due, t.start, t.can.move, t.assignee], ['901', '2026-12-17', null, true, { id: '12', name: 'Meera Joshi', department: null }])
    assert.deepEqual(t.version, { planned_start_date: null, due_date: '2026-12-17' })
    assert.equal(taskOf(model.byKey.get('ticket:901')!), null)
  })

  it('reads a ticket the viewer may not read as "a support ticket": no number, no organisation, no title, and still the bar of its task', () => {
    const hidden = normalizeFeed(producerFeed({ redactTickets: true }), { now: NOW })
    assert.deepEqual(hidden.problems, [])
    const row = hidden.byKey.get('ticket:900')!
    assert.ok(row.kind === 'ticket')
    if (row.kind === 'ticket') assert.deepEqual([row.title, row.number, row.customer, row.redacted], ['Support ticket', null, null, true])
    assert.equal(taskOf(row)!.due, '2026-12-17')
    const other = hidden.byKey.get('ticket:901')!
    assert.ok(other.kind === 'ticket' && other.redacted && other.title === 'Support ticket')
  })

  it('reads a milestone as a point on its due date, with the target date as its version and the producer\'s privilege as its right to move', () => {
    const row = model.byKey.get('milestone:21')!
    assert.ok(row.kind === 'milestone')
    if (row.kind === 'milestone') assert.deepEqual([row.due, row.targetVersion, row.canMove, row.status], ['2027-01-15', '2027-01-15', true, 'UPCOMING'])
  })

  it('reads the two locks as they are written: a finished task and a date a calendar event owns', () => {
    assert.deepEqual(taskOf(model.byKey.get('task:501')!)!.lock, { reason: 'This task is completed. Reopen it first.' })
    assert.deepEqual(taskOf(model.byKey.get('task:509')!)!.lock, { reason: 'The date of this task comes from a calendar event. Change it there, and the task follows.' })
    assert.deepEqual(taskOf(model.byKey.get('task:509')!)!.source, { kind: 'action', type: 'calendar_event', label: 'Calendar event', url: '/module/task-management/task-calendar' })
  })

  it('reads `unscheduled` as the whole rows it is: the same two tasks, once each, and no row twice', () => {
    assert.deepEqual(model.unscheduled, ['task:507', 'task:508'])
    assert.equal(model.rows.filter((r) => r.kind === 'task' && ['507', '508'].includes(r.id)).length, 2)
  })

  it('reads the edges by task id, as strings, with the state and the implied date the producer worked out', () => {
    assert.equal(model.edges.length, 7)
    assert.deepEqual(model.edges[0], { id: '1', type: 'FS', lagDays: 0, predecessorTaskId: '501', successorTaskId: '502', state: 'ok', impliedDate: '2026-12-05' })
    assert.deepEqual(model.edges[4], { id: '5', type: 'SS', lagDays: 6, predecessorTaskId: '502', successorTaskId: '505', state: 'ok', impliedDate: '2026-12-13' })
    assert.deepEqual(model.edges[5], { id: '6', type: 'FS', lagDays: 0, predecessorTaskId: '505', successorTaskId: '510', state: 'violated', impliedDate: '2026-12-31' })
  })

  it('does not change what it was given', () => {
    assert.doesNotThrow(() => normalizeFeed(deepFreeze(producerFeed()), { now: NOW }))
  })
})
