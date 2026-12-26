/**
 * CANCEL INTERVIEW (finish run D2, 24 Dec 2026, track FE-3a).
 *
 * HR can call off an interview that has not started, with a reason. Pinned, on the REAL dialog and the REAL Recruitment screen (only `fetch` is a stand-in):
 *   - the dialog: a required reason of 3 to 500 characters (edges trimmed, as the server counts), a live count, the button off outside that range, the plain sentence about
 *     Shortlisted, the reason sent to POST /interview-schedules/{id}/cancel, the server's own sentence shown for a 422 with the dialog kept open, one request for two presses;
 *   - the screen: "Cancel interview" is drawn for the people who may schedule (administrator, both HR roles, recruiter) and for an interview that is still on the calendar, never for
 *     a Completed or a Cancelled one and never for anybody else; a cancelled interview keeps its row with the word "Cancelled" in a NEUTRAL badge (not red), HR reads the reason,
 *     it is greyed on the calendar, the status filter offers it, and the panel's counts of upcoming interviews leave it out; after a success the interviews are asked for again.
 */
process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { failure, myTalentScreen, type Call } from './my-talent-kit'
import { absent, fakeBulkBackend, helpers, KAVYA, RAVI, TARA } from './recruitment-bulk-kit'

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

beforeEach(() => {
  // December 2026 is the month on the interview calendar, whatever day the test runs.
  mock.timers.enable({ apis: ['Date'], now: new Date('2026-12-24T06:00:00Z') })
})

afterEach(async () => {
  mock.timers.reset()
  mock.restoreAll()
  active?.restore()
  active = null
  await disposeAll()
})

const CANCELLED_OK = { status: 1, message: 'Interview cancelled.', data: { id: 8101, status: 'Cancelled', cancel_reason: 'The panel is unavailable.', cancelled_at: '2026-12-24 11:30:00', candidate_id: 5101, candidate_status: 'Shortlisted', candidate_moved_back: true } }
const STARTED = 'This interview has already started or passed, so it cannot be cancelled.'
const SENTENCE = 'The candidate goes back to Shortlisted if this was their only interview.'

/* ------------------------------------------------------------------ *
 * The dialog on its own
 * ------------------------------------------------------------------ */

async function openDialog(respond?: (call: Call) => unknown | Promise<unknown>) {
  const screen = await myTalentScreen({ role: 'hr_manager', respond })
  active = screen
  const { CancelInterviewDialog } = await import('../../components/domain/talent/recruitment/cancel-interview-dialog')
  const events = { closed: 0, cancelled: 0 }
  await screen.mount(
    screen.k.h(CancelInterviewDialog, {
      interview: { id: '8101', who: 'Kavya Iyer', when: 'Round 1, 30 Dec 2026, 10:00' },
      onClose: () => { events.closed += 1 },
      onCancelled: () => { events.cancelled += 1 },
    }),
    60,
    'hr_manager',
  )
  const { k } = screen
  const box = () => k.one('[role="dialog"] textarea') as HTMLTextAreaElement | null
  const button = (label: string) => k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === label) as HTMLButtonElement | undefined
  const type = async (text: string) => {
    const element = box()
    assert.ok(element, 'the reason box is drawn')
    await typeInto(k, element, text)
  }
  const posts = () => screen.calls.filter((call) => call.method === 'POST')
  const dialogText = () => textOf(k.one('[role="dialog"]'))
  return { screen, k, events, box, button, type, posts, dialogText }
}

