import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { bigFeed, scenario } from './gantt-fixtures'
import { absent, disposeAll, mountGantt, type GanttHarness } from './gantt-test-kit'

/**
 * THE KEYS, THE DATES POPOVER, THE TRAY AND "MOVE DEPENDENTS" (part 2): every way of moving a task that is not a drag with a pointer, which WCAG 2.5.7 and 2.1.1 require to exist.
 *
 * Keys are sent as `keydown` events and read back through `defaultPrevented` (the kit's `press` resolves to false when something called preventDefault, as a browser would see it): a key the
 * component takes must be prevented, a key it does not take must be left to the browser. Dates are typed into the real date fields. The fake browser has no layout, so the chip drag is given the
 * rectangles of the chart by hand.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const live = (g: GanttHarness) => g.q('[data-gantt-live]')!.textContent ?? ''
const alerts = (g: GanttHarness) => g.qa('[role="alert"]').map((alert) => alert.textContent ?? '')
const body = (g: GanttHarness, index = 0) => g.server.calls[index].body
const activeElement = (g: GanttHarness) => g.k.w.document.activeElement as HTMLElement | null
const activeRow = (g: GanttHarness) => activeElement(g)?.getAttribute('data-gantt-row') ?? null
const activeShape = (g: GanttHarness) => activeElement(g)?.getAttribute('data-gantt-bar') ?? activeElement(g)?.getAttribute('data-gantt-deadline') ?? activeElement(g)?.getAttribute('data-gantt-milestone') ?? null
const dialog = (g: GanttHarness) => g.q('[data-gantt-dates]')!
const field = (g: GanttHarness, which: 'start' | 'due') => g.q(`[data-gantt-${which}]`) as HTMLInputElement
const button = (g: GanttHarness, label: string) => g.k.all('button').find((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim() === label)!

async function typeDate(g: GanttHarness, input: HTMLInputElement, value: string) {
  await g.k.act(async () => {
    const setter = Object.getOwnPropertyDescriptor(g.k.w.HTMLInputElement.prototype, 'value')!.set!
    setter.call(input, value)
    input.dispatchEvent(new g.k.w.Event('input', { bubbles: true }))
  })
}

/** The fake browser's `focus()` only moves `document.activeElement` (lib/ui-regression/dom-env.ts); a browser also sends `focusin`, which is what React's onFocus listens to. */
async function focusBar(g: GanttHarness, key: string) {
  const shape = g.bar(key)
  await g.k.act(async () => {
    shape.focus()
    shape.dispatchEvent(new g.k.w.FocusEvent('focusin', { bubbles: true }))
  })
  return shape
}

