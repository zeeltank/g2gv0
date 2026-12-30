/**
 * THE DRAFT FINAL DUES, ON THE REAL OFFBOARDING SCREEN (30 Dec 2026, S2 round 2).
 *
 * The real screen, the real service and the real API client, as HR; only the network is replaced. Pinned here: the clearance checklist's "Final Dues Calculation" row (the one with id c7, or
 * any row whose words say final dues, because an older case holds its own copy of the checklist) has an "Open draft" button and no other row has one; the draft is read only when the button
 * is pressed, at the address the contract gives, with the bearer header and no token in the address; it opens in a box with the draft label, the lines and what is not included; and a refusal
 * (no permission, a withdrawn exit) is said in a sentence, with nothing to press.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { waitFor } from '../screen-access/harness'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { pageText, textOf } from './my-test-kit'
import { FINAL_DUES, card, finalDues } from './exit-access-kit'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const FILTERS = { departments: [], employees: [], reasons: [{ value: 'Relocation', label: 'Relocation' }], exit_types: [{ value: 'voluntary', label: 'Voluntary' }], owners: [] }
const OVERVIEW = { kpis: [], totals: { total_exits: 1, resignations: 1, notice_period: 1, clearance_pending: 0, exit_interviews: 0, closed: 0 } }

const STANDARD_CHECKLIST = [
  { id: 'c1', department: 'IT', item: 'Return laptop', status: 'Pending' },
  { id: 'c7', department: 'Finance', item: 'Final Dues Calculation', status: 'Pending' },
]

function exitCase(checklist: Array<{ id: string; department: string; item: string; status: string }>) {
  return {
    id: '11', caseId: 'EC-2026-00011',
    employee: { name: 'Anita Joshi', id: 'E-412', initials: 'AJ', title: 'Teacher', manager: 'Meera Shah', manager_id: '9', doj: '01 Jun 2022' },
    department: 'Science', location: 'Surat Campus', exitReason: 'Relocation', exitType: 'voluntary', status: 'Notice Period', withdrawal: null,
    owner: 'Priya Nair', updatedOn: '20 Dec 2026', noticeDate: '2026-12-20', lastWorkingDay: '19 Jan 2027',
    clearance_tasks: checklist,
    documents: [], comments: [], activity_log: [], exit_interview_done: false, exit_interview_date: null, exit_interview_notes: '',
  }
}

interface ServerOptions {
  checklist?: Array<{ id: string; department: string; item: string; status: string }>
  finalDues?: (call: Call) => unknown
}

function respond(options: ServerOptions = {}) {
  const found = exitCase(options.checklist ?? STANDARD_CHECKLIST)

  return (call: Call): unknown => {
    const path = call.path
    if (path.endsWith('/offboarding/filters')) return { status: 1, message: 'ok', data: FILTERS }
    if (path.endsWith('/offboarding/overview')) return { status: 1, message: 'ok', data: OVERVIEW }
    if (call.method === 'GET' && path.endsWith('/offboarding/cases')) return { status: 1, message: 'ok', data: [found], pagination: { page: 1, per_page: 10, total: 1, last_page: 1 } }
    if (call.method === 'GET' && /\/offboarding\/cases\/11$/.test(path)) return { status: 1, message: 'ok', data: found }
    if (call.method === 'GET' && /\/offboarding\/cases\/11\/access$/.test(path)) return { status: 1, data: card({ case_id: 11, can: { close_work: false, switch_off_login: false, restore: false }, why_not: {} }) }
    if (call.method === 'GET' && /\/offboarding\/cases\/11\/handover$/.test(path)) return { status: 1, data: { person: { id: 98, name: 'Anita Joshi' }, rows: [] } }
    if (call.method === 'GET' && /\/offboarding\/cases\/11\/final-dues$/.test(path)) return options.finalDues ? options.finalDues(call) : { status: 1, data: FINAL_DUES }

    return undefined
  }
}

async function mountScreen(options: ServerOptions = {}): Promise<Screen> {
  const screen = await myTalentScreen({ role: 'hr_manager', pathname: '/module/talent-management/offboarding', respond: respond(options) })
  active = screen
  const { OffboardingCenter } = await import('../../components/domain/talent/offboarding/offboarding-center')
  await screen.mount(screen.k.h(OffboardingCenter, null), 150)
  await waitFor(screen.k, () => pageText(screen).includes('Anita Joshi'), 'the case in the list', 80)
  return screen
}

async function openChecklist(screen: Screen) {
  const row = screen.k.all('tr').find((candidate) => (candidate.textContent ?? '').includes('Anita Joshi'))
  assert.ok(row, 'the row of Anita Joshi')
  await screen.k.click(row)
  await waitFor(screen.k, () => screen.calls.some((call) => call.method === 'GET' && /\/offboarding\/cases\/\d+$/.test(call.path)) && pageText(screen).includes('Exit Details'), 'the case file', 80)
  await screen.k.tick(30)
  const tab = screen.k.all('[role="dialog"] button').find((button) => (button.textContent ?? '').trim().toLowerCase() === 'clearance')
  assert.ok(tab, 'the clearance tab')
  await screen.k.click(tab)
  await screen.k.tick(20)
}

const openButtons = (screen: Screen) => screen.k.all('[role="dialog"] button').filter((button) => textOf(button) === 'Open draft')
/** The checklist row that holds a given item. */
const rowOf = (screen: Screen, item: string) => screen.k.all('[role="dialog"] div').find((candidate) => candidate.className.includes('hover:bg-muted/5') && textOf(candidate).includes(item))
/** The box the draft opens in: the case file's own drawer is a dialog too, so it is the one that has the draft's title. */
const draftBox = (screen: Screen) => screen.k.all('[role="dialog"]').find((dialog) => textOf(dialog.querySelector('h2')) === 'Final dues')

