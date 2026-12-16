import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import type { ScheduleExpected } from '@/types/support-projects'
import type { DateWindow } from './model'
import {
  EMPTY_PENDING,
  MAX_STALE_REFETCHES,
  canBeginMove,
  confirmedVersion,
  countPending,
  requestBody,
  savingTaskIds,
  shownWindows,
  step,
  type PendingAction,
  type PendingState,
  type StepResult,
} from './pending'

/**
 * Pending moves (WP-B5, 15 Dec 2026): optimistic, one request per task, a refetch never overwrites a move in flight (SP-29), rollback, conflict.
 *
 * `step` is pure, so each test is a short story told in actions. The story of the real run (SP-29) is "a refetch lands while the move is on its way, and another that was asked for
 * before the answer lands after it".
 */

const win = (start: string | null, due: string | null): DateWindow => ({ start, due })
const ex = (start: string | null, due: string | null): ScheduleExpected => ({ planned_start_date: start, due_date: due })

function deepFreeze<T>(value: T): T {
  if (typeof value === 'object' && value !== null && !Object.isFrozen(value)) {
    Object.freeze(value)
    for (const inner of Object.values(value)) deepFreeze(inner)
  }
  return value
}

/** Run actions one after another, collecting every request that was sent. */
function run(actions: PendingAction[], from: PendingState = EMPTY_PENDING): { state: PendingState; sent: StepResult['send'] } {
  let state = from
  const sent: StepResult['send'] = []
  for (const action of actions) {
    const result = step(state, action)
    state = result.state
    sent.push(...result.send)
  }
  return { state, sent }
}

/** A due-only task 18 Dec dragged to 22 Dec. */
const dragA = (taskId = '1'): PendingAction => ({ type: 'move', taskId, target: win(null, '2026-12-22'), write: { due_date: '2026-12-22' }, expected: ex(null, '2026-12-18') })

describe('an optimistic move', () => {
  it('shows the dropped dates at once, sends one request with the next sequence number, and says which task is saving', () => {
    const { state, sent } = run([dragA()])
    assert.deepEqual(sent, [{ taskId: '1', seq: 1, write: { due_date: '2026-12-22' }, expected: ex(null, '2026-12-18'), target: win(null, '2026-12-22') }])
    assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-22')]])
    assert.deepEqual([...savingTaskIds(state)], ['1'])
    assert.equal(state.clock, 1)
    assert.deepEqual(countPending(state), { saving: 1, failed: 0, conflicts: 0 })
  })

  it('turns the request into the exact body: its date keys, expected and via, and nothing else', () => {
    const { sent } = run([dragA()])
    assert.deepEqual(requestBody(sent[0]), { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
  })

  it('keeps tasks apart: a move of one does not touch another', () => {
    const { state, sent } = run([dragA('1'), dragA('2')])
    assert.deepEqual(sent.map((r) => [r.taskId, r.seq]), [['1', 1], ['2', 2]])
    assert.deepEqual([...shownWindows(state).keys()].sort(), ['1', '2'])
  })

  it('on an answer: the acknowledged dates are shown (what the server stored, not what was asked), and nothing more is sent', () => {
    const { state, sent } = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }])
    assert.equal(sent.length, 1)
    assert.equal(state.entries['1'].phase, 'settled')
    assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-22')]])
    assert.deepEqual([...savingTaskIds(state)], [])
    const adjusted = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-23') }])
    assert.deepEqual([...shownWindows(adjusted.state)], [['1', win(null, '2026-12-23')]], 'the server\'s word is what is shown')
  })

  it('the next move of a settled task sends the acknowledged dates as expected, not the feed\'s old ones', () => {
    const { state } = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }])
    assert.deepEqual(confirmedVersion(state, '1', ex(null, '2026-12-18')), ex(null, '2026-12-22'))
    assert.deepEqual(confirmedVersion(EMPTY_PENDING, '1', ex(null, '2026-12-18')), ex(null, '2026-12-18'), 'a task with no entry: the feed\'s version')
    const second = step(state, { type: 'move', taskId: '1', target: win(null, '2026-12-24'), write: { due_date: '2026-12-24' }, expected: confirmedVersion(state, '1', ex(null, '2026-12-18')) })
    assert.deepEqual(requestBody(second.send[0]), { due_date: '2026-12-24', expected: { planned_start_date: null, due_date: '2026-12-22' }, via: 'gantt' })
    assert.equal(second.send[0].seq, 2 + 1, 'sequence numbers only go up')
  })
})

