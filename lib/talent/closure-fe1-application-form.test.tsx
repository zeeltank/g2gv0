/**
 * THE CANDIDATE APPLICATION FORM, AFTER A SAVE (24 Dec 2026, closure track FE-1: T-A38, T-A26, T-A39).
 *
 * The real form in a fake browser; the service calls and `fetch` are replaced. The clock is held at a moment that is already the NEXT day in India and still
 * the same day in UTC (24 Dec 20:00 UTC = 25 Dec 01:30 IST), so a day written through `toISOString()` is wrong on this machine whatever its own zone is.
 * Pinned:
 *   - `applied_date` is the viewer's own day;
 *   - a saved application never opens a browser alert: the form shows the answer itself, and Close is what closes it;
 *   - when the automatic screening fails (or cannot start) the notice says so; when it works the notice does not.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the components come in through `require`, like lib/talent-recruitment-screen.test.tsx */
process.env.TZ = 'Asia/Kolkata'

import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { failure, myTalentScreen } from './my-talent-kit'

const NOW = new Date('2026-12-24T20:00:00Z')

const JOB = { id: 3, title: 'Mathematics Teacher', status: 'Active', skills: 'Algebra, Geometry' }

let screen: Awaited<ReturnType<typeof myTalentScreen>> | null = null

beforeEach(() => {
  mock.timers.enable({ apis: ['Date'], now: NOW })
})

afterEach(async () => {
  mock.timers.reset()
  mock.restoreAll()
  screen?.restore()
  screen = null
  await disposeAll()
})

interface Options {
  /** What the automatic screening request answers with. */
  screening?: 'works' | 'fails'
  /** What the server answers to "create the application". */
  created?: Record<string, unknown>
}