describe('the way in', () => {
  it('is one "Open draft" button on the "Final Dues Calculation" row, and no other row has one', async () => {
    const screen = await mountScreen()
    await openChecklist(screen)

    assert.equal(openButtons(screen).length, 1)
    assert.ok(rowOf(screen, 'Final Dues Calculation')!.contains(openButtons(screen)[0]), 'on its own row')
    assert.doesNotMatch(textOf(rowOf(screen, 'Return laptop')), /Open draft/, 'not on the laptop row')
    assert.match(openButtons(screen)[0].className, /(^|\s)h-11(\s|$)/, '44 pixels high')
  })

  it('is also on the row of an older case that holds its own copy of the checklist, found by its words', async () => {
    const screen = await mountScreen({ checklist: [{ id: 'old-3', department: 'Finance', item: 'Final dues calculation', status: 'Pending' }, { id: 'old-4', department: 'IT', item: 'Return laptop', status: 'Pending' }] })
    await openChecklist(screen)

    assert.equal(openButtons(screen).length, 1)
    assert.ok(rowOf(screen, 'Final dues calculation')!.contains(openButtons(screen)[0]))
  })

  it('is on the row with id c7 even when its words are another', async () => {
    const screen = await mountScreen({ checklist: [{ id: 'c7', department: 'Finance', item: 'Settlement of dues', status: 'Pending' }] })
    await openChecklist(screen)

    assert.equal(openButtons(screen).length, 1)
  })

  it('is nowhere on a case that has no such row', async () => {
    const screen = await mountScreen({ checklist: [{ id: 'c1', department: 'IT', item: 'Return laptop', status: 'Pending' }] })
    await openChecklist(screen)

    assert.equal(openButtons(screen).length, 0)
  })

  it('reads nothing until it is pressed: not on the case file, not on the clearance tab', async () => {
    const screen = await mountScreen()
    await openChecklist(screen)

    assert.equal(screen.to('/offboarding/cases/11/final-dues', 'GET').length, 0)
  })
})

