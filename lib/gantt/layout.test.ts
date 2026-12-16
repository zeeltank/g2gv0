import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay } from './dates'
import { feed, milestone, producerFeed, project, scenarioFeed, task, TODAY, workstream } from './fixtures'
import {
  BAR_HEIGHT,
  DIAMOND_SIZE,
  HANDLE_WIDTH,
  HIT_SIZE,
  MIN_BAR_FOR_HANDLES,
  ROW_HEIGHT,
  ancestorKeys,
  describeRow,
  dueText,
  isOverdueOn,
  layoutFeed,
  rowAt,
  visibleKeys,
  type GanttLayout,
  type LayoutRow,
} from './layout'
import { normalizeFeed, type DateWindow, type GanttFeed } from './model'
import { layoutEdges } from './deps'
import { createTimeline, type GanttScale, type Timeline } from './scale'

/**
 * Layout (WP-B3, 15 Dec 2026): the visible rows, the shapes on the timeline, the flags, the tray.
 *
 * The expected numbers are worked out by hand from the scenario: the day scale is 40 px a day, the timeline starts on Tuesday 1 Dec 2026, so a day's column starts at
 * (day - 1 Dec) * 40. Row `n` starts at n * 32.
 */

const NOW = new Date(2026, 11, 15, 12, 0)
const d = (text: string): number => parseDay(text) as number

function timeline(scale: GanttScale = 'day', from = '2026-12-01', to = '2027-01-31', pxPerDay?: number): Timeline {
  return createTimeline({ scale, startDay: d(from), endDay: d(to), pxPerDay })
}

const model = normalizeFeed(scenarioFeed(), { now: NOW })
const day = layoutFeed(model, { timeline: timeline() })
const row = (layout: GanttLayout, key: string): LayoutRow => {
  const found = layout.byKey.get(key)
  assert.ok(found, `${key} is visible`)
  return found as LayoutRow
}

describe('the visible rows', () => {
  it('lists every row in tree order with its depth, and nothing is hidden when nothing is collapsed', () => {
    assert.deepEqual(
      visibleKeys(model).map((v) => `${v.depth}:${v.key}`),
      [
        '0:project:7', '1:project:31', '2:workstream:101', '3:task:501', '3:task:502', '3:task:503', '3:task:504', '3:task:505', '3:task:510', '3:task:520',
        '2:workstream:102', '3:task:506', '3:task:507', '3:task:508', '3:task:509', '3:milestone:21', '3:ticket:900', '3:ticket:901', '1:task:520#2',
      ],
    )
    assert.equal(day.rows.length, 19)
    assert.equal(day.height, 19 * ROW_HEIGHT)
  })

  it('hides what is inside a folded group, keeps the group itself, and moves the rows below up', () => {
    const folded = layoutFeed(model, { timeline: timeline(), collapsed: new Set(['workstream:101']) })
    assert.equal(folded.rows.length, 12)
    assert.equal(folded.byKey.has('task:502'), false)
    const group = row(folded, 'workstream:101')
    assert.equal(group.hasChildren, true)
    assert.equal(group.expanded, false)
    assert.equal(row(folded, 'workstream:102').index, 3)
    assert.equal(row(folded, 'workstream:102').y, 3 * ROW_HEIGHT)
    assert.equal(row(day, 'workstream:101').expanded, true)
  })

  it('folding a project hides every level under it', () => {
    const folded = layoutFeed(model, { timeline: timeline(), collapsed: new Set(['project:31']) })
    assert.deepEqual(folded.rows.map((r) => r.key), ['project:7', 'project:31', 'task:520#2'])
  })

  it('a folded group draws the same summary as an open one (the work under it does not stop existing)', () => {
    const folded = layoutFeed(model, { timeline: timeline(), collapsed: new Set(['workstream:101']) })
    const a = row(folded, 'workstream:101').geometry
    const b = row(day, 'workstream:101').geometry
    assert.ok(a.type === 'summary' && b.type === 'summary')
    if (a.type === 'summary' && b.type === 'summary') {
      assert.equal(a.rect.x, b.rect.x)
      assert.equal(a.rect.width, b.rect.width)
    }
  })

  it('names the rows above a row, nearest first', () => {
    assert.deepEqual(ancestorKeys(model, 'task:502'), ['workstream:101', 'project:31', 'project:7'])
    assert.deepEqual(ancestorKeys(model, 'project:7'), [])
    assert.deepEqual(ancestorKeys(model, 'nothing'), [])
  })

  it('finds the row at a height, and none above, below or at nothing', () => {
    assert.equal(rowAt(day, 0)?.key, 'project:7')
    assert.equal(rowAt(day, 31.9)?.key, 'project:7')
    assert.equal(rowAt(day, 32)?.key, 'project:31')
    assert.equal(rowAt(day, 19 * 32 - 0.1)?.key, 'task:520#2')
    assert.equal(rowAt(day, 19 * 32), null)
    assert.equal(rowAt(day, -1), null)
    assert.equal(rowAt(day, Number.NaN), null)
  })
})

