import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { scenario } from './gantt-fixtures'
import { absent, disposeAll, mountGantt, type GanttHarness } from './gantt-test-kit'

/**
 * THE POINTER AND THE SAVE (part 2): real pointer events on the real component, in the repo's fake browser.
 *
 * jsdom has no layout and no PointerEvent, so a position is the `clientX` of the event the test sends (the day scale is 40 px a day, so 80 px is two days) and a bar's place is read off its inline
 * `transform`. What these tests CAN prove is the logic between a pointer and a request: which request, in what order, what the bar shows meanwhile, what clears a drag, what rolls back. What they
 * cannot prove is how a real browser delivers pointers (capture, touch, a scroll that takes the touch): that is the lead's check in a real browser.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const translateX = (el: Element) => Number(/translateX\((-?[\d.]+)px\)/.exec(el.getAttribute('style') ?? '')?.[1])
const live = (g: GanttHarness) => g.q('[data-gantt-live]')!.textContent ?? ''
const alerts = (g: GanttHarness) => g.qa('[role="alert"]').map((alert) => alert.textContent ?? '')
const paint = (g: GanttHarness, key: string) => g.bar(key).querySelector('[data-gantt-part="move"]') as HTMLElement
const zone = (g: GanttHarness, key: string, part: 'resize-start' | 'resize-end' | 'add-start') => g.bar(key).querySelector(`[data-gantt-handle="${part}"]`) as HTMLElement

/**
 * Press on `el` (a bar, or one of its resize zones), move to `x` in two steps, and (unless told not to) let go there. A browser sends the click right after the release; so does this.
 * The pointer is captured by the button on the press, so the moves and the release go to the button, not to whatever small zone inside it was pressed: the element a zone is drawn as can change
 * under the pointer (a diamond becomes a bar when it is given a start), the button does not.
 */
async function drag(g: GanttHarness, el: Element, dx: number, options: { release?: boolean; id?: number; clickAfter?: boolean } = {}) {
  const id = options.id ?? 1
  const captured = el.closest('button') ?? el
  await g.pointer('pointerdown', el, { x: 500, id })
  await g.pointer('pointermove', captured, { x: 500 + Math.round(dx / 2), id })
  await g.pointer('pointermove', captured, { x: 500 + dx, id })
  if (options.release === false) return
  if (options.clickAfter === false) await g.pointer('pointerup', captured, { x: 500 + dx, id })
  else await g.release(captured, { x: 500 + dx, id })
}

const body = (g: GanttHarness, index = 0) => g.server.calls[index].body