describe('the Cancel interview dialog', () => {
  it('names the interview, says what happens to the candidate, asks for a reason and starts with the button off', async () => {
    const d = await openDialog()

    assert.match(d.dialogText(), /Cancel interview/)
    assert.match(d.dialogText(), /Kavya Iyer, Round 1, 30 Dec 2026, 10:00/)
    assert.ok(d.dialogText().includes(SENTENCE), 'the plain sentence about Shortlisted is there')
    assert.ok(d.k.all('[role="dialog"] label').some((label) => textOf(label) === 'Reason'), 'the box has a visible label')
    assert.match(d.dialogText(), /0\/500/)
    assert.equal(d.button('Cancel interview')?.disabled, true, 'nothing can be sent before a reason is given')
    assert.equal(d.button('Keep interview')?.disabled, false)
  })

  it('refuses a reason of 2 characters and one of 501, counts as it goes, and accepts 3 and 500; the edges are trimmed the way the server counts', async () => {
    const d = await openDialog()

    await d.type('ab')
    assert.equal(d.button('Cancel interview')?.disabled, true, '2 characters')
    assert.match(d.dialogText(), /The reason must be at least 3 characters\./)
    assert.match(d.dialogText(), /2\/500/)

    await d.type('   ab   ')
    assert.equal(d.button('Cancel interview')?.disabled, true, 'spaces at the edges are not characters')
    assert.match(d.dialogText(), /2\/500/)

    await d.type('abc')
    assert.equal(d.button('Cancel interview')?.disabled, false, '3 characters')
    assert.match(d.dialogText(), /3\/500/)

    await d.type('x'.repeat(500))
    assert.equal(d.button('Cancel interview')?.disabled, false, '500 characters')
    assert.match(d.dialogText(), /500\/500/)

    await d.type('x'.repeat(501))
    assert.equal(d.button('Cancel interview')?.disabled, true, '501 characters')
    assert.match(d.dialogText(), /501\/500/)
    assert.match(d.dialogText(), /The reason must not be longer than 500 characters\./)
    assert.equal(d.posts().length, 0, 'nothing was asked of the server')
  })

  it('sends the trimmed reason to POST /interview-schedules/{id}/cancel, asks the screen to refresh, then closes', async () => {
    const d = await openDialog((call) => (call.method === 'POST' && call.path.endsWith('/interview-schedules/8101/cancel') ? CANCELLED_OK : undefined))

    await d.type('  The panel is unavailable.  ')
    const press = d.button('Cancel interview')
    assert.ok(press)
    await d.k.click(press)
    await settle(d.k, 6, 20)

    assert.equal(d.posts().length, 1)
    const [call] = d.posts()
    assert.ok(call.path.endsWith('/interview-schedules/8101/cancel'), call.path)
    assert.equal((call.body as { reason?: string }).reason, 'The panel is unavailable.')
    assert.equal(d.events.cancelled, 1, 'the interviews and the application are asked for again')
    assert.equal(d.events.closed, 1, 'and the dialog closes')
  })

  it('shows the server\'s own sentence for a refusal, keeps the dialog open with the reason in the box, and can be pressed again', async () => {
    let answer: unknown = failure(422, STARTED)
    const d = await openDialog((call) => (call.method === 'POST' ? answer : undefined))

    await d.type('The panel is unavailable.')
    await d.k.click(d.button('Cancel interview') as HTMLButtonElement)
    await settle(d.k, 6, 20)

    assert.ok(d.dialogText().includes(STARTED), 'the server\'s sentence is shown as it is')
    assert.equal(d.events.closed, 0, 'the dialog stays open')
    assert.equal(d.events.cancelled, 0, 'and nothing is refreshed')
    assert.equal(d.box()?.value, 'The panel is unavailable.', 'the reason is still in the box')
    assert.equal(d.button('Cancel interview')?.disabled, false, 'the button is on again')

    answer = CANCELLED_OK
    await d.k.click(d.button('Cancel interview') as HTMLButtonElement)
    await settle(d.k, 6, 20)
    assert.equal(d.posts().length, 2)
    assert.equal(d.events.closed, 1)
  })

  it('sends one request however many times the button is pressed while the first is on its way', async () => {
    const releases: Array<() => void> = []
    const d = await openDialog((call) => (call.method === 'POST'
      ? new Promise((resolve) => { releases.push(() => resolve(CANCELLED_OK)) })
      : undefined))

    await d.type('The panel is unavailable.')
    const press = d.button('Cancel interview') as HTMLButtonElement
    await d.k.click(press)
    await d.k.click(press)
    await d.k.click(press)
    assert.equal(d.posts().length, 1, 'one request is on its way')
    await d.k.act(async () => { releases.splice(0).forEach((release) => release()) })
    await settle(d.k, 6, 20)

    assert.equal(d.posts().length, 1)
    assert.equal(d.events.cancelled, 1)
    assert.equal(d.events.closed, 1)
  })
})

/* ------------------------------------------------------------------ *
 * The screen
 * ------------------------------------------------------------------ */