describe('bars: a task with a start and a due date', () => {
  it('runs from the left edge of its first day to the right edge of its last: one day is one column', () => {
    const r = row(day, 'task:502')
    assert.equal(r.index, 4)
    assert.equal(r.y, 128)
    assert.equal(r.geometry.type, 'bar')
    if (r.geometry.type !== 'bar') return
    assert.deepEqual(r.geometry.rect, { x: 240, y: 128 + 6, width: 200, height: BAR_HEIGHT })
    assert.equal(r.geometry.startDay, d('2026-12-07'))
    assert.equal(r.geometry.endDay, d('2026-12-11'))
    assert.deepEqual(r.anchors, { left: 240, right: 440, y: 128 + 16 })
  })

  it('is two days wide for a two-day task and fills only the days it covers', () => {
    const r = row(day, 'task:510')
    assert.ok(r.geometry.type === 'bar')
    if (r.geometry.type === 'bar') assert.deepEqual([r.geometry.rect.x, r.geometry.rect.width], [27 * 40, 80])
  })

  it('draws a start that equals the due date as a one-column bar, not a diamond (261 of the real 278 two-date tasks)', () => {
    const one = normalizeFeed(feed([task(1, 'one day', { start: '2026-12-10', due: '2026-12-10' })]), { now: NOW })
    const r = row(layoutFeed(one, { timeline: timeline() }), 'task:1')
    assert.ok(r.geometry.type === 'bar')
    if (r.geometry.type === 'bar') assert.equal(r.geometry.rect.width, 40)
    assert.equal(r.inverted, false, 'a start on the due date is not a start after it')
  })

  it('has a hit area at least 24 wide and a full row tall, even for a bar five pixels wide', () => {
    const month = layoutFeed(model, { timeline: timeline('month', '2026-12-01', '2027-03-31') })
    const r = row(month, 'task:501')
    assert.ok(r.geometry.type === 'bar')
    if (r.geometry.type !== 'bar') return
    assert.equal(r.geometry.rect.width, 20, 'four days at 5 px')
    assert.equal(r.geometry.hit.width, HIT_SIZE)
    assert.equal(r.geometry.hit.height, ROW_HEIGHT)
    assert.equal(r.geometry.hit.x, r.geometry.rect.x - 2, 'centred on the bar')
    const oneDay = layoutFeed(normalizeFeed(feed([task(1, 'x', { start: '2026-12-10', due: '2026-12-10' })]), { now: NOW }), { timeline: timeline('month', '2026-12-01', '2027-03-31') })
    const tiny = row(oneDay, 'task:1')
    assert.ok(tiny.geometry.type === 'bar')
    if (tiny.geometry.type === 'bar') {
      assert.equal(tiny.geometry.rect.width, 5)
      assert.equal(tiny.geometry.hit.width, 24)
      assert.equal(tiny.geometry.hit.x + 12, tiny.geometry.rect.x + 2.5, 'the centre of the hit area is the centre of the bar')
    }
  })

  it('offers the two resize zones only when the bar is wide enough to leave room to grab its body', () => {
    const r = row(day, 'task:502')
    assert.ok(r.geometry.type === 'bar')
    if (r.geometry.type !== 'bar') return
    assert.deepEqual(r.geometry.handles.start, { x: 240, y: 128, width: HANDLE_WIDTH, height: ROW_HEIGHT })
    assert.deepEqual(r.geometry.handles.end, { x: 240 + 200 - HANDLE_WIDTH, y: 128, width: HANDLE_WIDTH, height: ROW_HEIGHT })
    assert.equal(MIN_BAR_FOR_HANDLES, 36)
    // 5 px a day: a 10-day bar is 50 px (handles), a 2-day bar is 10 px (none), and both of these tasks may be moved.
    const month = layoutFeed(model, { timeline: timeline('month', '2026-12-01', '2027-03-31') })
    const wide = row(month, 'task:505').geometry
    const narrow = row(month, 'task:510').geometry
    assert.ok(wide.type === 'bar' && narrow.type === 'bar')
    if (wide.type === 'bar' && narrow.type === 'bar') {
      assert.notEqual(wide.handles.start, null)
      assert.equal(narrow.handles.start, null)
      assert.equal(narrow.handles.end, null)
    }
    // 35 px is just under the limit, 36 just at it.
    const edge = (days: number) => {
      const one = normalizeFeed(feed([task(1, 'x', { start: '2026-12-01', due: `2026-12-${String(days).padStart(2, '0')}` })]), { now: NOW })
      const g = row(layoutFeed(one, { timeline: timeline('day', '2026-12-01', '2026-12-31', 3.6) }), 'task:1').geometry
      assert.ok(g.type === 'bar')
      return g.type === 'bar' ? g.handles.start : undefined
    }
    assert.equal(edge(9), null, '9 days at 3.6 px is 32.4 px')
    assert.notEqual(edge(10), null, '10 days at 3.6 px is 36 px')
  })

  it('offers no resize zone on a bar that cannot be moved (a finished task, a locked date)', () => {
    const done = row(day, 'task:501')
    assert.ok(done.geometry.type === 'bar')
    if (done.geometry.type === 'bar') assert.deepEqual(done.geometry.handles, { start: null, end: null })
    assert.deepEqual(done.moveability, { canMove: false, reason: 'This task is completed. Reopen it first to change its dates.' })
  })

  it('says how far a bar runs past the ends of the timeline, and keeps its true position', () => {
    const cut = layoutFeed(model, { timeline: timeline('day', '2026-12-10', '2026-12-25') })
    const left = row(cut, 'task:501').geometry
    const right = row(cut, 'task:505').geometry
    const inside = row(cut, 'task:502').geometry
    assert.ok(left.type === 'bar' && right.type === 'bar' && inside.type === 'bar')
    if (left.type === 'bar' && right.type === 'bar' && inside.type === 'bar') {
      assert.deepEqual([left.clipsLeft, left.clipsRight, left.rect.x], [true, false, -9 * 40])
      assert.deepEqual([right.clipsLeft, right.clipsRight], [false, true])
      assert.deepEqual([inside.clipsLeft, inside.clipsRight], [true, false], '7 to 11 Dec starts before 10 Dec')
    }
  })

  it('draws a start that is after the due date between the two, and flags it', () => {
    const odd = normalizeFeed(feed([task(1, 'wrong way round', { start: '2026-12-20', due: '2026-12-10' })]), { now: NOW })
    const r = row(layoutFeed(odd, { timeline: timeline() }), 'task:1')
    assert.equal(r.inverted, true)
    assert.ok(r.geometry.type === 'bar')
    if (r.geometry.type === 'bar') {
      assert.deepEqual([r.geometry.startDay, r.geometry.endDay], [d('2026-12-10'), d('2026-12-20')])
      assert.deepEqual([r.geometry.rect.x, r.geometry.rect.width], [9 * 40, 11 * 40])
    }
    assert.equal(row(day, 'task:502').inverted, false)
  })
})

