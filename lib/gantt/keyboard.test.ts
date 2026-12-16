import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { parseDay, type Day } from './dates'
import { feed, task } from './fixtures'
import { planIntent, scheduleBody, type DragIntent, type Plan } from './intents'
import {
  BAR_KEY_HELP,
  barKeyAction,
  clampFocus,
  describePlan,
  liveMessage,
  rovingTabIndex,
  treeKeyAction,
  type BarKeyResult,
  type KeyLike,
  type TreeContext,
  type TreeFocus,
} from './keyboard'
import { normalizeFeed, taskOf, type DateWindow, type GanttTaskData } from './model'

/**
 * Keyboard (WP-B6, 15 Dec 2026): the map from a key to an intent for a focused bar, the treegrid keys, and what is said about each outcome.
 */

const NOW = new Date(2026, 11, 15, 12, 0)
const d = (text: string): Day => parseDay(text) as number
const win = (start: string | null, due: string | null): DateWindow => ({ start, due })

function taskWith(o: Parameters<typeof task>[2] = {}): GanttTaskData {
  return taskOf(normalizeFeed(feed([task(1, 'T', o)]), { now: NOW }).rows[0]) as GanttTaskData
}

const planned = (t: GanttTaskData, shown: DateWindow, intent: DragIntent): Plan => {
  const result = planIntent(t, shown, intent)
  assert.equal(result.ok, true)
  return result as Plan
}

describe('the keys of a focused bar', () => {
  const key = (name: string, mods: Partial<KeyLike> = {}): BarKeyResult => barKeyAction({ key: name, ...mods })
  const intent = (kind: 'move' | 'resize-start' | 'resize-end', deltaDays: number): BarKeyResult => ({ type: 'intent', intent: { kind, deltaDays } })

  it('Left and Right move one day; Shift resizes the end; Alt and Shift together resize the start', () => {
    assert.deepEqual(key('ArrowLeft'), intent('move', -1))
    assert.deepEqual(key('ArrowRight'), intent('move', 1))
    assert.deepEqual(key('ArrowLeft', { shiftKey: true }), intent('resize-end', -1))
    assert.deepEqual(key('ArrowRight', { shiftKey: true }), intent('resize-end', 1))
    assert.deepEqual(key('ArrowLeft', { shiftKey: true, altKey: true }), intent('resize-start', -1))
    assert.deepEqual(key('ArrowRight', { shiftKey: true, altKey: true }), intent('resize-start', 1))
  })

  it('Enter opens the date popover, Escape cancels, Up and Down go to the bar above and below', () => {
    assert.deepEqual(key('Enter'), { type: 'open-popover' })
    assert.deepEqual(key('Escape'), { type: 'cancel' })
    assert.deepEqual(key('Esc'), { type: 'cancel' })
    assert.deepEqual(key('ArrowUp'), { type: 'focus-bar', rowDelta: -1 })
    assert.deepEqual(key('ArrowDown'), { type: 'focus-bar', rowDelta: 1 })
  })

  it('leaves to the browser every combination it does not own: Alt alone (Back and Forward), Ctrl and Meta (word jumps, tab switches)', () => {
    for (const name of ['ArrowLeft', 'ArrowRight']) {
      assert.deepEqual(key(name, { altKey: true }), { type: 'none' }, `Alt+${name}`)
      assert.deepEqual(key(name, { ctrlKey: true }), { type: 'none' }, `Ctrl+${name}`)
      assert.deepEqual(key(name, { metaKey: true }), { type: 'none' }, `Meta+${name}`)
      assert.deepEqual(key(name, { ctrlKey: true, shiftKey: true }), { type: 'none' }, `Ctrl+Shift+${name}`)
      assert.deepEqual(key(name, { ctrlKey: true, altKey: true, shiftKey: true }), { type: 'none' }, `Ctrl+Alt+Shift+${name}`)
      assert.deepEqual(key(name, { metaKey: true, shiftKey: true }), { type: 'none' }, `Meta+Shift+${name}`)
    }
    for (const mods of [{ shiftKey: true }, { altKey: true }, { ctrlKey: true }]) {
      assert.deepEqual(key('Enter', mods), { type: 'none' }, `Enter ${JSON.stringify(mods)}`)
      assert.deepEqual(key('Escape', mods), { type: 'none' }, `Escape ${JSON.stringify(mods)}`)
      assert.deepEqual(key('ArrowUp', mods), { type: 'none' }, `ArrowUp ${JSON.stringify(mods)}`)
    }
  })

  it('does not take Tab, Space, Home, End, Page keys, letters, or a key name in the wrong case', () => {
    for (const name of ['Tab', ' ', 'Home', 'End', 'PageUp', 'PageDown', 'Delete', 'Backspace', 'a', 'arrowleft', 'ArrowLeft ', 'Left', 'F2']) {
      assert.deepEqual(key(name), { type: 'none' }, JSON.stringify(name))
    }
  })

  it('reads an event with no modifier fields as no modifiers', () => {
    assert.deepEqual(barKeyAction({ key: 'ArrowRight' }), intent('move', 1))
  })

  it('and the on-screen help lists exactly the keys that do something: no more, no fewer', () => {
    const names: Record<string, string> = { Left: 'ArrowLeft', Right: 'ArrowRight', Up: 'ArrowUp', Down: 'ArrowDown', Enter: 'Enter', Escape: 'Escape' }
    // Every key the help lists, expanded: "Alt + Shift + Left, Right" is two events.
    const documented = new Set<string>()
    for (const { keys } of BAR_KEY_HELP) {
      const parts = keys.split('+').map((part) => part.trim())
      const names_ = (parts.pop() as string).split(',').map((name) => name.trim())
      for (const name of names_) {
        const event = { key: names[name], shiftKey: parts.includes('Shift'), altKey: parts.includes('Alt'), ctrlKey: false, metaKey: false }
        assert.ok(event.key, `an unknown key name in the help: ${name}`)
        assert.notEqual(barKeyAction(event).type, 'none', `documented but does nothing: ${keys} (${name})`)
        documented.add(`${event.key}|${event.shiftKey}|${event.altKey}`)
      }
    }
    // Every combination of the six keys and the four modifiers: whatever does something is documented.
    const working = new Set<string>()
    for (const name of Object.values(names)) {
      for (const shiftKey of [false, true]) {
        for (const altKey of [false, true]) {
          for (const ctrlKey of [false, true]) {
            for (const metaKey of [false, true]) {
              if (barKeyAction({ key: name, shiftKey, altKey, ctrlKey, metaKey }).type !== 'none') working.add(`${name}|${shiftKey}|${altKey}`)
            }
          }
        }
      }
    }
    assert.deepEqual([...working].sort(), [...documented].sort())
  })
})