describe('dragging a bar', () => {
  it('moves a task with both dates by the days it was dragged, shows it at once, and sends exactly one request with both dates, what it expected and via gantt', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.hold = true
    const shape = g.bar('task:505')
    assert.equal(translateX(shape), 1080)
    await drag(g, shape, 80)
    assert.equal(translateX(g.bar('task:505')), 1160, 'the bar is at its new place before the server has answered')
    assert.equal(g.server.calls.length, 1, 'one request, sent at the drop and not while dragging')
    assert.deepEqual(body(g), { planned_start_date: '2026-12-23', due_date: '2027-01-01', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
    assert.deepEqual(g.server.calls[0].context, { token: 'test', sub_institute_id: '6', syear: '2026' }, 'with the three keys that say who is asking, like every request of the app')
    assert.equal(g.server.calls[0].method, 'PUT')
    assert.match(g.server.calls[0].url, /\/task-management\/workspace\/505\/schedule$/)
    assert.match(g.q('[data-gantt-saving]')!.textContent ?? '', /Saving 1 change/)
    assert.equal(g.bar('task:505').getAttribute('aria-busy'), 'true')

    g.server.release()
    await g.settle()
    absent(g.q('[data-gantt-saving]'))
    assert.equal(translateX(g.bar('task:505')), 1160, 'and stays')
    assert.equal(live(g), 'Apply per institute. Saved')
    assert.equal(g.server.stored.get('505')?.start, '2026-12-23')
  })

  it('does not open the dates popover for the click a browser sends after a drag, but does for a real click later', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    absent(g.q('[data-gantt-dates]'), 'the drag\'s own click is ignored')
    await new Promise((resolve) => setTimeout(resolve, 450))
    await g.k.click(g.bar('task:505'))
    await g.settle()
    assert.ok(g.q('[data-gantt-dates]'), 'a click once the drag is long over opens the dates')
  })

  it('previews while dragging with a label that says where it would land, and changes nothing on the server until the drop', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:505'), 80, { release: false })
    assert.equal(translateX(g.bar('task:505')), 1160)
    assert.equal(g.q('[data-gantt-floating]')!.textContent, 'Moved to 23 Dec 2026 to 1 Jan 2027')
    assert.equal(g.server.calls.length, 0)
    assert.equal(g.q('[data-gantt-scroller]')!.closest('[data-gantt]')!.getAttribute('data-dragging'), 'true', 'text selection is off while dragging')
  })

  it('snaps to whole days: 30 px is a day, 19 px is none, and a half day rounds away from zero both ways', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:505'), 19)
    await g.settle()
    assert.equal(g.server.calls.length, 0, '19 px is under half a day: nothing to send')
    await drag(g, g.bar('task:505'), 20)
    await g.settle()
    assert.equal(body(g).due_date, '2026-12-31', '20 px is half a day: it rounds to one')
    await drag(g, g.bar('task:504'), -20, { id: 2 })
    await g.settle()
    assert.equal(g.server.calls.at(-1)!.body.due_date, '2026-12-17', 'and to the left alike')
  })

  it('resizes the end by dragging its zone: the new due date and the start unchanged, one request', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, zone(g, 'task:505', 'resize-end'), 40)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-21', due_date: '2026-12-31', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
    assert.equal(translateX(g.bar('task:505')), 1080, 'the start did not move')
  })

  it('resizes the start by dragging its zone: the new start date only', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, zone(g, 'task:505', 'resize-start'), -80)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-19', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('stops a resize at one day instead of letting the start pass the due date, and says so', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, zone(g, 'task:510', 'resize-start'), 400, { release: false })
    assert.match(g.q('[data-gantt-floating]')!.textContent ?? '', /One day is the shortest/)
    await g.pointer('pointerup', g.bar('task:510'), { x: 900 })
    await g.settle()
    assert.deepEqual(body(g).planned_start_date, '2026-12-29', 'the start stops on the due date')
    assert.equal('due_date' in body(g), false)
  })

  it('gives a due-only task a start by dragging its left zone leftwards: the start date only, and the diamond becomes a bar', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.ok(g.q('[data-gantt-deadline="task:503"]'))
    await drag(g, zone(g, 'task:503', 'add-start'), -120)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-11', expected: { planned_start_date: null, due_date: '2026-12-14' }, via: 'gantt' })
    assert.ok(g.q('[data-gantt-bar="task:503"]'), 'it is a bar now')
    absent(g.q('[data-gantt-deadline="task:503"]'))
  })

  it('moves a due-only task by its diamond: the due date only', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:504'), 120)
    await g.settle()
    assert.deepEqual(body(g), { due_date: '2026-12-21', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
  })

  it('never sends a time of day when a task that has one is moved', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:502'), 40)
    await g.settle()
    assert.deepEqual(Object.keys(body(g)).sort(), ['due_date', 'expected', 'planned_start_date', 'via'])
  })

  it('moves every row of a task that is filed in two projects, and sends one request', async () => {
    const g = await mountGantt({ feed: scenario() })
    const before = translateX(g.bar('task:520'))
    await drag(g, g.bar('task:520'), 40)
    await g.settle()
    assert.equal(g.server.calls.length, 1)
    assert.equal(translateX(g.bar('task:520')), before + 40)
  })

  it('a click without movement is a click: the dates open, nothing is sent', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.pointer('pointerdown', g.bar('task:505'), { x: 500 })
    await g.pointer('pointermove', g.bar('task:505'), { x: 502 })
    await g.pointer('pointerup', g.bar('task:505'), { x: 502 })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.ok(g.q('[data-gantt-dates]'))
  })
})

describe('a milestone is drawn, not dragged', () => {
  it('has no drag handlers: pressing and pulling a flag changes nothing', async () => {
    const g = await mountGantt({ feed: scenario() })
    const before = translateX(g.bar('milestone:21'))
    await drag(g, g.bar('milestone:21'), 200, { clickAfter: false })
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.equal(translateX(g.bar('milestone:21')), before)
    absent(g.q('[data-gantt-floating]'))
    assert.equal(g.qa('[data-gantt-milestone="milestone:21"] [data-gantt-handle]').length, 0)
  })

  it('opens a read-only popover with its name, date and state when it is clicked, and says where it is changed', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('milestone:21'))
    await g.settle()
    const popover = g.q('[data-gantt-milestone-popover]')!
    assert.match(popover.textContent ?? '', /Go live/)
    assert.match(popover.textContent ?? '', /Milestone, 15 Jan 2027, upcoming/)
    assert.match(popover.textContent ?? '', /changed in the milestone form of the project/)
  })
})

