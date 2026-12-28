/**
 * THE CANDIDATE'S PAGE WITH THE SERVER'S CLOCK (`/assessment/{token}`, Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026), against a fake API and a clock moved by hand. No account, no login.
 *
 * The real page, the real shared paper, the real Start screen, the real countdown and the real hint collector; only `assessmentApi` is replaced (as lib/talent/candidate-assessment-page.test.tsx does)
 * and time is fake (`Date`, `setTimeout` and `setInterval` are moved by hand with `mock.timers`, so a test can let ten minutes pass in one step, as a sleeping tab does).
 *
 * Pinned:
 *   - THE START SCREEN: shown for `started: false` and not for `started: true` or for an older server that sends no clock; it says the place ("Test 2 of 3 · ..."), the minutes and who keeps
 *     the time, what happens when the time is up, what is recorded and that it is a hint, and the notice; for an untimed test the marks and "no time limit"; the questions are NOT drawn;
 *     focus is on the heading; Start asks the server once (a second press does nothing), the paper is drawn and focus is on the first question; a failed Start says why and keeps the button;
 *     a link that ended says the one sentence of every dead link;
 *   - THE PAPER COMES WITH START: a timed test sends no question before Start (the server's count says "4 questions"); the paper is asked for only after the server says the clock runs, comes back
 *     with what was saved, a failed ask keeps the Start screen and says so (the next press brings it), a link that ended says the one sentence of every dead link, an empty paper is never drawn,
 *     and an older server that sends the questions with the page is asked for nothing more;
 *   - THE COUNTDOWN follows the server's clock: right with a browser clock five hours wrong, right again after a jump, picks up more time given by HR when the server is asked again (every
 *     3 minutes, and when the tab is shown again), and does not exist for an untimed test, for a test that was already running before the server kept time, or for an older server;
 *   - THE LIVE REGION says "5 minutes left", "1 minute left" and "Time is up. Your answers are being submitted." once each, and is not drawn for an older server;
 *   - AT ZERO the page submits what was saved, once, says so while it works, then shows the normal done state; when the hand-in cannot go it keeps the paper, says so and offers "Try again";
 *   - THE SERVER HAS THE LAST WORD at zero: the page asks it once more before it says "Time is up" and submits, takes up a deadline that was moved later (HR gave more time after the page's last
 *     look), and does not wait for a server that cannot be reached or does not answer;
 *   - `time_over` on an autosave stops autosaving, says "The time for this test is over. Press Submit to finish." and keeps Submit, which sends no answers, only the hand-in;
 *   - THE HINTS: leaving the page is counted once for the tab being hidden and the window losing focus together, a paste is counted without ever reading it, they are batched (the first at once,
 *     the rest every 10 seconds, 1 to 20 in a request), flushed with keepalive when the page is hidden and BEFORE Submit, never block Submit when they fail, are never shown, and are not collected
 *     before Start, after the hand-in, or for an older server;
 *   - AN OLDER SERVER'S PAGE is what it was: no Start screen, no badge, no live region, no clock call, no hint.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/candidate-assessment-page.test.tsx */
import assert from 'node:assert/strict'
import { Suspense } from 'react'
import { afterEach, describe, it, mock } from 'node:test'
import { cleanup, harness } from '../screen-access/harness'

afterEach(async () => {
  mock.restoreAll()
  mock.timers.reset()
  await cleanup()
})

const TOKEN = 'a'.repeat(64)
const T0 = Date.parse('2026-12-28T12:00:00Z')
const MINUTE = 60_000

const mcq = (id: number, answer: string | null = null) => ({ id, format: 'mcq', question: `Question number ${id}`, options: ['Right', 'Wrong'], max_score: 5, answer })
const written = (id: number, answer: string | null = null) => ({ id, format: 'short_answer', question: `Written question ${id}`, options: null, max_score: 5, answer })

/** What an older server sends: no `started`, no clock. */
const oldPaper = (extra: Record<string, unknown> = {}) => ({
  organisation: 'Acme Learning', candidate_name: 'Meera', title: 'Numerical reasoning', instructions: 'Answer every question.', time_limit_minutes: 30, expires_at: '2026-12-30 10:00:00', total_marks: 20,
  round: { no: 2, total: 3, name: 'Numerical reasoning' },
  questions: [mcq(4), written(3), mcq(2), mcq(1)],
  ...extra,
})

/** A server that keeps time, before Start. */
const notStarted = (extra: Record<string, unknown> = {}) => oldPaper({ started: false, started_at: null, deadline_at: null, seconds_remaining: null, server_time: '2026-12-28T12:00:00Z', ...extra })

/** ... and after Start, with the clock running from `startedAt`. */
const running = (extra: Record<string, unknown> = {}) =>
  oldPaper({ started: true, started_at: '2026-12-28T12:00:00Z', deadline_at: '2026-12-28T12:30:00Z', seconds_remaining: 1800, server_time: '2026-12-28T12:00:00Z', ...extra })

const STARTED = { started: true, started_at: '2026-12-28T12:00:00Z', deadline_at: '2026-12-28T12:30:00Z', seconds_remaining: 1800, server_time: '2026-12-28T12:00:00Z' }

interface Options {
  data?: Record<string, unknown>
  /** What this browser's own clock says when the page opens (default: the server's time). */
  browserNow?: number
  /** The answers of every LATER `show` (the clock being asked again), one per call; the last one repeats. */
  laterShows?: Array<Record<string, unknown> | Error>
  /**
   * What the server says to a LATER `show`, by how much fake time has passed since the page opened, when a test needs to script it (HR giving more time at 28 minutes, the server not
   * answering at 30). `honest` is what an honest server would say; return undefined to say that.
   */
  answerAt?: (elapsedMs: number, honest: Record<string, unknown>) => Record<string, unknown> | Error | Promise<Record<string, unknown>> | undefined
  start?: () => Promise<unknown>
  save?: (args: unknown[]) => Promise<unknown>
  submit?: () => Promise<unknown>
  signal?: (args: unknown[]) => Promise<unknown>
  refuse?: string
}

class Held<T> {
  promise: Promise<T>
  resolve!: (value: T) => void
  reject!: (reason: unknown) => void
  constructor() {
    this.promise = new Promise<T>((resolve, reject) => {
      this.resolve = resolve
      this.reject = reject
    })
  }
}