describe('the draft', () => {
  it('opens in a box at the address the contract gives, with the bearer header and no token in the address, and says its label first', async () => {
    const screen = await mountScreen()
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes('Draft, to be checked by HR'), 'the draft', 80)

    const [call] = screen.to('/offboarding/cases/11/final-dues', 'GET')
    assert.ok(call.path.startsWith('/api/'), 'under /api')
    assert.equal(call.headers.Authorization, 'Bearer test-token', 'the credential is in the header')
    assert.equal(call.query.get('sub_institute_id'), '6', 'the organisation, as the other offboarding reads send it')

    const text = textOf(draftBox(screen))
    assert.match(text, /Final dues/)
    assert.match(text, /A draft for HR to check\. Nothing here is saved, sent or paid\./)
    assert.match(text, /Draft, to be checked by HR/)
    assert.match(text, /Asha Patel/)
    assert.match(text, /Notice not served\s*₹0\.00/)
    assert.match(text, /Leave cash-in\s*Needs HR input/)
    assert.match(text, /1 line still needs HR input\./)
    assert.match(text, /Not included in this draft/)
    assert.match(text, /Gratuity/)
  })

  it('offers nothing to save, send, post, pay or export: one "Close" button', async () => {
    const screen = await mountScreen()
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes('Not included in this draft'), 'the draft', 80)

    const names = Array.from(draftBox(screen)!.querySelectorAll('button')).map(textOf)
    assert.ok(names.includes('Close'))
    for (const name of names) assert.doesNotMatch(name, /save|send|post|pay|export|download|print|approve|submit/i, name)
  })

  it('shows the total once the server says nothing is open', async () => {
    const closed = finalDues({
      lines: [{ key: 'leave_cash_in', title: 'Leave cash-in', status: 'ok', amount: 3500, amount_text: '3,500.00', working: '5 days at 700.00 a day.', needs: [] }],
      total: { open: false, amount: 3500, amount_text: '3,500.00', so_far: 3500, so_far_text: '3,500.00', reason: null },
    })
    const screen = await mountScreen({ finalDues: () => ({ status: 1, data: closed }) })
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes('Total'), 'the total', 80)

    assert.match(textOf(draftBox(screen)), /Total\s*₹3,500\.00/)
  })

  it('says in one plain sentence that there is no permission when the server refuses (an auditor or an executive)', async () => {
    const screen = await mountScreen({ finalDues: () => failure(403, 'This action is unauthorized.') })
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes("You do not have permission to see a person's final dues."), 'the sentence', 80)

    assert.doesNotMatch(textOf(draftBox(screen)), /Draft, to be checked by HR/)
    assert.equal(draftBox(screen)!.querySelectorAll('[role="alert"]').length, 0)
  })

  it('says the server’s own sentence for a withdrawn exit', async () => {
    const screen = await mountScreen({ finalDues: () => failure(422, 'This exit was withdrawn, so there are no final dues.') })
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes('This exit was withdrawn, so there are no final dues.'), 'the sentence', 80)

    assert.equal(Array.from(draftBox(screen)!.querySelectorAll('button')).map(textOf).includes('Try again'), false)
  })

  it('shows the server’s sentence with "Try again" when it fails, and tries again', async () => {
    let works = false
    const screen = await mountScreen({ finalDues: () => (works ? { status: 1, data: FINAL_DUES } : failure(500, 'The final dues could not be read right now.')) })
    await openChecklist(screen)
    await screen.k.click(openButtons(screen)[0])
    await waitFor(screen.k, () => Boolean(draftBox(screen)) && textOf(draftBox(screen)).includes('could not be read right now'), 'the failure', 80)

    works = true
    await screen.k.click(Array.from(draftBox(screen)!.querySelectorAll('button')).find((button) => textOf(button) === 'Try again')!)
    await waitFor(screen.k, () => textOf(draftBox(screen)).includes('Draft, to be checked by HR'), 'the draft', 80)

    assert.equal(screen.to('/offboarding/cases/11/final-dues', 'GET').length, 2)
  })
})
