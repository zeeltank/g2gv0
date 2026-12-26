import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * HR'S "REMIND" NEXT TO A PERSON WHO OWES A SCORECARD (Talent interviewer programme, wave 3, 26 Dec 2026, slice S6). The REAL component, service and API client; only `fetch` is a stand-in,
 * answering in the shapes of hp_erp's InterviewReminderController.
 *
 * EXPECTED, written before the assertions:
 *   shown       only for a person whose state is `pending`, on an interview that was not cancelled; for anybody else nothing is drawn at all
 *   the call    POST /interview-schedules/{interview}/participants/{person}/remind, with nothing in the body: no name, no address
 *   one at once the button is disabled while its request is on the way, and a second press sends nothing
 *   the words   "Reminder sent." / "A reminder was sent less than 6 hours ago." / "E-mail is off for this organisation, so the reminder was not sent. Copy the details instead." / the
 *               server's own sentence for a person who owes nothing / one plain sentence with no connection or when the answer cannot be read; never an exclamation mark
 *   announced   the sentence is in a `status` region, as text
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface Options {
  respond?: (call: Call) => unknown | Promise<unknown>
  feedbackState?: string | null
  interviewStatus?: string | null
}

async function open(opts: Options = {}) {
  const screen = await myTalentScreen({
    role: 'hr_manager',
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      return ok({ sent: true, reason: null, code: 'sent', channel: 'app' }, 'Reminder sent.')
    },
  })
  active = screen
  const { InterviewRemindButton } = await import('../../components/domain/talent/interviews/interview-remind-button')
  const props = { interviewId: 71, participantId: 5, name: 'Meera Shah', feedbackState: opts.feedbackState === undefined ? 'pending' : opts.feedbackState, interviewStatus: opts.interviewStatus ?? 'Scheduled' }
  await screen.mount(screen.k.h(InterviewRemindButton, props as never), 60, 'hr_manager')
  return screen
}

const button = (screen: Screen) => screen.k.all('button').find((node) => node.getAttribute('aria-label') === 'Remind Meera Shah')
const said = (screen: Screen) => textOf(screen.k.one('[role="status"]') as Element)
const asked = (screen: Screen) => screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