async function mountPage(options: Options = {}) {
  const t = await harness({ pathname: `/assessment/${TOKEN}` })
  const { assessmentApi, CareersError } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')
  const Page = (require('../../app/assessment/[token]/page') as { default: React.ComponentType<{ params: Promise<{ token: string }> }> }).default

  mock.timers.reset()
  mock.timers.enable({ apis: ['Date', 'setTimeout', 'setInterval'], now: options.browserNow ?? T0 })

  const calls = { shows: 0, starts: 0, saves: [] as unknown[][], submits: 0, signals: [] as unknown[][], order: [] as string[] }
  const browserAtMount = options.browserNow ?? T0
  mock.method(assessmentApi, 'show', (async () => {
    calls.shows += 1
    if (options.refuse) throw new CareersError(options.refuse, 410)
    const first: Record<string, unknown> = options.data ?? notStarted()
    if (calls.shows === 1) return first
    if (options.laterShows) {
      const next = options.laterShows[Math.min(calls.shows - 2, options.laterShows.length - 1)]
      if (next instanceof Error) throw next
      return next
    }
    // An honest server: its clock runs with the fake time (it said T0 when the page opened), and it says how long is left by it.
    const elapsed = Date.now() - browserAtMount
    const serverNow = T0 + elapsed
    const deadline = typeof first.deadline_at === 'string' ? Date.parse(first.deadline_at) : null
    const honest = {
      ...first,
      server_time: new Date(serverNow).toISOString(),
      seconds_remaining: deadline === null ? null : Math.max(0, Math.round((deadline - serverNow) / 1000)),
    }
    const scripted = options.answerAt?.(elapsed, honest)
    if (scripted instanceof Error) throw scripted
    return scripted ?? honest
  }) as never)
  mock.method(assessmentApi, 'start', (async () => {
    calls.starts += 1
    calls.order.push('start')
    return options.start ? options.start() : STARTED
  }) as never)
  mock.method(assessmentApi, 'saveAnswer', (async (...args: unknown[]) => {
    calls.saves.push(args)
    calls.order.push('save')
    return options.save ? options.save(args) : { status: 1, message: 'Saved.' }
  }) as never)
  mock.method(assessmentApi, 'submit', (async () => {
    calls.submits += 1
    calls.order.push('submit')
    return options.submit ? options.submit() : { status: 1, message: 'Your answers have been submitted. The hiring team will be in touch.' }
  }) as never)
  mock.method(assessmentApi, 'signal', (async (...args: unknown[]) => {
    calls.signals.push(args)
    calls.order.push('signal')
    return options.signal ? options.signal(args) : undefined
  }) as never)

  const settle = async () => {
    for (let round = 0; round < 12; round += 1) await t.k.act(async () => { await new Promise((resolve) => setImmediate(resolve)) })
  }
  /** Lets `ms` of fake time pass in one step (the way a page that slept does), then lets the promises it started finish. */
  const pass = async (ms: number) => {
    await t.k.act(async () => { mock.timers.tick(ms) })
    await settle()
  }

  await t.mount(t.k.h(Suspense, { fallback: null }, t.k.h(Page, { params: Promise.resolve({ token: TOKEN }) })))
  await settle()

  return { ...t, calls, settle, pass, CareersError }
}

type Mounted = Awaited<ReturnType<typeof mountPage>>

const text = (t: { k: { w: { document: Document } } }) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const badge = (t: Mounted) => /(\d+:\d{2}) left/.exec(text(t))?.[1] ?? null
const announcer = (t: Mounted) => t.k.one('[data-testid="time-announcer"]')
const startButton = (t: Mounted) => t.k.one('[data-testid="start-button"]') as HTMLButtonElement | null
const submitButton = (t: Mounted) => t.k.withText('Submit assessment') as HTMLButtonElement | null
const hasFocus = (t: Mounted, node: Element | null | undefined) => Boolean(node) && t.k.w.document.activeElement === node

const hidden = (t: Mounted, state: 'hidden' | 'visible') => {
  Object.defineProperty(t.k.w.document, 'visibilityState', { value: state, configurable: true })
  t.k.w.document.dispatchEvent(new t.k.w.Event('visibilitychange'))
}

/** Presses Start and lets the answer in. */
async function press(t: Mounted) {
  await t.k.click(startButton(t)!)
  await t.settle()
}