describe('deadline markers: a task with only a due date', () => {
  it('is a diamond centred on its due day, with a 24-wide hit area and an add-a-start zone to the left', () => {
    const r = row(day, 'task:503')
    assert.equal(r.geometry.type, 'deadline')
    if (r.geometry.type !== 'deadline') return
    assert.equal(r.geometry.day, d('2026-12-14'))
    assert.equal(r.geometry.centerX, 13 * 40 + 20)
    assert.equal(r.geometry.centerY, 5 * 32 + 16)
    assert.deepEqual(r.geometry.rect, { x: 533, y: 5 * 32 + 16 - 7, width: DIAMOND_SIZE, height: DIAMOND_SIZE })
    assert.deepEqual(r.geometry.hit, { x: 528, y: 160, width: 24, height: 32 })
    assert.deepEqual(r.geometry.addStart, { x: 504, y: 160, width: 24, height: 32 })
    assert.deepEqual(r.anchors, { left: 533, right: 547, y: 176 })
  })

  it('keeps the hit area at 24 whatever the scale', () => {
    for (const scale of ['day', 'week', 'month'] as const) {
      const g = row(layoutFeed(model, { timeline: timeline(scale, '2026-12-01', '2027-03-31') }), 'task:503').geometry
      assert.ok(g.type === 'deadline')
      if (g.type === 'deadline') assert.equal(g.hit.width, 24, scale)
    }
  })

  it('has no add-a-start zone when the task cannot be moved', () => {
    const locked = normalizeFeed(feed([task(1, 'x', { due: '2026-12-10', can: { move: false, edit: true, link: true } })]), { now: NOW })
    const g = row(layoutFeed(locked, { timeline: timeline() }), 'task:1').geometry
    assert.ok(g.type === 'deadline')
    if (g.type === 'deadline') assert.equal(g.addStart, null)
  })
})

