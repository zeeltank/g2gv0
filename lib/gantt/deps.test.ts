import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { DependencyType } from '@/types/task-management'
import { formatDay, parseDay, type Day } from './dates'
import {
  ROUTE_STUB,
  anchorFieldOf,
  describeEdge,
  edgeState,
  impliedDay,
  MAX_BATCH_MOVES,
  fitsInOneBatch,
  layoutEdges,
  pathOf,
  proposeMoveDependents,
  routeEdge,
  targetFieldOf,
  toBatchBody,
  type EdgeRoute,
} from './deps'
import { edge, feed, scenarioFeed, task } from './fixtures'
import { layoutFeed, type Anchors } from './layout'
import { normalizeFeed, type DateWindow, type GanttEdge, type TaskId } from './model'
import { createTimeline } from './scale'

/**
 * Dependencies (WP-B4, 15 Dec 2026): the date rule, the words, the line between two bars, and "Move dependents".
 * The rule is the one in `DependencyController::schedule()` and CONTRACT D6; the worked numbers below are done by hand from it.
 */

const NOW = new Date(2026, 11, 15, 12, 0)
const d = (text: string): Day => parseDay(text) as number
const win = (start: string | null, due: string | null): DateWindow => ({ start, due })

describe('the rule: which date an edge reads and which it governs', () => {
  it('finish-to-start and start-to-start govern the successor\'s start; finish-to-finish and start-to-finish its due date', () => {
    assert.deepEqual((['FS', 'SS', 'FF', 'SF'] as DependencyType[]).map(targetFieldOf), ['start', 'start', 'due', 'due'])
  })

  it('finish-to-start and finish-to-finish read the predecessor\'s due date; the two start types its start', () => {
    assert.deepEqual((['FS', 'SS', 'FF', 'SF'] as DependencyType[]).map(anchorFieldOf), ['due', 'start', 'due', 'start'])
  })

  it('implies a date from the predecessor, the type and the lag, with the day after only for finish-to-start', () => {
    const p = win('2026-12-07', '2026-12-10')
    assert.equal(formatDay(impliedDay('FS', 0, p) as number), '2026-12-11', 'the day after it finishes')
    assert.equal(formatDay(impliedDay('FS', 2, p) as number), '2026-12-13')
    assert.equal(formatDay(impliedDay('FS', -1, p) as number), '2026-12-10', 'a lead of one day starts on the due day')
    assert.equal(formatDay(impliedDay('SS', 6, p) as number), '2026-12-13', 'the real SS edge with lag 6 (SP-17)')
    assert.equal(formatDay(impliedDay('FF', 3, p) as number), '2026-12-13')
    assert.equal(formatDay(impliedDay('SF', 0, p) as number), '2026-12-07')
  })

  it('implies nothing when the predecessor lacks the date the type reads', () => {
    assert.equal(impliedDay('FS', 0, win('2026-12-07', null)), null)
    assert.equal(impliedDay('FF', 0, win(null, null)), null)
    assert.equal(impliedDay('SS', 6, win(null, '2026-12-10')), null, 'a due-only predecessor has no start to measure from')
    assert.equal(impliedDay('SF', 0, win(null, '2026-12-10')), null)
  })
})