// ── the Start screen ──────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the Start screen', () => {
  it('shows what the test is, how long it is, what is recorded and why, and the notice, and does not draw the questions', async () => {
    const t = await mountPage()

    assert.ok(t.k.one('[data-testid="start-screen"]'), 'the Start screen is drawn for started: false')
    assert.equal(t.k.one('[data-testid="test-place"]')?.textContent, 'Test 2 of 3 · Numerical reasoning')
    assert.ok(text(t).includes('Meera, here is your assessment'))
    assert.equal(t.k.one('[data-testid="start-title"]')?.textContent, 'Numerical reasoning')
    assert.equal(t.k.one('[data-testid="start-facts"]')?.textContent?.replace(/\s+/g, ' '), '4 questions · 20 marks in total · open until 30 Dec 2026')
    assert.equal(t.k.one('[data-testid="start-time"]')?.textContent, 'You have 30 minutes. The clock starts when you press Start and the server keeps the time.')
    assert.equal(t.k.one('[data-testid="start-happens"]')?.textContent, 'Your answers save as you type. When the time is up, what you have answered is submitted. Nothing you saved is lost.')
    assert.equal(t.k.one('[data-testid="start-recorded"]')?.textContent, 'We note how many times you leave this page and whether you paste text into an answer. This is a hint for the hiring team and is never a reason to fail you by itself.')
    assert.equal(t.k.one('[data-testid="answers-notice"]')?.textContent, 'Your answers are used only to assess your application. Ask the hiring team to correct or delete them.')
    assert.equal(startButton(t)?.textContent, 'Start')

    assert.ok(!text(t).includes('Question number'), 'the questions are not drawn')
    assert.equal(t.k.all('input[type="radio"], textarea').length, 0)
    assert.ok(!text(t).includes('Submit assessment'))
    assert.ok(!text(t).includes('!'), 'no exclamation marks')
    for (const secret of ['pass_percent', 'correct_option', 'weight', 'qualified']) assert.ok(!t.k.w.document.body.innerHTML.includes(secret), secret + ' is not on the page')
    assert.equal(t.calls.starts, 0, 'nothing is started by opening the page')
  })

  it('puts focus on the heading when it appears', async () => {
    const t = await mountPage()
    const heading = t.k.one('[data-testid="start-screen"] h1')
    assert.ok(heading && hasFocus(t, heading), 'focus is on the heading')
  })

  it('says how many marks and that there is no time limit, for an untimed test', async () => {
    const t = await mountPage({ data: notStarted({ time_limit_minutes: null }) })

    assert.equal(t.k.one('[data-testid="start-time"]')?.textContent, '20 marks in total. There is no time limit.')
    assert.ok(!text(t).includes('The clock starts'), 'no clock is promised')
    assert.ok(!text(t).includes('When the time is up'), 'and no time to be up')
    assert.ok(text(t).includes('You can close this page and come back to the same link until you submit.'))
    assert.ok(text(t).includes('We note how many times you leave this page'), 'what is recorded is still said')
  })

  it('says "1 minute" in the singular', async () => {
    const t = await mountPage({ data: notStarted({ time_limit_minutes: 1 }) })
    assert.ok(text(t).includes('You have 1 minute. The clock starts when you press Start'))
  })

  it('is not drawn for a test that has started (a reload), nor for an older server that says nothing about a clock', async () => {
    const reopened = await mountPage({ data: running() })
    assert.equal(reopened.k.one('[data-testid="start-screen"]'), null)
    assert.ok(text(reopened).includes('Question number 4'), 'the paper is drawn')
    assert.equal(startButton(reopened), null)
    assert.equal(reopened.calls.starts, 0)
  })

  it('Start asks the server ONCE (a second press does nothing), draws the paper with the countdown, and puts focus on the first question', async () => {
    const held = new Held<typeof STARTED>()
    const t = await mountPage({ start: () => held.promise })

    // two presses before the page has drawn the first one's answer (a double click)
    await t.k.act(async () => {
      const button = startButton(t)!
      button.dispatchEvent(new t.k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
      button.dispatchEvent(new t.k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    })
    await t.settle()
    assert.equal(t.calls.starts, 1, 'a second press while the first is on its way does nothing')
    await t.k.click(startButton(t)!)
    assert.equal(t.calls.starts, 1, 'and neither does a press on the disabled button')
    assert.ok(text(t).includes('Starting…'))
    assert.equal(startButton(t)?.disabled, true)

    await t.k.act(async () => { held.resolve(STARTED) })
    await t.settle()

    assert.equal(t.calls.starts, 1)
    assert.equal(t.k.one('[data-testid="start-screen"]'), null, 'the Start screen is gone')
    assert.ok(text(t).includes('Question number 4') && text(t).includes('Written question 3'), 'the paper is drawn')
    assert.equal(badge(t), '30:00')
    const first = t.k.one('input[type="radio"], textarea')
    assert.ok(first && hasFocus(t, first), 'focus is on the first question')
  })

  it('says why Start did not go through, in the server\'s own words, and keeps the button so it can be pressed again', async () => {
    let attempt = 0
    const t = await mountPage({
      start: async () => {
        attempt += 1
        if (attempt === 1) throw new (require('../../lib/careers-api').CareersError)('Too many requests. Please wait a moment and try again.', 429)
        return STARTED
      },
    })

    await press(t)
    assert.equal(t.k.one('[data-testid="start-error"]')?.textContent, 'Too many requests. Please wait a moment and try again.')
    assert.ok(t.k.one('[data-testid="start-error"]')?.getAttribute('role') === 'alert')
    assert.ok(startButton(t) && !startButton(t)!.disabled, 'the button is there to press again')
    assert.ok(!text(t).includes('Question number'), 'and the questions are still not drawn')

    await press(t)
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
    assert.ok(text(t).includes('Question number 4'))
  })

  it('says it plainly when there is no connection at all', async () => {
    const t = await mountPage({ start: async () => { throw new TypeError('Failed to fetch') } })
    await press(t)
    assert.equal(t.k.one('[data-testid="start-error"]')?.textContent, 'The test could not be started. Check your connection and try again.')
  })

  it('prints the one sentence of every dead link when the link ended before Start was pressed', async () => {
    const { CareersError } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')
    const t = await mountPage({ start: async () => { throw new CareersError('This assessment link has expired.', 410, undefined, 'expired') } })

    await press(t)
    assert.ok(text(t).includes('This link cannot be opened'))
    assert.ok(text(t).includes('This assessment link has expired.'))
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
  })

  it('for an untimed test, Start opens the paper with no countdown and no clock', async () => {
    const t = await mountPage({
      data: notStarted({ time_limit_minutes: null }),
      start: async () => ({ started: true, started_at: '2026-12-28T12:00:00Z', deadline_at: null, seconds_remaining: null, server_time: '2026-12-28T12:00:00Z' }),
    })

    await press(t)
    assert.ok(text(t).includes('Question number 4'))
    assert.equal(badge(t), null)
    await t.pass(10 * MINUTE)
    assert.equal(badge(t), null)
    assert.equal(t.calls.shows, 1, 'no clock to ask the server about')
  })
})

// ── the paper comes with Start ────────────────────────────────────────────────────────────────────────────────────────────────

/** A server that keeps the paper back until Start: it says how many questions there are and sends none. */
const held = (extra: Record<string, unknown> = {}) => notStarted({ questions: [], question_count: 4, ...extra })

const PAPER_FAILED = 'The test has started, but the questions could not be loaded. Check your connection and press Start again. The time keeps running.'