describe('the tray: tasks with no due date', () => {
  it('lists them with where they sit, who has them and whether a drop is allowed; a start with no due date is shown', () => {
    assert.deepEqual(day.unscheduled.map((u) => [u.key, u.taskId, u.title, u.assigneeName, u.start]), [
      ['task:507', '507', 'Set reporting lines', 'Ravi Shah', null],
      ['task:508', '508', 'Check the directory in the browser', 'Ravi Shah', '2027-01-11'],
    ])
    assert.deepEqual(day.unscheduled[0].path, ['G2G', 'HRMS & Task Management Implementation', 'Verify and hand over'])
    assert.deepEqual(day.unscheduled[0].moveability, { canMove: true, reason: null })
    assert.equal(row(day, 'task:507').geometry.type, 'none')
    assert.deepEqual(row(day, 'task:508').geometry, { type: 'none', reason: 'unscheduled' }, 'a start with no due date draws nothing')
  })

  it('lists a task that cannot be moved with the reason, so a drop is refused with a sentence', () => {
    const locked = normalizeFeed(feed([task(1, 'x', { can: { move: false, edit: true, link: true } })]), { now: NOW })
    assert.deepEqual(layoutFeed(locked, { timeline: timeline() }).unscheduled[0].moveability, { canMove: false, reason: 'You cannot change the dates of this task.' })
  })

  it('stays in the tray while it is folded away under a group', () => {
    const folded = layoutFeed(model, { timeline: timeline(), collapsed: new Set(['workstream:102']) })
    assert.deepEqual(folded.unscheduled.map((u) => u.key), ['task:507', 'task:508'])
  })

  it('leaves the tray the moment a move gives the task a due date, and becomes a diamond', () => {
    const shown = new Map<string, DateWindow>([['507', { start: null, due: '2027-01-12' }]])
    const next = layoutFeed(model, { timeline: timeline(), shown })
    assert.deepEqual(next.unscheduled.map((u) => u.key), ['task:508'])
    const r = row(next, 'task:507')
    assert.equal(r.geometry.type, 'deadline')
    assert.equal(r.fromOverlay, true)
  })
})