describe('keys on a bar (research C: Left and Right a day, Shift the end, Alt and Shift the start)', () => {
  it('moves the whole bar a day with Left and Right, takes the key, sends the exact request, and says where it went', async () => {
    const g = await mountGantt({ feed: scenario() })
    const shape = await focusBar(g, 'task:505')
    assert.equal(await g.press(shape, 'ArrowRight'), false, 'the key is taken')
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-22', due_date: '2026-12-31', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
    assert.match(live(g), /Apply per institute\. Saved/)
    await g.press(g.bar('task:505'), 'ArrowLeft')
    await g.settle()
    assert.deepEqual(body(g, 1), { planned_start_date: '2026-12-21', due_date: '2026-12-30', expected: { planned_start_date: '2026-12-22', due_date: '2026-12-31' }, via: 'gantt' }, 'the second key press expects what the first one stored')
  })

  it('says each key\'s result in the polite region as soon as it is pressed', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.hold = true
    await g.press(await focusBar(g, 'task:505'), 'ArrowRight')
    assert.equal(live(g), 'Apply per institute. Moved to 22 to 31 Dec')
    await g.press(g.bar('task:505'), 'ArrowRight', { shift: true })
    assert.equal(live(g), 'Apply per institute. Ends 1 Jan 2027')
    await g.press(g.bar('task:505'), 'ArrowLeft', { shift: true, alt: true })
    assert.equal(live(g), 'Apply per institute. Starts 21 Dec')
  })

  it('resizes the end with Shift and an arrow: the new due date and the start unchanged', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'task:505'), 'ArrowRight', { shift: true }), false)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-21', due_date: '2026-12-31', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('resizes the start with Alt and Shift and an arrow: the new start date only', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'task:505'), 'ArrowLeft', { shift: true, alt: true }), false)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-20', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('moves a diamond a day at a time: the due date only', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.press(await focusBar(g, 'task:504'), 'ArrowRight')
    await g.settle()
    assert.deepEqual(body(g), { due_date: '2026-12-19', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
  })

  it('leaves to the browser every key with Ctrl or Meta, Alt on its own, and every key it does not know', async () => {
    const g = await mountGantt({ feed: scenario() })
    const shape = await focusBar(g, 'task:505')
    for (const [key, modifiers] of [['ArrowRight', { ctrl: true }], ['ArrowRight', { alt: true }], ['Tab', {}], ['a', {}], ['PageDown', {}], [' ', {}]] as const) {
      assert.equal(await g.press(shape, key, modifiers), true, `${key} ${JSON.stringify(modifiers)} is not taken`)
    }
    await g.settle()
    assert.equal(g.server.calls.length, 0)
  })

  it('five quick presses of a key cost two requests, the second against what the first stored, and end on the fifth day', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.hold = true
    const shape = await focusBar(g, 'task:504')
    for (let press = 0; press < 5; press += 1) await g.press(shape, 'ArrowRight')
    g.server.release()
    await g.settle(40)
    assert.equal(g.server.calls.length, 2)
    assert.equal(body(g, 1).due_date, '2026-12-23')
    assert.deepEqual(body(g, 1).expected, { planned_start_date: null, due_date: '2026-12-19' })
  })

  it('does not take Escape when there is nothing to cancel, so a dialog that holds the chart can still close', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'task:505'), 'Escape'), true)
  })

  it('says why on a bar that cannot be moved, once, in an alert, and sends nothing', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'task:501'), 'ArrowRight'), false)
    assert.equal(await g.press(g.bar('task:501'), 'ArrowRight'), false)
    await g.settle()
    assert.equal(g.server.calls.length, 0)
    assert.equal(alerts(g).filter((text) => text.includes('Reopen it first')).length, 1)
  })

  it('leaves the arrows alone on a milestone: it is not moved', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'milestone:21'), 'ArrowRight'), true)
    assert.equal(g.server.calls.length, 0)
  })

  it('takes Up and Down to the bar of the row above or below, skipping group rows and rows with no bar', async () => {
    const g = await mountGantt({ feed: scenario() })
    const shape = await focusBar(g, 'task:505')
    assert.equal(await g.press(shape, 'ArrowDown'), false)
    assert.equal(activeShape(g), 'task:510')
    await g.press(g.bar('task:510'), 'ArrowDown')
    assert.equal(activeShape(g), 'task:506', 'past the workstream row, which has no control')
    await g.press(g.bar('task:506'), 'ArrowUp')
    assert.equal(activeShape(g), 'task:510')
    await g.press(g.bar('task:510'), 'ArrowUp')
    assert.equal(activeShape(g), 'task:505')
    for (let n = 0; n < 12; n += 1) await g.press(g.bar(activeShape(g) as string), 'ArrowUp')
    assert.equal(activeShape(g), 'task:520', 'it stops at the first bar and does not leave the chart')
  })

  it('makes the row of the bar with focus the one Tab arrives at', async () => {
    const g = await mountGantt({ feed: scenario() })
    await focusBar(g, 'task:505')
    await g.settle()
    assert.equal(g.row('task:505').getAttribute('tabindex'), '0')
    assert.equal(g.row('project:7').getAttribute('tabindex'), '-1')
  })
})