describe('every interruption clears a drag and leaves the next one working', () => {
  const interruptions: Array<{ name: string; interrupt: (g: GanttHarness, shape: Element) => Promise<void> }> = [
    { name: 'pointercancel (the browser took the touch for a scroll)', interrupt: async (g, shape) => void (await g.pointer('pointercancel', shape, { x: 580 })) },
    { name: 'lostpointercapture', interrupt: async (g, shape) => void (await g.pointer('lostpointercapture', shape, { x: 580 })) },
    { name: 'the window losing focus', interrupt: async (g) => g.k.act(async () => void g.k.w.dispatchEvent(new g.k.w.Event('blur'))) },
    { name: 'Escape', interrupt: async (g) => g.k.act(async () => void g.k.w.document.dispatchEvent(new g.k.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }))) },
    { name: 'a second finger on another bar', interrupt: async (g) => void (await g.pointer('pointerdown', g.bar('task:504'), { x: 700, id: 2, primary: false, kind: 'touch' })) },
  ]

  for (const { name, interrupt } of interruptions) {
    it(`${name}: the bar goes back, no request is sent, the next drag works`, async () => {
      const g = await mountGantt({ feed: scenario() })
      const shape = g.bar('task:505')
      await drag(g, shape, 80, { release: false })
      assert.equal(translateX(g.bar('task:505')), 1160, 'mid-drag')
      assert.ok(g.q('[data-gantt-floating]'))

      await interrupt(g, shape)
      await g.settle()
      assert.equal(translateX(g.bar('task:505')), 1080, 'back where it was')
      absent(g.q('[data-gantt-floating]'))
      assert.equal(g.server.calls.length, 0, 'nothing was sent')
      assert.equal(live(g), 'Apply per institute. Cancelled. Nothing changed.')
      assert.equal(g.q('[data-gantt]')!.getAttribute('data-dragging'), 'false')

      // The next drag, from the same bar, is a whole new drag: this is what an interrupted drag that left its state behind would break.
      await drag(g, shape, 40, { id: 3 })
      await g.settle()
      assert.equal(g.server.calls.length, 1)
      assert.equal(body(g).due_date, '2026-12-31')
    })
  }

  it('a pointer let go after the browser had already cancelled it does nothing', async () => {
    const g = await mountGantt({ feed: scenario() })
    const shape = g.bar('task:505')
    await drag(g, shape, 80, { release: false })
    await g.pointer('pointercancel', shape, { x: 580 })
    await g.pointer('pointerup', shape, { x: 580 })
    await g.settle()
    assert.equal(g.server.calls.length, 0)
  })

  it('takes its document listeners off when the drag is over, however it ended', async () => {
    const g = await mountGantt({ feed: scenario() })
    const added: string[] = []
    const removed: string[] = []
    const doc = g.k.w.document
    const realAdd = doc.addEventListener.bind(doc)
    const realRemove = doc.removeEventListener.bind(doc)
    doc.addEventListener = ((type: string, ...rest: unknown[]) => (added.push(type), (realAdd as (...a: unknown[]) => void)(type, ...rest))) as typeof doc.addEventListener
    doc.removeEventListener = ((type: string, ...rest: unknown[]) => (removed.push(type), (realRemove as (...a: unknown[]) => void)(type, ...rest))) as typeof doc.removeEventListener
    try {
      await drag(g, g.bar('task:505'), 80, { release: false })
      await g.pointer('pointercancel', g.bar('task:505'), { x: 580 })
      for (const type of ['keydown', 'pointerdown', 'visibilitychange']) {
        assert.ok(added.includes(type), `${type} was watched during the drag`)
        assert.ok(removed.includes(type), `${type} is no longer watched`)
      }
    } finally {
      doc.addEventListener = realAdd as typeof doc.addEventListener
      doc.removeEventListener = realRemove as typeof doc.removeEventListener
    }
  })

  it('ignores a right click, a middle click and a pointer that is not the primary one: no drag begins', async () => {
    const g = await mountGantt({ feed: scenario() })
    for (const init of [{ button: 2 }, { button: 1 }, { primary: false }]) {
      await g.pointer('pointerdown', g.bar('task:505'), { x: 500, ...init })
      await g.pointer('pointermove', g.bar('task:505'), { x: 600, ...init })
      absent(g.q('[data-gantt-floating]'))
      await g.pointer('pointerup', g.bar('task:505'), { x: 600, ...init })
    }
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.equal(translateX(g.bar('task:505')), 1080)
  })

  it('puts touch-action on every shape that is dragged, so a vertical swipe scrolls and a horizontal one drags, and none on the chart itself', async () => {
    const g = await mountGantt({ feed: scenario() })
    for (const key of ['task:505', 'task:503', 'milestone:21']) assert.match(g.bar(key).className, /\btouch-pan-y\b/, key)
    assert.doesNotMatch(g.q('[data-gantt-scroller]')!.className, /touch-/, 'the chart scrolls natively')
    assert.match(g.q('[data-gantt-chip] span[title]')!.className, /\btouch-none\b/, 'a chip is dragged in any direction')
  })

  it('never turns native scrolling off: the scroller is a plain overflow container with no pointer handlers of its own', async () => {
    const g = await mountGantt({ feed: scenario() })
    const scroller = g.q('[data-gantt-scroller]')!
    assert.match(scroller.className, /\boverflow-auto\b/)
    const before = scroller.scrollLeft
    await g.pointer('pointerdown', scroller, { x: 700 })
    await g.pointer('pointermove', scroller, { x: 300 })
    await g.pointer('pointerup', scroller, { x: 300 })
    assert.equal(scroller.scrollLeft, before, 'dragging the empty chart does not pan it: it is the browser\'s to scroll')
    absent(g.q('[data-gantt-floating]'))
  })
})