describe('the paper comes with Start', () => {
  it('says how many questions there are from the server\'s count, draws none, and asks for the paper only after the server says the clock runs', async () => {
    const gate = new Held<typeof STARTED>()
    const t = await mountPage({ data: held(), laterShows: [running()], start: () => gate.promise })

    assert.equal(t.k.one('[data-testid="start-facts"]')?.textContent?.replace(/\s+/g, ' '), '4 questions · 20 marks in total · open until 30 Dec 2026')
    assert.ok(!text(t).includes('Question number'), 'no question is on the page')
    assert.equal(t.k.all('input[type="radio"], textarea').length, 0)
    assert.equal(t.calls.shows, 1)

    await t.k.click(startButton(t)!)
    await t.settle()
    assert.equal(t.calls.starts, 1)
    assert.equal(t.calls.shows, 1, 'the paper is not asked for before the server says the clock runs')

    await t.k.act(async () => { gate.resolve(STARTED) })
    await t.settle()

    assert.equal(t.calls.shows, 2, 'and it is asked for once, straight after')
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
    assert.ok(text(t).includes('Question number 4') && text(t).includes('Written question 3'), 'the paper is drawn')
    assert.equal(badge(t), '30:00')
    assert.equal(t.k.one('[data-testid="start-error"]'), null)
    const first = t.k.one('input[type="radio"], textarea')
    assert.ok(first && hasFocus(t, first), 'focus is on the first question')
  })

  it('brings back what was saved with the paper: a pick and a written answer are restored and the count of unanswered questions is right', async () => {
    const t = await mountPage({
      data: held(),
      laterShows: [running({ questions: [mcq(4, 'Right'), written(3, 'half a sentence'), mcq(2), mcq(1)] })],
    })

    await press(t)

    const checked = (t.k.all('input[type="radio"]') as HTMLInputElement[]).filter((r) => r.checked).map((r) => r.value)
    assert.deepEqual(checked, ['Right'], 'the pick of question 4 is restored')
    assert.equal((t.k.one('textarea') as HTMLTextAreaElement).value, 'half a sentence')
    assert.ok(text(t).includes('2 question(s) unanswered'))
  })

  it('says so when the paper did not come after Start, keeps the Start screen and the button, and the next press brings it', async () => {
    const t = await mountPage({ data: held(), laterShows: [new Error('offline'), running()] })

    await press(t)
    assert.equal(t.calls.starts, 1)
    assert.equal(t.k.one('[data-testid="start-error"]')?.textContent, PAPER_FAILED)
    assert.equal(t.k.one('[data-testid="start-error"]')?.getAttribute('role'), 'alert')
    assert.ok(t.k.one('[data-testid="start-screen"]'), 'the Start screen stays')
    assert.ok(startButton(t) && !startButton(t)!.disabled, 'the button is there to press again')
    assert.ok(!text(t).includes('Submit assessment'))
    assert.equal(badge(t), null)

    await press(t)
    assert.equal(t.calls.starts, 2, 'Start is pressed again (the server answers the same times)')
    assert.equal(t.calls.shows, 3)
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
    assert.ok(text(t).includes('Question number 4'))
    assert.equal(badge(t), '30:00')
  })

  it('prints the one sentence of every dead link when the link ended between Start and the paper', async () => {
    const { CareersError } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')
    const t = await mountPage({ data: held(), laterShows: [new CareersError('This assessment link has expired.', 410, undefined, 'expired')] })

    await press(t)
    assert.ok(text(t).includes('This link cannot be opened'))
    assert.ok(text(t).includes('This assessment link has expired.'))
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
  })

  it('never draws an empty paper: a server that still sends no question after Start gets the same sentence and keeps the Start screen', async () => {
    const t = await mountPage({ data: held(), laterShows: [running({ questions: [], question_count: 4 })] })

    await press(t)
    assert.equal(t.k.one('[data-testid="start-error"]')?.textContent, PAPER_FAILED)
    assert.ok(t.k.one('[data-testid="start-screen"]'))
    assert.ok(!text(t).includes('Submit assessment'))
  })

  it('asks for nothing more after Start when the paper came with the page (an older server)', async () => {
    const t = await mountPage({ data: notStarted() })

    await press(t)
    assert.equal(t.calls.shows, 1, 'no second call')
    assert.ok(text(t).includes('Question number 4'))
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
  })
})

describe('the two helpers of the paper', () => {
  it('count the questions the server says the paper has, else the ones that came', () => {
    const { questionCountOf } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')

    assert.equal(questionCountOf({ question_count: 4, questions: [] }), 4)
    assert.equal(questionCountOf({ questions: [mcq(1), mcq(2)] as never }), 2, 'an older server sends no count')
    assert.equal(questionCountOf({ question_count: 0, questions: [] }), 0)
  })

  it('say the paper waits for Start only when the server says there are questions and sent none', () => {
    const { paperWaitsForStart } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')

    assert.equal(paperWaitsForStart({ question_count: 4, questions: [] }), true)
    assert.equal(paperWaitsForStart({ question_count: 4, questions: [mcq(1)] as never }), false, 'it came')
    assert.equal(paperWaitsForStart({ questions: [] }), false, 'an older server sends no count: nothing to wait for')
    assert.equal(paperWaitsForStart({ question_count: 0, questions: [] }), false, 'a paper with no question has nothing to ask for')
  })
})

// ── the countdown ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the countdown is the server\'s', () => {
  it('shows the time worked out from the server\'s deadline and the server\'s "now", though this browser\'s clock is five hours wrong', async () => {
    const t = await mountPage({ data: running(), browserNow: T0 + 5 * 3_600_000 })
    assert.equal(badge(t), '30:00')

    await t.pass(MINUTE)
    assert.equal(badge(t), '29:00')
    await t.k.unmount()

    // and one that is five hours behind
    const behind = await mountPage({ data: running(), browserNow: T0 - 5 * 3_600_000 })
    assert.equal(badge(behind), '30:00')
    await behind.pass(MINUTE)
    assert.equal(badge(behind), '29:00')
  })

  it('is right after a jump: ten minutes pass between two looks (a tab that slept) and it shows 20:00, not 29:59', async () => {
    const t = await mountPage({ data: running() })
    assert.equal(badge(t), '30:00')

    await t.k.act(async () => { mock.timers.setTime(T0 + 10 * MINUTE) })
    await t.pass(1000)
    assert.equal(badge(t), '19:59', 'ten minutes and the second that followed')
  })

  it('goes down once a second', async () => {
    const t = await mountPage({ data: running() })
    await t.pass(1000)
    assert.equal(badge(t), '29:59')
    await t.pass(4000)
    assert.equal(badge(t), '29:55')
  })

  it('picks up the time HR gave, when the server is asked again after a few minutes (the answers on the page are not touched)', async () => {
    const t = await mountPage({
      data: running({ questions: [mcq(4), written(3, 'my sentence'), mcq(2), mcq(1)] }),
      laterShows: [running({ deadline_at: '2026-12-28T12:45:00Z', seconds_remaining: 600, server_time: '2026-12-28T12:20:00Z', questions: [mcq(4), written(3, 'something older'), mcq(2), mcq(1)] })],
    })
    assert.equal(t.calls.shows, 1)
    assert.equal(badge(t), '30:00')

    await t.pass(2 * MINUTE + 59_000)
    assert.equal(t.calls.shows, 1, 'not before three minutes')
    assert.equal(badge(t), '27:01')

    await t.pass(1000)
    assert.equal(t.calls.shows, 2, 'the server is asked again after three minutes')
    // the server said it is 12:20 and the deadline is now 12:45: 25 minutes left, whatever this browser thought
    assert.equal(badge(t), '25:00')
    const box = t.k.one('textarea') as HTMLTextAreaElement
    assert.equal(box.value, 'my sentence', 'only the clock was read: what the candidate typed is kept')
  })

  it('asks the server again when the tab is shown again, and keeps the clock it has if the server cannot be reached', async () => {
    const t = await mountPage({ data: running(), laterShows: [new Error('offline')] })

    await t.pass(30_000)
    hidden(t, 'hidden')
    await t.settle()
    hidden(t, 'visible')
    await t.settle()
    assert.equal(t.calls.shows, 2)
    assert.equal(badge(t), '29:30', 'the clock it had stays')
    assert.ok(!text(t).includes('offline'), 'and nothing is said about it')
  })

  it('has no countdown for a test that was already running before the server kept time (a start and no deadline), and none for an older server', async () => {
    const before = await mountPage({ data: running({ deadline_at: null, seconds_remaining: null }) })
    assert.equal(badge(before), null)
    assert.ok(text(before).includes('Question number 4'))
    await before.pass(31 * MINUTE)
    assert.equal(badge(before), null)
    assert.equal(before.calls.submits, 0, 'nothing is ever shut on it')
    await before.k.unmount()

    const old = await mountPage({ data: oldPaper() })
    assert.equal(badge(old), null)
    assert.equal(old.k.one('[data-testid="start-screen"]'), null)
    await old.pass(31 * MINUTE)
    assert.equal(old.calls.submits, 0)
    assert.equal(old.calls.shows, 1, 'an older server is never asked about a clock')
  })
})