describe('a key all the way to the request (DT-01 .. DT-05 from the keyboard)', () => {
  it('Right on a deadline marker moves its due date by a day and says so', () => {
    const t = taskWith({ due: '2026-12-18' })
    const action = barKeyAction({ key: 'ArrowRight' })
    assert.equal(action.type, 'intent')
    if (action.type !== 'intent') return
    const plan = planned(t, win(null, '2026-12-18'), action.intent)
    assert.deepEqual(scheduleBody(plan.write, t.version), { due_date: '2026-12-19', expected: { planned_start_date: null, due_date: '2026-12-18' }, via: 'gantt' })
    assert.equal(liveMessage({ type: 'planned', plan }), 'Moved to 19 Dec')
  })

  it('Alt+Shift+Left on a deadline marker adds a start the day before, which the pointer needs a drag for', () => {
    const t = taskWith({ due: '2026-12-18' })
    const action = barKeyAction({ key: 'ArrowLeft', shiftKey: true, altKey: true })
    assert.equal(action.type, 'intent')
    if (action.type !== 'intent') return
    const plan = planned(t, win(null, '2026-12-18'), action.intent)
    assert.deepEqual(plan.write, { planned_start_date: '2026-12-17' })
    assert.equal(liveMessage({ type: 'planned', plan }), 'Start added: 17 to 18 Dec')
  })

  it('Shift+Left on a one-day bar changes nothing and says nothing', () => {
    const t = taskWith({ start: '2026-12-18', due: '2026-12-18' })
    const action = barKeyAction({ key: 'ArrowLeft', shiftKey: true })
    assert.equal(action.type, 'intent')
    if (action.type !== 'intent') return
    const result = planIntent(t, win('2026-12-18', '2026-12-18'), action.intent)
    assert.equal(result.ok, false)
    if (!result.ok) {
      assert.equal(result.code, 'unchanged')
      assert.equal(liveMessage({ type: 'refused', code: result.code, message: result.message }), null)
    }
  })

  it('a finished task\'s bar says why instead of moving', () => {
    const t = taskWith({ due: '2026-12-18', status: 'COMPLETED' })
    const result = planIntent(t, win(null, '2026-12-18'), { kind: 'move', deltaDays: 1 })
    assert.equal(result.ok, false)
    if (!result.ok) assert.equal(liveMessage({ type: 'refused', code: result.code, message: result.message }), 'This task is completed. Reopen it first to change its dates.')
  })
})

