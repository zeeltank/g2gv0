/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, like lib/talent/closure-fe1-interview-tools.test.tsx */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * THE INTERVIEW DRAWER AFTER WAVE 2 (Talent interviewer programme, 26 Dec 2026, slice S4): only the "Submit Feedback" tab's body changed, and the hiring decision gained one soft line.
 *
 * EXPECTED, written before the assertions:
 *   old server   a list that cannot say who owes a scorecard (an older server) keeps the form the tab always had, and its own Submit button
 *   picker       on a server that can: the interviews that have somebody owing a scorecard, each saying who ("Waiting for ..."), and "Give my feedback" only on a row that is the person's own
 *   one          given an interview, the shared scorecard form for it, with the person's own brief behind it; an interview that is not theirs is one sentence and a way to try again
 *   no feedback  "No feedback found" (the server's 404 for an organisation with none) is an empty list: the drawer still loads its panels
 *   decision     "2 of 3 scorecards are in. You can still record the decision." above the decision, a warning and never a block; nothing for a server that cannot say
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let screen: Screen | null = null

afterEach(async () => {
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

const PANEL = { id: 9, panel_name: 'Senior Engineering Panel', status: 'available', description: 'Reviews senior hires.', available_interviewers: [], target_positions: '', schedules: [] }

const SCALE = [{ level: 1, word: 'Awareness' }, { level: 2, word: 'Working Knowledge' }, { level: 3, word: 'Applied Expertise' }, { level: 4, word: 'Advanced Practice' }, { level: 5, word: 'Strategic Leadership' }]

const FORM = {
  available: true, reason: null, message: null, status: 'none', scale: SCALE,
  recommendations: [{ value: 'strong_no', label: 'Strong no' }, { value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }, { value: 'strong_yes', label: 'Strong yes' }],
  criteria: [{ key: 'role_knowledge', name: 'Role knowledge', level: null, required_level: null, note: '' }],
  recommendation: null, comments: '', strengths: '', concerns: '', submitted_at: null, edited: false, edited_at: null, can_amend: false, amend_until: null, locked: false,
  entered_by_hr: false, min_comment: 10, max_criteria: 5, edit_window_hours: 24, feedback_due: true, overdue: false,
}

const BRIEF = {
  interview: { id: 71, interview_no: 1, date: '2099-01-12', time: '14:05', duration_minutes: 45, status: 'Scheduled', status_key: 'scheduled', location: 'Room 7', panel: [], mode: null, meeting_link: null, instructions: null },
  candidate_pack: {
    pack_version: 1, audience: 'interviewer',
    application: { id: 5, name: 'Aarav Shah', job_title: 'Mathematics Teacher', department: null, applied_on: null, stage: 'Interview', profile: { experience: null, education: null, skills: [], certifications: [], current_location: null, employment_type: null } },
    resume: { has_file: false }, screening: { summary: { strengths: [], gaps: [] } }, assessment: { rounds_total: 0, complete: false, rounds: [] }, verdict: null, interviews: [],
  },
  my_scorecard: FORM, others: { visible: false, submitted: 0, total: 2 }, feedback_state: 'pending',
}

/** One interview of GET /pending-feedback on a server that can say who owes a scorecard. */
const pending = (id: number, name: string, owing: Array<{ user_id: number; name: string; overdue: boolean }>) => ({
  id, applicant_id: 5, job_id: 3, panel_id: 9, round_no: 1, interview_date: '2099-01-12 00:00:00', time: '14:05', status: 'Scheduled', job_title: 'Mathematics Teacher', candidate_name: name, panel_name: 'Senior Engineering Panel',
  pending_interviewers: owing.map((person, index) => ({ participant_id: index + 1, user_id: person.user_id, name: person.name, kind: 'employee', overdue: person.overdue })), overdue: owing.some((person) => person.overdue),
})

interface Options {
  mode?: 'panels' | 'feedback' | 'decision'
  interviewId?: string | null
  respond?: (call: Call) => unknown | Promise<unknown>
}

async function openDrawer(opts: Options = {}) {
  screen = await myTalentScreen({
    role: 'hr_manager',
    userId: 28,
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      return undefined
    },
  })
  const { k } = screen
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { InterviewToolsDrawer } = require('../../components/domain/talent/recruitment/interview-tools-drawer') as typeof import('../../components/domain/talent/recruitment/interview-tools-drawer')
  mock.method(recruitmentService, 'getPanels', (async () => [PANEL]) as never)
  mock.method(recruitmentService, 'getInterviewers', (async () => []) as never)

  await screen.mount(
    k.h(InterviewToolsDrawer, {
      open: true, mode: opts.mode ?? 'feedback', interviewId: opts.interviewId ?? null, jobs: [{ id: '3', title: 'Mathematics Teacher' }], candidates: [{ id: '5', name: 'Meera Shah' }], onClose: () => undefined, onSaved: () => undefined,
    } as never),
    80,
    'hr_manager',
  )
  await settle(k, 6, 20)
  return { k, dialog: k.one('[role="dialog"]') as Element }
}

const dialogText = (d: { dialog: Element }) => textOf(d.dialog)
const asked = (s: Screen) => s.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

describe('the Submit Feedback tab', () => {
  it('keeps the form it always had, and its own Submit button, on a server that cannot say who owes a scorecard', async () => {
    const d = await openDrawer({ respond: (call) => (call.path.endsWith('/pending-feedback') ? { status: true, count: 1, data: [{ id: 71, applicant_id: 5, job_id: 3, status: 'Scheduled', job_title: 'Mathematics Teacher', candidate_name: 'Aarav Shah' }] } : undefined) })
    const page = dialogText(d)

    assert.match(page, /Candidate/)
    assert.match(page, /Technical score \(1–10\)/)
    assert.match(page, /Scores must be between 1 and 10\./)
    assert.ok(d.k.all('button').some((node) => textOf(node) === 'Submit feedback'), 'its own Submit button')
    assert.equal(d.k.all('[data-testid="pending-interview"]').length, 0)
  })

  it('keeps it too when the list cannot be read at all', async () => {
    const d = await openDrawer({ respond: (call) => (call.path.endsWith('/pending-feedback') ? failure(500, 'The server is busy.') : undefined) })

    assert.match(dialogText(d), /Technical score \(1–10\)/)
    assert.ok(d.k.all('button').some((node) => textOf(node) === 'Submit feedback'))
  })

  it('lists the interviews that have somebody owing a scorecard and offers "Give my feedback" only on the person\'s own', async () => {
    const d = await openDrawer({
      respond: (call) => (call.path.endsWith('/pending-feedback')
        ? { status: true, tracks_scorecards: true, count: 2, data: [pending(71, 'Aarav Shah', [{ user_id: 28, name: 'Priya Nair', overdue: true }, { user_id: 31, name: 'Dev Patel', overdue: false }]), pending(72, 'Zeenat Khan', [{ user_id: 31, name: 'Dev Patel', overdue: false }])] }
        : undefined),
    })
    const rows = d.k.all('[data-testid="pending-interview"]').map((node) => textOf(node))

    assert.equal(rows.length, 2)
    assert.match(rows[0], /Aarav Shah Mathematics Teacher, Interview 1, 2099-01-12 Waiting for Priya Nair \(overdue\), Dev Patel\. Give my feedback/)
    assert.match(rows[1], /Zeenat Khan .* Waiting for Dev Patel\./)
    assert.doesNotMatch(rows[1], /Give my feedback/, 'not theirs: there is nothing to give')
    assert.equal(d.k.all('button').filter((node) => (node.getAttribute('aria-label') ?? '').startsWith('Give my feedback')).length, 1)
    assert.match(dialogText(d), /Rate what you saw in the interview and give your recommendation\./)
    const close = d.k.all('button').find((node) => textOf(node) === 'Close') as Element
    assert.match(close.parentElement?.className ?? '', /\[&>button:last-child\]:hidden/, 'the footer Submit button is hidden: the shared form has its own')
    assert.doesNotMatch(dialogText(d), /Technical score/, 'the old form is not drawn')
  })

  it('says nobody owes a scorecard when a server that can tell says nobody does, and keeps the old form when an older server says 404 for "none"', async () => {
    const d = await openDrawer({ respond: (call) => (call.path.endsWith('/pending-feedback') ? { status: true, message: 'No pending feedback found', count: 0, data: [], tracks_scorecards: true } : undefined) })

    assert.match(dialogText(d), /Nobody owes a scorecard right now\./)
    assert.doesNotMatch(dialogText(d), /Technical score/)

    await disposeAll()
    screen?.restore()
    const older = await openDrawer({ respond: (call) => (call.path.endsWith('/pending-feedback') ? failure(404, 'No pending feedback found') : undefined) })

    assert.match(dialogText(older), /Technical score \(1–10\)/, 'a 404 cannot tell "nobody" from "this server cannot say": the form the tab always had stays')
    assert.doesNotMatch(dialogText(older), /Nobody owes a scorecard/)
  })

  it('opens the shared scorecard form from the person\'s own brief, with a way back to the list', async () => {
    const d = await openDrawer({
      respond: (call) => {
        if (call.path.endsWith('/pending-feedback')) return { status: true, tracks_scorecards: true, count: 1, data: [pending(71, 'Aarav Shah', [{ user_id: 28, name: 'Priya Nair', overdue: false }])] }
        if (/\/me\/talent\/interviews\/71$/.test(call.path)) return ok(BRIEF)
        return undefined
      },
    })

    const give = d.k.all('button').find((node) => (node.getAttribute('aria-label') ?? '').startsWith('Give my feedback')) as Element
    await d.k.click(give)
    await settle(d.k, 6, 20)

    assert.ok(d.k.one('#rate-role_knowledge'), 'the shared form')
    assert.match(dialogText(d), /Aarav Shah Mathematics Teacher/)
    assert.deepEqual(asked(screen as Screen).filter((call) => call.includes('/me/talent/interviews')), ['GET /me/talent/interviews/71'])

    await d.k.click(d.k.all('button').find((node) => textOf(node) === 'Back to the list') as Element)
    assert.equal(d.k.all('#rate-role_knowledge').length, 0)
    assert.equal(d.k.all('[data-testid="pending-interview"]').length, 1)
  })

  it('given an interview, draws its shared form straight away, and says in one sentence when it is not the person\'s own', async () => {
    const mine = await openDrawer({
      interviewId: '71',
      respond: (call) => {
        if (call.path.endsWith('/pending-feedback')) return { status: true, tracks_scorecards: true, count: 0, data: [pending(71, 'Aarav Shah', [{ user_id: 28, name: 'Priya Nair', overdue: false }])] }
        if (/\/me\/talent\/interviews\/71$/.test(call.path)) return ok(BRIEF)
        return undefined
      },
    })
    assert.ok(mine.k.one('#rate-role_knowledge'))
    assert.equal(mine.k.all('[data-testid="pending-interview"]').length, 0, 'no picker')

    await disposeAll()
    screen?.restore()
    const theirs = await openDrawer({
      interviewId: '71',
      respond: (call) => {
        if (call.path.endsWith('/pending-feedback')) return { status: true, tracks_scorecards: true, count: 1, data: [pending(71, 'Aarav Shah', [{ user_id: 31, name: 'Dev Patel', overdue: false }])] }
        if (/\/me\/talent\/interviews\/71$/.test(call.path)) return failure(404, 'This interview was not found.')
        return undefined
      },
    })
    assert.match(dialogText(theirs), /You are not on the panel of this interview, so you cannot fill in its scorecard here\./)
    assert.ok(theirs.k.all('button').some((node) => textOf(node) === 'Try again'))
  })

  it('treats "No feedback found" as an empty list, so the drawer still loads its panels', async () => {
    const d = await openDrawer({ mode: 'panels', respond: (call) => (call.path.endsWith('/feedback') ? failure(404, 'No feedback found') : undefined) })
    const view = d.k.all('[role="tab"]').find((node) => textOf(node) === 'View Panels') as Element
    await d.k.click(view)
    await settle(d.k, 6, 20)

    assert.match(dialogText(d), /Senior Engineering Panel/, 'the panels loaded although there is no feedback yet')
    assert.doesNotMatch(dialogText(d), /Unable to load interview panels/)
  })
})

describe('the hiring decision\'s soft line', () => {
  const rowWith = (participants: Array<{ id: number; name: string; feedback_state: string }>) => ({ id: 71, job_id: 3, applicant_id: 5, status: 'Scheduled', participants: participants.map((one) => ({ ...one, kind: 'employee', overdue: false })) })

  it('says how many scorecards are in, as a warning and never a block', async () => {
    const d = await openDrawer({
      mode: 'decision', interviewId: '71',
      respond: (call) => (call.path.endsWith('/interview-details') ? { status: true, data: [rowWith([{ id: 1, name: 'A', feedback_state: 'submitted' }, { id: 2, name: 'B', feedback_state: 'submitted' }, { id: 3, name: 'C', feedback_state: 'pending' }, { id: 4, name: 'D', feedback_state: 'waived' }])] } : undefined),
    })

    assert.match(dialogText(d), /2 of 3 scorecards are in\. You can still record the decision\./, 'a person who was excused is not counted')
    const save = d.k.all('button').find((node) => textOf(node) === 'Save decision') as HTMLButtonElement
    assert.ok(save && !save.disabled, 'the decision can still be saved')
  })

  it('says so plainly when every scorecard is in, and draws nothing for a server that cannot say or an interview with nobody on it', async () => {
    const all = await openDrawer({
      mode: 'decision', interviewId: '71',
      respond: (call) => (call.path.endsWith('/interview-details') ? { status: true, data: [rowWith([{ id: 1, name: 'A', feedback_state: 'submitted' }, { id: 2, name: 'B', feedback_state: 'submitted' }])] } : undefined),
    })
    assert.match(dialogText(all), /2 of 2 scorecards are in\./)
    assert.doesNotMatch(dialogText(all), /You can still record the decision/)

    await disposeAll()
    screen?.restore()
    const old = await openDrawer({ mode: 'decision', interviewId: '71', respond: (call) => (call.path.endsWith('/interview-details') ? { status: true, data: [{ id: 71, job_id: 3, applicant_id: 5, status: 'Scheduled' }] } : undefined) })
    assert.equal(old.k.all('[data-testid="scorecards-in"]').length, 0)

    await disposeAll()
    screen?.restore()
    const nobody = await openDrawer({ mode: 'decision', interviewId: '71', respond: (call) => (call.path.endsWith('/interview-details') ? { status: true, data: [rowWith([])] } : undefined) })
    assert.equal(nobody.k.all('[data-testid="scorecards-in"]').length, 0)
  })
})
