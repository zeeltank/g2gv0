import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { DragSession, IDLE, dragStep, thresholdFor, type AbortReason, type DragEffect, type DragInput, type DragState } from '../../components/domain/gantt/drag'

/**
 * THE LIFE OF ONE DRAG (components/domain/gantt/drag.ts): a press, a threshold, a drag, a drop, and every way a drag can be interrupted. Plain objects, no DOM: the DOM half is proved in
 * gantt-interaction.test.tsx. Interrupted gestures are the heart of it (impeccable / research C: "pointercancel, lost capture, blur or a second pointer must clear the drag state, and the next drag
 * must work"), so each way is a test, in each of the two phases a drag can be interrupted in, and each ends by running a whole new drag.
 */

const down = (id = 1, over: Partial<Extract<DragInput, { type: 'down' }>> = {}): DragInput => ({ type: 'down', pointerId: id, pointerType: 'mouse', isPrimary: true, button: 0, at: { x: 100, y: 50 }, ...over })
const move = (x: number, id = 1, y = 50): DragInput => ({ type: 'move', pointerId: id, at: { x, y } })
const up = (x: number, id = 1): DragInput => ({ type: 'up', pointerId: id, at: { x, y: 50 } })

function run(inputs: DragInput[], from: DragState = IDLE): { state: DragState; effects: Array<DragEffect | null> } {
  let state = from
  const effects: Array<DragEffect | null> = []
  for (const input of inputs) {
    const step = dragStep(state, input)
    state = step.state
    effects.push(step.effect)
  }
  return { state, effects }
}

/** A complete drag, which must work from any state this file leaves the machine in. */
function wholeDrag(state: DragState): DragEffect | null {
  const { effects, state: end } = run([down(9), move(140, 9), move(180, 9), up(180, 9)], state)
  assert.deepEqual(end, IDLE)
  return effects.at(-1) ?? null
}

describe('a press, a threshold and a drop', () => {
  it('is a click, not a drag, when the pointer is let go without moving past the threshold', () => {
    const { effects, state } = run([down(), move(103), up(103)])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', null, 'clicked'])
    assert.deepEqual(state, IDLE)
  })

  it('starts a drag when the pointer has moved a mouse\'s 4 px sideways, and keeps reporting the distance from the press', () => {
    assert.equal(thresholdFor('mouse'), 4)
    const { effects } = run([down(), move(103), move(104), move(160), up(160)])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', null, 'started', 'moved', 'committed'])
    assert.deepEqual(effects[2], { type: 'started', deltaX: 4, at: { x: 104, y: 50 } })
    assert.deepEqual(effects[3], { type: 'moved', deltaX: 60, at: { x: 160, y: 50 } })
    assert.deepEqual(effects[4], { type: 'committed', deltaX: 60, at: { x: 160, y: 50 } })
  })

  it('asks a finger for 8 px and a pen for 6, because a finger wobbles', () => {
    assert.equal(thresholdFor('touch'), 8)
    assert.equal(thresholdFor('pen'), 6)
    const finger = run([down(1, { pointerType: 'touch' }), move(106), up(106)])
    assert.equal(finger.effects.at(-1)?.type, 'clicked', '6 px is still a tap for a finger')
    const fingerDrag = run([down(1, { pointerType: 'touch' }), move(108)])
    assert.equal(fingerDrag.effects.at(-1)?.type, 'started')
  })

  it('counts the sideways distance only: a pointer that moves straight down never starts a drag', () => {
    const { effects, state } = run([down(), move(100, 1, 90), move(101, 1, 200)])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', null, null])
    assert.equal(state.phase, 'pressed')
  })

  it('works to the left as well: a drag left reports a negative distance, and the threshold is the same', () => {
    const { effects } = run([down(), move(97), move(60), up(60)])
    assert.deepEqual(effects.at(-1), { type: 'committed', deltaX: -40, at: { x: 60, y: 50 } })
    assert.equal(effects[1], null, '3 px left is below the threshold')
  })

  it('ignores a press that is not the primary pointer\'s main button: a right click, a middle click, a second finger', () => {
    for (const bad of [down(1, { button: 2 }), down(1, { button: 1 }), down(1, { isPrimary: false })]) {
      const { state, effects } = run([bad])
      assert.deepEqual(state, IDLE)
      assert.equal(effects[0], null)
    }
  })

  it('ignores movement, release and cancellation that name another pointer, and a second press of the same pointer', () => {
    const { state, effects } = run([down(1), move(300, 2), up(300, 2), { type: 'abort', reason: 'pointercancel', pointerId: 2 }, down(1)])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', null, null, null, null])
    assert.equal(state.phase, 'pressed', 'the first pointer is still the one being followed')
  })
})