describe('edgeState: ok, violated, incomplete', () => {
  const state = (type: DependencyType, lag: number, p: DateWindow, s: DateWindow) => edgeState(type, lag, p, s).state

  it('finish-to-start with full dates: starting the day after is ok, earlier is violated, later is a delay and still ok', () => {
    const p = win('2026-12-01', '2026-12-04')
    assert.equal(state('FS', 0, p, win('2026-12-05', '2026-12-09')), 'ok')
    assert.equal(state('FS', 0, p, win('2026-12-04', '2026-12-09')), 'violated', 'starts on the day the predecessor is due')
    assert.equal(state('FS', 0, p, win('2026-12-06', '2026-12-09')), 'ok')
    assert.equal(state('FS', 2, p, win('2026-12-06', '2026-12-09')), 'violated', 'a lag of two asks for the 7th')
    assert.equal(state('FS', 2, p, win('2026-12-07', '2026-12-09')), 'ok')
    assert.equal(state('FS', -2, p, win('2026-12-03', '2026-12-09')), 'ok', 'a lead of two allows the 3rd')
  })

  it('finish-to-start with a due-only predecessor still judges the successor\'s start (DT-14)', () => {
    assert.equal(state('FS', 0, win(null, '2026-12-10'), win('2026-12-11', '2026-12-15')), 'ok')
    assert.equal(state('FS', 0, win(null, '2026-12-10'), win('2026-12-10', '2026-12-15')), 'violated')
  })

  it('finish-to-start between due-only tasks is incomplete, and violated only when the successor is due BEFORE the predecessor (DT-15)', () => {
    const p = win(null, '2026-12-10')
    assert.equal(state('FS', 0, p, win(null, '2026-12-10')), 'incomplete', 'the same due date: 19 of the 22 real edges (SP-17)')
    assert.equal(state('FS', 0, p, win(null, '2026-12-12')), 'incomplete')
    assert.equal(state('FS', 0, p, win(null, '2026-12-09')), 'violated')
    assert.equal(edgeState('FS', 0, p, win(null, '2026-12-09')).implied, d('2026-12-11'), 'and says where the successor should be')
  })

  it('a successor with no dates at all is incomplete, whatever the predecessor has', () => {
    assert.equal(state('FS', 0, win('2026-12-01', '2026-12-04'), win(null, null)), 'incomplete')
    assert.equal(state('FF', 0, win('2026-12-01', '2026-12-04'), win(null, null)), 'incomplete')
  })

  it('a predecessor with only a start cannot judge a finish-to-start edge', () => {
    assert.equal(state('FS', 0, win('2026-12-01', null), win('2026-12-05', '2026-12-09')), 'incomplete')
    assert.equal(edgeState('FS', 0, win('2026-12-01', null), win('2026-12-05', '2026-12-09')).implied, null)
  })

  it('start-to-start: the successor\'s start against the predecessor\'s start plus the lag', () => {
    const p = win('2026-12-07', '2026-12-11')
    assert.equal(state('SS', 6, p, win('2026-12-13', '2026-12-20')), 'ok')
    assert.equal(state('SS', 6, p, win('2026-12-12', '2026-12-20')), 'violated')
    assert.equal(state('SS', 0, p, win('2026-12-07', '2026-12-08')), 'ok', 'the same day is fine for start-to-start')
    assert.equal(state('SS', 6, win(null, '2026-12-11'), win('2026-12-13', '2026-12-20')), 'incomplete', 'no start to measure from')
  })

  it('the due-only exception is for the two types that govern a START (FS, SS): with no start on the predecessor, or for SF and FF, a due-only pair is judged by its own dates', () => {
    assert.equal(state('SS', 0, win(null, '2026-12-10'), win(null, '2026-12-09')), 'incomplete', 'no start on the predecessor: nothing to measure from')
    assert.equal(state('SF', 0, win(null, '2026-12-10'), win(null, '2026-12-09')), 'incomplete')
    assert.equal(state('SF', 0, win('2026-12-07', '2026-12-10'), win('2026-12-01', null)), 'incomplete', 'a start on the successor says nothing about its due date')
    assert.equal(state('FF', 0, win('2026-12-07', '2026-12-10'), win('2026-12-01', null)), 'incomplete')
  })

  it('the due-only exception counts the lag: the successor is due before the date its start is required to reach (the predecessor\'s due date plus the lag), as the server decides it', () => {
    const p = win(null, '2026-12-10')
    assert.equal(state('FS', 2, p, win(null, '2026-12-11')), 'violated', 'a lag of two asks for the 12th at the earliest, and it is due the 11th')
    assert.equal(state('FS', 2, p, win(null, '2026-12-12')), 'incomplete', 'due on the 12th: the start could still be the 12th')
    assert.equal(state('FS', -2, p, win(null, '2026-12-09')), 'incomplete', 'a lead of two asks for the 8th: due the 9th is not a contradiction')
    assert.equal(state('FS', -2, p, win(null, '2026-12-07')), 'violated')
    assert.equal(edgeState('FS', 2, p, win(null, '2026-12-11')).implied, d('2026-12-13'), 'and the date it should start on is still the day after (the 13th)')
  })

  it('start-to-start has the same exception: a successor with a due date and no start, due before the predecessor\'s start plus the lag', () => {
    const p = win('2026-12-07', '2026-12-11')
    assert.equal(state('SS', 6, p, win(null, '2026-12-12')), 'violated', 'it must start on the 13th at the earliest and it is due the 12th')
    assert.equal(state('SS', 6, p, win(null, '2026-12-13')), 'incomplete')
    assert.equal(state('SS', 0, p, win(null, '2026-12-07')), 'incomplete', 'the same day is not a contradiction')
    assert.equal(state('SS', 0, p, win(null, '2026-12-06')), 'violated')
    assert.equal(state('SS', 6, p, win('2026-12-14', '2026-12-12')), 'ok', 'a start on the successor decides by the arithmetic, not by the exception')
    assert.equal(state('SS', 6, win(null, '2026-12-11'), win(null, '2026-12-01')), 'incomplete', 'with no start to measure from there is nothing to contradict')
  })

  it('finish-to-finish: due date against due date plus the lag, so two due-only tasks CAN be judged', () => {
    const p = win(null, '2026-12-10')
    assert.equal(state('FF', 0, p, win(null, '2026-12-10')), 'ok')
    assert.equal(state('FF', 0, p, win(null, '2026-12-09')), 'violated')
    assert.equal(state('FF', 2, p, win(null, '2026-12-11')), 'violated')
    assert.equal(state('FF', 2, p, win(null, '2026-12-12')), 'ok')
  })

  it('start-to-finish: the successor\'s due date against the predecessor\'s start plus the lag', () => {
    const p = win('2026-12-07', '2026-12-11')
    assert.equal(state('SF', 0, p, win(null, '2026-12-07')), 'ok')
    assert.equal(state('SF', 0, p, win(null, '2026-12-06')), 'violated')
    assert.equal(state('SF', 0, win(null, '2026-12-11'), win(null, '2026-12-20')), 'incomplete')
  })

  it('matches the PHP rule on its own table: implied = anchor + lag (+1 for FS), violated = current < implied (DependencyScheduleRules, which DependencyController::schedule() uses)', () => {
    // Rows: type, lag, predecessor start, predecessor due, successor start, successor due, the expected implied date and `violates`.
    // The last four rows are the due-only exception (a start that is missing, a due date that contradicts it), with a lag, and for SS.
    const table: Array<[DependencyType, number, string | null, string | null, string | null, string | null, string | null, boolean]> = [
      ['FS', 0, null, '2026-12-10', '2026-12-10', '2026-12-12', '2026-12-11', true],
      ['FS', 0, null, '2026-12-10', '2026-12-11', '2026-12-12', '2026-12-11', false],
      ['SS', 6, '2026-12-07', null, '2026-12-12', null, '2026-12-13', true],
      ['FF', 1, null, '2026-12-10', null, '2026-12-10', '2026-12-11', true],
      ['FF', 1, null, '2026-12-10', null, '2026-12-11', '2026-12-11', false],
      ['SF', -2, '2026-12-07', null, null, '2026-12-04', '2026-12-05', true],
      ['FS', 2, null, '2026-12-10', null, '2026-12-11', '2026-12-13', true],
      ['FS', 2, null, '2026-12-10', null, '2026-12-12', '2026-12-13', false],
      ['SS', 6, '2026-12-07', null, null, '2026-12-12', '2026-12-13', true],
      ['SS', 6, '2026-12-07', null, null, '2026-12-13', '2026-12-13', false],
    ]
    for (const [type, lag, ps, pd, ss, sd, implied, violates] of table) {
      const result = edgeState(type, lag, win(ps, pd), win(ss, sd))
      assert.equal(result.implied === null ? null : formatDay(result.implied), implied, `${type} ${lag} implied`)
      assert.equal(result.state === 'violated', violates, `${type} ${lag} violates`)
    }
  })
})