// ── the live region ───────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the live region says the three sentences once each', () => {
  it('"5 minutes left", then "1 minute left", then "Time is up. Your answers are being submitted."', async () => {
    const t = await mountPage({ data: running() })
    const region = announcer(t)!
    assert.equal(region.getAttribute('role'), 'status')
    assert.equal(region.getAttribute('aria-live'), 'polite')
    assert.ok(region.className.includes('sr-only'), 'visually hidden')
    assert.equal(region.textContent, '')

    const heard: string[] = []
    const watcher = new t.k.w.MutationObserver(() => {
      const now = region.textContent ?? ''
      if (now && heard[heard.length - 1] !== now) heard.push(now)
    })
    watcher.observe(region, { childList: true, characterData: true, subtree: true })

    await t.pass(25 * MINUTE - 1000)
    assert.equal(region.textContent, '', 'nothing before the line')
    await t.pass(1000)
    assert.equal(region.textContent, '5 minutes left')

    await t.pass(3 * MINUTE)
    assert.equal(region.textContent, '5 minutes left', 'and nothing in between')
    await t.pass(MINUTE)
    assert.equal(region.textContent, '1 minute left')

    await t.pass(59_000)
    assert.equal(region.textContent, '1 minute left')
    await t.pass(1000)
    assert.equal(region.textContent, 'Time is up. Your answers are being submitted.')

    await t.pass(5 * MINUTE)
    watcher.disconnect()
    assert.deepEqual(heard, ['5 minutes left', '1 minute left', 'Time is up. Your answers are being submitted.'], 'each once, in order')
  })

  it('is not drawn for an older server', async () => {
    const t = await mountPage({ data: oldPaper() })
    assert.equal(announcer(t), null)
  })
})

// ── at zero ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('when the time is up', () => {
  it('submits what was saved, ONCE, says so while it works, and then shows the done state', async () => {
    const held = new Held<{ status: number; message: string }>()
    const t = await mountPage({ data: running(), submit: () => held.promise })

    await t.pass(30 * MINUTE - 1000)
    assert.equal(t.calls.submits, 0, 'not before the deadline')
    assert.equal(badge(t), '0:01')

    await t.pass(1000)
    assert.equal(t.calls.submits, 1, 'at zero')
    assert.equal(t.k.one('[data-testid="time-up"]')?.textContent, 'Time is up. Your answers are being submitted.')
    assert.ok(text(t).includes('Question number 4'), 'the paper is still there while it works')

    await t.pass(10_000)
    assert.equal(t.calls.submits, 1, 'and only once')

    await t.k.act(async () => { held.resolve({ status: 1, message: 'Your answers have been submitted. The hiring team will be in touch.' }) })
    await t.settle()
    assert.ok(text(t).includes('Your answers are in'))
    assert.ok(text(t).includes('Your answers have been submitted. The hiring team will be in touch.'))
    assert.equal(t.k.one('[data-testid="time-up"]'), null)
    assert.equal(t.calls.submits, 1)
  })

  it('submits what the candidate typed last: the answer waiting on its debounce is saved first, then the hand-in goes', async () => {
    const t = await mountPage({ data: running() })

    const box = t.k.one('textarea') as HTMLTextAreaElement
    await t.k.act(async () => {
      Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')!.set!.call(box, 'the last thing I wrote')
      box.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
    })
    assert.equal(t.calls.saves.length, 0, 'still waiting on its debounce')

    await t.pass(30 * MINUTE)
    const saved = t.calls.saves.map((args) => args[1])
    assert.ok(saved.includes(3), 'the written answer was saved')
    assert.equal(t.calls.submits, 1)
    assert.ok(t.calls.order.lastIndexOf('save') < t.calls.order.indexOf('submit'), 'before the hand-in')
  })

  it('keeps the paper when the hand-in cannot go, says so plainly, and "Try again" sends it again', async () => {
    let attempt = 0
    const t = await mountPage({
      data: running(),
      submit: async () => {
        attempt += 1
        if (attempt === 1) throw new TypeError('Failed to fetch')
        return { status: 1, message: 'Your answers have been submitted. The hiring team will be in touch.' }
      },
    })

    await t.pass(30 * MINUTE)
    assert.equal(t.calls.submits, 1)
    const failed = t.k.one('[data-testid="time-up-failed"]')!
    assert.equal(failed.getAttribute('role'), 'alert')
    assert.ok((failed.textContent ?? '').includes('Your answers could not be submitted. What you answered before the time ran out is saved. Check your connection, then press Try again.'))
    assert.ok(text(t).includes('Question number 4'), 'the paper is kept')
    assert.equal(t.k.one('[data-testid="time-up"]'), null, 'and it no longer says it is submitting')

    await t.pass(30_000)
    assert.equal(t.calls.submits, 1, 'it does not go on trying by itself')

    await t.k.click(t.k.withText('Try again')!)
    await t.settle()
    assert.equal(t.calls.submits, 2)
    assert.ok(text(t).includes('Your answers are in'))
  })

  it('submits at once for a page opened after the deadline (a reload), and says time is up', async () => {
    const t = await mountPage({ data: running({ deadline_at: '2026-12-28T11:59:00Z', seconds_remaining: 0 }) })

    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers are in'))
    assert.equal(t.k.one('[data-testid="time-announcer"]')?.textContent, 'Time is up. Your answers are being submitted.')
    assert.equal(t.calls.shows, 1, 'the answer it opened with is the server\'s last word: it is not asked again')
  })

  it('does not submit twice when the candidate presses Submit at the very moment the time is up', async () => {
    const held = new Held<{ status: number; message: string }>()
    const t = await mountPage({ data: running({ questions: [mcq(4, 'Right'), written(3), mcq(2), mcq(1)] }), submit: () => held.promise })

    await t.pass(30 * MINUTE - 1000)
    await t.k.click(submitButton(t)!)
    await t.settle()
    assert.equal(t.calls.submits, 1)

    await t.pass(1000)
    assert.equal(t.calls.submits, 1, 'the countdown finds a hand-in already on its way and does not send a second')
  })

  it('does nothing at all at zero for an untimed test or an older server, however long the page stays open', async () => {
    const old = await mountPage({ data: oldPaper() })
    await old.pass(60 * MINUTE)
    assert.equal(old.calls.submits, 0)
    assert.ok(old.k.withText('Submit assessment'))
  })
})