describe('milestones, tickets and groups', () => {
  it('draws a milestone as a point on its date, with its own may-it-move answer', () => {
    const r = row(day, 'milestone:21')
    assert.equal(r.geometry.type, 'milestone')
    if (r.geometry.type === 'milestone') {
      assert.equal(r.geometry.centerX, (d('2027-01-15') - d('2026-12-01')) * 40 + 20)
      assert.equal(r.geometry.hit.width, 24)
    }
    assert.deepEqual(r.moveability, { canMove: true, reason: null })
    const fixed = normalizeFeed(feed([milestone(1, 'Fixed', '2026-12-20', { move: false })]), { now: NOW })
    assert.deepEqual(row(layoutFeed(fixed, { timeline: timeline() }), 'milestone:1').moveability, { canMove: false, reason: 'You cannot change the date of this milestone.' })
    const held = normalizeFeed(feed([{ ...milestone(1, 'Held', '2026-12-20'), lock: { reason: 'The date comes from the contract.' } }]), { now: NOW })
    assert.deepEqual(row(layoutFeed(held, { timeline: timeline() }), 'milestone:1').moveability, { canMove: false, reason: 'The date comes from the contract.' }, 'a locked milestone says why')
    const done = normalizeFeed(feed([milestone(1, 'Done', '2026-12-20', { status: 'COMPLETED' })]), { now: NOW })
    assert.equal(row(layoutFeed(done, { timeline: timeline() }), 'milestone:1').moveability?.canMove, false)
    assert.equal(row(layoutFeed(done, { timeline: timeline() }), 'milestone:1').completed, true)
  })

  it('draws a ticket\'s linked task on the ticket\'s own row, and nothing for a ticket without one', () => {
    const withTask = row(day, 'ticket:900')
    assert.equal(withTask.geometry.type, 'deadline')
    if (withTask.geometry.type === 'deadline') assert.equal(withTask.geometry.day, d('2026-12-17'))
    assert.equal(withTask.taskId, '901')
    assert.deepEqual(row(day, 'ticket:901').geometry, { type: 'none', reason: 'no-task' })
    assert.equal(row(day, 'ticket:901').taskId, null)
    assert.equal(day.byTaskId.get('901')?.key, 'ticket:900')
  })

  it('draws a group from its earliest dated work to its latest, with its own window beside it', () => {
    const ws = row(day, 'workstream:101').geometry
    assert.equal(ws.type, 'summary')
    if (ws.type !== 'summary') return
    assert.equal(ws.basis, 'work')
    assert.deepEqual([ws.startDay, ws.endDay], [d('2026-12-01'), d('2026-12-30')])
    assert.deepEqual([ws.rect.x, ws.rect.width], [0, 30 * 40])
    assert.deepEqual(ws.window && [ws.window.x, ws.window.width], [0, 31 * 40], 'the workstream\'s window ends on 31 Dec')

    const top = row(day, 'project:31').geometry
    assert.ok(top.type === 'summary')
    if (top.type === 'summary') assert.deepEqual([top.startDay, top.endDay], [d('2026-12-01'), d('2027-01-15')], 'the union of both workstreams, milestone included')
  })

  it('includes the work of a ticket and of a second row of the same task in the summary', () => {
    const g = row(day, 'workstream:102').geometry
    assert.ok(g.type === 'summary')
    if (g.type === 'summary') assert.deepEqual([g.startDay, g.endDay], [d('2026-12-17'), d('2027-01-15')], 'from the ticket\'s task (17 Dec) to the milestone')
  })

  it('shows the group\'s own window when it has no dated work, and nothing when it has neither', () => {
    const rows = [project(1, 'empty', { start: '2026-12-01', due: '2026-12-31' }), project(2, 'nothing'), project(3, 'half a window', { start: '2026-12-01' })]
    const only = layoutFeed(normalizeFeed(feed(rows), { now: NOW }), { timeline: timeline() })
    const first = row(only, 'project:1').geometry
    assert.ok(first.type === 'summary')
    if (first.type === 'summary') assert.deepEqual([first.basis, first.rect.x, first.rect.width], ['window', 0, 31 * 40])
    assert.deepEqual(row(only, 'project:2').geometry, { type: 'none', reason: 'no-dates' })
    assert.deepEqual(row(only, 'project:3').geometry, { type: 'none', reason: 'no-dates' }, 'a window with one end is not a window')
  })

  it('has no extent for a feed with nothing dated, and the extent of the work (not of the project windows) otherwise', () => {
    assert.deepEqual(day.extent, { startDay: d('2026-12-01'), endDay: d('2027-01-15') })
    const none = layoutFeed(normalizeFeed(feed([project(1, 'p', { start: '2026-01-01', due: '2026-02-01' })]), { now: NOW }), { timeline: timeline() })
    assert.equal(none.extent, null)
  })
})