describe('the dates popover: type or step the dates, without dragging (WCAG 2.5.7)', () => {
  it('opens on Enter, takes the key, names itself for the task, puts focus on the due date and shows both dates as the server has them', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(await g.press(await focusBar(g, 'task:505'), 'Enter'), false)
    await g.settle()
    const box = dialog(g)
    assert.equal(box.getAttribute('role'), 'dialog')
    assert.equal(box.getAttribute('aria-label'), 'Dates for Apply per institute')
    assert.equal(field(g, 'start').value, '2026-12-21')
    assert.equal(field(g, 'due').value, '2026-12-30')
    assert.equal(field(g, 'due').type, 'date', 'a native date field: typed or picked, always yyyy-MM-dd')
    assert.ok(activeElement(g) === field(g, 'due'), 'focus is on the due date')
    for (const label of ['Start', 'Due']) assert.ok(g.k.all('label').some((l) => l.textContent === label && l.getAttribute('for') === g.k.all('input').find((i) => i.getAttribute(`data-gantt-${label.toLowerCase()}`) !== null)!.id), `${label} is labelled`)
  })

  it('saves a typed due date: the new due date and the start, one request, then closes and gives focus back to the bar', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.press(await focusBar(g, 'task:505'), 'Enter')
    await g.settle()
    await typeDate(g, field(g, 'due'), '2026-12-31')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-21', due_date: '2026-12-31', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
    absent(g.q('[data-gantt-dates]'), 'it closes')
    assert.equal(live(g), 'Apply per institute. Saved')
    assert.ok(activeElement(g) === g.bar('task:505'), 'focus is back on the bar')
  })

  it('moves a date one day with its minus and plus buttons, which have names a screen reader can say', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    await g.k.click(button(g, 'Move the due date one day later'))
    await g.k.click(button(g, 'Move the due date one day later'))
    assert.equal(field(g, 'due').value, '2027-01-01', 'across the month and the year')
    await g.k.click(button(g, 'Move the start date one day earlier'))
    assert.equal(field(g, 'start').value, '2026-12-20')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-20', due_date: '2027-01-01', expected: { planned_start_date: '2026-12-21', due_date: '2026-12-30' }, via: 'gantt' })
  })

  it('gives a due-only task a start through "Add a start date": the start fills with the due date, steps, and saves as the start date alone (DT-05)', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:503'))
    await g.settle()
    assert.match(dialog(g).textContent ?? '', /Only a due date so far\. Add a start to draw a bar\./)
    assert.equal(field(g, 'due').value, '2026-12-14')
    absent(g.q('[data-gantt-start]'), 'there is no start field yet')
    await g.k.click(g.k.withText('Add a start date')!)
    assert.equal(field(g, 'start').value, '2026-12-14', 'a one-day bar to begin with')
    assert.ok(activeElement(g) === field(g, 'start'), 'and the cursor is in it')
    await g.k.click(button(g, 'Move the start date one day earlier'))
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2026-12-13', expected: { planned_start_date: null, due_date: '2026-12-14' }, via: 'gantt' })
    assert.ok(g.q('[data-gantt-bar="task:503"]'), 'the diamond is a bar')
  })

  it('refuses a start after the due date with the server\'s own sentence, in the popover, and keeps what was typed', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:503'))
    await g.settle()
    await g.k.click(g.k.withText('Add a start date')!)
    await typeDate(g, field(g, 'start'), '2026-12-20')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    const message = g.q('[data-gantt-dates-error]')!
    assert.equal(message.getAttribute('role'), 'alert')
    assert.equal(message.textContent, 'The start date cannot be after the due date.')
    assert.ok(g.q('[data-gantt-dates]'), 'the popover stays open')
    assert.equal(field(g, 'start').value, '2026-12-20', 'with what was typed')
    assert.equal(g.server.calls.length, 0)
  })

  it('does not let a date be emptied, because the schedule route cannot send "no date", and says what to do', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    await typeDate(g, field(g, 'due'), '')
    await g.k.click(g.k.withText('Save dates')!)
    assert.equal(g.q('[data-gantt-dates-error]')!.textContent, 'Pick a due date, or choose Cancel to keep the one it has.')
    await typeDate(g, field(g, 'due'), '2026-12-30')
    await typeDate(g, field(g, 'start'), '')
    await g.k.click(g.k.withText('Save dates')!)
    assert.equal(g.q('[data-gantt-dates-error]')!.textContent, 'Pick a start date, or choose Cancel to keep the one it has.')
    assert.equal(g.server.calls.length, 0)
  })

  it('closes with Cancel and with Escape without sending anything, and gives focus back to the bar', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.press(await focusBar(g, 'task:505'), 'Enter')
    await g.settle()
    await g.k.click(g.k.withText('Cancel')!)
    await g.settle()
    absent(g.q('[data-gantt-dates]'))
    assert.ok(activeElement(g) === g.bar('task:505'))

    await g.press(g.bar('task:505'), 'Enter')
    await g.settle()
    await g.k.act(async () => void field(g, 'due').dispatchEvent(new g.k.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
    await g.settle()
    absent(g.q('[data-gantt-dates]'), 'Escape closes it')
    assert.ok(activeElement(g) === g.bar('task:505'))
    assert.equal(g.server.calls.length, 0)
  })

  it('says a change that changes nothing is nothing: Save with the same dates closes and sends no request', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    absent(g.q('[data-gantt-dates]'))
    assert.equal(g.server.calls.length, 0)
  })

  it('opens read-only for a task that cannot be moved: the dates can be read, the reason is beside a lock, and there is nothing to save', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:501'))
    await g.settle()
    assert.equal(field(g, 'start').readOnly, true)
    assert.equal(field(g, 'due').readOnly, true)
    assert.match(dialog(g).textContent ?? '', /This task is completed\. Reopen it first/)
    assert.ok(dialog(g).querySelector('svg.lucide-lock'))
    assert.equal(g.k.withText('Save dates'), null)
    assert.ok(g.k.withText('Close'))
  })

  it('opens read-only on a read-only screen, whatever the task', async () => {
    const g = await mountGantt({ feed: scenario(), props: { readOnlyReason: 'This timeline belongs to another team.' } })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    assert.match(dialog(g).textContent ?? '', /belongs to another team/)
    assert.equal(g.k.withText('Save dates'), null)
  })

  it('says, softly, when the dates run outside the project\'s own dates, and still saves them (DT-21)', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:520'))
    await g.settle()
    assert.match(g.q('[data-gantt-outside]')!.textContent ?? '', /Outside the project dates \(13 Jul to 5 Sep\)\. You can still save it\./)
    await g.k.click(button(g, 'Move the due date one day later'))
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.equal(body(g).due_date, '2026-12-17')
  })

  it('offers "Open task" for the host\'s own editor, and the Gantt never edits a task\'s text itself', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.bar('task:505'))
    await g.settle()
    await g.k.click(g.k.withText('Open task')!)
    await g.settle()
    assert.deepEqual(g.opened, ['505'])
    absent(g.q('[data-gantt-dates]'))
  })
})

