process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { myTalentScreen, ok, type Call } from './my-talent-kit'
import { fakeBulkBackend, helpers, KAVYA, RAVI, TARA } from './recruitment-bulk-kit'

/**
 * THE INTERVIEWS TAB AFTER WAVE 2 (Talent interviewer programme, 26 Dec 2026, slice S4). The REAL Recruitment screen; only `fetch` is a stand-in.
 *
 * EXPECTED, written before the assertions:
 *   people     each interviewer on a row says where they stand in WORDS under the initials (submitted, overdue, not yet, did not attend, not asked); a server that sends no list draws no such block
 *   menu       "Open brief and scorecards" opens the HR debrief of THAT interview in a sheet (one GET of its brief), closes with Escape and gives focus back to the row's menu button
 *   feedback   "Submit feedback" on a row opens the drawer for that interview
 *   form       the schedule form has Mode, Meeting link and "Instructions for the panel (shown to interviewers)", sends them with the interview, keeps what an interview already had when it is
 *              rescheduled, refuses a link that is not a web address before anything is sent, and the place is limited to the 50 characters the server keeps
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

const SCHEDULED = {
  id: 8101, job_id: 3, applicant_id: 5101, round_no: 1, interview_date: '2026-12-30', time: '10:00', duration: 45, location: 'Room 1', status: 'Scheduled', candidate_name: 'Kavya Iyer', panel_id: 9,
  interviewer_id: [7041, 7042], mode: 'video', meeting_link: 'https://meet.example.test/old', instructions: 'Ask about ICT.',
  participants: [
    { id: 1, name: 'Asha Rao', kind: 'employee', feedback_state: 'submitted', overdue: false },
    { id: 2, name: 'Dev Patel', kind: 'employee', feedback_state: 'pending', overdue: true },
    { id: 3, name: 'Isha Rao', kind: 'employee', feedback_state: 'did_not_attend', overdue: false },
    { id: 4, name: 'Hari Shah', kind: 'employee', feedback_state: 'waived', overdue: false },
    { id: 5, name: 'Meena Iyer', kind: 'employee', feedback_state: 'pending', overdue: false },
  ],
}
const OLD_SERVER = { id: 8102, job_id: 3, applicant_id: 5102, round_no: 1, interview_date: '2026-12-10', time: '11:00', duration: 45, location: 'Room 2', status: 'Completed', candidate_name: 'Ravi Menon', interviewer_id: [7041] }

const DEBRIEF = {
  ready: true,
  interview: { id: 8101, interview_no: 1, date: '2026-12-30', time: '10:00', duration_minutes: 45, status: 'Scheduled', status_key: 'scheduled', location: 'Room 1', mode: 'video', meeting_link: null, instructions: null },
  candidate_pack: { audience: 'hr', application: { name: 'Kavya Iyer', job_title: 'Mathematics Teacher' } },
  participants: [], scorecards: [], criteria: [], legacy_feedback: [], counts: { expected: 0, submitted: 0, pending: 0, overdue: 0 }, scale: [],
}

async function openScreen(options: { interviews?: unknown[]; respond?: (call: Call) => unknown | Promise<unknown> } = {}) {
  const backend = fakeBulkBackend({ applications: [KAVYA, RAVI, TARA] })
  const screen = await myTalentScreen({
    role: 'hr_manager',
    pathname: '/module/talent-management/recruitment',
    search: 'tab=candidates',
    respond: async (call) => {
      if (call.method === 'GET' && call.path.endsWith('/interview-details')) return { message: 'ok', data: options.interviews ?? [SCHEDULED, OLD_SERVER] }
      if (call.method === 'GET' && /\/interview-schedules\/8101\/brief$/.test(call.path)) return ok(JSON.parse(JSON.stringify(DEBRIEF)))
      if (call.method === 'GET' && call.path.endsWith('/interview-panel/list')) return { status: true, data: [{ id: 9, panel_name: 'Maths panel', status: 'available', available_interviewers: [7041, 7042], target_positions: '3', description: '' }] }
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, 'hr_manager')
  const ui = await helpers(screen)
  const { k } = screen
  const openTab = async (name: string) => {
    const tab = k.all('[role="tab"]').find((node) => textOf(node) === name)
    assert.ok(tab, `the ${name} tab is drawn`)
    await k.click(tab)
    await k.tick(60)
  }
  const row = (name: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(name)) as HTMLElement | undefined
  const openMenu = async (name: string) => {
    const trigger = k.all('button').find((button) => button.getAttribute('aria-label') === `Actions for the interview with ${name}`)
    assert.ok(trigger, `the row of ${name} has its menu`)
    ;(trigger as HTMLElement).focus()
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    const menus = k.all('[role="menu"]')
    return { trigger, latest: menus[menus.length - 1] as Element }
  }
  return { screen, k, ui, openTab, row, openMenu }
}

describe('the Interviews tab: the people on an interview', () => {
  it('says where each interviewer stands in words under the initials, and draws no such block for a server that cannot say', async () => {
    const s = await openScreen()
    await s.openTab('Interviews')

    const kavya = textOf(s.row('Kavya Iyer') as Element)
    assert.match(kavya, /Asha Rao: submitted/)
    assert.match(kavya, /Dev Patel: overdue/)
    assert.match(kavya, /Isha Rao: did not attend/)
    assert.match(kavya, /Hari Shah: not asked/)
    assert.match(kavya, /Meena Iyer: not yet/)
    assert.equal((s.row('Kavya Iyer') as Element).querySelectorAll('ul[aria-label="Scorecards"] li').length, 5)

    assert.equal((s.row('Ravi Menon') as Element).querySelectorAll('ul[aria-label="Scorecards"]').length, 0, 'an older server sends no list: nothing is drawn')
  })
})

describe('the Interviews tab: the row menu', () => {
  it('"Open brief and scorecards" opens the debrief of that interview, once, and Escape gives focus back to the menu button', async () => {
    const s = await openScreen()
    await s.openTab('Interviews')

    const { trigger, latest } = await s.openMenu('Kavya Iyer')
    const item = Array.from(latest.querySelectorAll('[role="menuitem"]')).find((node) => textOf(node) === 'Open brief and scorecards') as Element
    assert.ok(item, 'the item is in the menu')
    await s.k.click(item)
    await settle(s.k, 8, 30)

    assert.deepEqual(s.screen.calls.filter((call) => /\/interview-schedules\/\d+\/brief$/.test(call.path)).map((call) => call.path.replace(/^.*\/api/, '')), ['/interview-schedules/8101/brief'])
    const sheet = s.k.one('[role="dialog"]') as Element
    assert.match(textOf(sheet), /Brief and scorecards/)
    assert.match(textOf(sheet), /Kavya Iyer/)

    await s.k.press('Escape')
    await s.k.tick(250)
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'the sheet closed')
    assert.equal(s.k.w.document.activeElement, trigger, 'focus went back to the row\'s menu button')
  })

  it('"Submit feedback" opens the drawer for that interview', async () => {
    const s = await openScreen()
    await s.openTab('Interviews')

    const { latest } = await s.openMenu('Kavya Iyer')
    await s.k.click(Array.from(latest.querySelectorAll('[role="menuitem"]')).find((node) => textOf(node) === 'Submit feedback') as Element)
    await settle(s.k, 8, 30)

    assert.match(textOf(s.k.one('[role="dialog"]') as Element), /Submit interview feedback/)
    assert.ok(s.screen.calls.some((call) => call.path.endsWith('/pending-feedback')), 'the tab asked which interviews have somebody owing a scorecard')
  })
})

describe('the schedule form', () => {
  async function openForm(action: 'schedule' | 'reschedule') {
    const s = await openScreen({ interviews: [SCHEDULED] })
    await s.openTab('Interviews')
    if (action === 'reschedule') {
      const { latest } = await s.openMenu('Kavya Iyer')
      await s.k.click(Array.from(latest.querySelectorAll('[role="menuitem"]')).find((node) => textOf(node) === 'Reschedule') as Element)
      await settle(s.k, 8, 30)
    }
    return s
  }

  it('has Mode, Meeting link and the instructions for the panel, and a place of at most 50 characters', async () => {
    const s = await openForm('reschedule')
    const dialog = s.k.one('[role="dialog"]') as Element
    const page = textOf(dialog)

    assert.match(page, /Mode/)
    assert.match(page, /Meeting link/)
    assert.match(page, /Instructions for the panel \(shown to interviewers\)/)
    assert.match(page, /Notes \(private to HR\)/)
    assert.equal((s.k.one('#iv-location') as HTMLInputElement).maxLength, 50)
    assert.equal((s.k.one('#iv-link') as HTMLInputElement).value, 'https://meet.example.test/old', 'what the interview already had')
    assert.equal((s.k.one('#iv-instructions') as HTMLTextAreaElement).value, 'Ask about ICT.')
  })

  it('refuses a link that is not a web address before anything is sent', async () => {
    const s = await openForm('reschedule')

    await typeInto(s.k, s.k.one('#iv-link') as Element, 'javascript:alert(1)')
    const save = s.k.all('button').find((node) => /Reschedule|Save|Update/.test(textOf(node)) && node.closest('[role="dialog"]')) as Element
    await s.k.click(save)
    await settle(s.k, 6, 20)

    assert.match(textOf(s.k.one('[role="dialog"]') as Element), /The meeting link must be a web address that starts with http:\/\/ or https:\/\//)
    assert.equal(s.screen.calls.filter((call) => call.method === 'PUT' && call.path.includes('/interview-schedules')).length, 0)
  })

  it('sends the three fields with a rescheduled interview, and keeps what it already had when they are not touched', async () => {
    const s = await openForm('reschedule')
    const puts = () => s.screen.calls.filter((call) => call.method === 'PUT' && /\/interview-schedules\/8101$/.test(call.path))

    // the mode is the product's own Select (a combobox, not a native list): this test leaves it as the interview had it and proves it is kept
    await typeInto(s.k, s.k.one('#iv-link') as Element, 'https://meet.example.test/new')
    await typeInto(s.k, s.k.one('#iv-instructions') as Element, 'New instructions')
    const save = s.k.all('button').find((node) => /Reschedule|Save|Update/.test(textOf(node)) && node.closest('[role="dialog"]')) as Element
    await s.k.click(save)
    await settle(s.k, 8, 30)

    assert.equal(puts().length, 1, textOf(s.k.one('[role="dialog"]') as Element))
    const body = puts()[0].body as Record<string, unknown>
    assert.equal(body.mode, 'video', 'the mode the interview already had is sent back, not cleared')
    assert.equal(body.meeting_link, 'https://meet.example.test/new')
    assert.equal(body.instructions, 'New instructions')
    assert.equal(body.location, 'Room 1')
  })
})