describe('the treegrid keys', () => {
  const context = (over: Partial<TreeContext> = {}): TreeContext => ({ rowCount: 10, cellCount: 6, hasChildren: false, expanded: false, pageSize: 4, ...over })
  const press = (name: string, focus: TreeFocus, ctx: TreeContext = context(), mods: Partial<KeyLike> = {}) => treeKeyAction({ key: name, ...mods }, focus, ctx)
  const row = (n: number, cell: number | null = null): TreeFocus => ({ row: n, cell })

  it('Down and Up go to the next and previous row, in the same cell, and stop at the ends', () => {
    assert.deepEqual(press('ArrowDown', row(3)), { type: 'focus', focus: row(4) })
    assert.deepEqual(press('ArrowDown', row(3, 2)), { type: 'focus', focus: row(4, 2) })
    assert.deepEqual(press('ArrowUp', row(3)), { type: 'focus', focus: row(2) })
    assert.deepEqual(press('ArrowUp', row(3, 5)), { type: 'focus', focus: row(2, 5) })
    assert.deepEqual(press('ArrowDown', row(9)), { type: 'none' }, 'no wrap')
    assert.deepEqual(press('ArrowUp', row(0)), { type: 'none' }, 'no wrap')
  })

  it('Right on a collapsed group opens it; on an open group or a leaf it goes to the first cell; in a cell, to the next cell', () => {
    assert.deepEqual(press('ArrowRight', row(3), context({ hasChildren: true, expanded: false })), { type: 'expand', row: 3 })
    assert.deepEqual(press('ArrowRight', row(3), context({ hasChildren: true, expanded: true })), { type: 'focus', focus: row(3, 0) })
    assert.deepEqual(press('ArrowRight', row(3), context({ hasChildren: false })), { type: 'focus', focus: row(3, 0) })
    assert.deepEqual(press('ArrowRight', row(3, 2)), { type: 'focus', focus: row(3, 3) })
    assert.deepEqual(press('ArrowRight', row(3, 5)), { type: 'none' }, 'the last cell')
    assert.deepEqual(press('ArrowRight', row(3, 2), context({ hasChildren: true, expanded: false })), { type: 'focus', focus: row(3, 3) }, 'in a cell Right never opens the group')
  })

  it('Left on an open group closes it; on anything else on a row there is nowhere to go; in a cell it goes back, and from the first cell to the row', () => {
    assert.deepEqual(press('ArrowLeft', row(3), context({ hasChildren: true, expanded: true })), { type: 'collapse', row: 3 })
    assert.deepEqual(press('ArrowLeft', row(3), context({ hasChildren: true, expanded: false })), { type: 'none' })
    assert.deepEqual(press('ArrowLeft', row(3), context({ hasChildren: false })), { type: 'none' })
    assert.deepEqual(press('ArrowLeft', row(3, 2)), { type: 'focus', focus: row(3, 1) })
    assert.deepEqual(press('ArrowLeft', row(3, 0)), { type: 'focus', focus: row(3, null) })
    assert.deepEqual(press('ArrowLeft', row(3, 2), context({ hasChildren: true, expanded: true })), { type: 'focus', focus: row(3, 1) }, 'in a cell Left never closes the group')
  })

  it('Home and End: the first and last row from a row, the first and last cell from a cell; with Ctrl the first and last row in the same column', () => {
    assert.deepEqual(press('Home', row(3)), { type: 'focus', focus: row(0) })
    assert.deepEqual(press('End', row(3)), { type: 'focus', focus: row(9) })
    assert.deepEqual(press('Home', row(3, 2)), { type: 'focus', focus: row(3, 0) })
    assert.deepEqual(press('End', row(3, 2)), { type: 'focus', focus: row(3, 5) })
    assert.deepEqual(press('Home', row(3, 2), context(), { ctrlKey: true }), { type: 'focus', focus: row(0, 2) })
    assert.deepEqual(press('End', row(3, 2), context(), { ctrlKey: true }), { type: 'focus', focus: row(9, 2) })
    assert.deepEqual(press('Home', row(0)), { type: 'none' })
    assert.deepEqual(press('End', row(9, 5)), { type: 'none' })
  })

  it('Page Up and Page Down jump a page of rows, never past the ends', () => {
    assert.deepEqual(press('PageDown', row(3)), { type: 'focus', focus: row(7) })
    assert.deepEqual(press('PageDown', row(7)), { type: 'focus', focus: row(9) })
    assert.deepEqual(press('PageUp', row(3)), { type: 'focus', focus: row(0) })
    assert.deepEqual(press('PageUp', row(7, 2)), { type: 'focus', focus: row(3, 2) })
    assert.deepEqual(press('PageDown', row(3), context({ pageSize: undefined })), { type: 'focus', focus: row(9) }, 'a page is ten rows unless said')
  })

  it('Enter is the row\'s own action, and says where it was pressed', () => {
    assert.deepEqual(press('Enter', row(3)), { type: 'activate', focus: row(3) })
    assert.deepEqual(press('Enter', row(3, 2)), { type: 'activate', focus: row(3, 2) })
  })

  it('takes nothing with Shift, Alt or Meta, and nothing it does not know', () => {
    for (const mods of [{ shiftKey: true }, { altKey: true }, { metaKey: true }]) assert.deepEqual(press('ArrowDown', row(3), context(), mods), { type: 'none' }, JSON.stringify(mods))
    for (const name of ['Tab', ' ', 'a', 'Escape', 'Delete', 'F2']) assert.deepEqual(press(name, row(3)), { type: 'none' }, name)
    assert.deepEqual(press('ArrowDown', row(3), context(), { ctrlKey: true }), { type: 'none' })
  })

  it('does nothing from a position that is not on the grid, or on an empty grid', () => {
    assert.deepEqual(press('ArrowDown', row(12)), { type: 'none' })
    assert.deepEqual(press('ArrowDown', row(-1)), { type: 'none' })
    assert.deepEqual(press('ArrowDown', row(0), context({ rowCount: 0 })), { type: 'none' })
  })

  it('visits every row once with Down and every cell once with Right, in order', () => {
    const rows: number[] = [0]
    let focus: TreeFocus = row(0)
    for (let i = 0; i < 20; i++) {
      const next = press('ArrowDown', focus, context({ rowCount: 5 }))
      if (next.type !== 'focus') break
      focus = next.focus
      rows.push(focus.row)
    }
    assert.deepEqual(rows, [0, 1, 2, 3, 4])
    const cells: Array<number | null> = [null]
    focus = row(2)
    for (let i = 0; i < 20; i++) {
      const next = press('ArrowRight', focus, context({ cellCount: 4 }))
      if (next.type !== 'focus') break
      focus = next.focus
      cells.push(focus.cell)
    }
    assert.deepEqual(cells, [null, 0, 1, 2, 3])
    // And back again with Left to the row.
    const back: Array<number | null> = []
    for (let i = 0; i < 20; i++) {
      const next = press('ArrowLeft', focus, context({ cellCount: 4 }))
      if (next.type !== 'focus') break
      focus = next.focus
      back.push(focus.cell)
    }
    assert.deepEqual(back, [2, 1, 0, null])
  })
})

