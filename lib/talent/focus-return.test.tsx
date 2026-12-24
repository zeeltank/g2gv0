import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { mountScreen } from './recruitment-bulk-kit'
import { helpers as templateHelpers, openPanel, type PanelScreen } from './offer-templates-kit'

/**
 * Where does keyboard focus go when a dialog or a sheet of the new Talent screens closes? (WAI-ARIA dialog pattern: back to the button that opened it.)
 *
 * The real keyboard run of 23 Dec 2026 found that after Escape focus fell to <body> on every one of them: Radix hands focus back to a dialog's TRIGGER only, and these are
 * opened from state. They now use hooks/use-return-focus.ts, as the competency screens do. The screens here are the real ones (real hooks, services, API client, dialogs);
 * only `fetch` is replaced by the stand-ins of the bulk kit and the templates kit. Nothing is sent anywhere.
 */

type Bulk = Awaited<ReturnType<typeof mountScreen>>
let bulk: Bulk | null = null
let panel: PanelScreen | null = null

afterEach(async () => {
  bulk?.screen.restore()
  panel?.screen.restore()
  bulk = null
  panel = null
  await disposeAll()
})

/** A plain boolean on purpose: a failed assert.equal on two DOM nodes would try to print both and run the process out of memory. */
const hasFocus = (k: { w: { document: Document } }, node: Element | null | undefined) => Boolean(node) && k.w.document.activeElement === node

/* ------------------------------------------------------------------ *
 * Recruitment > Candidates: the three bulk dialogs and the two questions inside them
 * ------------------------------------------------------------------ */

async function ticked(): Promise<Bulk> {
  const opened = await mountScreen()
  bulk = opened
  const toggle = opened.k.all('button').find((button) => opened.ui.textOf(button) === 'Table')
  assert.ok(toggle, 'the Table view is offered')
  await opened.k.click(toggle)
  await opened.k.tick(40)
  const box = opened.k.one('input[aria-label="Select Kavya Iyer"]')
  assert.ok(box, 'a box to tick Kavya')
  await opened.k.click(box)
  await opened.k.tick(20)
  return opened
}

const barButton = (opened: Bulk, label: string) => opened.k.all('button').find((button) => opened.ui.textOf(button) === label)

describe('the bulk dialogs give focus back to the bar button that opened them', () => {
  for (const label of ['Assign Recruiter', 'Add Tag', 'Send Email']) {
    it(`${label}: Escape closes the dialog and focus is on "${label}" again`, async () => {
      const opened = await ticked()
      const opener = barButton(opened, label)
      assert.ok(opener, `"${label}" is on the bar`)
      opener.focus()
      await opened.k.click(opener)
      await opened.k.tick(80)
      const dialog = opened.ui.dialog()
      assert.ok(dialog, 'the dialog is open')

      await opened.k.press('Escape', dialog)
      await opened.k.tick(80)
      assert.equal(opened.ui.dialog(), null, 'Escape closed it')
      assert.ok(hasFocus(opened.k, opener), `focus is back on "${label}"`)
    })
  }

  it('Cancel does the same', async () => {
    const opened = await ticked()
    const opener = barButton(opened, 'Add Tag')!
    opener.focus()
    await opened.k.click(opener)
    await opened.k.tick(80)
    await opened.ui.press('Cancel', 80)
    assert.equal(opened.ui.dialog(), null, 'Cancel closed it')
    assert.ok(hasFocus(opened.k, opener), 'focus is back on "Add Tag"')
  })

  it('"Send e-mail" asks "Send this e-mail?" inside the dialog: Escape closes only the question and focus is on "Review and send"', async () => {
    const opened = await ticked()
    const opener = barButton(opened, 'Send Email')!
    opener.focus()
    await opened.k.click(opener)
    await opened.k.tick(80)
    await opened.ui.type(opened.ui.labelled('Subject')!, 'Your interview')
    await opened.ui.type(opened.ui.labelled('Message')!, 'Hello {candidate_name}, we would like to meet you.')
    const review = opened.ui.button('Review and send')!
    review.focus()
    await opened.k.click(review)
    await opened.k.tick(80)
    assert.ok(opened.ui.alertDialog(), 'the question is open')

    await opened.k.press('Escape', opened.ui.alertDialog()!)
    await opened.k.tick(80)
    assert.equal(opened.ui.alertDialog(), null, 'the first Escape closed the question')
    assert.ok(opened.ui.dialog(), 'and only the question: the e-mail is still being written')
    assert.ok(hasFocus(opened.k, review), 'focus is back on "Review and send", not lost to the page behind')
    assert.equal(opened.screen.calls.filter((call) => call.method === 'POST' && call.path.includes('/talent/applications/bulk/')).length, 0, 'and nothing was sent')

    await opened.k.press('Escape', opened.ui.dialog()!)
    await opened.k.tick(80)
    assert.equal(opened.ui.dialog(), null, 'the second Escape closed the e-mail')
    assert.ok(hasFocus(opened.k, opener), 'and focus is on "Send Email" on the bar')
  })

  it('"Assign recruiter" asks first as well, and Escape on that question puts focus back on its "Assign recruiter" button', async () => {
    const opened = await ticked()
    const opener = barButton(opened, 'Assign Recruiter')!
    opener.focus()
    await opened.k.click(opener)
    await opened.k.tick(80)
    await opened.ui.choose('Recruiter', 'Asha Rao (Recruiter)')
    const assign = opened.ui.button('Assign recruiter')!
    assign.focus()
    await opened.k.click(assign)
    await opened.k.tick(80)
    assert.ok(opened.ui.alertDialog(), 'the question is open')

    await opened.k.press('Escape', opened.ui.alertDialog()!)
    await opened.k.tick(80)
    assert.equal(opened.ui.alertDialog(), null, 'Escape closed the question')
    assert.ok(opened.ui.dialog(), 'the dialog behind it is still open')
    assert.ok(hasFocus(opened.k, assign), 'focus is back on the button that asked')
  })
})

