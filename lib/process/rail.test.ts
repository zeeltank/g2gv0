import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { run, runStep } from './fixtures'
import { COMPACT_TICK_LIMIT, drawsEveryTick, railBlocks, railText, segmentsFromCount, segmentsFromProgress, segmentsFromRun, segmentsFromTitles, type RailSegment } from './rail'

const seg = (index: number, title: string, state: RailSegment['state'], attention: RailSegment['attention'] = null): RailSegment => ({ index, title, state, attention })

describe('which ticks a rail has', () => {
  it('counts only the numbered steps: Start and End are not ticks', () => {
    const steps = [runStep({ node_key: 'start', step_type: 'start', title: 'Start', state: 'done' }), ...run().steps, runStep({ node_key: 'end', step_type: 'end', title: 'End' })]

    assert.deepEqual(segmentsFromRun(steps).map((s) => [s.index, s.title, s.state]), [[1, 'Collect documents', 'done'], [2, 'Set up laptop', 'now'], [3, 'Approve the seat', 'next'], [4, 'Welcome call', 'upcoming']])
  })

  it('a process that has not been started has every step still ahead', () => {
    assert.deepEqual(segmentsFromTitles(['A', 'B']).map((s) => s.state), ['upcoming', 'upcoming'])
  })

  it('carries a step that needs attention', () => {
    const steps = [runStep({ node_key: 's1', title: 'A', state: 'now', attention: 'needs_person' })]

    assert.equal(segmentsFromRun(steps)[0].attention, 'needs_person')
  })
})

describe('what the rail says in words', () => {
  it('names the step that is current: "Step 3 of 7: Interview, in progress"', () => {
    const segments = [seg(1, 'Screen', 'done'), seg(2, 'Call', 'done'), seg(3, 'Interview', 'now'), ...[4, 5, 6, 7].map((n) => seg(n, `S${n}`, 'upcoming'))]

    assert.equal(railText(segments, 'running'), 'Step 3 of 7: Interview, in progress')
  })

  it('says so when the current step needs a new person, instead of "in progress"', () => {
    assert.equal(railText([seg(1, 'Interview', 'now', 'needs_person'), seg(2, 'Offer', 'upcoming')], 'running'), 'Step 1 of 2: Interview, needs a new person')
    assert.equal(railText([seg(1, 'Interview', 'now', 'needs_attention')], 'running'), 'Step 1 of 1: Interview, needs attention')
  })

  it('says every step that is current when several are, in the order they are numbered', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'Pack', 'now'), seg(3, 'Ship', 'now'), seg(4, 'End', 'upcoming')], 'running'), 'Steps 2 and 3 of 4: Pack and Ship, in progress')
  })

  it('does not name a skipped step as the one up next: it was handled, so the next step is the one after it', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'skipped'), seg(3, 'C', 'upcoming')], 'running'), 'Step 3 of 3: C, up next')
  })

  it('counts a skipped step as handled when it says how far a cancelled run got', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'skipped'), seg(3, 'C', 'cancelled')], 'cancelled'), 'Cancelled after 2 of 3 steps')
  })

  it('says all done for a running run whose every step has been done or skipped', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'skipped')], 'running'), 'All 2 steps done')
  })

  it('names the step that is up next when none is current yet', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'next'), seg(3, 'C', 'upcoming')], 'running'), 'Step 2 of 3: B, up next')
  })

  it('says a finished run is finished, and counts a skipped step as handled', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'skipped')], 'completed'), 'All 2 steps done')
    assert.equal(railText([seg(1, 'A', 'done')], 'completed'), 'The one step is done')
  })

  it('says how far a cancelled run got', () => {
    assert.equal(railText([seg(1, 'A', 'done'), seg(2, 'B', 'cancelled'), seg(3, 'C', 'cancelled')], 'cancelled'), 'Cancelled after 1 of 3 steps')
    assert.equal(railText([seg(1, 'A', 'cancelled')], 'cancelled'), 'Cancelled before any step was done')
  })

  it('a process with no run says how many steps it has', () => {
    assert.equal(railText(segmentsFromTitles(['A', 'B', 'C']), null), '3 steps')
    assert.equal(railText(segmentsFromTitles(['A']), null), '1 step')
    assert.equal(railText([], null), 'No steps yet')
  })

  it('a long title is shortened in the sentence, so a screen reader is not read a paragraph', () => {
    const text = railText([seg(1, 'x'.repeat(200), 'now')], 'running')

    assert.ok(text.length < 120, text.length.toString())
    assert.ok(text.includes('…'))
  })
})

describe('a long process folds into blocks', () => {
  it('joins neighbours in the same state, so 60 steps are a few blocks', () => {
    const segments = [...Array.from({ length: 20 }, (_v, i) => seg(i + 1, `S${i + 1}`, 'done')), seg(21, 'Now', 'now'), ...Array.from({ length: 39 }, (_v, i) => seg(i + 22, `S${i + 22}`, 'upcoming'))]
    const blocks = railBlocks(segments)

    assert.deepEqual(blocks.map((b) => [b.state, b.count, b.first]), [['done', 20, 1], ['now', 1, 21], ['upcoming', 39, 22]])
  })

  it('keeps a step that needs attention apart from its neighbours in the same state', () => {
    const blocks = railBlocks([seg(1, 'A', 'now'), seg(2, 'B', 'now', 'needs_person'), seg(3, 'C', 'now')])

    assert.deepEqual(blocks.map((b) => [b.count, b.attention]), [[1, false], [1, true], [1, false]])
  })

  it('draws one tick per step up to the limit, and blocks beyond it', () => {
    const many = (n: number) => segmentsFromTitles(Array.from({ length: n }, (_v, i) => `S${i}`))

    assert.equal(drawsEveryTick(many(COMPACT_TICK_LIMIT)), true)
    assert.equal(drawsEveryTick(many(COMPACT_TICK_LIMIT + 1)), false)
  })
})

describe('a rail for something known only by its counts', () => {
  it('a list row knows only how many steps: every one is still ahead', () => {
    assert.deepEqual(segmentsFromCount(3).map((s) => [s.index, s.state]), [[1, 'upcoming'], [2, 'upcoming'], [3, 'upcoming']])
    assert.deepEqual(segmentsFromCount(0), [])
    assert.deepEqual(segmentsFromCount(-2), [])
  })

  it('a run known only by its progress has its done steps, one in progress, then the rest', () => {
    assert.deepEqual(segmentsFromProgress({ done: 2, total: 5 }, 'running').map((s) => s.state), ['done', 'done', 'now', 'upcoming', 'upcoming'])
    assert.deepEqual(segmentsFromProgress({ done: 5, total: 5 }, 'completed').map((s) => s.state), ['done', 'done', 'done', 'done', 'done'])
    assert.deepEqual(segmentsFromProgress({ done: 1, total: 3 }, 'cancelled').map((s) => s.state), ['done', 'cancelled', 'cancelled'])
    assert.deepEqual(segmentsFromProgress({ done: 9, total: 3 }, 'running').map((s) => s.state), ['done', 'done', 'done'], 'more done than steps cannot overflow')
  })
})