describe('roving focus', () => {
  it('has exactly one stop at tabindex 0', () => {
    const stops: Array<TreeFocus | null> = [{ row: 2, cell: null }, { row: 2, cell: 3 }, null]
    for (const active of stops) {
      let zeros = 0
      for (let r = 0; r < 5; r++) {
        for (const cell of [null, 0, 1, 2, 3, 4, 5]) if (rovingTabIndex(active, r, cell) === 0) zeros++
      }
      assert.equal(zeros, 1, JSON.stringify(active))
    }
  })

  it('is the row when focus is on the row, the cell when focus is on a cell (the row then is not a stop), and the first row when nothing has focus yet', () => {
    assert.equal(rovingTabIndex({ row: 2, cell: null }, 2, null), 0)
    assert.equal(rovingTabIndex({ row: 2, cell: null }, 2, 1), -1)
    assert.equal(rovingTabIndex({ row: 2, cell: 3 }, 2, 3), 0)
    assert.equal(rovingTabIndex({ row: 2, cell: 3 }, 2, null), -1)
    assert.equal(rovingTabIndex({ row: 2, cell: 3 }, 3, 3), -1)
    assert.equal(rovingTabIndex(null, 0, null), 0)
    assert.equal(rovingTabIndex(null, 1, null), -1)
  })

  it('keeps focus on a row that exists when rows are folded away, and on none for an empty grid', () => {
    assert.deepEqual(clampFocus({ row: 12, cell: 4 }, 5, 6), { row: 4, cell: 4 })
    assert.deepEqual(clampFocus({ row: -3, cell: null }, 5, 6), { row: 0, cell: null })
    assert.deepEqual(clampFocus({ row: 2, cell: 9 }, 5, 6), { row: 2, cell: 5 })
    assert.deepEqual(clampFocus({ row: 2, cell: 3 }, 5, 0), { row: 2, cell: null })
    assert.deepEqual(clampFocus({ row: 1, cell: 2 }, 5, 6), { row: 1, cell: 2 })
    assert.equal(clampFocus({ row: 0, cell: null }, 0, 6), null)
  })
})