describe('a second move while the first is on its way', () => {
  it('is queued, not sent: its expected dates are the ones the first answer will say, which nobody knows yet', () => {
    const second: PendingAction = { type: 'move', taskId: '1', target: win(null, '2026-12-25'), write: { due_date: '2026-12-25' }, expected: ex(null, '2026-12-18') }
    const { state, sent } = run([dragA(), second])
    assert.equal(sent.length, 1, 'only the first request is out')
    assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-25')]], 'the bar is where the newest drag left it')
    const entry = state.entries['1']
    assert.ok(entry.phase === 'inflight' && entry.queued !== null)
    if (entry.phase === 'inflight') assert.deepEqual(entry.queued, { seq: 2, write: { due_date: '2026-12-25' }, target: win(null, '2026-12-25') })
  })

  it('a third move replaces the second: the days in between are not wanted', () => {
    const move = (day: string): PendingAction => ({ type: 'move', taskId: '1', target: win(null, day), write: { due_date: day }, expected: ex(null, '2026-12-18') })
    const { state, sent } = run([dragA(), move('2026-12-25'), move('2026-12-28')])
    assert.equal(sent.length, 1)
    const entry = state.entries['1']
    assert.ok(entry.phase === 'inflight')
    if (entry.phase === 'inflight') assert.deepEqual(entry.queued?.target, win(null, '2026-12-28'))
    assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-28')]])
  })

  it('goes out when the first is answered, against the dates that answer says are stored', () => {
    const queued: PendingAction = { type: 'move', taskId: '1', target: win(null, '2026-12-25'), write: { due_date: '2026-12-25' }, expected: ex(null, '2026-12-18') }
    const { state, sent } = run([dragA(), queued, { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }])
    assert.equal(sent.length, 2)
    assert.deepEqual(requestBody(sent[1]), { due_date: '2026-12-25', expected: { planned_start_date: null, due_date: '2026-12-22' }, via: 'gantt' })
    assert.equal(sent[1].seq, 2, 'it keeps the sequence number it was given when the person made the move')
    assert.equal(state.entries['1'].phase, 'inflight')
    assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-25')]], 'the bar did not flicker back to the acknowledged dates in between')
    const done = step(state, { type: 'ack', taskId: '1', seq: 2, schedule: win(null, '2026-12-25') })
    assert.equal(done.state.entries['1'].phase, 'settled')
    assert.deepEqual(done.send, [])
  })

  it('is not sent at all when the newest intent put the bar back where the server now has it', () => {
    const back: PendingAction = { type: 'move', taskId: '1', target: win(null, '2026-12-22'), write: { due_date: '2026-12-22' }, expected: ex(null, '2026-12-18') }
    const { state, sent } = run([dragA(), back, { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }])
    assert.equal(sent.length, 1)
    assert.equal(state.entries['1'].phase, 'settled')
  })

  it('keeps the newest intent for Retry when the first fails, with the dates the first was sent against', () => {
    const queued: PendingAction = { type: 'move', taskId: '1', target: win(null, '2026-12-25'), write: { due_date: '2026-12-25' }, expected: ex(null, '2026-12-18') }
    const { state } = run([dragA(), queued, { type: 'fail', taskId: '1', seq: 1, message: 'The server did not answer.' }])
    const entry = state.entries['1']
    assert.ok(entry.phase === 'failed')
    if (entry.phase === 'failed') {
      assert.equal(entry.message, 'The server did not answer.')
      assert.deepEqual(entry.retry.target, win(null, '2026-12-25'))
      assert.deepEqual(entry.retry.expected, ex(null, '2026-12-18'), 'nothing was written, so the dates are still the ones before')
    }
  })
})