/* ------------------------------------------------------------------ *
 * Administration > Templates: the side sheet and the questions inside it
 * ------------------------------------------------------------------ */

async function templates() {
  const opened = await openPanel()
  panel = opened
  return { opened, ui: await templateHelpers(opened), k: opened.k }
}

describe('the Templates sheet gives focus back to what opened it', () => {
  it('"New template": Escape closes the sheet and focus is on "New template" again', async () => {
    const { ui, k } = await templates()
    const opener = ui.button('New template')!
    opener.focus()
    await k.click(opener)
    await k.tick(80)
    assert.ok(ui.sheet(), 'the sheet is open')

    await k.press('Escape', ui.title())
    await k.tick(80)
    assert.equal(ui.sheet(), null, 'Escape closed it')
    assert.ok(hasFocus(k, opener), 'focus is back on "New template"')
  })

  it('a template\'s title opens it, and closing it puts focus back on that title', async () => {
    const { ui, k } = await templates()
    const opener = ui.button('Teacher offer letter')
    assert.ok(opener, 'the title is a button')
    opener.focus()
    await k.click(opener)
    await k.tick(120)
    assert.ok(ui.sheet(), 'the sheet is open')

    await ui.press('Cancel', 80)
    assert.equal(ui.sheet(), null, 'Cancel closed it')
    assert.ok(hasFocus(k, opener), 'focus is back on the title that was pressed')
  })

  it('"Discard your changes?": answering Cancel puts focus back in the letter being typed', async () => {
    const { ui, k } = await templates()
    await ui.press('New template', 80)
    await ui.type(ui.title(), 'Contract letter')
    const letter = ui.letter()
    await ui.type(letter, 'Dear {candidate_name},')
    letter.focus()

    await k.press('Escape', letter)
    await k.tick(80)
    assert.ok(ui.dialog(), 'unsaved text is asked about')

    const cancel = k.all('[role="alertdialog"] button').find((button) => ui.textOf(button) === 'Cancel')
    assert.ok(cancel, 'the question has a Cancel')
    await k.click(cancel)
    await k.tick(80)
    assert.equal(ui.dialog(), null, 'the question closed')
    assert.ok(ui.sheet(), 'the sheet stays open')
    assert.ok(hasFocus(k, letter), 'focus is back where the person was typing')
  })

  it('"Archive template": answering Cancel puts focus back on "Archive template"', async () => {
    const { ui, k } = await templates()
    await ui.press('Teacher offer letter', 120)
    const archive = ui.button('Archive template')
    assert.ok(archive, 'an existing template can be archived')
    archive.focus()
    await k.click(archive)
    await k.tick(80)
    assert.ok(ui.dialog(), 'the question is open')

    const cancel = k.all('[role="alertdialog"] button').find((button) => ui.textOf(button) === 'Cancel')
    assert.ok(cancel, 'the question has a Cancel')
    await k.click(cancel)
    await k.tick(80)
    assert.equal(ui.dialog(), null, 'the question closed')
    assert.ok(hasFocus(k, archive), 'focus is back on the button that asked')
  })
})