describe('flags', () => {
  it('flags a row that is outside the dates of its project, and never the project with no window or a row inside it (DT-21: a soft note)', () => {
    assert.equal(row(day, 'task:520#2').outsideWindow, true, '16 Dec is after G2G\'s window ended on 5 Sep')
    assert.equal(row(day, 'project:31').outsideWindow, true, 'the Support Project runs past its main project\'s window')
    assert.equal(row(day, 'project:7').outsideWindow, false, 'a main project has nothing above it')
    for (const key of ['task:501', 'task:502', 'task:505', 'workstream:101', 'workstream:102', 'task:506', 'milestone:21']) assert.equal(row(day, key).outsideWindow, false, key)
    const noWindow = normalizeFeed(feed([project(1, 'p'), task(2, 't', { parent: 'project:1', due: '2026-12-10' })]), { now: NOW })
    assert.equal(row(layoutFeed(noWindow, { timeline: timeline() }), 'task:2').outsideWindow, false, 'a project with no window (SP-23) flags nothing')
  })

  it('checks only the end a project window has', () => {
    const startOnly = normalizeFeed(feed([project(1, 'p', { start: '2026-12-10' }), task(2, 'early', { parent: 'project:1', due: '2026-12-05' }), task(3, 'late', { parent: 'project:1', due: '2027-06-01' })]), { now: NOW })
    const l = layoutFeed(startOnly, { timeline: timeline() })
    assert.equal(row(l, 'task:2').outsideWindow, true)
    assert.equal(row(l, 'task:3').outsideWindow, false)
  })

  it('uses the server\'s overdue flag, and the Task Calendar\'s rule once a move has changed the dates', () => {
    assert.equal(row(day, 'task:502').overdue, true)
    assert.equal(row(day, 'task:503').overdue, true)
    assert.equal(row(day, 'task:501').overdue, false)
    assert.equal(row(day, 'task:504').overdue, false)
    const moved = layoutFeed(model, { timeline: timeline(), shown: new Map([['502', { start: '2026-12-14', due: '2026-12-18' }]]) })
    assert.equal(row(moved, 'task:502').overdue, false, 'moved past today: no longer late')
    const late = layoutFeed(model, { timeline: timeline(), shown: new Map([['504', { start: null, due: '2026-12-10' }]]) })
    assert.equal(row(late, 'task:504').overdue, true, 'moved before today: late')
  })

  it('applies the overdue rule: not finished, not on hold, and the last day before today', () => {
    const today = d('2026-12-15')
    assert.equal(isOverdueOn('PENDING', { start: null, due: '2026-12-14' }, today), true)
    assert.equal(isOverdueOn('PENDING', { start: null, due: '2026-12-15' }, today), false, 'due today is not late')
    assert.equal(isOverdueOn('PENDING', { start: '2026-12-10', due: '2026-12-16' }, today), false, 'still running')
    assert.equal(isOverdueOn('PENDING', { start: '2026-12-10', due: '2026-12-12' }, today), true)
    assert.equal(isOverdueOn('COMPLETED', { start: null, due: '2026-12-01' }, today), false)
    assert.equal(isOverdueOn('completed', { start: null, due: '2026-12-01' }, today), false)
    assert.equal(isOverdueOn('ON HOLD', { start: null, due: '2026-12-01' }, today), false)
    assert.equal(isOverdueOn('IN-PROGRESS', { start: null, due: null }, today), false, 'no date, never late')
    assert.equal(isOverdueOn('PENDING', { start: '2026-12-20', due: '2026-12-10' }, today), false, 'an inverted window ends on its later day')
  })

  it('marks a finished task, and shows the other projects a task is filed in (D2)', () => {
    assert.equal(row(day, 'task:501').completed, true)
    assert.equal(row(day, 'task:502').completed, false)
    assert.deepEqual(row(day, 'task:520').alsoIn, [{ projectId: '7', title: 'G2G' }])
    assert.deepEqual(row(day, 'task:520#2').alsoIn, [{ projectId: '31', title: 'HRMS & Task Management Implementation' }])
    assert.deepEqual(row(day, 'task:502').alsoIn, [])
    const orphan = normalizeFeed(feed([task(1, 'x', { due: '2026-12-10', project_ids: [31, 99] })]), { now: NOW })
    assert.deepEqual(row(layoutFeed(orphan, { timeline: timeline() }), 'task:1').alsoIn, [{ projectId: '31', title: null }, { projectId: '99', title: null }], 'a project the feed does not carry has no name')
  })

  it('says a locked bar is locked, with the server\'s reason', () => {
    assert.deepEqual(row(day, 'task:509').moveability, { canMove: false, reason: 'The date is set by a calendar event.' })
    assert.equal(row(day, 'task:509').geometry.type, 'deadline')
  })
})

describe('dates that a pending move shows instead of the stored ones', () => {
  it('moves the bar, in every row of the task, and the group above it', () => {
    const shown = new Map<string, DateWindow>([['505', { start: '2027-01-11', due: '2027-01-20' }], ['520', { start: null, due: '2026-12-23' }]])
    const moved = layoutFeed(model, { timeline: timeline(), shown })
    const bar = row(moved, 'task:505')
    assert.equal(bar.fromOverlay, true)
    assert.ok(bar.geometry.type === 'bar')
    if (bar.geometry.type === 'bar') assert.deepEqual([bar.geometry.rect.x, bar.geometry.rect.width], [41 * 40, 400])
    assert.deepEqual(bar.shown, { start: '2027-01-11', due: '2027-01-20' })
    for (const key of ['task:520', 'task:520#2']) {
      const g = row(moved, key).geometry
      assert.ok(g.type === 'deadline', key)
      if (g.type === 'deadline') assert.equal(g.day, d('2026-12-23'), key)
    }
    const group = row(moved, 'workstream:101').geometry
    assert.ok(group.type === 'summary')
    if (group.type === 'summary') assert.equal(group.endDay, d('2027-01-20'), 'the summary follows the work')
    assert.equal(row(day, 'task:505').fromOverlay, false)
  })

  it('does not change the model it was given', () => {
    const before = JSON.stringify([...model.byKey.values()])
    layoutFeed(model, { timeline: timeline(), shown: new Map([['505', { start: '2027-01-11', due: '2027-01-20' }]]), collapsed: new Set(['project:31']) })
    assert.equal(JSON.stringify([...model.byKey.values()]), before)
  })
})