const SCHEDULED = { id: 8101, job_id: 3, applicant_id: 5101, round_no: 1, interview_date: '2026-12-30', time: '10:00', duration: 45, location: 'Room 1', status: 'Scheduled', candidate_name: 'Kavya Iyer' }
const COMPLETED = { id: 8102, job_id: 3, applicant_id: 5102, round_no: 1, interview_date: '2026-12-10', time: '11:00', duration: 45, location: 'Room 2', status: 'Completed', candidate_name: 'Ravi Menon' }
const CANCELLED = { id: 8103, job_id: 3, applicant_id: 5103, round_no: 1, interview_date: '2026-12-29', time: '14:00', duration: 45, location: 'Room 3', status: 'Cancelled', cancel_reason: 'The panel is unavailable that day.', cancelled_by: 28, cancelled_at: '2026-12-23 09:00:00', candidate_name: 'Tara Joshi' }

async function openScreen(role: string, options: { interviews?: () => unknown[]; respond?: (call: Call) => unknown | Promise<unknown> } = {}) {
  const backend = fakeBulkBackend({ applications: [KAVYA, RAVI, TARA] })
  const interviews = options.interviews ?? (() => [SCHEDULED, COMPLETED, CANCELLED])
  const screen = await myTalentScreen({
    role,
    pathname: '/module/talent-management/recruitment',
    search: 'tab=candidates',
    respond: async (call) => {
      if (call.method === 'GET' && call.path.endsWith('/interview-details')) return { message: 'ok', data: interviews() }
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, role)
  const ui = await helpers(screen)
  const { k } = screen
  const openTab = async (name: string) => {
    const tab = k.all('[role="tab"]').find((node) => textOf(node) === name)
    assert.ok(tab, `the ${name} tab is drawn`)
    await k.click(tab)
    await k.tick(60)
  }
  const row = (name: string) => k.all('tbody tr').find((candidate) => textOf(candidate).includes(name)) as HTMLElement | undefined
  /** The names of the items of one interview's row menu. */
  const menuOf = async (name: string) => {
    const trigger = k.all('button').find((button) => button.getAttribute('aria-label') === `Actions for the interview with ${name}`)
    assert.ok(trigger, `the row of ${name} has its menu`)
    await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
    await k.tick(20)
    // The menu opened last is the one in the page last: an earlier one may still be leaving.
    const menus = k.all('[role="menu"]')
    const latest = menus[menus.length - 1]
    assert.ok(latest, `the menu of ${name} is open`)
    return Array.from(latest.querySelectorAll('[role="menuitem"]')).map((item) => textOf(item))
  }
  const closeMenu = async () => { await k.press('Escape'); await k.tick(200) }
  const gets = (suffix: string) => screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith(suffix))
  return { screen, k, ui, openTab, row, menuOf, closeMenu, gets }
}

describe('the Interviews tab', () => {
  it('draws "Cancel interview" for a Scheduled interview only, and Reschedule and Hiring decision for none that is Cancelled', async () => {
    const s = await openScreen('hr_manager')
    await s.openTab('Interviews')

    assert.deepEqual(await s.menuOf('Kavya Iyer'), ['Submit feedback', 'Open brief and scorecards', 'Hiring decision', 'Reschedule', 'Cancel interview'], 'a scheduled interview')  // wave 2 (slice S4): the menu gained "Open brief and scorecards", changed on purpose
    await s.closeMenu()
    assert.deepEqual(await s.menuOf('Ravi Menon'), ['Submit feedback', 'Open brief and scorecards', 'Hiring decision', 'Reschedule'], 'a completed interview cannot be cancelled')
    await s.closeMenu()
    assert.deepEqual(await s.menuOf('Tara Joshi'), ['Submit feedback', 'Open brief and scorecards'], 'a cancelled one took no decision and is not moved: a new interview is scheduled instead')
  })

  it('is drawn for the administrator, both HR roles and the recruiter, and for nobody else', async () => {
    for (const role of ['administrator', 'hr_executive', 'recruiter']) {
      const s = await openScreen(role)
      await s.openTab('Interviews')
      assert.ok((await s.menuOf('Kavya Iyer')).includes('Cancel interview'), `${role} may cancel`)
      await disposeAll()
      active?.restore()
      active = null
    }
    for (const role of ['employee', 'reporting_manager', 'department_head', 'executive', 'auditor']) {
      const s = await openScreen(role)
      await s.openTab('Interviews')
      const items = await s.menuOf('Kavya Iyer')
      assert.ok(items.includes('Submit feedback'), `${role} sees the menu itself: ${items.join(' | ')}`)
      assert.ok(!items.includes('Cancel interview'), `${role} is not offered the action: ${items.join(' | ')}`)
      const cancelledRow = s.row('Tara Joshi')
      assert.ok(cancelledRow, `${role} sees the cancelled row`)
      assert.ok(!textOf(cancelledRow).includes('The panel is unavailable that day.'), `${role} does not read the reason`)
      await disposeAll()
      active?.restore()
      active = null
    }
  })

  it('keeps the cancelled interview\'s row with the word Cancelled in a neutral badge (not red), and HR reads the reason', async () => {
    const s = await openScreen('hr_manager')
    await s.openTab('Interviews')

    const row = s.row('Tara Joshi')
    assert.ok(row, 'the cancelled interview keeps its row')
    const badge = Array.from(row.querySelectorAll('div')).find((node) => textOf(node) === 'Cancelled')
    assert.ok(badge, 'the word Cancelled is in a badge')
    assert.ok(!/destructive/.test(badge.className), `the badge is not red: ${badge.className}`)
    assert.match(badge.className, /bg-muted/, 'it is the neutral grey one')
    assert.ok(textOf(row).includes('Reason: The panel is unavailable that day.'), 'HR reads why')

    const scheduled = Array.from(s.row('Kavya Iyer')?.querySelectorAll('div') ?? []).find((node) => textOf(node) === 'Scheduled')
    assert.ok(scheduled && /primary/.test(scheduled.className), 'a scheduled interview keeps its own colour')
  })

  it('offers Cancelled in the status filter, and the filter finds the cancelled row alone', async () => {
    const s = await openScreen('hr_manager')
    await s.openTab('Interviews')

    assert.deepEqual(await s.ui.optionsOf('Status'), ['All', 'Scheduled', 'Completed', 'Cancelled'])
    await s.ui.choose('Status', 'Cancelled')
    const names = s.k.all('tbody tr').map((row) => textOf(row))
    assert.equal(names.length, 1)
    assert.ok(names[0].includes('Tara Joshi'))
  })

  it('opens the dialog from the row menu, sends the reason, and asks for the interviews again; the row then says Cancelled', async () => {
    const state = { cancelled: false }
    const s = await openScreen('hr_manager', {
      interviews: () => [state.cancelled ? { ...SCHEDULED, status: 'Cancelled', cancel_reason: 'The panel is unavailable.' } : SCHEDULED, COMPLETED],
      respond: (call) => {
        if (call.method === 'POST' && call.path.endsWith('/interview-schedules/8101/cancel')) {
          state.cancelled = true
          return CANCELLED_OK
        }
        return undefined
      },
    })
    await s.openTab('Interviews')
    const before = s.gets('/interview-details').length

    assert.ok((await s.menuOf('Kavya Iyer')).includes('Cancel interview'))
    const item = s.k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === 'Cancel interview')
    assert.ok(item)
    await s.k.click(item)
    await s.k.tick(60)

    const dialog = s.k.one('[role="dialog"]')
    assert.ok(dialog, 'the dialog is open')
    assert.match(textOf(dialog), /Kavya Iyer, Round 1, 30 Dec 2026, 10:00/)
    const box = dialog.querySelector('textarea') as HTMLTextAreaElement | null
    assert.ok(box)
    await typeInto(s.k, box, 'The panel is unavailable.')
    const save = Array.from(dialog.querySelectorAll('button')).find((candidate) => textOf(candidate) === 'Cancel interview')
    assert.ok(save)
    await s.k.click(save)
    await settle(s.k, 10, 30)

    const posts = s.screen.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/interview-schedules/8101/cancel'))
    assert.equal(posts.length, 1)
    assert.equal((posts[0].body as { reason?: string }).reason, 'The panel is unavailable.')
    assert.ok(s.gets('/interview-details').length > before, 'the interviews were asked for again')
    absent(s.k.one('[role="dialog"]'), 'the dialog closed')
    const badge = Array.from(s.row('Kavya Iyer')?.querySelectorAll('div') ?? []).find((node) => textOf(node) === 'Cancelled')
    assert.ok(badge, 'the row now says Cancelled')
  })
})