describe('what is refused is refused out loud, once', () => {
  it('says why a completed task cannot be dragged, and sends nothing', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:501'), 80)
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.equal(alerts(g).filter((text) => text.includes('Reopen it first')).length, 1)
    assert.equal(translateX(g.bar('task:501')), 280)
  })

  it('says why a task whose date belongs to a calendar event cannot be dragged', async () => {
    const g = await mountGantt({ feed: scenario() })
    await drag(g, g.bar('task:509'), 80)
    await g.settle()
    assert.ok(alerts(g).some((text) => text.includes('comes from a calendar event')))
    assert.equal(g.server.calls.length, 0)
  })

  it('refuses every drag with the host\'s sentence when the screen is read-only, and shows no resize zone to begin with', async () => {
    const g = await mountGantt({ feed: scenario(), props: { readOnlyReason: 'This timeline belongs to another team.' } })
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.ok(alerts(g).includes('This timeline belongs to another team.'))
    assert.equal(translateX(g.bar('task:505')), 1080)
    assert.equal(g.qa('[data-gantt-handle]').length, 0)
  })

  it('does not begin a second drag of a task that is waiting for its 409 to be answered', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.changeBehindMyBack('503', { due: '2026-12-20' })
    await drag(g, g.bar('task:503'), 40)
    await g.settle()
    assert.equal(g.server.calls.length, 1)
    await drag(g, g.bar('task:503'), 40, { id: 2 })
    await g.settle()
    assert.equal(g.server.calls.length, 1, 'the choice comes first')
    assert.ok(alerts(g).some((text) => text.includes('Choose Use mine or Keep theirs')))
  })
})