describe('the Today marker', () => {
  it('is on the feed\'s own today, or absent when today is not on the timeline', () => {
    assert.equal(day.today?.x, 14 * 40)
    assert.equal(layoutFeed(model, { timeline: timeline('day', '2027-01-01', '2027-01-31') }).today, null)
    const other = layoutFeed(model, { timeline: timeline(), today: d('2026-12-20') })
    assert.equal(other.today?.x, 19 * 40, 'a caller can hold the day')
  })
})

describe('what a screen reader says for a row', () => {
  const today = d(TODAY)
  const say = (key: string, layout: GanttLayout = day) => describeRow(row(layout, key), today)

  it('names the task, its days, how far along, how late, and who', () => {
    assert.equal(say('task:502'), 'Create institutes, centres, departments, 7 to 11 Dec, 40 percent, overdue 4 days, assigned to Ravi Shah')
    assert.equal(say('task:503'), 'Dry run, due 14 Dec, 0 percent, overdue 1 day, assigned to Ravi Shah')
    assert.equal(say('task:504'), 'Rehearse in a rolled-back transaction, due 18 Dec, 0 percent, assigned to Ravi Shah')
  })

  it('says completed instead of a percentage, and says why a bar is locked', () => {
    assert.equal(say('task:501'), 'Clean the source workbook, 1 to 4 Dec, completed, assigned to Ravi Shah')
    assert.equal(say('task:509'), 'Calendar-owned date, due 8 Jan 2027, 0 percent, assigned to Ravi Shah, locked: The date is set by a calendar event.')
  })

  it('names the other projects, a ticket with its number, a milestone and a task without a date', () => {
    assert.equal(say('task:520'), 'Shared kick-off, due 16 Dec, 0 percent, assigned to Ravi Shah, also in G2G')
    assert.equal(say('ticket:900'), 'Ticket T-900 Branch switch says the delegate record is inconsistent, due 17 Dec, 0 percent, assigned to Meera Joshi')
    assert.equal(say('ticket:901'), 'Ticket T-901 Placeholder e-mails need real values, no task yet')
    assert.equal(say('milestone:21'), 'Go live, milestone, 15 Jan 2027, upcoming')
    assert.equal(say('task:507'), 'Set reporting lines, no date, 0 percent, assigned to Ravi Shah')
  })

  it('says a group\'s span, and when it is outside its project\'s dates', () => {
    assert.equal(say('workstream:101'), 'Prepare, 1 to 30 Dec')
    assert.equal(say('project:31'), 'HRMS & Task Management Implementation, 1 Dec 2026 to 15 Jan 2027, outside the project dates')
  })

  it('says when the dates are the wrong way round', () => {
    const odd = normalizeFeed(feed([task(1, 'Odd', { start: '2026-12-20', due: '2026-12-10' })]), { now: NOW })
    assert.equal(say('task:1', layoutFeed(odd, { timeline: timeline() })), 'Odd, 10 to 20 Dec, 0 percent, assigned to Ravi Shah, the start is after the due date')
  })

  it('writes the due date of a card, or No date', () => {
    assert.equal(dueText({ start: null, due: '2026-12-22' }), '22 Dec')
    assert.equal(dueText({ start: '2026-12-01', due: null }), 'No date')
    assert.equal(dueText(null), 'No date')
    assert.equal(dueText({ start: null, due: 'garbage' }), 'No date')
  })
})

describe('geometry holds for any timeline: bars and diamonds sit on the columns the scale says', () => {
  it('puts every task\'s shape on the columns of its days, at every width of a day', () => {
    const feedModel: GanttFeed = model
    for (const px of [1, 3.37, 5, 16, 40, 64]) {
      const t = createTimeline({ scale: 'day', startDay: d('2026-11-15'), endDay: d('2027-02-28'), pxPerDay: px })
      const layout = layoutFeed(feedModel, { timeline: t })
      for (const r of layout.rows) {
        const g = r.geometry
        if (g.type === 'bar') {
          assert.ok(Math.abs(g.rect.x - (g.startDay - t.startDay) * px) < 1e-9, `${r.key} x at ${px}`)
          assert.ok(Math.abs(g.rect.width - (g.endDay - g.startDay + 1) * px) < 1e-9, `${r.key} width at ${px}`)
        } else if (g.type === 'deadline' || g.type === 'milestone') {
          assert.ok(Math.abs(g.centerX - ((g.day - t.startDay) * px + px / 2)) < 1e-9, `${r.key} centre at ${px}`)
          assert.equal(g.centerY, r.y + ROW_HEIGHT / 2)
        }
        assert.equal(r.y, r.index * ROW_HEIGHT)
        assert.equal(r.geometry.type === 'none', r.anchors === null)
      }
    }
  })
})