// ── the server has the last word ──────────────────────────────────────────────────────────────────────────────────────────────

describe('the server has the last word at zero', () => {
  /** A deadline 31 minutes after the page opened: the page asks the server every 3 minutes (the last time at 30:00), so zero (31:00) does not fall on one of its looks. */
  const LATE = { deadline_at: '2026-12-28T12:31:00Z', seconds_remaining: 1860 }
  /** HR gives 15 minutes at 30 minutes 30 seconds, after the page's last look: every look from then on finds the later deadline. */
  const EXTENDED = '2026-12-28T12:46:00Z'
  const hrGaveTime = (elapsed: number, honest: Record<string, unknown>) =>
    elapsed >= 30.5 * MINUTE ? { ...honest, deadline_at: EXTENDED, seconds_remaining: Math.round((Date.parse(EXTENDED) - Date.parse(String(honest.server_time))) / 1000) } : undefined
  /**
   * Fake time is moved in two steps, because every timer of one step is told the time at the END of it: first to 30 minutes 10 seconds (the page's look at 30:00 has found nothing new),
   * then to zero (31:00), where the page's own clock says the test is over.
   */
  const beforeZero = async (t: Mounted) => {
    await t.pass(30 * MINUTE + 10_000)
    assert.equal(badge(t), '0:50', 'the page has not heard of any extra time: by its last look it is the last 50 seconds')
  }

  it('asks once more before it says time is up, and goes on when HR gave more time after its last look', async () => {
    const t = await mountPage({ data: running(LATE), answerAt: hrGaveTime })
    await beforeZero(t)
    const looks = t.calls.shows

    await t.pass(50_000)
    assert.equal(t.calls.shows, looks + 1, 'one look more, at zero')
    assert.equal(t.calls.submits, 0, 'nothing is submitted')
    assert.equal(badge(t), '15:00', 'the countdown goes on from the later deadline')
    assert.ok(!(announcer(t)!.textContent ?? '').includes('Time is up'), 'nobody is told time is up')
    assert.equal(t.k.one('[data-testid="time-up"]'), null)

    // and at the new end the server has nothing more to give, so what was saved is submitted, once
    await t.pass(15 * MINUTE)
    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers are in'))
    assert.equal(announcer(t)!.textContent, 'Time is up. Your answers are being submitted.')
  })

  it('says "5 minutes left" again when the countdown comes round to it after the extra time', async () => {
    const t = await mountPage({ data: running(LATE), answerAt: hrGaveTime })
    await beforeZero(t)

    await t.pass(50_000)
    assert.equal(badge(t), '15:00')
    await t.pass(10 * MINUTE)
    assert.equal(badge(t), '5:00')
    assert.equal(announcer(t)!.textContent, '5 minutes left')
  })

  it('does not say "Time is up" and does not submit until the server has answered, and then does both', async () => {
    const held = new Held<Record<string, unknown>>()
    const t = await mountPage({ data: running(LATE), answerAt: (elapsed) => (elapsed >= 31 * MINUTE ? held.promise : undefined) })
    await beforeZero(t)

    await t.pass(50_000)
    assert.equal(badge(t), '0:00')
    assert.equal(t.calls.submits, 0)
    assert.notEqual(announcer(t)!.textContent, 'Time is up. Your answers are being submitted.', 'not said before the server has had its word')
    assert.equal(t.k.one('[data-testid="time-up"]'), null)

    await t.k.act(async () => { held.resolve({ ...running(LATE), server_time: '2026-12-28T12:31:00Z', seconds_remaining: 0 }) })
    await t.settle()
    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers are in'))
    assert.equal(announcer(t)!.textContent, 'Time is up. Your answers are being submitted.')
  })

  it('submits at once when the server cannot be asked, and does not wait for ever when it does not answer', async () => {
    const down = await mountPage({ data: running(LATE), answerAt: (elapsed) => (elapsed >= 31 * MINUTE ? new Error('offline') : undefined) })
    await beforeZero(down)
    await down.pass(50_000)
    assert.equal(down.calls.submits, 1, 'the clock the page has says it is over')
    assert.ok(text(down).includes('Your answers are in'))
    await down.k.unmount()

    const silent = await mountPage({ data: running(LATE), answerAt: (elapsed) => (elapsed >= 31 * MINUTE ? new Promise<Record<string, unknown>>(() => undefined) : undefined) })
    await beforeZero(silent)
    await silent.pass(50_000)
    assert.equal(silent.calls.submits, 0, 'it waits a few seconds for the server')
    await silent.pass(3900)
    assert.equal(silent.calls.submits, 0)
    await silent.pass(200)
    assert.equal(silent.calls.submits, 1, 'and then goes without it')
  })

  it('does not take an answer that repeats the old deadline for more time (the same deadline is not an extension)', async () => {
    // a server whose answer at zero says the old deadline again, with a time of day that makes it look as if there were time left
    const t = await mountPage({ data: running(LATE), answerAt: (elapsed, honest) => (elapsed >= 31 * MINUTE ? { ...honest, server_time: '2026-12-28T12:00:00Z', seconds_remaining: 1860 } : undefined) })
    await beforeZero(t)
    await t.pass(50_000)
    assert.equal(t.calls.submits, 1)
  })
})