describe('the Unscheduled tray', () => {
  it('lists the tasks with no due date as chips with their own Schedule button, counts them, and says how to use them', async () => {
    const g = await mountGantt({ feed: scenario() })
    const tray = g.q('[data-gantt-tray]')!
    assert.equal(tray.querySelectorAll('[data-gantt-chip]').length, 2)
    assert.match(tray.textContent ?? '', /Set reporting lines/)
    assert.match(tray.textContent ?? '', /Check the directory in the browser/)
    assert.match(tray.textContent ?? '', /Drag a task onto a day to set its due date/)
    assert.equal(button(g, 'Schedule Set reporting lines').textContent, 'Schedule')
    assert.ok(button(g, 'Schedule Set reporting lines').getBoundingClientRect, 'a real button')
  })

  it('hides and shows with the Unscheduled button, which says it controls the tray and whether it is open', async () => {
    const g = await mountGantt({ feed: scenario() })
    const toggle = g.k.all('button').find((b) => (b.textContent ?? '').startsWith('Unscheduled'))!
    assert.equal(toggle.getAttribute('aria-expanded'), 'true')
    assert.equal(toggle.getAttribute('aria-controls'), g.q('[data-gantt-tray]')!.id)
    await g.k.click(toggle)
    assert.equal(g.q('[data-gantt-tray]')!.hasAttribute('hidden'), true)
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
  })

  it('does not point aria-controls at a tray that is not in the page when nothing is unscheduled (axe, real browser, 16 Dec 2026)', async () => {
    const g = await mountGantt({ feed: bigFeed(3) })
    const toggle = g.k.all('button').find((b) => (b.textContent ?? '').startsWith('Unscheduled'))!
    assert.equal(g.q('[data-gantt-tray]'), null, 'no tray is drawn without unscheduled tasks')
    assert.equal(toggle.hasAttribute('aria-controls'), false)
    assert.equal(toggle.hasAttribute('disabled'), true)
  })

  it('schedules a task from its Schedule button: the popover asks for a due date, refuses none, and puts the task on the plan with the due date alone', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(button(g, 'Schedule Set reporting lines'))
    await g.settle()
    assert.match(dialog(g).textContent ?? '', /This task has no due date yet\. Choose one to put it on the plan\./)
    await g.k.click(g.k.withText('Save dates')!)
    assert.equal(g.q('[data-gantt-dates-error]')!.textContent, 'Add a due date to put this task on the plan.')
    assert.equal(g.server.calls.length, 0)

    await typeDate(g, field(g, 'due'), '2026-12-18')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.deepEqual(body(g), { due_date: '2026-12-18', expected: { planned_start_date: null, due_date: null }, via: 'gantt' })
    assert.ok(g.q('[data-gantt-deadline="task:507"]'), 'its row and its diamond are on the chart')
    absent(g.q('[data-gantt-chip="507"]'), 'and the chip has left the tray')
    assert.ok(activeElement(g) === g.bar('task:507'), 'focus follows the task to its new bar')
    assert.match(g.q('[aria-label="Timeline controls"]')!.textContent ?? '', /Unscheduled1/)
  })

  it('keeps a start that a task already has when it is given its first due date', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(button(g, 'Schedule Check the directory in the browser'))
    await g.settle()
    assert.equal(field(g, 'start').value, '2027-01-11')
    assert.equal(field(g, 'due').value, '')
    await typeDate(g, field(g, 'due'), '2027-01-20')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.deepEqual(body(g), { planned_start_date: '2027-01-11', due_date: '2027-01-20', expected: { planned_start_date: '2027-01-11', due_date: null }, via: 'gantt' })
  })

  it('puts the chip back in the tray and shows the server\'s sentence when the save fails', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 422, message: 'The due date must be a date.' }
    await g.k.click(button(g, 'Schedule Set reporting lines'))
    await g.settle()
    await typeDate(g, field(g, 'due'), '2026-12-18')
    await g.k.click(g.k.withText('Save dates')!)
    await g.settle()
    assert.ok(g.q('[data-gantt-chip="507"]'), 'back in the tray')
    absent(g.q('[data-gantt-row="task:507"]'))
    assert.match(alerts(g).join(' '), /The due date must be a date\./)
  })

  describe('dragging a chip onto a day', () => {
    /** The chart's rectangles, by hand: the viewport at 0..1400 by 0..700 and the timeline 420 px in (the left block is 420 wide), the day scale 40 px a day from 24 Nov. */
    function layout(g: GanttHarness) {
      const rect = (left: number, top: number, right: number, bottom: number) => ({ left, top, right, bottom, width: right - left, height: bottom - top, x: left, y: top, toJSON: () => ({}) }) as DOMRect
      const scroller = g.q('[data-gantt-scroller]')!
      const timeline = g.q('[data-gantt-timeline]')!
      Object.defineProperty(scroller, 'getBoundingClientRect', { value: () => rect(0, 0, 1400, 700), configurable: true })
      Object.defineProperty(timeline, 'getBoundingClientRect', { value: () => rect(420, 56, 420 + 6000, 700), configurable: true })
    }
    const chip = (g: GanttHarness) => g.q('[data-gantt-chip="507"] span[title]')!

    it('shows a ghost and the column under the pointer while it is dragged, and sets the due date of that day when it is let go', async () => {
      const g = await mountGantt({ feed: scenario() })
      layout(g)
      await g.pointer('pointerdown', chip(g), { x: 60, y: 800 })
      await g.pointer('pointermove', chip(g), { x: 300, y: 500 })
      await g.pointer('pointermove', chip(g), { x: 420 + 410, y: 300 })
      assert.ok(g.q('[data-gantt-ghost]'), 'a ghost of the chip follows the pointer')
      assert.equal(g.q('[data-gantt-ghost]')!.textContent, 'Set reporting lines')
      const drop = g.q('[data-gantt-drop]')!
      assert.equal(translateX(drop), 400, '410 px in is the eleventh column')
      assert.match(drop.textContent ?? '', /Due 4 Dec/)
      assert.equal(g.server.calls.length, 0, 'nothing is sent while dragging')

      await g.pointer('pointerup', chip(g), { x: 420 + 410, y: 300 })
      await g.settle()
      assert.deepEqual(body(g), { due_date: '2026-12-04', expected: { planned_start_date: null, due_date: null }, via: 'gantt' })
      absent(g.q('[data-gantt-ghost]'))
      absent(g.q('[data-gantt-drop]'))
      assert.ok(g.q('[data-gantt-deadline="task:507"]'))
    })

    it('does nothing, and says so, when it is let go anywhere but on the timeline: over the list, over the header, outside the chart', async () => {
      const g = await mountGantt({ feed: scenario() })
      layout(g)
      for (const [x, y] of [[200, 300], [800, 20], [800, 900]] as const) {
        await g.pointer('pointerdown', chip(g), { x: 60, y: 800 })
        await g.pointer('pointermove', chip(g), { x: 300, y: 500 })
        await g.pointer('pointermove', chip(g), { x, y })
        await g.pointer('pointerup', chip(g), { x, y })
        await g.settle()
        assert.equal(live(g), 'Dropped outside the timeline. Nothing changed')
        absent(g.q('[data-gantt-ghost]'))
      }
      assert.equal(g.server.calls.length, 0)
      assert.ok(g.q('[data-gantt-chip="507"]'))
    })

    it('is cancelled by Escape: the ghost and the column go, nothing is sent, and the next drag works', async () => {
      const g = await mountGantt({ feed: scenario() })
      layout(g)
      await g.pointer('pointerdown', chip(g), { x: 60, y: 800 })
      await g.pointer('pointermove', chip(g), { x: 840, y: 300 })
      assert.ok(g.q('[data-gantt-drop]'))
      await g.k.act(async () => void g.k.w.document.dispatchEvent(new g.k.w.KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true })))
      absent(g.q('[data-gantt-drop]'))
      absent(g.q('[data-gantt-ghost]'))
      assert.equal(live(g), 'Cancelled. Nothing changed')
      await g.pointer('pointerdown', chip(g), { x: 60, y: 800, id: 2 })
      await g.pointer('pointermove', chip(g), { x: 840, y: 300, id: 2 })
      await g.pointer('pointerup', chip(g), { x: 840, y: 300, id: 2 })
      await g.settle()
      assert.equal(g.server.calls.length, 1)
    })

    it('does not drag on a read-only screen, and shows a lock for the reason in place of the grip', async () => {
      const g = await mountGantt({ feed: scenario(), props: { readOnlyReason: 'Look only.' } })
      layout(g)
      assert.ok(g.q('[data-gantt-chip="507"] svg.lucide-lock'))
      await g.pointer('pointerdown', chip(g), { x: 60, y: 800 })
      await g.pointer('pointermove', chip(g), { x: 840, y: 300 })
      await g.pointer('pointerup', chip(g), { x: 840, y: 300 })
      assert.equal(g.server.calls.length, 0)
      assert.equal(g.q('[data-gantt-chip="507"] span[title]')!.getAttribute('title'), 'Look only.')
    })

    it('opens the same popover from a plain click on the chip', async () => {
      const g = await mountGantt({ feed: scenario() })
      await g.pointer('pointerdown', chip(g), { x: 60, y: 800 })
      await g.pointer('pointerup', chip(g), { x: 60, y: 800 })
      await g.settle()
      assert.match(dialog(g).getAttribute('aria-label') ?? '', /Dates for Set reporting lines/)
    })
  })
})