describe('the Remind action', () => {
  it('is drawn for a person who owes a scorecard, named for them, and for nobody else', async () => {
    const screen = await open()
    assert.ok(button(screen), 'a pending person has the button')
    assert.equal(textOf(button(screen) as Element), 'Remind')
    await screen.k.unmount()
    await disposeAll()
    active?.restore()

    for (const state of ['submitted', 'did_not_attend', 'waived', 'removed', 'unknown', null]) {
      const other = await open({ feedbackState: state })
      assert.equal(button(other), undefined, `nothing for ${String(state)}`)
      assert.equal(other.k.all('button').length, 0)
      assert.equal(other.k.all('[role="status"]').length, 0, 'nothing is drawn at all')
      other.restore()
      await disposeAll()
    }
  })

  it('is not drawn for an interview that was cancelled', async () => {
    const screen = await open({ interviewStatus: 'Cancelled' })

    assert.equal(button(screen), undefined)
    assert.equal(screen.k.all('button').length, 0)
  })

  it('asks the server to remind that one person, sends nothing but the numbers in the address, and says "Reminder sent."', async () => {
    const screen = await open()

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.deepEqual(asked(screen), ['POST /interview-schedules/71/participants/5/remind'])
    assert.deepEqual(screen.calls[0].body, {}, 'no name, no address, nothing typed')
    assert.equal(said(screen), 'Reminder sent.')
    assert.equal((button(screen) as HTMLButtonElement).disabled, false, 'ready for the next person, and for this one later')
    assert.equal(textOf(button(screen) as Element), 'Remind')
  })

  it('is disabled while its request is on the way and a second press sends nothing', async () => {
    let release: () => void = () => undefined
    const gate = new Promise<void>((resolve) => { release = resolve })
    const screen = await open({ respond: async () => { await gate; return ok({ sent: true, reason: null, code: 'sent', channel: 'app' }, 'Reminder sent.') } })

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(10)
    assert.equal((button(screen) as HTMLButtonElement).disabled, true)
    assert.equal(textOf(button(screen) as Element), 'Sending')
    await screen.k.click(button(screen) as Element)
    await screen.k.click(button(screen) as Element)
    assert.equal(screen.calls.length, 1, 'one request, however often it is pressed')

    release()
    await screen.k.tick(40)
    assert.equal(said(screen), 'Reminder sent.')
    assert.equal(screen.calls.length, 1)
  })

  it('says a reminder was sent less than six hours ago, in the server\'s own words', async () => {
    const screen = await open({ respond: () => failure(429, 'A reminder was sent less than 6 hours ago.') })

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.equal(said(screen), 'A reminder was sent less than 6 hours ago.')
  })

  it('says the e-mail is off and to copy the details instead, and does not call that a failure or a success', async () => {
    const sentence = 'E-mail is off for this organisation, so the reminder was not sent. Copy the details instead.'
    const screen = await open({ respond: () => ok({ sent: false, reason: sentence, code: 'mail_off', channel: 'email' }, sentence) })

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.equal(said(screen), sentence)
    assert.doesNotMatch(said(screen), /Reminder sent/)
  })

  it('says the e-mail is off even when the server leaves its sentence out', async () => {
    const screen = await open({ respond: () => ({ status: true, data: { sent: false, code: 'mail_off', channel: 'email' } }) })

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.equal(said(screen), 'E-mail is off for this organisation, so the reminder was not sent. Copy the details instead.')
  })

  it('says why a person owes nothing, why the interview was not found, and what a refused session is', async () => {
    const cases: Array<[unknown, RegExp]> = [
      [failure(422, 'This person has already submitted a scorecard.'), /^This person has already submitted a scorecard\.$/],
      [failure(404, 'Interview not found.'), /^Interview not found\.$/],
      [failure(403, 'You do not have permission to perform this action.'), /^You do not have permission to perform this action\.$/],
      [failure(503, 'The reminder could not be sent. Try again in a few minutes.'), /^The reminder could not be sent\. Try again in a few minutes\.$/],
      [failure(401, 'Token expired'), /^Your session has ended\. Sign in again to continue\.$/],
    ]

    for (const [answer, expected] of cases) {
      const screen = await open({ respond: () => answer })
      await screen.k.click(button(screen) as Element)
      await screen.k.tick(40)
      assert.match(said(screen), expected)
      assert.doesNotMatch(said(screen), /!/)
      screen.restore()
      await disposeAll()
    }
  })

  it('says one plain sentence when there is no connection, and can be pressed again afterwards', async () => {
    const screen = await open()
    const working = globalThis.fetch
    // a real network failure: fetch itself rejects with a TypeError, as a browser does when nothing answers
    globalThis.fetch = (async () => { throw new TypeError('Failed to fetch') }) as typeof fetch

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)
    assert.equal(said(screen), 'The server could not be reached. Check your connection and try again.')
    assert.doesNotMatch(said(screen), /TypeError|Failed to fetch|stack|undefined/)
    assert.equal((button(screen) as HTMLButtonElement).disabled, false)

    globalThis.fetch = working
    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)
    assert.equal(said(screen), 'Reminder sent.')
  })

  it('reads an answer that is not what was promised without breaking', async () => {
    const screen = await open({ respond: () => 'not an object at all' })

    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.equal(said(screen), 'The reminder could not be sent. Try again in a few minutes.')
  })

  it('draws no exclamation mark anywhere and keeps the sentence in text, in a status region', async () => {
    const screen = await open()
    await screen.k.click(button(screen) as Element)
    await screen.k.tick(40)

    assert.doesNotMatch(screen.k.bodyText(), /!/)
    assert.equal(screen.k.all('[role="status"]').length, 1)
  })
})