// ── time_over ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('when the server says the time for this test is over', () => {
  it('stops autosaving, says so, and keeps Submit, which sends the hand-in and no answers', async () => {
    const { CareersError } = require('../../lib/careers-api') as typeof import('../../lib/careers-api')
    const t = await mountPage({
      data: running(),
      save: async () => { throw new CareersError('The time for this test is over. Press Submit to finish.', 409, undefined, 'time_over') },
    })

    const right = (t.k.all('input[type="radio"]') as HTMLInputElement[]).find((r) => r.value === 'Right')!
    await t.k.click(right)
    await t.pass(1000)
    assert.equal(t.calls.saves.length, 1, 'the one answer that was refused')

    const note = t.k.one('[data-testid="time-over"]')!
    assert.equal(note.textContent, 'The time for this test is over. Press Submit to finish.')
    assert.equal(note.getAttribute('role'), 'alert')
    assert.ok(!text(t).includes('Not saved yet'), 'and it is not reported as a failed save')

    // the paper no longer takes answers, and nothing more is sent
    assert.ok((t.k.all('input[type="radio"]') as HTMLInputElement[]).every((r) => r.disabled))
    assert.ok((t.k.one('textarea') as HTMLTextAreaElement).disabled)
    await t.pass(5000)
    assert.equal(t.calls.saves.length, 1)

    // Submit is still there, and sends the hand-in alone
    assert.ok(submitButton(t) && !submitButton(t)!.disabled)
    await t.k.click(submitButton(t)!)
    await t.settle()
    assert.equal(t.calls.saves.length, 1, 'no answers are sent with it')
    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers are in'))
  })
})

// ── the integrity hints ───────────────────────────────────────────────────────────────────────────────────────────────────────

const typeInto = async (t: Mounted, box: HTMLTextAreaElement, value: string) => {
  await t.k.act(async () => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(box), 'value')!.set!.call(box, value)
    box.dispatchEvent(new t.k.w.Event('input', { bubbles: true }))
  })
}
const pasteInto = async (t: Mounted, box: Element) => {
  await t.k.act(async () => { box.dispatchEvent(new t.k.w.Event('paste', { bubbles: true, cancelable: true })) })
}
const blur = async (t: Mounted) => {
  await t.k.act(async () => { t.k.w.dispatchEvent(new t.k.w.Event('blur')) })
}
/** What each hint request was told: kind, count, keepalive. */
const sent = (t: Mounted) => t.calls.signals.map((args) => [args[1], args[2], (args[3] as { keepalive?: boolean } | undefined)?.keepalive === true])