describe('the interview calendar', () => {
  it('draws a cancelled interview grey and struck through with the word Cancelled, never as a booking and never red', async () => {
    const s = await openScreen('hr_manager')
    const toggle = s.ui.button('Calendar')
    assert.ok(toggle)
    await s.k.click(toggle)
    await s.k.tick(60)

    // On the calendar, a candidate's name appears only on the button of their interview.
    const cancelled = s.k.all('button').find((node) => textOf(node).includes('Tara Joshi'))
    const scheduled = s.k.all('button').find((node) => textOf(node).includes('Kavya Iyer'))
    assert.ok(cancelled, 'the cancelled interview is on the calendar')
    assert.ok(scheduled, 'the scheduled one is too')
    assert.match(textOf(cancelled), /14:00 · Cancelled/)
    assert.ok(!/destructive/.test(cancelled.className), `not red: ${cancelled.className}`)
    assert.match(cancelled.className, /bg-muted/)
    assert.ok(cancelled.querySelector('.line-through'), 'the name is struck through')
    assert.match(scheduled.className, /bg-primary\/5/, 'a scheduled interview keeps its colour')
    assert.ok(!scheduled.querySelector('.line-through'))
  })
})

describe('the candidate\'s panel', () => {
  async function openPanel(role: string) {
    const s = await openScreen(role)
    const table = s.ui.button('Table')
    assert.ok(table)
    await s.k.click(table)
    await s.k.tick(40)
    return s
  }
  async function openInterviewsOf(s: Awaited<ReturnType<typeof openScreen>>, name: string) {
    const row = s.row(name)
    assert.ok(row, `${name} is in the table`)
    await s.k.click(row)
    await s.k.tick(80)
    const tab = s.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Interviews')
    assert.ok(tab, 'the panel has its Interviews tab')
    await s.k.click(tab)
    await s.k.tick(40)
    return s.k.one('[role="dialog"]') as HTMLElement
  }

  it('gives a scheduled interview a Cancel interview button that opens the dialog for that interview', async () => {
    const s = await openPanel('hr_manager')
    const panel = await openInterviewsOf(s, 'Kavya Iyer')

    const cancel = Array.from(panel.querySelectorAll('button')).find((node) => textOf(node) === 'Cancel interview')
    assert.ok(cancel, 'the button is there')
    assert.equal(cancel.getAttribute('aria-label'), 'Cancel interview: Round 1, 30 Dec 2026, 10:00', 'it says which interview, for a screen reader')
    await s.k.click(cancel)
    await s.k.tick(60)

    const dialogs = s.k.all('[role="dialog"]')
    const mine = dialogs.find((node) => textOf(node).includes(SENTENCE))
    assert.ok(mine, 'the dialog is open above the panel')
    assert.match(textOf(mine), /Kavya Iyer, Round 1, 30 Dec 2026, 10:00/)
  })

  it('shows a cancelled interview in the neutral badge with its reason and no button', async () => {
    const s = await openPanel('hr_manager')
    const panel = await openInterviewsOf(s, 'Tara Joshi')

    assert.ok(!Array.from(panel.querySelectorAll('button')).some((node) => textOf(node) === 'Cancel interview'), 'nothing to cancel')
    const badge = Array.from(panel.querySelectorAll('div')).find((node) => textOf(node) === 'Cancelled')
    assert.ok(badge, 'the word Cancelled')
    assert.ok(!/destructive/.test(badge.className), `not red: ${badge.className}`)
    assert.ok(textOf(panel).includes('Reason: The panel is unavailable that day.'))
  })

  it('draws no button for a completed interview', async () => {
    const s = await openPanel('hr_manager')
    const panel = await openInterviewsOf(s, 'Ravi Menon')

    assert.ok(Array.from(panel.querySelectorAll('div')).some((node) => textOf(node) === 'Completed'), 'the completed interview is listed')
    assert.ok(!Array.from(panel.querySelectorAll('button')).some((node) => textOf(node) === 'Cancel interview'), 'a completed interview cannot be cancelled')
  })

  it('offers no button to a role that may not cancel', async () => {
    const s = await openPanel('department_head')
    const panel = await openInterviewsOf(s, 'Kavya Iyer')

    assert.ok(Array.from(panel.querySelectorAll('div')).some((node) => textOf(node) === 'Scheduled'), 'the scheduled interview is listed')
    assert.ok(!Array.from(panel.querySelectorAll('button')).some((node) => textOf(node) === 'Cancel interview'), 'no button for a department head')
  })

  it('does not show the reason of a cancelled interview to a role that may not cancel', async () => {
    const s = await openPanel('department_head')
    const panel = await openInterviewsOf(s, 'Tara Joshi')

    const badge = Array.from(panel.querySelectorAll('div')).find((node) => textOf(node) === 'Cancelled')
    assert.ok(badge, 'the word Cancelled is still said')
    assert.ok(!textOf(panel).includes('The panel is unavailable that day.'), 'the reason is not')
  })
})