describe('every way a drag can be interrupted clears it, and the next drag works', () => {
  const interruptions: Array<{ name: string; input: DragInput; reason: AbortReason }> = [
    { name: 'pointercancel (the browser took the touch for a scroll)', input: { type: 'abort', reason: 'pointercancel', pointerId: 1 }, reason: 'pointercancel' },
    { name: 'lostpointercapture (the element that held the pointer went away)', input: { type: 'abort', reason: 'lost-capture', pointerId: 1 }, reason: 'lost-capture' },
    { name: 'the window losing focus', input: { type: 'abort', reason: 'blur' }, reason: 'blur' },
    { name: 'Escape', input: { type: 'abort', reason: 'escape' }, reason: 'escape' },
    { name: 'the tab being hidden', input: { type: 'abort', reason: 'hidden' }, reason: 'hidden' },
    { name: 'the screen unmounting', input: { type: 'abort', reason: 'unmount' }, reason: 'unmount' },
    { name: 'a second pointer going down somewhere else', input: { type: 'other-pointer', pointerId: 2 }, reason: 'second-pointer' },
    { name: 'a second pointer pressing the same bar', input: down(2), reason: 'second-pointer' },
  ]

  for (const { name, input, reason } of interruptions) {
    it(`${name}, while the pointer is down and has not moved`, () => {
      const pressed = run([down()])
      const { state, effects } = run([input], pressed.state)
      assert.deepEqual(state, IDLE)
      assert.deepEqual(effects[0], { type: 'aborted', reason, wasDragging: false })
      assert.equal(wholeDrag(state)?.type, 'committed', 'the next drag works')
    })

    it(`${name}, while the bar is being dragged`, () => {
      const dragging = run([down(), move(160)])
      assert.equal(dragging.state.phase, 'dragging')
      const { state, effects } = run([input], dragging.state)
      assert.deepEqual(state, IDLE)
      assert.deepEqual(effects[0], { type: 'aborted', reason, wasDragging: true })
      assert.equal(wholeDrag(state)?.type, 'committed', 'the next drag works')
    })
  }

  it('does nothing for a lost capture that follows a pointerup: the drag was already over and committed', () => {
    const { effects, state } = run([down(), move(160), up(160), { type: 'abort', reason: 'lost-capture', pointerId: 1 }])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', 'started', 'committed', null])
    assert.deepEqual(state, IDLE)
  })

  it('does not end a drag for the cancellation of a different pointer', () => {
    const { state } = run([down(), move(160), { type: 'abort', reason: 'pointercancel', pointerId: 7 }])
    assert.equal(state.phase, 'dragging')
  })

  it('a pointer that goes down again after a drop starts a fresh press, not a continuation', () => {
    const { effects } = run([down(), move(160), up(160), down(), move(105), up(105)])
    assert.deepEqual(effects.map((effect) => effect?.type ?? null), ['pressed', 'started', 'committed', 'pressed', 'started', 'committed'])
    assert.deepEqual(effects.at(-1), { type: 'committed', deltaX: 5, at: { x: 105, y: 50 } }, 'measured from the second press, not the first')
  })
})

describe('DragSession', () => {
  function session() {
    const log: string[] = []
    const made = new DragSession<{ name: string }>({
      onPressed: (c) => log.push(`pressed ${c.name}`),
      onStarted: (c, dx) => log.push(`started ${c.name} ${dx}`),
      onMoved: (c, dx) => log.push(`moved ${c.name} ${dx}`),
      onCommitted: (c, dx) => log.push(`committed ${c.name} ${dx}`),
      onClicked: (c) => log.push(`clicked ${c.name}`),
      onAborted: (c, reason, was) => log.push(`aborted ${c.name} ${reason} ${was}`),
      onIdle: () => log.push('idle'),
    })
    return { made, log }
  }

  it('hands the context of the press to every callback and says "idle" once, after the drag is over by any road', () => {
    const { made, log } = session()
    made.input(down(), { name: 'bar A' })
    made.input(move(150))
    made.input(move(170))
    made.input(up(170))
    assert.deepEqual(log, ['pressed bar A', 'started bar A 50', 'moved bar A 70', 'committed bar A 70', 'idle'])
    assert.equal(made.phase, 'idle')
  })

  it('reports a click with its context, and an abort with whether a drag had begun', () => {
    const { made, log } = session()
    made.input(down(), { name: 'bar B' })
    made.input(up(100))
    made.input(down(2), { name: 'bar C' })
    made.input(move(180, 2))
    made.input({ type: 'abort', reason: 'escape' })
    assert.deepEqual(log, ['pressed bar B', 'clicked bar B', 'idle', 'pressed bar C', 'started bar C 80', 'aborted bar C escape true', 'idle'])
  })

  it('forgets the context when the drag is over, so a stray event cannot reach the last bar\'s callbacks', () => {
    const { made, log } = session()
    made.input(down(), { name: 'bar D' })
    made.input({ type: 'abort', reason: 'blur' })
    log.length = 0
    made.input(move(200))
    made.input(up(200))
    made.input({ type: 'abort', reason: 'escape' })
    assert.deepEqual(log, [])
  })

  it('says which pointer it is following, so a second one can be told from it', () => {
    const { made } = session()
    assert.equal(made.pointerId, null)
    made.input(down(5), { name: 'bar E' })
    assert.equal(made.pointerId, 5)
    made.input(down(6), { name: 'bar F' })
    assert.equal(made.pointerId, null, 'a second finger ended the first drag and started nothing')
  })
})
