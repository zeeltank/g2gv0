/**
 * HR WITHDRAWS AN EXIT CASE (24 Dec 2026, finish run, track FE-3b, decision D3; the back end is BE-6: DELETE /offboarding/cases/{id} no longer deletes, the case becomes `Withdrawn`).
 *
 * Pinned here, on the real Offboarding screen as HR (only the network is replaced), plus the pure rules the screen leans on:
 *   - "Withdrawn" is a status word with a neutral badge (grey, not red), in the list, in the drawer and in the status filter, and the filter sends `status=Withdrawn`;
 *   - the action that calls the delete route is "Withdraw this exit": its confirmation says the case stays in the list as Withdrawn and cannot be changed afterwards, takes an optional
 *     note (in the body of the request, not in the address), and the success message is "The exit was withdrawn.";
 *   - on a Withdrawn case every action is gone or disabled, one plain sentence says "This exit was withdrawn." (with who and when, and the note), and the server's own sentence is shown
 *     when a write is still tried (in the dialog for the withdrawal, in the banner for the others);
 *   - the board does not lose a withdrawn case: it has a "Withdrawn" column.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { buttonNamed, pageText, textOf, typeInto } from './my-test-kit'
import {
  WITHDRAWN_DONE,
  WITHDRAWN_SENTENCE,
  WITHDRAW_NOTE_MAX,
  isWithdrawnStatus,
  serverSentence,
  statusWord,
  withdrawNoteError,
  withdrawalLine,
} from '../../components/domain/talent/offboarding/offboarding-form'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

// ── the pure rules ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('what counts as a withdrawn exit, and how it is told', () => {
  it('reads both spellings of the word (HR\'s and the employee\'s own), in any case, and nothing else', () => {
    for (const word of ['Withdrawn', 'withdrawn', ' WITHDRAWN ', 'cancelled', 'Cancelled']) assert.equal(isWithdrawnStatus(word), true, word)
    for (const word of ['Closed', 'Notice Period', 'Resignation Submitted', '', null, undefined]) assert.equal(isWithdrawnStatus(word), false, String(word))
  })

  it('shows either spelling as Withdrawn, and every other status as the server wrote it', () => {
    assert.equal(statusWord('cancelled'), 'Withdrawn')
    assert.equal(statusWord('Withdrawn'), 'Withdrawn')
    assert.equal(statusWord('Awaiting F&F'), 'Awaiting F&F')
  })

  it('says who withdrew it and when in one plain line, and nothing it does not know', () => {
    assert.equal(withdrawalLine({ by: 'Priya Nair', by_employee: false, on: '24 Dec 2026' }), 'Withdrawn by Priya Nair on 24 Dec 2026.')
    assert.equal(withdrawalLine({ by_employee: true, on: '22 Dec 2026' }), 'Withdrawn by the employee on 22 Dec 2026.')
    assert.equal(withdrawalLine({ by: 'Priya Nair', by_employee: false }), 'Withdrawn by Priya Nair.')
    assert.equal(withdrawalLine({ by_employee: false, on: '24 Dec 2026' }), 'Withdrawn on 24 Dec 2026.')
    assert.equal(withdrawalLine({ by_employee: false }), null)
    assert.equal(withdrawalLine(null), null)
    assert.equal(withdrawalLine(undefined), null)
  })

  it('takes a note of up to 500 characters, an empty one included, and says why when it is longer', () => {
    assert.equal(withdrawNoteError(''), null)
    assert.equal(withdrawNoteError('x'.repeat(WITHDRAW_NOTE_MAX)), null)
    assert.equal(withdrawNoteError(` ${'x'.repeat(WITHDRAW_NOTE_MAX)} `), null, 'spaces round the note are not counted: the server trims it')
    assert.equal(withdrawNoteError('x'.repeat(WITHDRAW_NOTE_MAX + 1)), 'The note must not be longer than 500 characters.')
  })

  it('shows the server\'s own sentence for a refused write, else the screen\'s fallback', () => {
    assert.equal(serverSentence(new Error(WITHDRAWN_SENTENCE), 'Failed to add comment'), 'This exit was withdrawn.')
    assert.equal(serverSentence(new Error('   '), 'Failed to add comment'), 'Failed to add comment')
    assert.equal(serverSentence('boom', 'Failed to add comment'), 'Failed to add comment')
    assert.equal(serverSentence(null, 'Failed to add comment'), 'Failed to add comment')
  })

  it('has the words the brief asks for', () => {
    assert.equal(WITHDRAWN_SENTENCE, 'This exit was withdrawn.')
    assert.equal(WITHDRAWN_DONE, 'The exit was withdrawn.')
  })
})

// ── the real screen ───────────────────────────────────────────────────────────────────────────────────────────────────────────────

const FILTERS = { departments: [], employees: [], reasons: [{ value: 'Relocation', label: 'Relocation' }], exit_types: [{ value: 'voluntary', label: 'Voluntary' }], owners: [] }
const OVERVIEW = { kpis: [], totals: { total_exits: 2, resignations: 2, notice_period: 1, clearance_pending: 0, exit_interviews: 0, closed: 0 } }

function exitCase(over: Record<string, unknown>) {
  return {
    id: '11', caseId: 'EC-2026-00011',
    employee: { name: 'Anita Joshi', id: 'E-412', initials: 'AJ', title: 'Teacher', manager: 'Meera Shah', manager_id: '9', doj: '01 Jun 2022' },
    department: 'Science', location: 'Surat Campus', exitReason: 'Relocation', exitType: 'voluntary', status: 'Notice Period', withdrawal: null,
    owner: 'Priya Nair', updatedOn: '20 Dec 2026', noticeDate: '2026-12-20', lastWorkingDay: '19 Jan 2027',
    clearance_tasks: [{ id: 'c1', department: 'IT', item: 'Return laptop', status: 'Pending' }],
    documents: [{ id: 'd1', title: 'Resignation letter', fileName: 'letter.pdf', status: 'Submitted', isMandatory: true, fileUrl: 'https://files.example.invalid/letter.pdf' }],
    comments: [], activity_log: [], exit_interview_done: false, exit_interview_date: null, exit_interview_notes: '',
    ...over,
  }
}

const IN_NOTICE = exitCase({})
const WITHDRAWN_ROW = exitCase({
  id: '12', caseId: 'EC-2026-00012', status: 'Withdrawn',
  employee: { name: 'Ravi Iyer', id: 'E-413', initials: 'RI', title: 'Teacher', manager: 'Meera Shah', manager_id: '9', doj: '03 Jan 2023' },
  withdrawal: { by: 'Priya Nair', by_employee: false, on: '24 Dec 2026' },
})
// The case itself carries the note HR typed; the list does not.
const WITHDRAWN_DETAIL = { ...WITHDRAWN_ROW, withdrawal: { by: 'Priya Nair', by_employee: false, on: '24 Dec 2026', note: 'Stayed on after a counter offer.' } }

interface ServerOptions {
  onWithdraw?: (call: Call) => unknown
  onClearance?: (call: Call) => unknown
}

function respond(options: ServerOptions = {}) {
  return (call: Call): unknown => {
    const path = call.path
    if (path.endsWith('/offboarding/filters')) return { status: 1, message: 'ok', data: FILTERS }
    if (path.endsWith('/offboarding/overview')) return { status: 1, message: 'ok', data: OVERVIEW }

    if (call.method === 'GET' && path.endsWith('/offboarding/cases')) {
      const rows = call.query.get('status') === 'Withdrawn' ? [WITHDRAWN_ROW] : [IN_NOTICE, WITHDRAWN_ROW]
      return { status: 1, message: 'ok', data: rows, pagination: { page: 1, per_page: 10, total: rows.length, last_page: 1 } }
    }

    if (call.method === 'POST' && /\/offboarding\/cases\/\d+\/clearance$/.test(path)) return options.onClearance ? options.onClearance(call) : { status: 1, message: 'ok', data: [] }

    const one = /\/offboarding\/cases\/(\d+)$/.exec(path)
    if (one && call.method === 'GET') return { status: 1, message: 'ok', data: one[1] === '12' ? WITHDRAWN_DETAIL : IN_NOTICE }
    if (one && call.method === 'DELETE') {
      return options.onWithdraw ? options.onWithdraw(call) : { status: 1, message: 'Resignation withdrawn. The case stays in the list under Withdrawn.', data: { id: Number(one[1]), status: 'Withdrawn' } }
    }

    return undefined
  }
}

async function mountScreen(options: ServerOptions = {}): Promise<Screen> {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: '/module/talent-management/offboarding', respond: respond(options) })
  active = screen
  const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
  await screen.mount(screen.k.h(OffboardingCenter, null), 150)
  await waitFor(screen.k, () => pageText(screen).includes('Anita Joshi') && pageText(screen).includes('Ravi Iyer'), 'both cases in the list', 80)
  return screen
}

const rowOf = (screen: Screen, name: string) => screen.k.all('tr').find((row) => (row.textContent ?? '').includes(name))
const dialogWith = (screen: Screen, text: string) => screen.k.all('[role="dialog"]').find((dialog) => textOf(dialog).includes(text))

async function openCase(screen: Screen, name: string) {
  const row = rowOf(screen, name)
  assert.ok(row, `the row of ${name}`)
  await screen.k.click(row)
  await waitFor(screen.k, () => screen.calls.some((call) => call.method === 'GET' && /\/offboarding\/cases\/\d+$/.test(call.path)) && pageText(screen).includes('Exit Details'), 'the case file', 80)
  await screen.k.tick(30)
}

async function openTab(screen: Screen, name: string) {
  const tab = screen.k.all('[role="dialog"] button').find((button) => (button.textContent ?? '').trim().toLowerCase() === name)
  assert.ok(tab, `the ${name} tab`)
  await screen.k.click(tab)
  await screen.k.tick(20)
}

/** Every button of the open drawer, by what it says. */
const drawerButtons = (screen: Screen) => screen.k.all('[role="dialog"] button').map((button) => (button.textContent ?? '').trim())