describe('focus after the dialog', () => {
  /** A plain comparison: a failed assert.equal on two DOM nodes would try to print both and run the process out of memory. */
  const focusIs = (k: { w: { document: Document } }, node: Element | null | undefined) => Boolean(node) && k.w.document.activeElement === node

  it('goes back to the row\'s own menu button when "Keep interview" closes a dialog that was opened from the row menu', async () => {
    const s = await openScreen('hr_manager')
    await s.openTab('Interviews')
    const trigger = s.k.all('button').find((button) => button.getAttribute('aria-label') === 'Actions for the interview with Kavya Iyer')
    assert.ok(trigger, 'the row has its menu button')

    assert.ok((await s.menuOf('Kavya Iyer')).includes('Cancel interview'))
    const item = s.k.all('[role="menuitem"]').find((candidate) => textOf(candidate) === 'Cancel interview')
    assert.ok(item)
    await s.k.click(item)
    await s.k.tick(60)
    const keep = s.k.all('[role="dialog"] button').find((button) => textOf(button) === 'Keep interview')
    assert.ok(keep, 'the dialog is open')
    await s.k.click(keep)
    await s.k.tick(150)

    absent(s.k.one('[role="dialog"]'), 'the dialog closed')
    assert.ok(focusIs(s.k, trigger), 'focus is back on the row\'s menu button, not on whatever had it before')
  })

  it('goes back to the Cancel interview button of the panel that opened the dialog', async () => {
    const s = await openScreen('hr_manager')
    const table = s.ui.button('Table')
    assert.ok(table)
    await s.k.click(table)
    await s.k.tick(40)
    const row = s.row('Kavya Iyer')
    assert.ok(row)
    await s.k.click(row)
    await s.k.tick(80)
    const tab = s.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Interviews')
    assert.ok(tab)
    await s.k.click(tab)
    await s.k.tick(40)
    const opener = s.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Cancel interview')
    assert.ok(opener, 'the panel has its button')
    await s.k.click(opener)
    await s.k.tick(60)
    const keep = s.k.all('[role="dialog"] button').find((node) => textOf(node) === 'Keep interview')
    assert.ok(keep, 'the dialog is open')
    await s.k.click(keep)
    await s.k.tick(150)

    assert.ok(opener.isConnected, 'the button is still there (the interview was not cancelled)')
    assert.ok(focusIs(s.k, opener), 'focus is back on the button that was pressed')
  })
})