describe('a failed save puts the bar back and says why; a 409 offers two choices', () => {
  it('returns the bar to the server\'s dates, shows the server\'s own sentence in an alert with Try again, and never says it in the polite region as well', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 422, message: 'The start date cannot be after the due date.' }
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    assert.equal(translateX(g.bar('task:505')), 1080, 'the bar is back')
    const failure = g.q('[data-gantt-failure]')!
    assert.equal(failure.getAttribute('role'), 'alert')
    assert.equal(failure.textContent?.replace(/Try againDismiss$/, ''), 'Apply per institute. Could not save: The start date cannot be after the due date. It is back on 21 to 30 Dec.')
    assert.ok(!live(g).includes('Could not save'), 'an alert is not repeated in the polite region')
    absent(g.q('[data-gantt-saving]'))
  })

  it('does not hide a server error as a generic message: a 500 says what it is and what to do', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 500, message: 'SQLSTATE[HY000] boom' }
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    const text = g.q('[data-gantt-failure]')!.textContent ?? ''
    assert.match(text, /The server had a problem \(HTTP 500\)\./)
    assert.doesNotMatch(text, /SQLSTATE/, 'the server\'s internals are not shown to a person')
  })

  it('Try again sends the same move once more and, when it works, clears the banner and keeps the bar there', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 500, message: 'x' }
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    await g.k.click(g.k.withText('Try again')!)
    await g.settle()
    assert.equal(g.server.calls.length, 2)
    assert.deepEqual(body(g, 1), body(g, 0))
    absent(g.q('[data-gantt-failure]'))
    assert.equal(translateX(g.bar('task:505')), 1160)
  })

  it('Dismiss clears the banner and leaves the bar where the server has it', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 500, message: 'x' }
    await drag(g, g.bar('task:505'), 80)
    await g.settle()
    await g.k.click(g.k.withText('Dismiss')!)
    absent(g.q('[data-gantt-failure]'))
    assert.equal(translateX(g.bar('task:505')), 1080)
    assert.equal(g.server.calls.length, 1)
  })

  it('a 409 shows THEIR dates, says who changed them and what to do, and offers Use mine and Keep theirs', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.changeBehindMyBack('503', { due: '2026-12-20' })
    await drag(g, g.bar('task:503'), 40)
    await g.settle()
    const banner = g.q('[data-gantt-conflict]')!
    assert.equal(banner.getAttribute('role'), 'alert')
    assert.match(banner.textContent ?? '', /Dry run\. Meera Joshi changed the dates to 20 Dec while you were moving it\. Choose Use mine or Keep theirs\./)
    assert.ok(g.k.withText('Use mine') && g.k.withText('Keep theirs'))
    assert.equal(translateX(g.bar('task:503')), 20 * 40 + 6 * 40 + 20 - 12, 'the diamond is on THEIR day, 20 Dec')
  })

  it('Use mine sends my dates again against theirs and the bar settles on mine', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.changeBehindMyBack('503', { due: '2026-12-20' })
    await drag(g, g.bar('task:503'), 40)
    await g.settle()
    await g.k.click(g.k.withText('Use mine')!)
    await g.settle()
    assert.equal(g.server.calls.length, 2)
    assert.deepEqual(body(g, 1), { due_date: '2026-12-15', expected: { planned_start_date: null, due_date: '2026-12-20' }, via: 'gantt' })
    absent(g.q('[data-gantt-conflict]'))
    assert.equal(g.server.stored.get('503')?.due, '2026-12-15')
  })

  it('Keep theirs accepts their dates, sends nothing, and clears the choice', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.changeBehindMyBack('503', { due: '2026-12-20' })
    await drag(g, g.bar('task:503'), 40)
    await g.settle()
    await g.k.click(g.k.withText('Keep theirs')!)
    await g.settle()
    assert.equal(g.server.calls.length, 1)
    absent(g.q('[data-gantt-conflict]'))
    assert.equal(translateX(g.bar('task:503')), 20 * 40 + 6 * 40 + 20 - 12)
    assert.equal(g.server.stored.get('503')?.due, '2026-12-20')
  })
})

describe('a list that arrives must not undo a move in flight (the fix for the Task Calendar\'s snap-back, SP-29)', () => {
  it('keeps the bar where it was dropped while the slow save is on its way, when a list that carries the old dates arrives, and after', async () => {
    const g = await mountGantt({ feed: scenario(), delayMs: 25 })
    g.server.hold = true
    await drag(g, g.bar('task:505'), 80)
    assert.equal(translateX(g.bar('task:505')), 1160)
    // A refetch arrives now: the feed still says the old dates because the write has not finished.
    await g.rerender({ params: { projectId: 31, includeArchived: true } })
    assert.equal(g.feedRequests.length, 2)
    assert.equal(translateX(g.bar('task:505')), 1160, 'the old list did not snap it back')
    g.server.release()
    await g.settle(60)
    assert.equal(translateX(g.bar('task:505')), 1160, 'and the answer did not either')
    assert.equal(g.server.stored.get('505')?.start, '2026-12-23')
  })

  it('shows "Saving" for as long as the save is in flight and not after', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.hold = true
    await drag(g, g.bar('task:505'), 80)
    await drag(g, g.bar('task:504'), 40, { id: 2 })
    assert.match(g.q('[data-gantt-saving]')!.textContent ?? '', /Saving 2 changes/)
    g.server.release()
    await g.settle()
    absent(g.q('[data-gantt-saving]'))
  })
})