describe('what is said', () => {
  const t = taskWith({ start: '2026-12-23', due: '2026-12-25' })
  const dueOnly = taskWith({ due: '2026-12-18' })
  const shown = win('2026-12-23', '2026-12-25')

  it('says a move as "Moved to", with the day for a marker and the span for a bar', () => {
    assert.equal(describePlan(planned(dueOnly, win(null, '2026-12-18'), { kind: 'move', deltaDays: 4 })), 'Moved to 22 Dec')
    assert.equal(describePlan(planned(t, shown, { kind: 'move', deltaDays: 7 })), 'Moved to 30 Dec 2026 to 1 Jan 2027', 'a span over a year end names both years')
    assert.equal(describePlan(planned(t, shown, { kind: 'move', deltaDays: 1 })), 'Moved to 24 to 26 Dec')
  })

  it('writes the year when the day is not in the year being looked at', () => {
    const late = planned(taskWith({ due: '2026-12-30' }), win(null, '2026-12-30'), { kind: 'move', deltaDays: 5 })
    assert.equal(describePlan(late, 2026), 'Moved to 4 Jan 2027')
    assert.equal(describePlan(late), 'Moved to 4 Jan', 'with no year given it is the plain day')
    const span = planned(taskWith({ start: '2026-12-30', due: '2026-12-31' }), win('2026-12-30', '2026-12-31'), { kind: 'move', deltaDays: 5 })
    assert.equal(describePlan(span, 2026), 'Moved to 4 to 5 Jan 2027')
  })

  it('writes the year of an end or a start that is not in the year being looked at', () => {
    const bar = taskWith({ start: '2026-12-30', due: '2026-12-31' })
    assert.equal(describePlan(planned(bar, win('2026-12-30', '2026-12-31'), { kind: 'resize-end', deltaDays: 2 }), 2026), 'Ends 2 Jan 2027')
    assert.equal(describePlan(planned(bar, win('2026-12-30', '2026-12-31'), { kind: 'resize-end', deltaDays: -1 }), 2026), 'Ends 30 Dec')
    const next = taskWith({ start: '2027-01-05', due: '2027-01-10' })
    assert.equal(describePlan(planned(next, win('2027-01-05', '2027-01-10'), { kind: 'resize-start', deltaDays: -1 }), 2026), 'Starts 4 Jan 2027')
    assert.equal(describePlan(planned(next, win('2027-01-05', '2027-01-10'), { kind: 'resize-start', deltaDays: -1 }), 2027), 'Starts 4 Jan')
    assert.equal(describePlan(planned(next, win('2027-01-05', '2027-01-10'), { kind: 'resize-start', deltaDays: -1 })), 'Starts 4 Jan')
  })

  it('says a resize by the end that moved, and an added start as added', () => {
    assert.equal(describePlan(planned(t, shown, { kind: 'resize-end', deltaDays: 2 })), 'Ends 27 Dec')
    assert.equal(describePlan(planned(t, shown, { kind: 'resize-start', deltaDays: -3 })), 'Starts 20 Dec')
    assert.equal(describePlan(planned(dueOnly, win(null, '2026-12-18'), { kind: 'add-start', deltaDays: -3 })), 'Start added: 15 to 18 Dec')
    assert.equal(describePlan(planned(dueOnly, win(null, '2026-12-18'), { kind: 'resize-end', deltaDays: 2 })), 'Moved to 20 Dec', 'the end of a marker is its day')
  })

  it('says when a bar was stopped at one day', () => {
    assert.equal(describePlan(planned(t, shown, { kind: 'resize-end', deltaDays: -9 })), 'Ends 23 Dec. One day is the shortest.')
    assert.equal(describePlan(planned(t, shown, { kind: 'resize-start', deltaDays: 9 })), 'Starts 25 Dec. One day is the shortest.')
    assert.equal(describePlan(planned(t, shown, { kind: 'resize-end', deltaDays: -2 })), 'Ends 23 Dec', 'landing on one day exactly is not being stopped')
  })

  it('says a drop on the tray and typed dates', () => {
    assert.equal(describePlan(planned(taskWith({}), win(null, null), { kind: 'drop', day: d('2026-12-22') })), 'Scheduled for 22 Dec')
    assert.equal(describePlan(planned(t, shown, { kind: 'set', start: d('2026-12-22'), due: d('2026-12-24') })), 'Dates set to 22 to 24 Dec')
  })

  it('"Could not save" carries the server\'s sentence word for word, and where the bar is now', () => {
    const sentence = 'You can change a task only if it is yours, you gave it, or you created it.'
    assert.equal(liveMessage({ type: 'failed', message: sentence }), `Could not save: ${sentence}`)
    assert.equal(liveMessage({ type: 'failed', message: sentence, restoredTo: win(null, '2026-12-18') }), `Could not save: ${sentence} It is back on 18 Dec.`)
    assert.equal(liveMessage({ type: 'failed', message: 'The server could not be reached', restoredTo: win('2026-12-16', '2026-12-18') }), 'Could not save: The server could not be reached. It is back on 16 to 18 Dec.')
    assert.equal(liveMessage({ type: 'failed', message: '   ' }), 'Could not save: The server did not say why.')
  })

  it('says a conflict with the other person\'s name and dates, and the choice to make', () => {
    assert.equal(
      liveMessage({ type: 'conflict', message: 'x', current: win('2026-12-21', '2026-12-24'), updatedBy: 'Meera Joshi' }),
      'Meera Joshi changed the dates to 21 to 24 Dec while you were moving it. Choose Use mine or Keep theirs.',
    )
    assert.equal(liveMessage({ type: 'conflict', message: 'x', current: win(null, null) }), 'Someone changed the dates while you were moving it. Choose Use mine or Keep theirs.')
  })

  it('says saved, cancelled, and what was opened or folded; says nothing for no change', () => {
    assert.equal(liveMessage({ type: 'saved' }), 'Saved')
    assert.equal(liveMessage({ type: 'cancelled' }), 'Cancelled. Nothing changed.')
    assert.equal(liveMessage({ type: 'expanded', title: 'Prepare', rows: 7 }), 'Prepare expanded, 7 rows shown')
    assert.equal(liveMessage({ type: 'expanded', title: 'Prepare', rows: 1 }), 'Prepare expanded, 1 row shown')
    assert.equal(liveMessage({ type: 'collapsed', title: 'Prepare' }), 'Prepare collapsed')
    assert.equal(liveMessage({ type: 'refused', code: 'unchanged', message: 'The dates are the same.' }), null)
    assert.equal(liveMessage({ type: 'refused', code: 'completed', message: 'This task is completed. Reopen it first to change its dates.' }), 'This task is completed. Reopen it first to change its dates.')
  })

  it('names the task in front when focus is not on its bar', () => {
    const plan = planned(dueOnly, win(null, '2026-12-18'), { kind: 'move', deltaDays: 4 })
    assert.equal(liveMessage({ type: 'planned', plan }, { title: 'Dry run' }), 'Dry run. Moved to 22 Dec')
    assert.equal(liveMessage({ type: 'failed', message: 'Nope.' }, { title: 'Dry run' }), 'Dry run. Could not save: Nope.')
    assert.equal(liveMessage({ type: 'expanded', title: 'Prepare', rows: 2 }, { title: 'ignored' }), 'Prepare expanded, 2 rows shown', 'a fold names its own group')
  })
})