const translateX = (el: Element) => Number(/translateX\((-?[\d.]+)px\)/.exec(el.getAttribute('style') ?? '')?.[1])

describe('"Move dependents": a preview, then one request that moves them all or none', () => {
  it('shows the strip and the button, and lists what would move and by how much before anything moves', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.match(g.q('[data-gantt-strip]')!.textContent ?? '', /One task starts before the one it depends on\./)
    await g.k.click(g.k.withText('Move dependents')!)
    await g.settle()
    const preview = g.q('[data-gantt-preview]')!
    assert.match(preview.textContent ?? '', /Move 1 task later/)
    const line = g.q('[data-gantt-preview-move="510"]')!.textContent ?? ''
    assert.match(line, /Sign-off/)
    assert.match(line, /Now 28 to 29 Dec/)
    assert.match(line, /Then 31 Dec 2026 to 1 Jan 2027, 3 days later/)
    assert.equal(g.server.calls.length, 0, 'a preview moves nothing')
  })

  it('sends ONE batch for all of them, shows them moved, drops the strip, and says how many', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.k.withText('Move dependents')!)
    await g.settle()
    await g.k.click(g.k.withText('Move 1 task')!)
    await g.settle()
    assert.equal(g.server.calls.length, 1)
    assert.match(g.server.calls[0].url, /\/task-management\/schedule\/batch$/)
    assert.equal(g.server.calls[0].method, 'POST')
    assert.deepEqual(body(g), { via: 'gantt', moves: [{ task_id: '510', expected: { planned_start_date: '2026-12-28', due_date: '2026-12-29' }, planned_start_date: '2026-12-31', due_date: '2027-01-01' }] })
    absent(g.q('[data-gantt-strip]'), 'the line is no longer broken')
    absent(g.q('[data-gantt-preview]'), 'the preview closes')
    assert.equal(live(g), 'Moved 1 task later')
    assert.equal(g.server.stored.get('510')?.start, '2026-12-31')
  })

  it('moves nothing, keeps the strip, and says why when the server refuses the batch', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.server.failNext = { status: 422, message: 'Sign-off is completed by now.', body: { status: 0, message: 'Sign-off is completed by now.', results: [{ index: 0, task_id: '510', ok: false, moved: false, status: 422, code: 'refused', message: 'Reopen it first.' }] } }
    await g.k.click(g.k.withText('Move dependents')!)
    await g.settle()
    await g.k.click(g.k.withText('Move 1 task')!)
    await g.settle()
    // While the batch is on its way the moves are shown, the line is not broken and the strip (with its preview) goes; when the batch fails the strip is back and an alert says why.
    assert.ok(g.q('[data-gantt-strip]'), 'the line is broken again')
    const notice = g.q('[data-gantt-notice]')!
    assert.equal(notice.getAttribute('role'), 'alert')
    assert.match(notice.textContent ?? '', /No task was moved\. Sign-off is completed by now\./)
    assert.match(notice.textContent ?? '', /Sign-off: Reopen it first\./, 'with the task the server named')
    assert.equal(g.server.stored.get('510')?.start, '2026-12-28')
    assert.ok(g.bar('task:510').getAttribute('aria-label')?.includes('28 to 29 Dec'), 'the bar is back')
  })

  it('does not offer to move anything on a read-only screen, and Cancel closes the preview with no request', async () => {
    const readonly = await mountGantt({ feed: scenario(), props: { readOnlyReason: 'Look only.' } })
    assert.equal(readonly.k.withText('Move dependents'), null)
    await disposeAll()
    mock.restoreAll()

    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.k.withText('Move dependents')!)
    await g.settle()
    await g.k.click(g.k.withText('Cancel')!)
    await g.settle()
    absent(g.q('[data-gantt-preview]'))
    assert.equal(g.server.calls.length, 0)
  })

  it('"Show it" takes the person to the bar that starts too early, and puts focus on it', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.k.withText('Show it')!)
    await g.settle()
    assert.equal(activeShape(g), 'task:510')
    assert.equal(g.row('task:510').getAttribute('aria-selected'), 'true')
  })
})