describe('words for a line', () => {
  it('says the rule of each type in plain words, with the lag and the state', () => {
    const base = { lagDays: 0, state: 'ok' as const, impliedDate: null }
    assert.equal(describeEdge({ ...base, type: 'FS' }, 'A', 'B'), 'Finish to start. A must finish before B starts.')
    assert.equal(describeEdge({ ...base, type: 'SS' }, 'A', 'B'), 'Start to start. B starts after A starts.')
    assert.equal(describeEdge({ ...base, type: 'FF' }, 'A', 'B'), 'Finish to finish. B finishes after A finishes.')
    assert.equal(describeEdge({ ...base, type: 'SF' }, 'A', 'B'), 'Start to finish. B finishes after A starts.')
  })

  it('says the lag, plural or not, early or late', () => {
    const base = { type: 'FS' as const, state: 'ok' as const, impliedDate: null }
    assert.equal(describeEdge({ ...base, lagDays: 1 }, 'A', 'B'), 'Finish to start. A must finish before B starts, with a lag of +1 day.')
    assert.equal(describeEdge({ ...base, lagDays: 6 }, 'A', 'B'), 'Finish to start. A must finish before B starts, with a lag of +6 days.')
    assert.equal(describeEdge({ ...base, lagDays: -2 }, 'A', 'B'), 'Finish to start. A must finish before B starts, with a lag of -2 days.')
  })

  it('says why a line is broken and where the date should be, using start or finish as the type governs', () => {
    assert.equal(describeEdge({ type: 'FS', lagDays: 0, state: 'violated', impliedDate: '2026-12-31' }, 'Apply', 'Sign-off'), 'Finish to start. Apply must finish before Sign-off starts. Broken: Sign-off should start on or after 31 Dec.')
    assert.equal(describeEdge({ type: 'FF', lagDays: 0, state: 'violated', impliedDate: '2026-12-31' }, 'A', 'B'), 'Finish to finish. B finishes after A finishes. Broken: B should finish on or after 31 Dec.')
    assert.equal(describeEdge({ type: 'FS', lagDays: 0, state: 'violated', impliedDate: null }, 'A', 'B'), 'Finish to start. A must finish before B starts. Broken.')
  })

  it('says the dates are incomplete', () => {
    assert.equal(describeEdge({ type: 'FS', lagDays: 0, state: 'incomplete', impliedDate: null }, 'A', 'B'), 'Finish to start. A must finish before B starts. The dates are incomplete.')
  })
})