describe('the producer\'s own feed on the timeline', () => {
  const real = normalizeFeed(producerFeed(), { now: NOW })
  const laid = layoutFeed(real, { timeline: timeline() })
  const say = (key: string, layout: GanttLayout = laid) => describeRow(row(layout, key), d(TODAY))

  it('shows the rows in the producer\'s display order: a project\'s own task, then its Support Project, its workstreams, its tickets', () => {
    assert.deepEqual(laid.rows.map((r) => r.key), [
      'project:7', 'task:520', 'project:31', 'workstream:101', 'task:501', 'task:502', 'task:503', 'task:504', 'task:505', 'task:510',
      'workstream:102', 'task:506', 'task:507', 'task:508', 'task:509', 'milestone:21', 'ticket:900', 'ticket:901',
    ])
    assert.equal(row(laid, 'task:520').y, 32)
  })

  it('names the other project of a task filed in two from the feed itself, and flags it as outside the main project\'s dates', () => {
    assert.deepEqual(row(laid, 'task:520').alsoIn, [{ projectId: '31', title: 'HRMS & Task Management Implementation' }])
    assert.equal(row(laid, 'task:520').outsideWindow, true)
    assert.equal(say('task:520'), 'Shared kick-off, due 16 Dec, 0 percent, assigned to Ravi Shah, outside the project dates, also in HRMS & Task Management Implementation')
    assert.equal(row(laid, 'task:520').geometry.type, 'deadline')
  })

  it('draws the Support Project from the dated work under it, and the milestone and the ticket\'s task inside it', () => {
    const g = row(laid, 'project:31').geometry
    assert.ok(g.type === 'summary')
    if (g.type === 'summary') assert.deepEqual([g.startDay, g.endDay], [d('2026-12-01'), d('2027-01-15')])
    assert.equal(row(laid, 'ticket:900').geometry.type, 'deadline')
    assert.equal(row(laid, 'milestone:21').geometry.type, 'milestone')
    assert.deepEqual(laid.extent, { startDay: d('2026-12-01'), endDay: d('2027-01-15') })
  })

  it('names the other project from `also_in` when that project is not among the rows at all (the scope was one project)', () => {
    const full = producerFeed()
    // Draw project 31 alone: the rows of project 7 are not in the answer, but the shared task still says where else it is filed.
    const kept = full.rows.filter((r) => r.key !== 'project:7' && r.key !== 'task:520')
    const shared = { ...(full.rows.find((r) => r.key === 'task:520') as unknown as Record<string, unknown>), parent: 'workstream:101', project_id: '31', also_in: [{ id: '7', name: 'G2G' }], project_ids: ['7', '31'] }
    const alone = normalizeFeed({ ...full, rows: [...kept.map((r) => (r.key === 'project:31' ? { ...r, parent: null } : r)), shared] }, { now: NOW })
    const lay = layoutFeed(alone, { timeline: timeline() })
    assert.equal(alone.byKey.has('project:7'), false)
    assert.deepEqual(row(lay, 'task:520').alsoIn, [{ projectId: '7', title: 'G2G' }])
  })

  it('puts the two undated tasks in the tray and leaves the finished and the calendar-owned bars locked, with the producer\'s sentences', () => {
    assert.deepEqual(laid.unscheduled.map((u) => u.key), ['task:507', 'task:508'])
    assert.deepEqual(laid.unscheduled[0].path, ['G2G', 'HRMS & Task Management Implementation', 'Verify and hand over'])
    assert.deepEqual(row(laid, 'task:509').moveability, { canMove: false, reason: 'The date of this task comes from a calendar event. Change it there, and the task follows.' })
    assert.equal(row(laid, 'task:501').moveability?.canMove, false)
  })

  it('draws every edge the producer sent, in the state it worked out', () => {
    const lines = layoutEdges(real, laid)
    assert.deepEqual(lines.map((l) => [l.edge.id, l.state]), [['1', 'ok'], ['2', 'incomplete'], ['3', 'incomplete'], ['4', 'ok'], ['5', 'ok'], ['6', 'violated'], ['7', 'incomplete']])
    assert.equal(lines[5].route.shape, 'around')
  })

  it('says a ticket the viewer may not read as a hidden support ticket, and still names what is on its bar', () => {
    const hidden = normalizeFeed(producerFeed({ redactTickets: true }), { now: NOW })
    const lay = layoutFeed(hidden, { timeline: timeline() })
    assert.equal(say('ticket:900', lay), 'Support ticket, details hidden, due 17 Dec, 0 percent, assigned to Meera Joshi')
    assert.equal(say('ticket:901', lay), 'Support ticket, details hidden, no task yet')
  })
})