describe('the list of tasks: the WAI-ARIA treegrid keys', () => {
  const focusRow = async (g: GanttHarness, key: string) => {
    const row = g.row(key)
    await g.k.act(async () => {
      row.focus()
      row.dispatchEvent(new g.k.w.FocusEvent('focusin', { bubbles: true }))
    })
    return row
  }

  it('moves between rows with Up and Down and takes the key, one stop for Tab at a time (a roving tabindex)', async () => {
    const g = await mountGantt({ feed: scenario() })
    const row = await focusRow(g, 'project:31')
    assert.equal(await g.press(row, 'ArrowDown'), false)
    assert.equal(activeRow(g), 'workstream:101')
    assert.equal(g.row('workstream:101').getAttribute('tabindex'), '0')
    assert.equal(g.row('project:31').getAttribute('tabindex'), '-1', 'only one stop')
    await g.press(g.row('workstream:101'), 'ArrowUp')
    assert.equal(activeRow(g), 'project:31')
  })

  it('goes to the first and last row with Home and End and a page down with Page Down, and stays at the ends', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.press(await focusRow(g, 'task:505'), 'End')
    assert.equal(activeRow(g), 'ticket:901')
    await g.press(g.row('ticket:901'), 'ArrowDown')
    assert.equal(activeRow(g), 'ticket:901', 'it does not wrap')
    await g.press(g.row('ticket:901'), 'Home')
    assert.equal(activeRow(g), 'project:7')
    await g.press(g.row('project:7'), 'PageDown')
    assert.equal(activeRow(g), 'workstream:102', 'ten rows down: the eleventh row of the list')
  })

  it('closes an open group with Left and opens a closed one with Right, and says how many rows came or went', async () => {
    const g = await mountGantt({ feed: scenario() })
    const group = await focusRow(g, 'workstream:101')
    assert.equal(await g.press(group, 'ArrowLeft'), false)
    assert.equal(g.row('workstream:101').getAttribute('aria-expanded'), 'false')
    absent(g.q('[data-gantt-row="task:501"]'), 'its rows are gone')
    assert.equal(live(g), 'Prepare collapsed')
    await g.press(g.row('workstream:101'), 'ArrowRight')
    assert.equal(g.row('workstream:101').getAttribute('aria-expanded'), 'true')
    assert.ok(g.q('[data-gantt-row="task:501"]'))
    assert.equal(live(g), 'Prepare expanded, 6 rows shown')
  })

  it('goes into a row\'s cells with Right and back out with Left: the title, then the bar', async () => {
    const g = await mountGantt({ feed: scenario() })
    const row = await focusRow(g, 'task:503')
    assert.equal(await g.press(row, 'ArrowRight'), false)
    assert.equal(activeElement(g)?.getAttribute('data-gantt-title'), 'task:503', 'the first control is the title')
    await g.press(activeElement(g)!, 'ArrowRight')
    assert.equal(activeShape(g), 'task:503', 'the second is the bar')
    await g.press(g.bar('task:503'), 'ArrowLeft', { shift: false })
  })

  it('opens the task on Enter in a leaf row, opens or closes a group on Enter, and shows a milestone\'s popover', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.press(await focusRow(g, 'task:503'), 'Enter')
    assert.deepEqual(g.opened, ['503'])
    await g.press(await focusRow(g, 'workstream:102'), 'Enter')
    assert.equal(g.row('workstream:102').getAttribute('aria-expanded'), 'false')
    await g.press(g.row('workstream:102'), 'Enter')
    assert.equal(g.row('workstream:102').getAttribute('aria-expanded'), 'true')
    await g.press(await focusRow(g, 'milestone:21'), 'Enter')
    await g.settle()
    assert.ok(g.q('[data-gantt-milestone-popover]'))
  })

  it('leaves keys with a modifier to the browser, and a key it does not know', async () => {
    const g = await mountGantt({ feed: scenario() })
    const row = await focusRow(g, 'task:503')
    for (const [key, modifiers] of [['ArrowDown', { shift: true }], ['ArrowDown', { alt: true }], ['ArrowDown', { ctrl: true }], ['x', {}]] as const) assert.equal(await g.press(row, key, modifiers), true, `${key} ${JSON.stringify(modifiers)}`)
    assert.equal(activeRow(g), 'task:503')
  })

  it('opens the task when its title is clicked, folds a group with its chevron, and selects a row with a click', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.q('[data-gantt-title="task:504"]')!)
    assert.deepEqual(g.opened, ['504'])
    await g.k.click(g.q('[data-gantt-toggle="workstream:101"]')!)
    assert.equal(g.row('workstream:101').getAttribute('aria-expanded'), 'false')
    await g.k.click(g.row('task:506'))
    assert.equal(g.row('task:506').getAttribute('aria-selected'), 'true')
    assert.equal(g.qa('[aria-selected="true"]').length, 1, 'one row is selected')
  })

  it('shows a collapsed group\'s bar still spanning its work, and its tasks\' lines are not drawn while they are out of sight', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(g.qa('[data-gantt-edge]').length, 7)
    await g.k.click(g.q('[data-gantt-toggle="workstream:101"]')!)
    assert.ok(g.q('[data-gantt-summary="workstream:101"]'), 'the summary bar stays')
    assert.equal(g.qa('[data-gantt-edge]').length, 0, 'an edge to a task that is folded away is not drawn')
  })
})
