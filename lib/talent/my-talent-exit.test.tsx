import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { EXIT_CANCELLED, EXIT_INITIATED, EXIT_UNDER_WAY, failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * "My exit", the Offboarding screen as an employee sees it. The REAL screen, hooks, service and API client, the product's own date picker, selector and confirm
 * dialog; only `fetch` is a stand-in, answering in the shapes of the contract.
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>
type Case = Record<string, unknown> | null

let active: Screen | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.restore()
  active = null
  await disposeAll()
})

function hold() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => { release = resolve })
  releases.push(release)
  return { promise, release }
}

async function open(opts: { exit?: Case; respond?: (call: Call) => unknown | Promise<unknown> } = {}) {
  const state: { exit: Case } = { exit: opts.exit === undefined ? null : opts.exit }
  const screen = await myTalentScreen({
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      if (call.method === 'GET' && call.path.endsWith('/me/talent/exit')) return ok(state.exit)
      if (call.method === 'POST' && call.path.endsWith('/me/talent/exit/resign')) {
        const body = call.body as { last_working_day: string; exit_reason: string }
        state.exit = { ...EXIT_INITIATED, last_working_day: body.last_working_day, exit_reason: body.exit_reason }
        return ok(state.exit, 'Resignation submitted.')
      }
      if (call.method === 'POST' && call.path.endsWith('/me/talent/exit/withdraw')) {
        state.exit = { ...(state.exit as object), status: 'cancelled', can_withdraw: false }
        return ok(state.exit, 'Resignation withdrawn.')
      }
      return undefined
    },
  })
  active = screen
  const { MyExit } = await import('../../components/domain/talent/offboarding/my-exit')
  await screen.mount(screen.k.h(MyExit, null))
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const button = (screen: Screen, label: string) => screen.k.all('button').find((candidate) => textOf(candidate) === label)
const dialog = (screen: Screen) => screen.k.one('[role="alertdialog"]')
const posts = (screen: Screen, suffix: string) => screen.to(suffix, 'POST')

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
/** "2026-12-31" as a person reads it: "31 Dec 2026". */
const readable = (isoDay: string) => { const [year, month, day] = isoDay.split('-').map(Number); return `${day} ${MONTHS[month - 1]} ${year}` }
const iso = (date: Date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`
/** The last day of this month: never in the past. */
const lastOfMonth = () => { const now = new Date(); return iso(new Date(now.getFullYear(), now.getMonth() + 1, 0)) }
/** The first of this month: in the past on every day but the 1st. */
const firstOfMonth = () => { const now = new Date(); return iso(new Date(now.getFullYear(), now.getMonth(), 1)) }

async function pickDay(screen: Screen, isoDay: string) {
  const { k } = screen
  const trigger = button(screen, 'Choose a date')
  assert.ok(trigger, 'the date box is drawn, empty')
  await k.click(trigger)
  await k.tick(60)
  const cell = k.all('td[data-day]').find((candidate) => candidate.getAttribute('data-day') === isoDay && !candidate.hasAttribute('data-outside'))
  const day = cell?.querySelector('button') as HTMLElement | null
  assert.ok(day, `${isoDay} is offered in the calendar`)
  await k.click(day)
  await k.tick(60)
}

async function pickReason(screen: Screen, label: string) {
  const { k } = screen
  const trigger = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Reason for leaving')
  assert.ok(trigger, 'the reason selector is drawn')
  await k.click(trigger)
  await k.tick(20)
  const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === label)
  assert.ok(option, `"${label}" is offered`)
  await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
  await k.tick(220) // the closed list stays in the page for 150 ms (its exit animation)
}

async function fillAndReview(screen: Screen, day = lastOfMonth(), reason = 'Relocation', note = 'Moving to Pune.') {
  await pickDay(screen, day)
  await pickReason(screen, reason)
  if (note) {
    const box = screen.k.one('textarea') as HTMLTextAreaElement | null
    assert.ok(box, 'the note box is drawn')
    await typeInto(screen.k, box, note)
  }
  await screen.k.click(button(screen, 'Review and submit')!)
  await screen.k.tick(60)
}

describe('with no exit case: the resignation form', () => {
  it('draws labelled fields, the product\'s date picker and a list of reasons - and sends nothing yet', async () => {
    const screen = await open()
    const page = text(screen)

    assert.match(page, /My exit/)
    assert.match(page, /Resigning here records it with HR\. You can withdraw it from this page until HR starts the exit process\./)
    assert.equal(screen.k.one('input[type="date"]'), null, 'never a native date input')
    assert.ok(button(screen, 'Choose a date'), 'the product date picker')
    assert.ok(button(screen, 'Review and submit'))
    assert.deepEqual(screen.mine(), ['GET /me/talent/exit'])

    // every control has a visible label that points at a real element (the selector's trigger also carries the same words as its accessible name)
    const labels = screen.k.all('label')
    assert.deepEqual(labels.map((label) => textOf(label)), ['Last working day', 'Reason for leaving', 'Anything you want HR to know (optional)'])
    for (const label of labels) assert.ok(screen.k.one(`[id="${(label as HTMLLabelElement).htmlFor}"]`), `"${textOf(label)}" points at an element that exists`)
    assert.ok(screen.k.all('button[role="combobox"]').some((candidate) => candidate.getAttribute('aria-label') === 'Reason for leaving'))
  })

  it('offers the HR center\'s reasons, and not the one that is HR\'s to record', async () => {
    const screen = await open()
    const trigger = screen.k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Reason for leaving')!
    await screen.k.click(trigger)
    await screen.k.tick(20)
    assert.deepEqual(
      screen.k.all('[role="option"]').map((option) => textOf(option)),
      ['Better Opportunity', 'Career Change', 'Personal Reasons', 'Relocation', 'Health Issues'],
    )
  })

  it('says what is missing in words, beside the fields, and sends and confirms nothing', async () => {
    const screen = await open()
    await screen.k.click(button(screen, 'Review and submit')!)
    await screen.k.tick(40)

    const page = text(screen)
    assert.match(page, /Choose your last working day\./)
    assert.match(page, /Choose a reason for leaving\./)
    assert.equal(dialog(screen), null, 'no confirm step for a form that is not ready')
    assert.deepEqual(screen.mine(), ['GET /me/talent/exit'], 'nothing was sent')
  })

  it('refuses a last working day in the past, with the reason', { skip: new Date().getDate() === 1 ? 'the 1st of the month is today, not the past' : false }, async () => {
    const screen = await open()
    await pickDay(screen, firstOfMonth())
    await pickReason(screen, 'Relocation')
    await screen.k.click(button(screen, 'Review and submit')!)
    await screen.k.tick(40)

    assert.match(text(screen), /Your last working day must be today or later\./)
    assert.equal(dialog(screen), null)
    assert.equal(posts(screen, '/exit/resign').length, 0)
  })

  it('asks first, in words that name the day, the reason and the way back - and only then sends the exact body', async () => {
    const screen = await open()
    await fillAndReview(screen)

    const asking = dialog(screen)
    assert.ok(asking, 'a confirm dialog opens')
    const words = textOf(asking)
    assert.match(words, /Submit your resignation\?/)
    assert.ok(words.includes(`Your last working day will be ${readable(lastOfMonth())} `), `the confirm names the chosen day: ${words}`)
    assert.match(words, /the reason will be recorded as Relocation/)
    assert.match(words, /HR will see your resignation in their exit list straight away/)
    assert.match(words, /You can withdraw it from this page until HR starts the exit process/)
    assert.equal(posts(screen, '/exit/resign').length, 0, 'nothing is sent until it is confirmed')

    // Cancel sends nothing and closes it
    await screen.k.click(button(screen, 'Cancel')!)
    await screen.k.tick(40)
    assert.equal(dialog(screen), null)
    assert.equal(posts(screen, '/exit/resign').length, 0)

    // and confirming sends exactly what the contract lists
    await screen.k.click(button(screen, 'Review and submit')!)
    await screen.k.tick(40)
    await screen.k.click(button(screen, 'Submit resignation')!)
    await screen.k.tick(100)

    const sent = posts(screen, '/exit/resign')
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, { last_working_day: lastOfMonth(), exit_reason: 'Relocation', notes: 'Moving to Pune.' })
    assert.equal(sent[0].search, '', 'the request names no person')

    // the screen now shows the case it created, and says so
    const page = text(screen)
    assert.match(page, /Your resignation has been submitted\./)
    assert.match(page, /Submitted\. HR has your resignation and will confirm the next steps\./)
    assert.ok(button(screen, 'Withdraw my resignation'), 'and it can still be withdrawn')
    assert.equal(button(screen, 'Review and submit'), undefined, 'the form is gone')
    assert.equal(dialog(screen), null)
  })

  it('leaves the note out of the request when none was written', async () => {
    const screen = await open()
    await fillAndReview(screen, lastOfMonth(), 'Career Change', '')
    await screen.k.click(button(screen, 'Submit resignation')!)
    await screen.k.tick(100)

    assert.deepEqual(posts(screen, '/exit/resign')[0].body, { last_working_day: lastOfMonth(), exit_reason: 'Career Change' })
  })

  it('sends one request however many times Submit is pressed', async () => {
    const gate = hold()
    const screen = await open({ respond: async (call) => { if (call.method === 'POST') await gate.promise; return undefined } })
    await fillAndReview(screen)

    const submit = button(screen, 'Submit resignation')!
    await screen.k.click(submit)
    await screen.k.tick(20)
    const again = button(screen, 'Working…')
    assert.ok(again, 'the button says it is working')
    assert.equal(again.hasAttribute('disabled'), true)
    await screen.k.click(again)
    assert.equal(posts(screen, '/exit/resign').length, 1)

    gate.release()
    await screen.k.tick(100)
    assert.equal(posts(screen, '/exit/resign').length, 1)
  })

  it('shows the server\'s reason above the form when it refuses, and keeps what was typed', async () => {
    const screen = await open({ respond: (call) => (call.method === 'POST' ? failure(422, 'You already have an exit in progress.') : undefined) })
    await fillAndReview(screen)
    await screen.k.click(button(screen, 'Submit resignation')!)
    await screen.k.tick(100)

    const alert = screen.k.all('[role="alert"]').find((candidate) => textOf(candidate).includes('You already have an exit in progress.'))
    assert.ok(alert, 'the refusal is announced in words')
    assert.equal(dialog(screen), null, 'the dialog is closed so the message can be read')
    assert.ok(button(screen, 'Review and submit'), 'still the form')
    assert.match(textOf(screen.k.all('button[role="combobox"]')[0]), /Relocation/, 'the reason is still chosen')
    assert.equal((screen.k.one('textarea') as HTMLTextAreaElement).value, 'Moving to Pune.', 'and the note is still written')
  })

  it('puts a server complaint about one field beside that field', async () => {
    const screen = await open({
      respond: (call) => (call.method === 'POST' ? failure(422, 'The given data was invalid.', { last_working_day: ['The last working day must be a date after today.'] }) : undefined),
    })
    await fillAndReview(screen)
    await screen.k.click(button(screen, 'Submit resignation')!)
    await screen.k.tick(100)

    const field = screen.k.all('p[role="alert"]').find((candidate) => textOf(candidate).includes('after today'))
    assert.ok(field, 'the field\'s own sentence is shown')
    assert.doesNotMatch(text(screen), /The given data was invalid/)
  })
})

describe('with an exit case', () => {
  it('shows where it stands, the dates, the reason, and that the exit interview is not done', async () => {
    const screen = await open({ exit: EXIT_INITIATED })
    const page = text(screen)

    assert.match(page, /Submitted\. HR has your resignation and will confirm the next steps\./)
    assert.match(page, /Last working day 31 Jan 2027/)
    assert.match(page, /Notice given on 21 Dec 2026/)
    assert.match(page, /Reason Relocation/)
    assert.match(page, /Type Resignation/)
    assert.match(page, /Exit interview Not done yet/)
    assert.match(page, /No clearance steps are listed for you yet\./)
    assert.equal(button(screen, 'Review and submit'), undefined, 'no form while a case exists')
    assert.ok(!/(^|\D)9001(\D|$)/.test(page), 'the case id is never printed')
  })

  it('withdraws only after asking, naming what will happen', async () => {
    const screen = await open({ exit: EXIT_INITIATED })
    await screen.k.click(button(screen, 'Withdraw my resignation')!)
    await screen.k.tick(40)

    const asking = dialog(screen)
    assert.ok(asking, 'a confirm dialog opens')
    assert.match(textOf(asking), /Withdraw your resignation\?/)
    assert.match(textOf(asking), /Your resignation will be cancelled and you will stay in your job\./)
    assert.match(textOf(asking), /If you change your mind again, you can submit a new resignation\./)
    // The cold review of 23 Dec 2026: HR's own lists leave a withdrawn case out, so the screen must not promise that HR keeps it "in their history".
    assert.doesNotMatch(textOf(asking), /HR keeps the record|in their history/)
    assert.equal(posts(screen, '/exit/withdraw').length, 0, 'nothing is sent until it is confirmed')

    await screen.k.click(button(screen, 'Cancel')!)
    await screen.k.tick(40)
    assert.equal(posts(screen, '/exit/withdraw').length, 0)

    await screen.k.click(button(screen, 'Withdraw my resignation')!)
    await screen.k.tick(40)
    await screen.k.click(button(screen, 'Withdraw resignation')!)
    await screen.k.tick(100)

    const sent = posts(screen, '/exit/withdraw')
    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].body, {})
    assert.equal(sent[0].search, '')
    const page = text(screen)
    assert.match(page, /Your resignation has been withdrawn\./)
    assert.match(page, /Cancelled\. This exit was cancelled\. Your employment continues\./)
    assert.equal(button(screen, 'Withdraw my resignation'), undefined, 'nothing left to withdraw')
    assert.ok(button(screen, 'Submit a new resignation'), 'and a new one can be made')
  })

  it('offers no Withdraw once the exit is under way, and shows the clearances in words', async () => {
    const screen = await open({ exit: EXIT_UNDER_WAY })
    const page = text(screen)

    assert.match(page, /Clearance\. Each department confirms that you have handed back what you hold\./)
    assert.match(page, /IT\s*Waiting/)
    assert.match(page, /Finance\s*Cleared/)
    assert.equal(button(screen, 'Withdraw my resignation'), undefined, 'the server said it cannot be withdrawn')
    assert.match(page, /The exit process has started, so only HR can change this now\./)
  })

  it('shows what the server says when a withdrawal is refused, and reads the case again', async () => {
    const screen = await open({ exit: EXIT_INITIATED, respond: (call) => (call.method === 'POST' ? failure(422, 'HR has already started your exit, so it can no longer be withdrawn here.') : undefined) })
    await screen.k.click(button(screen, 'Withdraw my resignation')!)
    await screen.k.tick(40)
    await screen.k.click(button(screen, 'Withdraw resignation')!)
    await screen.k.tick(100)

    assert.ok(screen.k.all('[role="alert"]').some((candidate) => textOf(candidate).includes('can no longer be withdrawn here')))
    assert.equal(dialog(screen), null)
    assert.equal(screen.mine().filter((call) => call === 'GET /me/talent/exit').length, 2, 'what is true now was read again')
  })

  it('after a withdrawal the person can choose to resign again, and only then sees the form', async () => {
    const screen = await open({ exit: EXIT_CANCELLED })
    assert.match(text(screen), /Cancelled\. This exit was cancelled\./)
    assert.equal(button(screen, 'Review and submit'), undefined)

    await screen.k.click(button(screen, 'Submit a new resignation')!)
    await screen.k.tick(40)
    assert.ok(button(screen, 'Review and submit'), 'the form is offered')
    assert.equal(button(screen, 'Submit a new resignation'), undefined)
  })

  it('shows the form again when a withdrawal leaves no case at all', async () => {
    const screen = await open({
      exit: EXIT_INITIATED,
      respond: (call) => (call.method === 'POST' && call.path.endsWith('/exit/withdraw') ? ok(null, 'Resignation withdrawn.') : undefined),
    })
    await screen.k.click(button(screen, 'Withdraw my resignation')!)
    await screen.k.tick(40)
    await screen.k.click(button(screen, 'Withdraw resignation')!)
    await screen.k.tick(100)

    assert.ok(button(screen, 'Review and submit'))
  })
})

describe('loading and failing', () => {
  it('shows a loading placeholder, not the form, while the answer is on its way', async () => {
    const gate = hold()
    const screen = await open({ respond: async (call) => { if (call.method === 'GET') await gate.promise; return undefined } })
    const loading = screen.k.one('[role="status"][aria-busy="true"]')
    assert.ok(loading)
    assert.match(textOf(loading), /Loading your exit details/)
    assert.equal(button(screen, 'Review and submit'), undefined, 'the form must not flash before we know there is no case')

    gate.release()
    await screen.k.tick(80)
    assert.ok(button(screen, 'Review and submit'))
  })

  it('says what failed and Retry asks again - never showing the resignation form after a failed read', async () => {
    let reads = 0
    const screen = await open({
      respond: (call) => {
        if (call.method === 'GET') { reads += 1; if (reads === 1) return failure(500, 'The exit service is down.') }
        return undefined
      },
    })
    assert.match(text(screen), /The exit service is down\./)
    assert.equal(button(screen, 'Review and submit'), undefined, 'we do not know there is no case, so no form')
    await screen.k.click(button(screen, 'Retry')!)
    await screen.k.tick(80)
    assert.ok(button(screen, 'Review and submit'))
  })

  it('a refusal offers no Retry', async () => {
    const screen = await open({ respond: (call) => (call.method === 'GET' ? failure(403, 'You do not have permission to perform this action.') : undefined) })
    assert.match(text(screen), /You do not have access to your exit details\. Ask an administrator for the permission\./)
    assert.equal(button(screen, 'Retry'), undefined)
  })

  it('draws the screen with no uppercase labels, gradients or glass', async () => {
    const screen = await open({ exit: EXIT_UNDER_WAY })
    assert.doesNotMatch(screen.k.w.document.body.innerHTML, /uppercase|tracking-(wide|wider|widest)|gradient|backdrop-blur|sparkle/i)
  })
})

describe('focus goes back to the button that opened a question', () => {
  /** A plain boolean on purpose: a failed assert.equal on two DOM nodes would try to print both and run the process out of memory. */
  const isFocused = (screen: Screen, node: Element | undefined) => Boolean(node) && screen.k.w.document.activeElement === node

  it('Withdraw: Escape closes the question and focus is on "Withdraw my resignation" again', async () => {
    const screen = await open({ exit: EXIT_INITIATED })
    const opener = button(screen, 'Withdraw my resignation')!
    opener.focus()
    await screen.k.click(opener)
    await screen.k.tick(40)
    assert.ok(dialog(screen), 'the question is open')

    await screen.k.press('Escape', dialog(screen)!)
    await screen.k.tick(80)
    assert.equal(dialog(screen), null, 'Escape closed it')
    assert.ok(isFocused(screen, opener), 'focus is back on the button that opened it')
    assert.equal(posts(screen, '/exit/withdraw').length, 0, 'and nothing was sent')
  })

  it('Withdraw: Cancel does the same', async () => {
    const screen = await open({ exit: EXIT_INITIATED })
    const opener = button(screen, 'Withdraw my resignation')!
    opener.focus()
    await screen.k.click(opener)
    await screen.k.tick(40)
    await screen.k.click(button(screen, 'Cancel')!)
    await screen.k.tick(80)
    assert.equal(dialog(screen), null)
    assert.ok(isFocused(screen, opener), 'focus is back on the button that opened it')
  })

  it('Submit: Escape on "Submit your resignation?" puts focus back on "Review and submit"', async () => {
    const screen = await open()
    await pickDay(screen, lastOfMonth())
    await pickReason(screen, 'Relocation')
    const opener = button(screen, 'Review and submit')!
    opener.focus()
    await screen.k.click(opener)
    await screen.k.tick(60)
    assert.ok(dialog(screen), 'the question is open')

    await screen.k.press('Escape', dialog(screen)!)
    await screen.k.tick(80)
    assert.equal(dialog(screen), null, 'Escape closed it')
    assert.ok(isFocused(screen, opener), 'focus is back on "Review and submit"')
    assert.equal(posts(screen, '/exit/resign').length, 0, 'and nothing was sent')
  })
})
