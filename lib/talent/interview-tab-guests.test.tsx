process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { myTalentScreen, ok, type Call } from './my-talent-kit'
import { fakeBulkBackend, KAVYA, RAVI, TARA } from './recruitment-bulk-kit'

/**
 * THE INTERVIEWS TAB AND THE OUTSIDE GUEST (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5). The REAL Recruitment screen; only `fetch` is a stand-in.
 *
 * EXPECTED, written before the assertions:
 *   the chip     a guest on an interview says in words where their access stands ("guest, access on, not opened yet"), beside the same "where they stand on the scorecard" words an employee has
 *   details      an administrator or HR sees "Access details" beside a guest, and pressing it reads the details ONCE; a recruiter reads the words and has no button, and the screen makes no
 *                such call for them at all
 *   add          "Add guest" is under the people of an interview that will still happen (administrator, HR and recruiter), is not there for a cancelled interview or for a server that
 *                cannot say who is on an interview, and an added guest sends a name and an address and makes the list ask again
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T06:00:00Z') })
})

afterEach(async () => {
  mock.timers.reset()
  mock.restoreAll()
  active?.restore()
  active = null
  await disposeAll()
})

const GUEST = { id: 6, name: 'Dr. Rao', kind: 'guest', feedback_state: 'pending', overdue: false, access_state: 'active', opened: false }

const SCHEDULED = {
  id: 8101, job_id: 3, applicant_id: 5101, round_no: 1, interview_date: '2026-12-30', time: '10:00', duration: 45, location: 'Room 1', status: 'Scheduled', candidate_name: 'Kavya Iyer', panel_id: 9,
  interviewer_id: [7041, 7042],
  participants: [
    { id: 1, name: 'Asha Rao', kind: 'employee', feedback_state: 'submitted', overdue: false },
    { id: 2, name: 'Dev Patel', kind: 'employee', feedback_state: 'pending', overdue: false },
    GUEST,
  ],
}
const CANCELLED = { ...SCHEDULED, id: 8103, applicant_id: 5103, status: 'Cancelled', candidate_name: 'Tara Nair', participants: [{ id: 7, name: 'Asha Rao', kind: 'employee', feedback_state: 'pending', overdue: false }] }
const OLD_SERVER = { id: 8102, job_id: 3, applicant_id: 5102, round_no: 1, interview_date: '2026-12-10', time: '11:00', duration: 45, location: 'Room 2', status: 'Scheduled', candidate_name: 'Ravi Menon', interviewer_id: [7041] }

const DETAILS = {
  participant_id: 6, name: 'Dr. Rao', email: 'rao@outside.example.test', access_id: 'IV-ABCD2345', passcode: 'ABCD-2KQ7', expires_at: '2026-12-31T12:00:00+00:00', state: 'active', last_opened_at: null, locked_until: null, emailed_at: null,
}

async function openScreen(role: 'hr_manager' | 'administrator' | 'recruiter', interviews: unknown[] = [SCHEDULED, CANCELLED, OLD_SERVER]) {
  const backend = fakeBulkBackend({ applications: [KAVYA, RAVI, TARA] })
  const screen = await myTalentScreen({
    role,
    pathname: '/module/talent-management/recruitment',
    search: 'tab=candidates',
    respond: async (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/interview-details')) return { message: 'ok', data: interviews }
      if (call.method === 'GET' && call.path.endsWith('/interview-panel/list')) return { status: true, data: [] }
      if (call.method === 'POST' && /\/interview-schedules\/8101\/participants\/6\/access$/.test(call.path)) return ok({ access: DETAILS })
      if (call.method === 'POST' && /\/interview-schedules\/8101\/guests$/.test(call.path)) {
        return ok({ participant: { id: 9, name: String((call.body as { name?: string } | undefined)?.name), kind: 'guest', access_state: 'active', opened: false }, email_sent: false, email_reason: 'E-mail is not switched on for this organisation, so nothing was sent. Copy the details and send them yourself.' }, 'Guest added.')
      }

      return backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, role)
  const { k } = screen
  const tab = k.all('[role="tab"]').find((node) => textOf(node) === 'Interviews')
  assert.ok(tab, 'the Interviews tab is drawn')
  await k.click(tab)
  await k.tick(60)

  const row = (name: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(name)) as HTMLElement | undefined
  const buttonIn = (scope: Element | Document, label: string) => Array.from(scope.querySelectorAll('button')).find((one) => (one.textContent ?? '').trim() === label || one.getAttribute('aria-label') === label) as HTMLButtonElement | undefined
  const asked = (suffix: string) => screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith(suffix)).length

  return { screen, k, row, buttonIn, asked }
}

describe('a guest on an interview, in the Interviews tab', () => {
  it('says where the guest\'s access stands in words beside the words every interviewer has, and leaves an employee\'s line exactly as it was', async () => {
    const s = await openScreen('hr_manager')
    const kavya = textOf(s.row('Kavya Iyer') as Element)

    assert.match(kavya, /Asha Rao: submitted/)
    assert.match(kavya, /Dev Patel: not yet/)
    assert.match(kavya, /Dr\. Rao: not yet; guest, access on, not opened yet/)
    assert.ok(!/Asha Rao: submitted; guest/.test(kavya) && !/Dev Patel: not yet; guest/.test(kavya), 'nothing about a guest on an employee\'s line')

    for (const [state, opened, words] of [['locked', true, 'locked for a while after wrong passcodes'], ['expired', true, 'access has ended'], ['revoked', false, 'access switched off'], ['active', true, 'access on, opened']] as const) {
      await disposeAll()
      active?.restore()
      const again = await openScreen('hr_manager', [{ ...SCHEDULED, participants: [{ ...GUEST, access_state: state, opened }] }])
      assert.ok(textOf(again.row('Kavya Iyer') as Element).includes(`guest, ${words}`), words)
    }
  })

  it('gives an administrator and HR the button, reads the details once when it is pressed, and shows the link built from this address', async () => {
    for (const role of ['hr_manager', 'administrator'] as const) {
      const s = await openScreen(role)
      const kavya = s.row('Kavya Iyer') as HTMLElement
      const button = s.buttonIn(kavya, 'Access details of Dr. Rao')
      assert.ok(button, role + ' has the button')
      assert.equal(s.asked('/access'), 0, 'nothing is read before the button is pressed')

      await s.k.click(button!)
      await s.k.tick(80)

      assert.equal(s.asked('/participants/6/access'), 1, 'one read')
      const dialog = s.k.w.document.body
      assert.equal(s.k.one('[data-testid="guest-passcode"]')?.textContent, 'ABCD-2KQ7')
      assert.equal(s.k.one('[data-testid="guest-link"]')?.textContent, `${s.k.w.location.origin}/interview?id=IV-ABCD2345`)
      assert.ok((dialog.textContent ?? '').includes('Dr. Rao, guest interviewer'))

      await disposeAll()
      active?.restore()
    }
  })

  it('gives a recruiter the words and no button, and the screen never asks for the details for them', async () => {
    const s = await openScreen('recruiter')
    const kavya = s.row('Kavya Iyer') as HTMLElement

    assert.ok(textOf(kavya).includes('Dr. Rao: not yet; guest, access on, not opened yet'))
    assert.equal(s.buttonIn(kavya, 'Access details of Dr. Rao'), undefined, 'a recruiter has no Access details')
    assert.equal(Array.from(kavya.querySelectorAll('button')).some((one) => /access details/i.test(one.textContent ?? '')), false)
    assert.equal(s.asked('/access'), 0)
    assert.ok(s.buttonIn(kavya, 'Add a guest interviewer to the interview with Kavya Iyer'), 'but a recruiter may add a guest')
  })
})

describe('adding a guest from the Interviews tab', () => {
  it('is under the people of an interview that will still happen, and nowhere else', async () => {
    const s = await openScreen('administrator')

    assert.ok(s.buttonIn(s.row('Kavya Iyer') as Element, 'Add a guest interviewer to the interview with Kavya Iyer'))
    assert.equal(s.buttonIn(s.row('Tara Nair') as Element, 'Add a guest interviewer to the interview with Tara Nair'), undefined, 'a cancelled interview takes no guest')
    assert.equal(s.buttonIn(s.row('Ravi Menon') as Element, 'Add a guest interviewer to the interview with Ravi Menon'), undefined, 'a server that cannot say who is on an interview draws no such thing')
  })

  it('sends a name and an address, says the details were not e-mailed and why, and makes the list ask again', async () => {
    const s = await openScreen('administrator')
    const listCalls = () => s.screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/interview-details')).length
    const before = listCalls()

    await s.k.click(s.buttonIn(s.row('Kavya Iyer') as Element, 'Add a guest interviewer to the interview with Kavya Iyer')!)
    await s.k.tick(60)

    const box = (label: string) => s.k.all('input').find((input) => s.k.w.document.querySelector(`label[for="${input.id}"]`)?.textContent?.trim() === label)!
    await typeInto(s.k, box('Name'), 'Dr. Asha Rao')
    await typeInto(s.k, box('E-mail'), 'asha@outside.example.test')
    // the dialog's own button (the one under the people of the row has the same words)
    const dialog = s.k.one('[role="dialog"]') as Element
    await s.k.click(Array.from(dialog.querySelectorAll('button')).find((one) => (one.textContent ?? '').trim() === 'Add guest')!)
    await s.k.tick(80)

    const call = s.screen.calls.find((one) => one.method === 'POST' && one.path.endsWith('/interview-schedules/8101/guests'))!
    assert.deepEqual(call.body, { name: 'Dr. Asha Rao', email: 'asha@outside.example.test' })
    assert.ok((s.k.one('[data-testid="add-guest-result"]')?.textContent ?? '').includes('Dr. Asha Rao was added.'))
    assert.ok((s.k.one('[data-testid="add-guest-result"]')?.textContent ?? '').includes('The details were not e-mailed.'))
    assert.ok(listCalls() > before, 'the interviews are asked for again')
  })
})