describe('the panels of the interview tools', () => {
  it('count a cancelled interview as neither upcoming nor one of the panel\'s interviews', async () => {
    const panel = {
      id: 9, panel_name: 'Senior Engineering Panel', status: 'available', description: '', available_interviewers: [], target_positions: '',
      schedules: [
        { id: 1, interview_date: '2099-01-10', time: '10:00', status: 'Scheduled' },
        { id: 2, interview_date: '2099-01-11', time: '10:00', status: 'Cancelled' },
        { id: 3, interview_date: '2020-01-10', time: '10:00', status: 'Completed' },
      ],
    }
    const screen = await myTalentScreen({
      role: 'hr_manager',
      respond: (call) => {
        if (call.path.endsWith('/interview-panel/list')) return { status: true, data: [panel] }
        if (call.path.endsWith('/interview-panel/users')) return { status: true, data: [] }
        if (call.path.endsWith('/feedback')) return { status: true, data: [] }
        return undefined
      },
    })
    active = screen
    const { InterviewToolsDrawer } = await import('../../components/domain/talent/recruitment/interview-tools-drawer')
    await screen.mount(
      screen.k.h(InterviewToolsDrawer, { open: true, mode: 'panels', interviewId: null, jobs: [], candidates: [], onClose: () => undefined, onSaved: () => undefined } as never),
      80,
      'hr_manager',
    )
    const tab = screen.k.all('[role="tab"]').find((node) => textOf(node) === 'View Panels')
    assert.ok(tab)
    await screen.k.click(tab)
    await settle(screen.k, 6, 20)

    const figures = (label: string) => {
      const caption = screen.k.all('p').find((node) => textOf(node) === label)
      return caption?.previousElementSibling ? textOf(caption.previousElementSibling) : null
    }
    assert.equal(figures('Upcoming'), '1', 'the cancelled interview is not upcoming')
    assert.equal(figures('Total'), '2', 'and is not one of the panel\'s interviews')
  })
})