describe('the integrity hints', () => {
  it('counts leaving the page ONCE when the tab is hidden and the window loses focus together, and sends it with keepalive', async () => {
    const t = await mountPage({ data: running() })

    hidden(t, 'hidden')
    await blur(t)
    await t.settle()
    assert.deepEqual(sent(t), [['left_page', 1, true]], 'one departure, one request, marked keepalive (the page may be going away)')
    assert.equal(t.calls.signals[0][0], TOKEN)

    hidden(t, 'visible')
    await t.pass(1000)
    await blur(t)
    assert.equal(t.calls.signals.length, 1, 'still the same departure inside 3 seconds')
  })

  it('counts a second departure later, and sends it no sooner than 10 seconds after the first', async () => {
    const t = await mountPage({ data: running() })

    await blur(t)
    assert.deepEqual(sent(t), [['left_page', 1, false]], 'the first goes at once')

    await t.pass(4000)
    await blur(t)
    await t.settle()
    assert.equal(t.calls.signals.length, 1, 'the second is held: the first went 4 seconds ago')

    await t.pass(5900)
    assert.equal(t.calls.signals.length, 1)
    await t.pass(200)
    assert.deepEqual(sent(t), [['left_page', 1, false], ['left_page', 1, false]], 'and goes when the 10 seconds are up')
  })

  it('counts a paste without ever reading it, and never sends a word of the answer', async () => {
    const t = await mountPage({ data: running() })
    const box = t.k.one('textarea') as HTMLTextAreaElement
    await typeInto(t, box, 'My private sentence about double-entry bookkeeping')

    await pasteInto(t, box)
    await t.settle()

    assert.deepEqual(sent(t), [['pasted', 1, false]])
    assert.ok(!JSON.stringify(t.calls.signals).includes('bookkeeping'), 'nothing of the answer is in a hint')
    assert.deepEqual(Object.keys(t.calls.signals[0]).length, 4, 'a token, a kind, a count and the options: nothing else')
  })

  it('batches pastes: the first goes at once and the rest go together, with their count, when the 10 seconds are up', async () => {
    const t = await mountPage({ data: running() })
    const box = t.k.one('textarea') as HTMLTextAreaElement

    await pasteInto(t, box)
    await t.pass(2000)
    await pasteInto(t, box)
    await t.pass(2000)
    await pasteInto(t, box)
    await t.pass(2000)
    await pasteInto(t, box)
    assert.deepEqual(sent(t), [['pasted', 1, false]])

    await t.pass(4100)
    assert.deepEqual(sent(t), [['pasted', 1, false], ['pasted', 3, false]])
  })

  it('never puts more than 20 in a request', async () => {
    const t = await mountPage({ data: running() })
    const box = t.k.one('textarea') as HTMLTextAreaElement

    await pasteInto(t, box)
    await t.pass(1000)
    for (let i = 0; i < 30; i += 1) await pasteInto(t, box)
    await t.pass(10_000)
    await t.pass(10_000)

    for (const [, count] of sent(t)) assert.ok(Number(count) >= 1 && Number(count) <= 20)
    assert.equal(sent(t).reduce((all, [, count]) => all + Number(count), 0), 31, 'and every one was counted')
  })

  it('sends what is waiting BEFORE the hand-in when Submit is pressed, and when the page is hidden', async () => {
    const t = await mountPage({ data: running({ questions: [mcq(4, 'Right'), written(3), mcq(2), mcq(1)] }) })
    const box = t.k.one('textarea') as HTMLTextAreaElement

    await pasteInto(t, box)
    await t.pass(1000)
    await pasteInto(t, box)
    await t.pass(1000)
    assert.equal(t.calls.signals.length, 1, 'the second paste is held')

    await t.k.click(submitButton(t)!)
    await t.settle()

    assert.deepEqual(sent(t), [['pasted', 1, false], ['pasted', 1, true]], 'the held one went with keepalive')
    assert.ok(t.calls.order.indexOf('signal', 1) < t.calls.order.indexOf('submit'), 'before the hand-in, which is what the server needs: it stops counting once the test is handed in')
    assert.equal(t.calls.submits, 1)
    await t.k.unmount()

    // a page that is going away sends what it holds
    const away = await mountPage({ data: running() })
    const field = away.k.one('textarea') as HTMLTextAreaElement
    await pasteInto(away, field)
    await away.pass(1000)
    await pasteInto(away, field)
    await away.k.act(async () => { away.k.w.dispatchEvent(new away.k.w.Event('pagehide')) })
    await away.settle()
    assert.deepEqual(sent(away), [['pasted', 1, false], ['pasted', 1, true]])
  })

  it('never blocks the hand-in: a hint that fails, or never answers, costs the candidate nothing', async () => {
    const failing = await mountPage({ data: running({ questions: [mcq(4, 'Right'), written(3), mcq(2), mcq(1)] }), signal: async () => { throw new Error('offline') } })
    const box = failing.k.one('textarea') as HTMLTextAreaElement
    await pasteInto(failing, box)
    await failing.pass(1000)
    await pasteInto(failing, box)
    await failing.k.click(submitButton(failing)!)
    await failing.settle()
    assert.equal(failing.calls.submits, 1)
    assert.ok(text(failing).includes('Your answers are in'))
    await failing.k.unmount()

    const hanging = await mountPage({ data: running({ questions: [mcq(4, 'Right'), written(3), mcq(2), mcq(1)] }), signal: () => new Promise(() => undefined) })
    const field = hanging.k.one('textarea') as HTMLTextAreaElement
    await pasteInto(hanging, field)
    await hanging.pass(1000)
    await pasteInto(hanging, field)
    await hanging.k.click(submitButton(hanging)!)
    await hanging.settle()
    assert.equal(hanging.calls.submits, 0, 'it waits a moment for the hint')
    await hanging.pass(1600)
    assert.equal(hanging.calls.submits, 1, 'and then goes without it')
  })

  it('shows nothing because of a hint: the page reads the same after a departure and a paste', async () => {
    const t = await mountPage({ data: running() })
    const before = text(t)

    await blur(t)
    await pasteInto(t, t.k.one('textarea')!)
    await t.settle()

    assert.equal(text(t), before)
    assert.equal(t.k.all('[role="alert"]').length, 0)
  })

  it('starts collecting when the paper is drawn after Start, and not before', async () => {
    const t = await mountPage()

    await blur(t)
    await t.pass(5000)
    assert.equal(t.calls.signals.length, 0, 'on the Start screen')

    await press(t)
    assert.ok(text(t).includes('Question number 4'))
    await blur(t)
    await t.settle()
    assert.deepEqual(sent(t), [['left_page', 1, false]], 'once the paper is drawn, a departure is counted')
  })

  it('collects nothing on the Start screen, nothing after the hand-in, and nothing for an older server', async () => {
    const start = await mountPage()
    hidden(start, 'hidden')
    await blur(start)
    await start.settle()
    assert.equal(start.calls.signals.length, 0, 'the Start screen: nothing is recorded before Start')
    await start.k.unmount()

    const old = await mountPage({ data: oldPaper() })
    hidden(old, 'hidden')
    await blur(old)
    await pasteInto(old, old.k.one('textarea')!)
    await old.settle()
    assert.equal(old.calls.signals.length, 0, 'an older server has no hint route and is never sent one')
    await old.k.unmount()

    const handedIn = await mountPage({ data: running({ questions: [mcq(4, 'Right'), written(3), mcq(2), mcq(1)] }) })
    await handedIn.k.click(submitButton(handedIn)!)
    await handedIn.settle()
    const before = handedIn.calls.signals.length
    await blur(handedIn)
    hidden(handedIn, 'hidden')
    await handedIn.settle()
    assert.equal(handedIn.calls.signals.length, before, 'after the hand-in nothing more is sent')
  })
})

// ── an older server ───────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('an older server (none of the new keys): the page is what it was', () => {
  it('has no Start screen, no countdown, no live region, no hint and no clock call, and saves and submits exactly as before', async () => {
    const t = await mountPage({ data: oldPaper() })

    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
    assert.ok(text(t).includes('20 marks in total · about 30 minutes · open until 30 Dec 2026'))
    assert.equal(badge(t), null)
    assert.equal(announcer(t), null)

    const right = (t.k.all('input[type="radio"]') as HTMLInputElement[]).find((r) => r.value === 'Right' && !r.checked)!
    await t.k.click(right)
    await t.pass(1000)
    assert.deepEqual(t.calls.saves[0].slice(1, 3), [4, { answer: undefined, selected_option: 'Right' }])

    await t.pass(60 * MINUTE)
    assert.equal(t.calls.submits, 0, 'nothing is submitted by the clock')
    assert.equal(badge(t), null)

    await t.k.click(submitButton(t)!)
    await t.settle()
    assert.equal(t.calls.submits, 1)
    assert.ok(text(t).includes('Your answers have been submitted. The hiring team will be in touch.'))
    assert.deepEqual(t.calls.order.filter((step) => step !== 'save'), ['submit'], 'the only calls: the saves and the hand-in. No start, no hint.')
    assert.equal(t.calls.shows, 1)
  })

  it('keeps today\'s words for a failed hand-in', async () => {
    const t = await mountPage({ data: oldPaper({ questions: [mcq(4, 'Right'), mcq(2), mcq(1)] }), submit: async () => { throw new TypeError('Failed to fetch') } })
    await t.k.click(submitButton(t)!)
    await t.settle()
    assert.ok(text(t).includes('Your answers could not be submitted. Please try again.'))
    assert.equal(t.k.one('[data-testid="time-up-failed"]'), null)
  })

  it('prints the server\'s own sentence for a link that cannot be opened', async () => {
    const t = await mountPage({ refuse: 'This assessment link has already been used.' })
    assert.ok(text(t).includes('This link cannot be opened'))
    assert.ok(text(t).includes('This assessment link has already been used.'))
    assert.equal(t.k.one('[data-testid="start-screen"]'), null)
  })
})