describe('the line between two bars', () => {
  // P is on row 0 (centre y 16), x 100 to 200. S is on row 1 (centre y 48), x 300 to 400. A row is 32 tall and a stub 10.
  const P: Anchors = { left: 100, right: 200, y: 16 }
  const S: Anchors = { left: 300, right: 400, y: 48 }
  const route = (type: DependencyType, from: Anchors, to: Anchors, state: 'ok' | 'violated' | 'incomplete' = 'ok'): EdgeRoute => routeEdge({ id: 'e', type, state }, from, to)
  const at = (points: EdgeRoute['points']) => points.map((p) => `${p.x},${p.y}`).join(' ')

  it('finish to start with room: out of the right edge, down in the gap, into the left edge: a Z', () => {
    const r = route('FS', P, S)
    assert.equal(r.shape, 'z')
    assert.equal(at(r.points), '200,16 250,16 250,48 300,48')
    assert.deepEqual(r.arrow, { x: 300, y: 48, direction: 'right' })
    assert.equal(r.path, 'M 200 16 L 250 16 L 250 48 L 300 48')
    assert.equal(r.state, 'ok')
    assert.equal(r.edgeId, 'e')
    assert.equal(r.type, 'FS')
  })

  it('finish to start where the successor starts too close: around, through the gap below the predecessor\'s row (the Z fits at 2 stubs and not a pixel less)', () => {
    assert.equal(route('FS', P, { ...S, left: 220 }).shape, 'z', 'exactly two stubs: the vertical run sits at the stub')
    assert.equal(at(route('FS', P, { ...S, left: 220 }).points), '200,16 210,16 210,48 220,48')
    const tight = route('FS', P, { ...S, left: 219 })
    assert.equal(tight.shape, 'around')
    assert.equal(at(tight.points), '200,16 210,16 210,32 209,32 209,48 219,48')
  })

  it('finish to start where the successor starts BEFORE the predecessor ends: around, and every run is horizontal or vertical', () => {
    const r = route('FS', P, { ...S, left: 150, right: 260 }, 'violated')
    assert.equal(r.shape, 'around')
    assert.equal(at(r.points), '200,16 210,16 210,32 140,32 140,48 150,48')
    assert.equal(r.path, 'M 200 16 L 210 16 L 210 32 L 140 32 L 140 48 L 150 48')
    assert.deepEqual(r.arrow, { x: 150, y: 48, direction: 'right' })
    assert.equal(r.state, 'violated')
  })

  it('goes around ABOVE when the successor is on a row above the predecessor', () => {
    const r = route('FS', { ...P, y: 48 }, { left: 150, right: 260, y: 16 })
    assert.equal(r.shape, 'around')
    assert.equal(at(r.points), '200,48 210,48 210,32 140,32 140,16 150,16')
  })

  it('start to start: out of the left edge, back to a vertical run left of both, into the left edge: a U', () => {
    const r = route('SS', P, S)
    assert.equal(r.shape, 'u')
    assert.equal(at(r.points), '100,16 90,16 90,48 300,48')
    assert.deepEqual(r.arrow, { x: 300, y: 48, direction: 'right' })
    const before = route('SS', P, { left: 50, right: 80, y: 48 })
    assert.equal(at(before.points), '100,16 40,16 40,48 50,48', 'a successor that starts before the predecessor: the run is left of the successor')
  })

  it('finish to finish: out of the right edge, a vertical run right of both, into the right edge pointing left', () => {
    const r = route('FF', P, S)
    assert.equal(r.shape, 'u')
    assert.equal(at(r.points), '200,16 410,16 410,48 400,48')
    assert.deepEqual(r.arrow, { x: 400, y: 48, direction: 'left' })
    assert.equal(at(route('FF', P, { left: 20, right: 150, y: 48 }).points), '200,16 210,16 210,48 150,48', 'a successor that finishes earlier: right of the predecessor\'s stub')
  })

  it('start to finish: a Z when the successor lies wholly left of the predecessor\'s start, around otherwise', () => {
    const left = route('SF', P, { left: 10, right: 50, y: 48 })
    assert.equal(left.shape, 'z')
    assert.equal(at(left.points), '100,16 75,16 75,48 50,48')
    assert.deepEqual(left.arrow, { x: 50, y: 48, direction: 'left' })
    const over = route('SF', P, S)
    assert.equal(over.shape, 'around')
    assert.equal(at(over.points), '100,16 90,16 90,32 410,32 410,48 400,48')
  })

  it('is a straight line when both bars are on one row and the line has room', () => {
    const r = route('FS', P, { left: 300, right: 400, y: 16 })
    assert.equal(r.shape, 'straight')
    assert.equal(at(r.points), '200,16 300,16')
  })

  it('rounds the numbers in the path to a hundredth, so float noise does not reach the markup', () => {
    const r = routeEdge({ id: 'e', type: 'FS', state: 'ok' }, { left: 100.123, right: 200.456, y: 16 }, { left: 300.789, right: 400, y: 48 })
    assert.equal(pathOf([{ x: 1.005, y: 2.5 }, { x: 3.14159, y: 2.5 }]), 'M 1 2.5 L 3.14 2.5')
    assert.match(r.path, /^M 200\.46 16 L [\d.]+ 16 L [\d.]+ 48 L 300\.79 48$/)
  })

  it('takes the stub as a parameter', () => {
    assert.equal(ROUTE_STUB, 10)
    const r = routeEdge({ id: 'e', type: 'FS', state: 'ok' }, P, S, { stub: 4 })
    assert.equal(at(r.points), '200,16 250,16 250,48 300,48')
    const tight = routeEdge({ id: 'e', type: 'FS', state: 'ok' }, P, { ...S, left: 210 }, { stub: 4 })
    assert.equal(tight.shape, 'z', 'with a stub of 4, ten pixels of room is plenty')
  })

  it('every line, for every type, row pair and horizontal arrangement, is made of horizontal and vertical runs that start and end at the anchors', () => {
    // Seeded so a failure can be replayed.
    let seed = 7
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    for (let round = 0; round < 2000; round++) {
      const type = (['FS', 'SS', 'FF', 'SF'] as DependencyType[])[Math.floor(random() * 4)]
      const fromRow = Math.floor(random() * 6)
      let toRow = Math.floor(random() * 6)
      if (toRow === fromRow) toRow = (toRow + 1) % 6
      const x = (n: number) => Math.round(n * 600) - 100
      const aLeft = x(random())
      const aRight = aLeft + 1 + Math.round(random() * 200)
      const bLeft = x(random())
      const bRight = bLeft + 1 + Math.round(random() * 200)
      const from: Anchors = { left: aLeft, right: aRight, y: fromRow * 32 + 16 }
      const to: Anchors = { left: bLeft, right: bRight, y: toRow * 32 + 16 }
      const stub = 10
      const r = routeEdge({ id: 'e', type, state: 'ok' }, from, to, { stub })
      const out = type === 'FS' || type === 'FF' ? 1 : -1
      const into = type === 'FS' || type === 'SS' ? 1 : -1
      const first = r.points[0]
      const last = r.points[r.points.length - 1]
      assert.deepEqual(first, { x: out > 0 ? from.right : from.left, y: from.y }, `round ${round} start`)
      assert.deepEqual(last, { x: into > 0 ? to.left : to.right, y: to.y }, `round ${round} end`)
      assert.deepEqual(r.arrow, { x: last.x, y: last.y, direction: into > 0 ? 'right' : 'left' })
      for (let i = 1; i < r.points.length; i++) {
        const a = r.points[i - 1]
        const b = r.points[i]
        assert.ok(a.x === b.x || a.y === b.y, `round ${round}: run ${i} is neither horizontal nor vertical (${type})`)
        assert.ok(a.x !== b.x || a.y !== b.y, `round ${round}: a repeated point`)
      }
      // It leaves sideways in the direction of the edge's start and arrives sideways: the first and last runs are horizontal and at least a stub long.
      const second = r.points[1]
      assert.equal(second.y, first.y, `round ${round}: the first run is horizontal`)
      assert.ok((second.x - first.x) * out >= stub - 1e-9, `round ${round}: the first run leaves ${out > 0 ? 'right' : 'left'} by at least a stub (${type}): ${JSON.stringify(r.points)}`)
      const before = r.points[r.points.length - 2]
      assert.equal(before.y, last.y, `round ${round}: the last run is horizontal`)
      assert.ok((last.x - before.x) * into >= stub - 1e-9, `round ${round}: the last run arrives by at least a stub (${type})`)
      if (r.shape === 'around') {
        const channel = r.points[2].y
        assert.equal(Math.abs(channel - from.y), 16, `round ${round}: the gap is half a row from the predecessor`)
        assert.equal(Math.sign(channel - from.y), Math.sign(to.y - from.y), `round ${round}: the gap is on the side of the successor`)
      }
    }
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * On the scenario
 * ──────────────────────────────────────────────────────────────────────── */

describe('lines on the scenario feed', () => {
  const model = normalizeFeed(scenarioFeed(), { now: NOW })
  const timeline = createTimeline({ scale: 'day', startDay: d('2026-12-01'), endDay: d('2027-01-31') })
  const layout = layoutFeed(model, { timeline })
  const lines = layoutEdges(model, layout)
  const at = (points: EdgeRoute['points']) => points.map((p) => `${p.x},${p.y}`).join(' ')
  const byId = (id: string) => lines.find((l) => l.edge.id === id)!

  it('draws every edge whose two tasks are on screen', () => {
    assert.deepEqual(lines.map((l) => l.edge.id), ['1', '2', '3', '4', '5', '6', '7'])
  })

  it('joins bars from the edge of one to the edge of the next (501 ends on the 4th, 502 starts on the 7th)', () => {
    // 501: x 0..160, row 3 (centre 112). 502: x 240..440, row 4 (centre 144). Stubs of 10: the vertical run sits halfway between 170 and 230.
    assert.equal(at(byId('1').route.points), '160,112 200,112 200,144 240,144')
    assert.equal(byId('1').route.shape, 'z')
    assert.equal(byId('1').state, 'ok')
  })

  it('joins a bar to a diamond at the diamond\'s tip', () => {
    // 502 ends at 440 (row 4); 503 is a diamond whose left tip is x 533 (row 5, centre 176).
    assert.equal(at(byId('2').route.points), '440,144 486.5,144 486.5,176 533,176')
    assert.equal(byId('2').state, 'incomplete')
  })

  it('goes around when the successor starts before the predecessor ends: 510 starts on 28 Dec, 505 ends on the 30th', () => {
    const r = byId('6').route
    assert.equal(r.shape, 'around')
    assert.equal(at(r.points), '1200,240 1210,240 1210,256 1070,256 1070,272 1080,272')
    assert.equal(byId('6').state, 'violated')
    assert.equal(byId('6').label, 'Finish to start. Apply per institute must finish before Sign-off starts. Broken: Sign-off should start on or after 31 Dec.')
  })

  it('leaves the left edge for a start-to-start edge', () => {
    const r = byId('5').route
    assert.equal(r.type, 'SS')
    assert.equal(at(r.points), '240,144 230,144 230,240 800,240')
  })

  it('draws no line for an edge with an end inside a folded group', () => {
    const folded = layoutFeed(model, { timeline, collapsed: new Set(['workstream:101']) })
    assert.deepEqual(layoutEdges(model, folded), [], 'every edge of the scenario has a task under Prepare')
    const partly = layoutFeed(model, { timeline, collapsed: new Set(['workstream:102']) })
    assert.deepEqual(layoutEdges(model, partly).map((l) => l.edge.id), ['1', '2', '3', '4', '5', '6'], 'folding the other workstream hides the one end that is in it (506)')
  })

  it('draws no line to or from a task that has no shape on the timeline: an undated task, a ticket without a task', () => {
    const rows = [task(1, 'dated', { due: '2026-12-10' }), task(2, 'undated'), task(3, 'also dated', { due: '2026-12-20' })]
    const small = normalizeFeed(feed(rows, { dependencies: [edge(1, 'FS', 1, 2, 'incomplete'), edge(2, 'FS', 2, 3, 'incomplete'), edge(3, 'FS', 1, 3, 'incomplete')] }), { now: NOW })
    const drawn = layoutEdges(small, layoutFeed(small, { timeline }))
    assert.deepEqual(drawn.map((l) => l.edge.id), ['3'], 'only the edge between the two dated tasks')
  })

  it('judges an edge again when a pending move has shifted one of its ends, and keeps the feed\'s state where nothing moved', () => {
    // 505 is moved to start on 17 Dec. 504 is due on the 18th, so 505 may not start before the 19th: the feed said ok, the move makes it violated.
    const shown = new Map<TaskId, DateWindow>([['505', win('2026-12-17', '2026-12-26')]])
    const moved = layoutFeed(model, { timeline, shown })
    const next = layoutEdges(model, moved, { shown })
    const e4 = next.find((l) => l.edge.id === '4')!
    assert.equal(e4.state, 'violated')
    assert.equal(formatDay(e4.implied as number), '2026-12-19')
    assert.match(e4.label, /Broken: Apply per institute should start on or after 19 Dec\.$/)
    assert.equal(next.find((l) => l.edge.id === '1')!.state, 'ok', 'an edge neither of whose ends moved keeps the feed\'s state')
    assert.equal(next.find((l) => l.edge.id === '6')!.state, 'ok', '510 starts on 28 Dec and 505 now ends on the 26th: no longer broken')
  })

  it('believes the feed when nothing has moved, even where the rule would say otherwise', () => {
    const odd = normalizeFeed(
      feed([task(1, 'a', { start: '2026-12-01', due: '2026-12-02' }), task(2, 'b', { start: '2026-12-10', due: '2026-12-11' })], { dependencies: [edge(1, 'FS', 1, 2, 'violated', { implied: '2026-12-03' })] }),
      { now: NOW },
    )
    const l = layoutFeed(odd, { timeline })
    assert.equal(layoutEdges(odd, l)[0].state, 'violated')
  })
})

/* ────────────────────────────────────────────────────────────────────────
 * Move dependents
 * ──────────────────────────────────────────────────────────────────────── */

/** Tasks joined by finish-to-start edges, the state of each edge written by the rule itself (as the server would have written it from the stored dates). */
function chain(specs: Array<{ id: number; start?: string | null; due: string | null; status?: string; can?: boolean }>, links: Array<[number, number, DependencyType?, number?]>) {
  const rows = specs.map((s, i) => task(s.id, `T${s.id}`, {
    order: i, start: s.start ?? null, due: s.due, status: s.status ?? 'PENDING', can: { move: s.can ?? true, edit: true, link: true },
  }))
  const windows = new Map(specs.map((s) => [s.id, win(s.start ?? null, s.due)]))
  const edges = links.map(([p, s, type = 'FS', lag = 0], i) => {
    const evaluation = edgeState(type, lag, windows.get(p) as DateWindow, windows.get(s) as DateWindow)
    return edge(i + 1, type, p, s, evaluation.state, { lag, implied: evaluation.implied === null ? null : formatDay(evaluation.implied) })
  })
  return normalizeFeed(feed(rows, { dependencies: edges }), { now: NOW })
}

const text = (w: DateWindow) => `${w.start ?? '-'}..${w.due ?? '-'}`

describe('Move dependents: the preview of what would have to move', () => {
  it('moves a chain later, each task by what its edge asks, keeping every length (A is moved to the 20th; B and C follow)', () => {
    // A due 10th (due-only); B 11th to 15th; C 16th to 20th. The user moves A to the 20th.
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-15' }, { id: 3, start: '2026-12-16', due: '2026-12-20' }], [[1, 2], [2, 3]])
    const shown = new Map([['1', win(null, '2026-12-20')]])
    const proposal = proposeMoveDependents({ feed: model, shown, rootTaskIds: ['1'] })
    // B must start on the 21st: ten days later, 21st to 25th. C must start the day after that: the 26th, ten days later too.
    assert.deepEqual(proposal.moves.map((m) => [m.taskId, text(m.from), text(m.to), m.deltaDays]), [
      ['2', '2026-12-11..2026-12-15', '2026-12-21..2026-12-25', 10],
      ['3', '2026-12-16..2026-12-20', '2026-12-26..2026-12-30', 10],
    ])
    assert.deepEqual(proposal.blocked, [])
    assert.equal(proposal.moves[0].reason, 'Move T2 10 days later so it follows what it depends on.')
    assert.deepEqual(proposal.moves[0].because, ['1'])
  })

  it('moves a task only as far as the strictest of its edges asks (two predecessors)', () => {
    const model = chain([{ id: 1, due: '2026-12-08' }, { id: 2, due: '2026-12-09' }, { id: 3, start: '2026-12-11', due: '2026-12-14' }], [[1, 3], [2, 3]])
    const shown = new Map([['1', win(null, '2026-12-20')], ['2', win(null, '2026-12-28')]])
    const proposal = proposeMoveDependents({ feed: model, shown, rootTaskIds: ['1', '2'] })
    // From 1: start 21st (10 days later). From 2: start 29th (18 days later). The larger wins.
    assert.deepEqual(proposal.moves.map((m) => [m.taskId, text(m.to), m.deltaDays, m.because]), [['3', '2026-12-29..2027-01-01', 18, ['2', '1']]])
  })

  it('leaves alone a task that already sits later than its edge asks: later than required is a delay, not a contradiction', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-25', due: '2026-12-26' }], [[1, 2]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal, { moves: [], blocked: [] })
  })

  it('stops where the chain stops asking: C is far enough out that moving B does not touch it', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12' }, { id: 3, start: '2027-02-01', due: '2027-02-05' }], [[1, 2], [2, 3]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-14')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves.map((m) => m.taskId), ['2'])
  })

  it('moves a due-only dependent by its due date alone (it has no start to move)', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, due: '2026-12-12' }], [[1, 2]])
    // A is moved to the 20th. B is due the 12th, which is before A: broken. B should start on the 21st; it has only a due date, so that is its new due date.
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves.map((m) => [m.taskId, text(m.to), m.deltaDays]), [['2', '-..2026-12-21', 9]])
  })

  it('does not call a same-day pair broken: the 19 of 22 real edges join tasks with one due date (SP-17)', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, due: '2026-12-10' }], [[1, 2]])
    assert.equal(model.edges[0].state, 'incomplete')
    assert.deepEqual(proposeMoveDependents({ feed: model, rootTaskIds: ['1'] }), { moves: [], blocked: [] })
    // Moving the predecessor LATER than the successor is what breaks it.
    const after = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-14')]]), rootTaskIds: ['1'] })
    assert.deepEqual(after.moves.map((m) => [m.taskId, text(m.to)]), [['2', '-..2026-12-15']])
  })

  it('uses the feed\'s own state and implied date for an edge nothing has moved (the scenario: 505 ends on the 30th, 510 starts on the 28th)', () => {
    const model = normalizeFeed(scenarioFeed(), { now: NOW })
    const proposal = proposeMoveDependents({ feed: model, rootTaskIds: ['505'] })
    assert.deepEqual(proposal.moves.map((m) => [m.taskId, text(m.from), text(m.to), m.deltaDays, m.because]), [['510', '2026-12-28..2026-12-29', '2026-12-31..2027-01-01', 3, ['6']]])
    assert.deepEqual(proposal.blocked, [])
  })

  it('does not push a successor that a move left on the very same due day: same-day is incomplete, not broken (D6)', () => {
    // A is due on the 10th and B on the 12th. A is moved to the 12th: B is now due the same day as A. The rule's day after (the 13th) is not asked of a due-only pair.
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, due: '2026-12-12' }], [[1, 2]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-12')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal, { moves: [], blocked: [] })
    // And one day later is the contradiction.
    const later = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-13')]]), rootTaskIds: ['1'] })
    assert.deepEqual(later.moves.map((m) => [m.taskId, text(m.to)]), [['2', '-..2026-12-14']])
  })

  it('believes the feed over the rule for an edge nothing has moved: an edge it calls ok is not touched even if the dates would say otherwise', () => {
    // The feed says the edge is ok (the server knows something this screen does not), the dates say the successor starts too early. Nothing was moved here, so nothing is proposed.
    const rows = [task(1, 'T1', { start: '2026-12-01', due: '2026-12-10' }), task(2, 'T2', { start: '2026-12-05', due: '2026-12-08' })]
    const model = normalizeFeed(feed(rows, { dependencies: [edge(1, 'FS', 1, 2, 'ok', { implied: '2026-12-11' })] }), { now: NOW })
    assert.deepEqual(proposeMoveDependents({ feed: model, rootTaskIds: ['1'] }), { moves: [], blocked: [] })
    // Once the predecessor has been moved the feed's word no longer describes it, and the rule decides.
    const moved = proposeMoveDependents({ feed: model, shown: new Map([['1', win('2026-12-01', '2026-12-11')]]), rootTaskIds: ['1'] })
    assert.deepEqual(moved.moves.map((m) => [m.taskId, m.deltaDays]), [['2', 7]])
  })

  it('lists the moves in the order of the rows, not in the order the edges were followed, and settles however the rows are ordered', () => {
    // The rows run C, A, B and the edges A -> B -> C: following the edges finds B first, the list follows the rows.
    const model = chain([{ id: 3, start: '2026-12-16', due: '2026-12-20' }, { id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-15' }], [[1, 2], [2, 3]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves.map((m) => [m.taskId, text(m.to), m.deltaDays]), [
      ['3', '2026-12-26..2026-12-30', 10],
      ['2', '2026-12-21..2026-12-25', 10],
    ])
    // The worst order for a chain of six: every task is looked at before the one it waits for. It still settles, and every task moved by ten days.
    const specs = Array.from({ length: 7 }, (_, i) => 7 - i).map((id) => (id === 1 ? { id, due: '2026-12-10' } : { id, start: formatDay(d('2026-12-11') + 5 * (id - 2)), due: formatDay(d('2026-12-15') + 5 * (id - 2)) }))
    const links: Array<[number, number]> = [[1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [6, 7]]
    const long = proposeMoveDependents({ feed: chain(specs, links), shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(long.blocked, [])
    assert.deepEqual(long.moves.map((m) => [m.taskId, m.deltaDays]), [['7', 10], ['6', 10], ['5', 10], ['4', 10], ['3', 10], ['2', 10]])
  })

  it('never moves a root, even when one root is a dependent of another', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12' }], [[1, 2]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')], ['2', win('2026-12-11', '2026-12-12')]]), rootTaskIds: ['1', '2'] })
    assert.deepEqual(proposal.moves, [])
  })

  it('does not touch what the roots do not lead to', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12' }, { id: 3, due: '2026-12-01' }, { id: 4, start: '2026-12-02', due: '2026-12-03' }], [[1, 2], [3, 4]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')], ['3', win(null, '2026-12-30')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves.map((m) => m.taskId), ['2'])
  })

  it('proposes nothing for no roots', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12' }], [[1, 2]])
    assert.deepEqual(proposeMoveDependents({ feed: model, rootTaskIds: [] }), { moves: [], blocked: [] })
  })

  it('lists a finished dependent as blocked with the reason, leaves it where it is, and judges what follows it by where it stays', () => {
    const model = chain(
      [{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12', status: 'COMPLETED' }, { id: 3, start: '2026-12-13', due: '2026-12-14' }],
      [[1, 2], [2, 3]],
    )
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves, [], 'T3 starts the day after T2, which stays, so T3 is fine')
    assert.deepEqual(proposal.blocked.map((b) => [b.taskId, b.reason]), [['2', 'This task is completed. Reopen it first to change its dates.']])
  })

  it('lists a dependent the viewer may not move as blocked, and moves the others', () => {
    const model = chain(
      [{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12', can: false }, { id: 3, start: '2026-12-11', due: '2026-12-12' }],
      [[1, 2], [1, 3]],
    )
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves.map((m) => m.taskId), ['3'])
    assert.deepEqual(proposal.blocked.map((b) => [b.taskId, b.reason]), [['2', 'You cannot change the dates of this task.']])
  })

  it('finds a loop of dependencies (a stale feed can show one), blocks every task in it and proposes nothing', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-12' }, { id: 3, start: '2026-12-13', due: '2026-12-14' }], [[1, 2], [2, 3], [3, 2]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    assert.deepEqual(proposal.moves, [])
    assert.deepEqual(proposal.blocked.map((b) => b.taskId), ['2', '3'])
    assert.match(proposal.blocked[0].reason, /loop/)
  })

  it('is the same however the feed orders the rows or the edges', () => {
    const specs = [{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-15' }, { id: 3, start: '2026-12-16', due: '2026-12-20' }]
    const forward = chain(specs, [[1, 2], [2, 3]])
    const backward = chain(specs, [[2, 3], [1, 2]])
    const shown = new Map([['1', win(null, '2026-12-20')]])
    const a = proposeMoveDependents({ feed: forward, shown, rootTaskIds: ['1'] })
    const b = proposeMoveDependents({ feed: backward, shown, rootTaskIds: ['1'] })
    assert.deepEqual(a.moves.map((m) => [m.taskId, text(m.to)]), b.moves.map((m) => [m.taskId, text(m.to)]))
  })

  it('leaves no edge broken once the proposal is applied, on random chains and trees (the point of the preview)', () => {
    let seed = 99
    const random = () => {
      seed = (seed * 1103515245 + 12345) % 2147483648
      return seed / 2147483648
    }
    const types: DependencyType[] = ['FS', 'FS', 'FS', 'SS', 'FF', 'SF']
    for (let round = 0; round < 250; round++) {
      const count = 3 + Math.floor(random() * 6)
      const base = d('2026-12-01')
      const specs = Array.from({ length: count }, (_, i) => {
        const start = base + Math.floor(random() * 30)
        const dueOnly = random() < 0.4
        return { id: i + 1, start: dueOnly ? null : formatDay(start), due: formatDay(start + Math.floor(random() * 6)) }
      })
      const links: Array<[number, number, DependencyType, number]> = []
      for (let s = 2; s <= count; s++) {
        const p = 1 + Math.floor(random() * (s - 1))
        links.push([p, s, types[Math.floor(random() * types.length)], Math.floor(random() * 5) - 1])
      }
      const model = chain(specs, links)
      const shift = 1 + Math.floor(random() * 25)
      const root = specs[0]
      const moved = win(root.start === null ? null : formatDay(d(root.start) + shift), formatDay(d(root.due as string) + shift))
      const shown = new Map([['1', moved]])
      const proposal = proposeMoveDependents({ feed: model, shown, rootTaskIds: ['1'] })
      assert.deepEqual(proposal.blocked, [], `round ${round}`)
      // Apply the moves to the windows, then ask the rule about every edge.
      const now = new Map<string, DateWindow>(specs.map((s) => [String(s.id), win(s.start, s.due)]))
      now.set('1', moved)
      for (const move of proposal.moves) {
        assert.ok(move.deltaDays > 0, `round ${round}: only later`)
        now.set(move.taskId, move.to)
      }
      // The edges the proposal answers for: those that lead INTO something downstream of the moved task. Edges elsewhere are not its business.
      const downstream = new Set<string>()
      for (let grew = true; grew;) {
        grew = false
        for (const e of model.edges) {
          if ((e.predecessorTaskId === '1' || downstream.has(e.predecessorTaskId)) && !downstream.has(e.successorTaskId)) {
            downstream.add(e.successorTaskId)
            grew = true
          }
        }
      }
      for (const e of model.edges) {
        if (!downstream.has(e.successorTaskId)) continue
        const p = now.get(e.predecessorTaskId) as DateWindow
        const s = now.get(e.successorTaskId) as DateWindow
        const result = edgeState(e.type, e.lagDays, p, s)
        assert.notEqual(result.state, 'violated', `round ${round}: edge ${e.id} ${e.type} lag ${e.lagDays} is still broken after the proposal: ${text(p)} -> ${text(s)}`)
      }
      // A move keeps the length of the window, and never changes which dates the task has.
      for (const move of proposal.moves) {
        assert.equal(move.from.start === null, move.to.start === null)
        assert.equal(move.from.due === null, move.to.due === null)
        if (move.from.start !== null && move.to.start !== null && move.from.due !== null && move.to.due !== null) {
          assert.equal(d(move.to.due) - d(move.to.start), d(move.from.due) - d(move.from.start))
        }
        assert.equal(d(move.to.due as string) - d(move.from.due as string), move.deltaDays)
      }
    }
  })
})

describe('the batch that applies a proposal', () => {
  it('writes one move per task, with the keys the task has, the version the screen saw, and via gantt', () => {
    const model = chain([{ id: 1, due: '2026-12-10' }, { id: 2, start: '2026-12-11', due: '2026-12-15' }, { id: 3, due: '2026-12-09' }], [[1, 2], [1, 3]])
    const proposal = proposeMoveDependents({ feed: model, shown: new Map([['1', win(null, '2026-12-20')]]), rootTaskIds: ['1'] })
    const body = toBatchBody(proposal, (id) => ({ planned_start_date: id === '2' ? '2026-12-11' : null, due_date: id === '2' ? '2026-12-15' : '2026-12-09' }))
    assert.deepEqual(body, {
      via: 'gantt',
      moves: [
        { task_id: '2', expected: { planned_start_date: '2026-12-11', due_date: '2026-12-15' }, planned_start_date: '2026-12-21', due_date: '2026-12-25' },
        { task_id: '3', expected: { planned_start_date: null, due_date: '2026-12-09' }, due_date: '2026-12-21' },
      ],
    })
    for (const move of body.moves) {
      assert.equal('time_start' in move, false)
      assert.equal('time_end' in move, false)
    }
  })

  it('sends a start only for a task that has one and a due date only for a task that has one: never a null for the key it has no value for', () => {
    const move = (to: DateWindow) => ({ taskId: '9', rowKey: 'task:9', title: 'T9', from: win('2026-12-10', '2026-12-10'), to, deltaDays: 1, because: [], reason: '' })
    const version = () => ({ planned_start_date: '2026-12-10', due_date: null })
    const startOnly = toBatchBody({ moves: [move(win('2026-12-11', null))], blocked: [] }, version).moves[0]
    assert.deepEqual(Object.keys(startOnly).sort(), ['expected', 'planned_start_date', 'task_id'])
    const dueOnly = toBatchBody({ moves: [move(win(null, '2026-12-11'))], blocked: [] }, version).moves[0]
    assert.deepEqual(Object.keys(dueOnly).sort(), ['due_date', 'expected', 'task_id'])
    const both = toBatchBody({ moves: [move(win('2026-12-11', '2026-12-12'))], blocked: [] }, version).moves[0]
    assert.deepEqual(Object.keys(both).sort(), ['due_date', 'expected', 'planned_start_date', 'task_id'])
  })

  it('takes at most as many moves as the route does, and says so before anything is built or sent', () => {
    assert.equal(MAX_BATCH_MOVES, 100)
    const move = (i: number) => ({ taskId: String(i), rowKey: `task:${i}`, title: `T${i}`, from: win(null, '2026-12-10'), to: win(null, '2026-12-11'), deltaDays: 1, because: [], reason: '' })
    const some = (n: number) => ({ moves: Array.from({ length: n }, (_, i) => move(i + 1)), blocked: [] })
    const version = () => ({ planned_start_date: null, due_date: '2026-12-10' })
    assert.equal(fitsInOneBatch(some(1)), true)
    assert.equal(fitsInOneBatch(some(100)), true)
    assert.equal(fitsInOneBatch(some(101)), false)
    assert.equal(fitsInOneBatch(some(0)), false, 'the route refuses an empty batch')
    assert.equal(toBatchBody(some(100), version).moves.length, 100)
    assert.throws(() => toBatchBody(some(101), version), RangeError)
  })

  it('is an empty batch for an empty proposal', () => {
    assert.deepEqual(toBatchBody({ moves: [], blocked: [] }, () => ({ planned_start_date: null, due_date: null })), { via: 'gantt', moves: [] })
  })
})

describe('edges are plain data', () => {
  it('a GanttEdge read from the model has what the line needs and nothing else', () => {
    const model = normalizeFeed(scenarioFeed(), { now: NOW })
    const e: GanttEdge = model.edges[0]
    assert.deepEqual(Object.keys(e).sort(), ['id', 'impliedDate', 'lagDays', 'predecessorTaskId', 'state', 'successorTaskId', 'type'])
  })
})