async function openForm(options: Options = {}) {
  const sent: FormData[] = []
  const alerts: string[] = []
  const closed = { count: 0 }
  const saved = { count: 0 }

  screen = await myTalentScreen({
    role: 'hr_manager',
    respond: (call) => {
      if (call.path === '/api/screenCandidate') {
        return options.screening === 'fails'
          ? failure(500, 'The screening provider is down.')
          : { competency_match: 82, cultural_fit: 'Strong', predicted_success: 'High', recommendation: 'Proceed', summary: 'Good fit.', skill_gaps: [], strengths: [], skill_match_details: [] }
      }
      return undefined
    },
  })
  const { k } = screen
  const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')
  const { CandidateApplicationForm } = require('../../components/domain/talent/recruitment/candidate-application-form') as typeof import('../../components/domain/talent/recruitment/candidate-application-form')

  mock.method(recruitmentService, 'getOpenJobs', (async () => [JOB]) as never)
  mock.method(recruitmentService, 'createApplication', (async (data: FormData) => {
    sent.push(data)
    return options.created ?? { status: 1, success: true, message: 'Job application created.', data: { id: 77 } }
  }) as never)
  mock.method(recruitmentService, 'storeScreeningResult', (async () => ({})) as never)
  // jsdom's own alert prints "not implemented"; a spy is what tells a test that a person would have been interrupted.
  Object.defineProperty(k.w, 'alert', { value: (text: string) => { alerts.push(String(text)) }, configurable: true, writable: true })
  Object.defineProperty(globalThis, 'alert', { value: (text: string) => { alerts.push(String(text)) }, configurable: true, writable: true })

  await screen.mount(
    k.h(CandidateApplicationForm, {
      selectedJob: JOB as never,
      onClose: () => { closed.count += 1 },
      onSaved: () => { saved.count += 1 },
    }),
    60,
    'hr_manager',
  )

  const box = (id: string) => k.one(`#${id}`) as HTMLInputElement
  const pick = async (placeholder: RegExp, option: string) => {
    const combo = k.all('button[role="combobox"]').find((candidate) => placeholder.test(candidate.textContent ?? ''))
    assert.ok(combo, `the box ${placeholder} is drawn`)
    await k.click(combo)
    await settle(k, 4)
    const choice = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    assert.ok(choice, `${option} is offered`)
    await k.act(async () => { choice.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  const fillAndSubmit = async () => {
    await typeInto(k, box('ca-first_name'), 'Meera')
    await typeInto(k, box('ca-last_name'), 'Shah')
    await typeInto(k, box('ca-email'), 'meera.shah@example.invalid')
    await typeInto(k, box('ca-mobile'), '9000000001')
    await typeInto(k, box('ca-current_location'), 'Surat')
    await pick(/Select employment type/, 'Full-Time')
    await pick(/Select experience level/, 'Mid Level (3-5 years)')
    await pick(/Select education level/, "Bachelor's Degree")
    await typeInto(k, box('ca-expected_salary'), '800000')
    await typeInto(k, box('ca-skills'), 'Algebra')
    const file = new File(['resume'], 'meera-shah.pdf', { type: 'application/pdf' })
    const input = box('ca-resume')
    Object.defineProperty(input, 'files', { value: [file], configurable: true })
    await k.act(async () => { input.dispatchEvent(new k.w.Event('change', { bubbles: true })) })
    const submit = k.all('button').find((candidate) => textOf(candidate) === 'Submit')
    assert.ok(submit, 'the Submit button is drawn')
    await k.click(submit)
    await settle(k, 12, 10)
  }
  const buttonNamed = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name)
  return { k, sent, alerts, closed, saved, fillAndSubmit, buttonNamed, text: () => textOf(k.w.document.body) }
}

describe('the day an application is entered', () => {
  it('is the viewer\'s own day, not the UTC day (25 Dec in India while UTC still says 24 Dec)', async () => {
    const form = await openForm()
    await form.fillAndSubmit()

    assert.equal(form.sent.length, 1, 'the application was sent')
    assert.equal(form.sent[0].get('applied_date'), '2026-12-25')
  })
})

describe('after the application is saved', () => {
  it('shows the answer in the form, opens no browser alert, and closes only when Close is pressed', async () => {
    const form = await openForm()
    await form.fillAndSubmit()

    assert.deepEqual(form.alerts, [], 'no window.alert')
    assert.equal(form.saved.count, 1, 'the list was asked to refresh')
    assert.match(form.text(), /Job application created\./, 'the server\'s own words are shown in the form')
    assert.equal(form.closed.count, 0, 'the form waits for the person to read it')

    const close = form.buttonNamed('Close')
    assert.ok(close, 'a Close button is offered')
    await form.k.click(close)
    assert.equal(form.closed.count, 1, 'Close closes the form')
    assert.deepEqual(form.alerts, [])
  })

  it('says so when the automatic screening failed: "Saved. The automatic screening did not run."', async () => {
    const form = await openForm({ screening: 'fails' })
    await form.fillAndSubmit()

    assert.match(form.text(), /Saved\. The automatic screening did not run\./)
    assert.deepEqual(form.alerts, [])
    // A failure is announced at once to a screen reader (role alert); a plain answer is only a status.
    const alerts = form.k.all('[role="alert"]').filter((node) => /did not run/.test(textOf(node)))
    assert.equal(alerts.length, 1, 'the failed screening is an alert')
  })

  it('does not say that when the screening worked', async () => {
    const form = await openForm({ screening: 'works' })
    await form.fillAndSubmit()

    assert.equal(screen?.calls.filter((call) => call.path === '/api/screenCandidate').length, 1, 'the application was screened')
    assert.doesNotMatch(form.text(), /did not run/)
    assert.match(form.text(), /Job application created\./)
    assert.deepEqual(form.alerts, [])
    assert.equal(form.k.all('[role="alert"]').length, 0, 'a saved and screened application is not an alert')
    assert.equal(form.k.all('[role="status"]').filter((node) => /Job application created\./.test(textOf(node))).length, 1, 'it is a status')
  })

  it('says so when there was nothing to screen: the server saved the application and sent no id for it', async () => {
    const form = await openForm({ created: { status: 1, success: true, message: 'Job application created.' } })
    await form.fillAndSubmit()

    assert.equal(screen?.calls.filter((call) => call.path === '/api/screenCandidate').length, 0, 'no screening request without an application to attach it to')
    assert.match(form.text(), /Saved\. The automatic screening did not run\./)
    assert.deepEqual(form.alerts, [])
  })
})