describe('Withdrawn in the list and the status filter', () => {
  it('shows the word in a neutral badge (grey, never red) beside the open case, whose badge is its own colour', async () => {
    const screen = await mountScreen()
    const badge = (name: string) => Array.from(rowOf(screen, name)!.querySelectorAll('div')).find((element) => (element.textContent ?? '').trim() === (name === 'Ravi Iyer' ? 'Withdrawn' : 'Notice Period')) as HTMLElement | undefined

    const withdrawn = badge('Ravi Iyer')
    assert.ok(withdrawn, 'a badge that says Withdrawn')
    assert.match(withdrawn.className, /bg-muted/, 'the neutral grey badge')
    assert.doesNotMatch(withdrawn.className, /destructive|warning|success/, 'not red, not amber, not green')
    const open = badge('Anita Joshi')
    assert.ok(open, 'the open case has its own badge')
    assert.notEqual(open.className, withdrawn.className)
  })

  it('has a Withdrawn choice in the Status filter that asks the server for status=Withdrawn and shows only what it lists', async () => {
    const screen = await mountScreen()
    const status = screen.k.one('button[role="combobox"][aria-label="Status"]')
    assert.ok(status, 'the Status filter is in the row')
    await screen.k.click(status)
    await screen.k.tick(10)
    const filter = screen.k.all('[role="option"]').find((option) => textOf(option) === 'Withdrawn')
    assert.ok(filter, 'the Withdrawn choice is offered')
    await screen.k.act(async () => { filter.dispatchEvent(new screen.k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await waitFor(screen.k, () => screen.to('/offboarding/cases', 'GET').some((call) => call.query.get('status') === 'Withdrawn'), 'the filtered list to be asked for', 80)
    await screen.k.tick(40)

    assert.ok(pageText(screen).includes('Ravi Iyer'))
    assert.ok(!pageText(screen).includes('Anita Joshi'), 'the open case is not in the Withdrawn list')
  })

  it('keeps the case on the board, in a Withdrawn column of its own', async () => {
    const screen = await mountScreen()
    const toggles = screen.k.all('[role="group"][aria-label="Exit case view"] > button')
    assert.equal(toggles.length, 3, 'the list, board and history toggles')
    await screen.k.click(toggles[1])
    await screen.k.tick(40)

    const heading = screen.k.all('span').find((element) => (element.textContent ?? '').trim() === 'Withdrawn')
    assert.ok(heading, 'a column called Withdrawn')
    const column = heading.parentElement?.parentElement
    assert.ok(column && textOf(column).includes('Ravi Iyer'), 'the withdrawn case is in it')
    const closed = screen.k.all('span').find((element) => (element.textContent ?? '').trim() === 'Closed')
    assert.ok(closed?.parentElement?.parentElement && !textOf(closed.parentElement.parentElement).includes('Ravi Iyer'), 'and not in Closed: nobody left')
    const notice = screen.k.all('span').find((element) => (element.textContent ?? '').trim() === 'Notice Period')
    assert.ok(notice?.parentElement?.parentElement && textOf(notice.parentElement.parentElement).includes('Anita Joshi'), 'the open case stays in its own column')
  })
})

describe('a withdrawn case in the drawer', () => {
  it('says "This exit was withdrawn." once, with who, when and the note, and offers nothing that changes the case', async () => {
    const screen = await mountScreen()
    await openCase(screen, 'Ravi Iyer')

    const text = textOf(screen.k.one('[role="dialog"]'))
    assert.ok(text.includes('This exit was withdrawn.'))
    assert.ok(text.includes('Withdrawn by Priya Nair on 24 Dec 2026.'))
    assert.ok(text.includes('Note: Stayed on after a counter offer.'))

    const buttons = drawerButtons(screen)
    for (const gone of ['Withdraw this exit', 'Extend Notice', 'Assign Handover', 'Mark settlement prepared', 'Close exit case', 'Approve closure', 'Reject closure']) {
      assert.ok(!buttons.some((label) => label.includes(gone)), `"${gone}" is not offered on a withdrawn case`)
    }
    assert.ok(buttons.some((label) => label.includes('View Resignation')), 'reading is still possible')
  })

  it('has no stepper on the way to Closed (it is not on the way anywhere), and the badge in the header is the neutral one', async () => {
    const screen = await mountScreen()
    await openCase(screen, 'Ravi Iyer')
    const stepLabels = Array.from(screen.k.one('[role="dialog"]')!.querySelectorAll('span')).map((element) => (element.textContent ?? '').trim())
    assert.ok(!stepLabels.includes('F&F'), 'the stepper (whose last steps are F&F and Closed) is not drawn')
    const badge = Array.from(screen.k.one('[role="dialog"]')!.querySelectorAll('div')).find((element) => (element.textContent ?? '').trim() === 'Withdrawn') as HTMLElement | undefined
    assert.ok(badge, 'the header badge says Withdrawn')
    assert.match(badge.className, /bg-muted/)
  })

  it('keeps the stepper, and every action, for a case that is still open (the control of the test above)', async () => {
    const screen = await mountScreen()
    await openCase(screen, 'Anita Joshi')
    const stepLabels = Array.from(screen.k.one('[role="dialog"]')!.querySelectorAll('span')).map((element) => (element.textContent ?? '').trim())
    assert.ok(stepLabels.includes('F&F'), 'the stepper is drawn')
    const buttons = drawerButtons(screen)
    for (const offered of ['Withdraw this exit', 'Extend Notice', 'Assign Handover', 'Mark settlement prepared', 'Close exit case']) {
      assert.ok(buttons.some((label) => label.includes(offered)), `"${offered}" is offered on an open case`)
    }
    assert.ok(!textOf(screen.k.one('[role="dialog"]')).includes('This exit was withdrawn.'), 'and the sentence is not there')
  })

  it('disables the clearance toggles, the document actions, the exit interview form and the comment box', async () => {
    const screen = await mountScreen()
    await openCase(screen, 'Ravi Iyer')

    await openTab(screen, 'clearance')
    const toggles = screen.k.all('[role="dialog"] button').filter((button) => ['Pending', 'Cleared', 'N/A'].includes((button.textContent ?? '').trim()))
    assert.equal(toggles.length, 3)
    assert.ok(toggles.every((button) => (button as HTMLButtonElement).disabled), 'the three clearance choices cannot be pressed')

    await openTab(screen, 'documents')
    const docButtons = drawerButtons(screen)
    assert.ok(docButtons.includes('View'), 'the file can still be read')
    assert.ok(!docButtons.some((label) => ['Replace', 'Upload File', 'Verify', 'Reject'].includes(label)), 'but not changed')

    await openTab(screen, 'exit interview')
    assert.equal((buttonNamed(screen, 'Save Exit Interview File') as HTMLButtonElement).disabled, true)
    assert.equal((screen.k.one('[role="dialog"] textarea') as HTMLTextAreaElement).disabled, true)

    await openTab(screen, 'comments')
    assert.equal((screen.k.one('[role="dialog"] input[placeholder^="Type a comment"]') as HTMLInputElement).disabled, true)
  })

  it('shows the server\'s own sentence when a write is still tried (the banner, not a generic failure)', async () => {
    const screen = await mountScreen({ onClearance: () => failure(422, WITHDRAWN_SENTENCE) })
    await openCase(screen, 'Anita Joshi')   // a case that is still open on screen, but the server says it was withdrawn a moment ago
    await openTab(screen, 'clearance')
    const cleared = screen.k.all('[role="dialog"] button').find((button) => (button.textContent ?? '').trim() === 'Cleared')
    assert.ok(cleared)
    await screen.k.click(cleared)
    await waitFor(screen.k, () => pageText(screen).includes('This exit was withdrawn.'), 'the sentence', 80)

    assert.ok(!pageText(screen).includes('Failed to update clearance checklist'), 'not the generic words')
  })
})

describe('"Withdraw this exit"', () => {
  async function openWithdrawDialog(screen: Screen) {
    await openCase(screen, 'Anita Joshi')
    const opener = buttonNamed(screen, 'Withdraw this exit')
    assert.ok(opener, 'the action is named for what it does')
    opener.focus()
    await screen.k.click(opener)
    await waitFor(screen.k, () => Boolean(dialogWith(screen, 'Withdraw this exit?')), 'the confirmation', 60)
    return opener
  }

  it('is not called Delete, Remove or Withdraw resignation any more, and asks in plain words what will happen', async () => {
    const screen = await mountScreen()
    await openWithdrawDialog(screen)

    const labels = drawerButtons(screen)
    assert.ok(!labels.some((label) => /^(Delete|Remove)\b|Withdraw resignation/.test(label)), `old words: ${labels.join(' | ')}`)

    const dialog = dialogWith(screen, 'Withdraw this exit?')!
    const text = textOf(dialog)
    assert.ok(text.includes('The case stays in the list as Withdrawn.'))
    assert.ok(text.includes('Nothing on it can be changed afterwards'))
    assert.ok(!/removed from the list/i.test(text), 'it does not say the case is removed')
    assert.ok(text.includes('Note (optional)'), 'an optional note box')
    assert.ok(dialog.querySelector('textarea'), 'the box is a text area')
  })

  it('sends the note in the body (not in the address), says "The exit was withdrawn.", closes the dialog and keeps the drawer on the case', async () => {
    const screen = await mountScreen()
    await openWithdrawDialog(screen)
    const dialog = dialogWith(screen, 'Withdraw this exit?')!
    await typeInto(screen, dialog.querySelector('textarea')!, 'Counter offer accepted.')

    const confirm = Array.from(dialog.querySelectorAll('button')).find((button) => (button.textContent ?? '').trim() === 'Withdraw this exit')
    assert.ok(confirm, 'the confirming button has the same name')
    await screen.k.click(confirm)
    await waitFor(screen.k, () => screen.to('/offboarding/cases/11', 'DELETE').length > 0, 'the withdrawal to be sent', 80)
    await waitFor(screen.k, () => pageText(screen).includes('The exit was withdrawn.'), 'the success message', 80)

    const sent = screen.to('/offboarding/cases/11', 'DELETE')
    assert.equal(sent.length, 1, 'the same route and verb as before')
    assert.equal((sent[0].body as { note?: unknown }).note, 'Counter offer accepted.', 'the note is in the body')
    assert.ok(!sent[0].search.includes('note') && !sent[0].search.includes('Counter'), 'and not in the address')
    assert.ok(!dialogWith(screen, 'Withdraw this exit?'), 'the confirmation closed')
    assert.ok(textOf(screen.k.one('[role="dialog"]')).includes('Exit Details') || pageText(screen).includes('Anita Joshi'), 'the case did not vanish from the screen')
  })

  it('sends no body at all when no note was typed', async () => {
    const screen = await mountScreen()
    await openWithdrawDialog(screen)
    const dialog = dialogWith(screen, 'Withdraw this exit?')!
    await screen.k.click(Array.from(dialog.querySelectorAll('button')).find((button) => (button.textContent ?? '').trim() === 'Withdraw this exit')!)
    await waitFor(screen.k, () => screen.to('/offboarding/cases/11', 'DELETE').length > 0, 'the withdrawal to be sent', 80)

    assert.equal(screen.to('/offboarding/cases/11', 'DELETE')[0].body, undefined)
  })

  it('shows the server\'s sentence INSIDE the dialog when it refuses, and stays open', async () => {
    const screen = await mountScreen({ onWithdraw: () => failure(422, WITHDRAWN_SENTENCE) })
    await openWithdrawDialog(screen)
    const dialog = dialogWith(screen, 'Withdraw this exit?')!
    await screen.k.click(Array.from(dialog.querySelectorAll('button')).find((button) => (button.textContent ?? '').trim() === 'Withdraw this exit')!)
    await waitFor(screen.k, () => Boolean(dialogWith(screen, 'Withdraw this exit?')?.querySelector('[role="alert"]')), 'the sentence in the dialog', 80)

    assert.equal(textOf(dialogWith(screen, 'Withdraw this exit?')!.querySelector('[role="alert"]')), 'This exit was withdrawn.')
    assert.ok(!pageText(screen).includes('The exit was withdrawn.'), 'no success message')
  })

  it('gives focus back to the button that opened the confirmation when Cancel closes it', async () => {
    const screen = await mountScreen()
    const opener = await openWithdrawDialog(screen)
    const dialog = dialogWith(screen, 'Withdraw this exit?')!
    await screen.k.click(Array.from(dialog.querySelectorAll('button')).find((button) => (button.textContent ?? '').trim() === 'Cancel')!)
    await waitFor(screen.k, () => !dialogWith(screen, 'Withdraw this exit?'), 'the confirmation to close', 60)
    await screen.k.tick(60)

    assert.ok(screen.k.w.document.activeElement === opener, 'focus is on "Withdraw this exit" again')
    assert.equal(screen.to('/offboarding/cases/11', 'DELETE').length, 0, 'nothing was sent')
  })
})