describe('a failure rolls back', () => {
  it('stops showing the dropped dates, keeps the server\'s sentence, and Retry sends the same intent again with a new sequence number', () => {
    const { state } = run([dragA(), { type: 'fail', taskId: '1', seq: 1, message: 'You can change a task only if it is yours, you gave it, or you created it.' }])
    assert.deepEqual([...shownWindows(state)], [], 'the bar is back where the feed has it')
    assert.deepEqual([...savingTaskIds(state)], [])
    const entry = state.entries['1']
    assert.ok(entry.phase === 'failed')
    if (entry.phase === 'failed') assert.equal(entry.message, 'You can change a task only if it is yours, you gave it, or you created it.')
    assert.deepEqual(countPending(state), { saving: 0, failed: 1, conflicts: 0 })

    const retried = step(state, { type: 'retry', taskId: '1' })
    assert.equal(retried.send.length, 1)
    assert.equal(retried.send[0].seq, 3)
    assert.deepEqual(requestBody(retried.send[0]), { due_date: '2026-12-22', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
    assert.deepEqual([...shownWindows(retried.state)], [['1', win(null, '2026-12-22')]])
  })

  it('Dismiss removes the failure; a new move replaces it', () => {
    const failed = run([dragA(), { type: 'fail', taskId: '1', seq: 1, message: 'x' }]).state
    assert.deepEqual(step(failed, { type: 'dismiss', taskId: '1' }).state.entries, {})
    const again = step(failed, { type: 'move', taskId: '1', target: win(null, '2026-12-30'), write: { due_date: '2026-12-30' }, expected: ex(null, '2026-12-18') })
    assert.equal(again.send.length, 1)
    assert.equal(again.state.entries['1'].phase, 'inflight')
  })

  it('a failure that arrives for a request that is no longer the current one changes nothing', () => {
    const { state } = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }])
    const late = step(state, { type: 'fail', taskId: '1', seq: 1, message: 'late' })
    assert.equal(late.state, state, 'the same state object: nothing happened')
  })

  it('Retry and Dismiss do nothing for a task that has not failed', () => {
    const { state } = run([dragA()])
    assert.equal(step(state, { type: 'retry', taskId: '1' }).state, state)
    assert.equal(step(state, { type: 'dismiss', taskId: '1' }).state, state)
    assert.equal(step(EMPTY_PENDING, { type: 'retry', taskId: '9' }).state, EMPTY_PENDING)
  })
})

