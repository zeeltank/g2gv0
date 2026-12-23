import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { mountScreen } from './recruitment-bulk-kit'
import { helpers as templateHelpers, openPanel, type PanelScreen } from './offer-templates-kit'

/**
 * Two screens that were wider than a phone (the real 390 px run of 23 Dec 2026), and must stay inside it.
 *
 * A fake browser has no layout, so these tests pin the cause, not the picture. The real picture is the 390 px run of `_evidence/browser/a11y_states.cjs`.
 *  - Templates sheet: the preview is a 794 px page in a frame. The form around it was a grid with NO column template, so its one implicit column grew to the widest
 *    thing inside it (the 794 px frame), the boxes and the toolbar were stretched to 841 px and ran off the screen. `grid-cols-1` is `minmax(0, 1fr)`: the column
 *    can be narrower than its content, so the frame is scaled down to the pane instead of the pane growing to the frame.
 *  - Recruitment bulk bar: five buttons in one row that did not wrap, so "More" sat at 453 px on a 390 px screen.
 */

let bulk: Awaited<ReturnType<typeof mountScreen>> | null = null
let panel: PanelScreen | null = null

afterEach(async () => {
  bulk?.screen.restore()
  panel?.screen.restore()
  bulk = null
  panel = null
  await disposeAll()
})

const classesOf = (node: Element | null | undefined) => (node?.getAttribute('class') ?? '').split(/\s+/)

describe('the Templates sheet fits a phone', () => {
  it('the form is one column below the large breakpoint and two from it, and its columns may shrink', async () => {
    const opened = await openPanel()
    panel = opened
    const ui = await templateHelpers(opened)
    await ui.press('New template', 80)
    assert.ok(ui.sheet(), 'the sheet is open')

    const two = opened.k.all('[role="dialog"] div').find((node) => classesOf(node).includes('lg:grid-cols-2'))
    assert.ok(two, 'the form is a grid that has two columns on a wide screen')
    const classes = classesOf(two)
    assert.ok(classes.includes('grid-cols-1'), 'and ONE explicit column below that, which can be narrower than the 794 px letter page inside it')

    const columns = Array.from(two.children)
    assert.equal(columns.length, 2, 'the form and the preview')
    for (const column of columns) assert.ok(classesOf(column).includes('min-w-0'), 'each column may shrink below its content')
  })

  it('the sheet is as wide as the screen allows, and its padding is smaller on a phone', async () => {
    const opened = await openPanel()
    panel = opened
    const ui = await templateHelpers(opened)
    await ui.press('New template', 80)
    const sheet = ui.sheet()
    assert.ok(classesOf(sheet).includes('w-[95vw]'), 'nearly the whole screen on a phone')
    const body = opened.k.all('[role="dialog"] div').find((node) => classesOf(node).includes('lg:grid-cols-2'))
    assert.ok(classesOf(body).includes('px-4') && classesOf(body).includes('sm:px-6'), 'the same side padding as the header and the footer: 16 px on a phone, 24 px from small up')
  })
})

describe('the Recruitment bulk bar fits a phone', () => {
  it('wraps onto a second line instead of running off the screen', async () => {
    const opened = await mountScreen()
    bulk = opened
    const toggle = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Table')
    assert.ok(toggle, 'the Table view is offered')
    await opened.k.click(toggle)
    await opened.k.tick(40)

    const more = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'More')
    assert.ok(more, 'the bar is drawn')
    let row: Element | null = more
    while (row && !(classesOf(row).includes('flex') && Array.from(row.children).some((child) => (child.textContent ?? '').includes('selected')))) row = row.parentElement
    assert.ok(row, 'the row that holds the count and the buttons is found')
    assert.ok(classesOf(row).includes('flex-wrap'), 'it wraps')
  })
})