describe('a 409 is a conflict, not a failure (DT-18)', () => {
  const conflicted = () => run([
    dragA(),
    { type: 'conflict', taskId: '1', seq: 1, current: win('2026-12-21', '2026-12-24'), message: 'Meera Joshi changed the dates of this task while you were moving it.', updatedBy: 'Meera Joshi', updatedAt: '2026-12-15T11:42:07+00:00' },
  ]).state

  it('shows THEIR dates, keeps mine, and names who changed them', () => {
    const state = conflicted()
    assert.deepEqual([...shownWindows(state)], [['1', win('2026-12-21', '2026-12-24')]])
    const entry = state.entries['1']
    assert.ok(entry.phase === 'conflict')
    if (entry.phase === 'conflict') {
      assert.deepEqual(entry.mine.target, win(null, '2026-12-22'))
      assert.equal(entry.updatedBy, 'Meera Joshi')
      assert.equal(entry.updatedAt, '2026-12-15T11:42:07+00:00')
      assert.deepEqual(entry.base, win(null, '2026-12-18'))
    }
    assert.deepEqual(countPending(state), { saving: 0, failed: 0, conflicts: 1 })
  })

  it('takes no further move until it is settled', () => {
    const state = conflicted()
    assert.equal(canBeginMove(state, '1'), false)
    assert.equal(canBeginMove(state, '2'), true, 'another task is free')
    const ignored = step(state, dragA())
    assert.equal(ignored.state, state)
    assert.deepEqual(ignored.send, [])
  })

  it('"Use mine" sends my dates again against theirs', () => {
    const resolved = step(conflicted(), { type: 'resolve', taskId: '1', choice: 'mine' })
    assert.equal(resolved.send.length, 1)
    assert.deepEqual(requestBody(resolved.send[0]), { due_date: '2026-12-22', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-24' }, via: 'gantt' })
    assert.equal(resolved.state.entries['1'].phase, 'inflight')
    assert.deepEqual([...shownWindows(resolved.state)], [['1', win(null, '2026-12-22')]])
  })

  it('"Keep theirs" accepts their dates and sends nothing', () => {
    const resolved = step(conflicted(), { type: 'resolve', taskId: '1', choice: 'theirs' })
    assert.deepEqual(resolved.send, [])
    assert.equal(resolved.state.entries['1'].phase, 'settled')
    assert.deepEqual([...shownWindows(resolved.state)], [['1', win('2026-12-21', '2026-12-24')]])
    assert.equal(canBeginMove(resolved.state, '1'), true)
  })

  it('a conflict with a newer intent waiting offers the newer one as mine', () => {
    const second: PendingAction = { type: 'move', taskId: '1', target: win(null, '2026-12-28'), write: { due_date: '2026-12-28' }, expected: ex(null, '2026-12-18') }
    const state = run([dragA(), second, { type: 'conflict', taskId: '1', seq: 1, current: win('2026-12-21', '2026-12-24'), message: 'x' }]).state
    const entry = state.entries['1']
    assert.ok(entry.phase === 'conflict')
    if (entry.phase === 'conflict') assert.deepEqual(entry.mine.target, win(null, '2026-12-28'))
  })

  it('does nothing for a resolve that is not about a conflict', () => {
    const { state } = run([dragA()])
    assert.equal(step(state, { type: 'resolve', taskId: '1', choice: 'mine' }).state, state)
  })
})

describe('SP-29: a refetch never overwrites a move (the test that failed in the real run)', () => {
  const rows = (...pairs: Array<[string, DateWindow]>): ReadonlyMap<string, DateWindow> => new Map(pairs)

  it('leaves a task alone while its move is on its way, whatever dates the list carries', () => {
    const { state } = run([dragA()])
    const refetched = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-18')]), issuedAt: 0 })
    assert.equal(refetched.state, state, 'nothing changed')
    assert.deepEqual([...shownWindows(refetched.state)], [['1', win(null, '2026-12-22')]])
    const later = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-18')]), issuedAt: 99 })
    assert.deepEqual([...shownWindows(later.state)], [['1', win(null, '2026-12-22')]], 'even a list asked for after the move began')
  })

  it('keeps the acknowledged dates against a list that was asked for BEFORE the answer and arrives after it', () => {
    let state = run([dragA()]).state
    const askedBeforeTheAnswer = state.clock // the list is requested now: its rows may be from before the write
    state = step(state, { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }).state
    const arrived = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-18')]), issuedAt: askedBeforeTheAnswer })
    assert.deepEqual([...shownWindows(arrived.state)], [['1', win(null, '2026-12-22')]], 'the old date does not come back')
    assert.equal(arrived.state, state)
  })

  it('also keeps them against a list asked before the answer that carries the NEW dates (it proves nothing yet), and lets go on the first list asked after', () => {
    let state = run([dragA()]).state
    const askedBefore = state.clock
    state = step(state, { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }).state
    assert.equal(step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-22')]), issuedAt: askedBefore }).state, state)
    const askedAfter = state.clock
    const agreed = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-22')]), issuedAt: askedAfter })
    assert.deepEqual(agreed.state.entries, {}, 'the list agrees with the answer: the overlay has done its job')
    assert.deepEqual([...shownWindows(agreed.state)], [])
  })

  it('reads a list asked AFTER the answer that still shows the dates from before the write as a stale read, up to twice, then takes the server\'s word', () => {
    assert.equal(MAX_STALE_REFETCHES, 2)
    let state = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }]).state
    const old = rows(['1', win(null, '2026-12-18')])
    for (let seen = 1; seen <= MAX_STALE_REFETCHES; seen++) {
      state = step(state, { type: 'refetch', windows: old, issuedAt: state.clock }).state
      assert.deepEqual([...shownWindows(state)], [['1', win(null, '2026-12-22')]], `stale list number ${seen}`)
    }
    state = step(state, { type: 'refetch', windows: old, issuedAt: state.clock }).state
    assert.deepEqual([...shownWindows(state)], [], 'a third list that says the old dates: the server\'s word is taken')
    assert.deepEqual(state.entries, {})
  })

  it('takes a list asked after the answer that shows other dates altogether: somebody else changed the task', () => {
    const state = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }]).state
    const next = step(state, { type: 'refetch', windows: rows(['1', win('2026-12-21', '2026-12-30')]), issuedAt: state.clock })
    assert.deepEqual(next.state.entries, {})
  })

  it('leaves a task that is not in the list, a conflict and a failure alone', () => {
    const settled = run([dragA(), { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }]).state
    assert.equal(step(settled, { type: 'refetch', windows: rows(['9', win(null, '2026-12-01')]), issuedAt: settled.clock }).state, settled)
    const conflict = run([dragA('2'), { type: 'conflict', taskId: '2', seq: 1, current: win(null, '2026-12-24'), message: 'x' }]).state
    assert.equal(step(conflict, { type: 'refetch', windows: rows(['2', win(null, '2026-12-18')]), issuedAt: 99 }).state, conflict)
    const failed = run([dragA('3'), { type: 'fail', taskId: '3', seq: 1, message: 'x' }]).state
    assert.equal(step(failed, { type: 'refetch', windows: rows(['3', win(null, '2026-12-18')]), issuedAt: 99 }).state, failed)
  })

  it('the whole real run: the bar shows the dropped day at every step, whatever order the answers arrive in', () => {
    const shownDue = (s: PendingState): string | null | undefined => shownWindows(s).get('1')?.due
    let state: PendingState = EMPTY_PENDING
    // The user drags 18 -> 22 Dec. A list for the page was asked for just before the drop, and a second one just after the request left.
    const listBeforeDrop = state.clock
    state = step(state, dragA()).state
    const listAfterDrop = state.clock
    assert.equal(shownDue(state), '2026-12-22', 'optimistic')
    // The first list comes back with the old dates while the write is still on its way.
    state = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-18')]), issuedAt: listBeforeDrop }).state
    assert.equal(shownDue(state), '2026-12-22', 'a refetch landed in flight')
    // The write is answered 200.
    state = step(state, { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') }).state
    assert.equal(shownDue(state), '2026-12-22', 'after the answer')
    // The second list, asked while the write was in flight, comes back after the answer with the old dates (the stale read of SP-29).
    state = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-18')]), issuedAt: listAfterDrop }).state
    assert.equal(shownDue(state), '2026-12-22', 'a list that was asked for before the answer landed after it')
    // A list asked for after the answer arrives and agrees.
    state = step(state, { type: 'refetch', windows: rows(['1', win(null, '2026-12-22')]), issuedAt: state.clock }).state
    assert.equal(shownDue(state), undefined, 'the feed has the dates now and the overlay is gone')
  })
})

describe('what the reducer promises', () => {
  it('ignores an answer with a sequence number that is not the one in flight', () => {
    const { state } = run([dragA()])
    for (const answer of [
      { type: 'ack', taskId: '1', seq: 7, schedule: win(null, '2026-12-22') },
      { type: 'fail', taskId: '1', seq: 7, message: 'x' },
      { type: 'conflict', taskId: '1', seq: 7, current: win(null, '2026-12-24'), message: 'x' },
      { type: 'ack', taskId: '404', seq: 1, schedule: win(null, '2026-12-22') },
    ] as PendingAction[]) {
      const result = step(state, answer)
      assert.equal(result.state, state, answer.type)
      assert.deepEqual(result.send, [])
    }
  })

  it('never changes the state it is given', () => {
    const base = deepFreeze(run([dragA(), { type: 'move', taskId: '1', target: win(null, '2026-12-25'), write: { due_date: '2026-12-25' }, expected: ex(null, '2026-12-18') }]).state)
    const actions: PendingAction[] = [
      dragA('2'),
      { type: 'ack', taskId: '1', seq: 1, schedule: win(null, '2026-12-22') },
      { type: 'fail', taskId: '1', seq: 1, message: 'x' },
      { type: 'conflict', taskId: '1', seq: 1, current: win(null, '2026-12-24'), message: 'x' },
      { type: 'refetch', windows: new Map([['1', win(null, '2026-12-18')]]), issuedAt: 5 },
      { type: 'retry', taskId: '1' },
    ]
    for (const action of actions) assert.doesNotThrow(() => step(base, action), action.type)
  })

  it('on any run of events: one request out per task, sequence numbers that never repeat and rise within a task, and an in-flight entry exactly when a request is out', () => {
    // Seeded so a failure can be replayed.
    let seed = 31337
    const random = () => {
      seed = (seed * 1664525 + 1013904223) % 4294967296
      return seed / 4294967296
    }
    const tasks = ['1', '2', '3']
    for (let round = 0; round < 400; round++) {
      let state: PendingState = EMPTY_PENDING
      const lastSeq = new Map<string, number>()
      const everSent = new Set<number>()
      let clock = state.clock
      for (let i = 0; i < 40; i++) {
        const taskId = tasks[Math.floor(random() * tasks.length)]
        const before = state.entries[taskId]
        const out = before?.phase === 'inflight' ? before.request.seq : 99
        const pick = random()
        let action: PendingAction
        if (pick < 0.3) {
          const day = `2026-12-${String(10 + Math.floor(random() * 20)).padStart(2, '0')}`
          action = { type: 'move', taskId, target: win(null, day), write: { due_date: day }, expected: ex(null, '2026-12-01') }
        } else if (pick < 0.5) action = { type: 'ack', taskId, seq: random() < 0.9 ? out : 98, schedule: win(null, '2026-12-20') }
        else if (pick < 0.6) action = { type: 'fail', taskId, seq: random() < 0.9 ? out : 98, message: 'x' }
        else if (pick < 0.68) action = { type: 'conflict', taskId, seq: random() < 0.9 ? out : 98, current: win(null, '2026-12-05'), message: 'x' }
        else if (pick < 0.75) action = { type: 'resolve', taskId, choice: random() < 0.5 ? 'mine' : 'theirs' }
        else if (pick < 0.82) action = { type: 'retry', taskId }
        else if (pick < 0.86) action = { type: 'dismiss', taskId }
        else action = { type: 'refetch', windows: new Map(tasks.map((id) => [id, win(null, '2026-12-01')])), issuedAt: Math.floor(random() * (state.clock + 1)) }

        const result = step(state, action)
        const where = `round ${round} step ${i} (${action.type} for task ${taskId})`

        // At most one request per task leaves in one step, and it leaves only when none is out, or when the one that was out has just been answered.
        const perTask = new Map<string, number>()
        for (const request of result.send) {
          perTask.set(request.taskId, (perTask.get(request.taskId) ?? 0) + 1)
          assert.ok(!everSent.has(request.seq), `${where}: sequence number ${request.seq} was used twice`)
          everSent.add(request.seq)
          assert.ok(request.seq > (lastSeq.get(request.taskId) ?? 0), `${where}: sequence numbers rise within a task`)
          lastSeq.set(request.taskId, request.seq)
          const was = state.entries[request.taskId]
          assert.ok(was?.phase !== 'inflight' || (action.type === 'ack' && action.seq === was.request.seq), `${where}: a request left while another was out`)
        }
        for (const [, count] of perTask) assert.equal(count, 1, `${where}: two requests for one task in one step`)

        // The entry of every task is in flight exactly when the last request sent for it has not been answered; and what it holds is that request.
        for (const id of tasks) {
          const entry = result.state.entries[id]
          if (entry?.phase === 'inflight') {
            assert.equal(entry.request.seq, lastSeq.get(id), `${where}: task ${id} is in flight with a request that was never the last one sent`)
            if (entry.queued) assert.ok(entry.queued.seq > entry.request.seq, `${where}: the queued move is newer than the one in flight`)
          }
        }
        assert.ok(result.state.clock >= clock, `${where}: the clock never goes back`)
        clock = result.state.clock
        // What is shown for a task in flight is the newest intent.
        for (const [id, shown] of shownWindows(result.state)) {
          const entry = result.state.entries[id]
          if (entry.phase === 'inflight') assert.deepEqual(shown, entry.queued ? entry.queued.target : entry.request.target, where)
        }
        state = result.state
      }
    }
  })
})
