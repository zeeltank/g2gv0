import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { ONBOARDING, failure, myTalentScreen, ok, type Call } from './my-talent-kit'

/**
 * "My onboarding", the Onboarding screen as an employee sees it. The REAL screen, hook, service and API client; only `fetch` is a stand-in, answering in the shapes of
 * the contract (hp_erp Docs/talent-management/EMPLOYEE-SCREENS-CONTRACT.md).
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null
const releases: Array<() => void> = []

afterEach(async () => {
  for (const release of releases.splice(0)) release()
  active?.restore()
  active = null
  await disposeAll()
})

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

/** A promise the test settles by hand, so a request can be held while the screen is looked at. */
function hold() {
  let release!: () => void
  const promise = new Promise<void>((resolve) => { release = resolve })
  releases.push(release)
  return { promise, release }
}

async function open(opts: { onboarding?: unknown; respond?: (call: Call) => unknown | Promise<unknown>; role?: string } = {}) {
  const data = clone(opts.onboarding === undefined ? ONBOARDING : opts.onboarding) as typeof ONBOARDING | null
  const screen = await myTalentScreen({
    role: opts.role,
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      if (call.method === 'GET' && call.path.endsWith('/me/talent/onboarding')) return ok(data)
      const complete = /\/me\/talent\/onboarding\/tasks\/(\d+)\/complete$/.exec(call.path)
      if (call.method === 'POST' && complete && data) {
        const task = data.tasks.find((candidate) => candidate.id === Number(complete[1]))
        if (task) { task.status = 'completed'; task.can_complete = false }
        return ok({ id: Number(complete[1]) }, 'Task completed.')
      }
      return undefined
    },
  })
  active = screen
  const { MyOnboarding } = await import('../../components/domain/talent/onboarding/my-onboarding')
  await screen.mount(screen.k.h(MyOnboarding, null))
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const completeButtons = (screen: Screen) => screen.k.all('button').filter((button) => (button.getAttribute('aria-label') ?? '').startsWith('Mark complete'))
const buttonLabelled = (screen: Screen, label: string) => screen.k.all('button').find((button) => button.getAttribute('aria-label') === label || textOf(button) === label)

describe('what the screen shows', () => {
  it('draws the stages, the person\'s own tasks, other people\'s tasks, the documents, the dates and the people - by name', async () => {
    const screen = await open()
    const page = text(screen)

    assert.match(page, /My onboarding/)
    assert.match(page, /Mathematics Teacher, Science, Surat Campus/)
    assert.match(page, /Joining date 12 Jan 2027/)
    assert.match(page, /Probation 12 Jan 2027 to 12 Jul 2027/)
    assert.match(page, /Probation outcome Not decided yet/)
    assert.match(page, /Your manager Meera Shah/, 'the manager by name')
    assert.match(page, /Your buddy Dev Patel/, 'the buddy by name')
    assert.match(page, /First day/)
    assert.match(page, /40% done/)

    // stages, with where each one is and when
    assert.match(page, /Preboarding\s*Done on 3 Jan 2027/)
    assert.match(page, /First day\s*In progress, due 12 Jan 2027/)
    assert.match(page, /Orientation\s*Not started, due 19 Jan 2027/)

    // the person's own tasks, then everybody else's
    assert.match(page, /Your tasks 2 still to do\./)
    assert.match(page, /Upload your bank details/)
    assert.match(page, /Read the staff handbook/)
    assert.match(page, /Sign the code of conduct/)
    assert.match(page, /With other people/)
    assert.match(page, /Prepare your laptop/)
    assert.match(page, /Create your payroll record/)

    // documents
    assert.match(page, /Address proof Identity, Required Not received yet/)
    assert.match(page, /Passport photo Photo, Optional Verified, 2 Jan 2027/)

    for (const id of ['77', '4101', '4102', '4103', '4104', '4105', '501', '502', '503', '801', '802']) {
      assert.ok(!new RegExp(`(^|\\D)${id}(\\D|$)`).test(page.replace(/20\d\d/g, '')), `the raw id ${id} is never printed`)
    }
    assert.deepEqual(screen.mine(), ['GET /me/talent/onboarding'], 'one read, and nothing else was asked')
  })

  it('marks an overdue task overdue in words, not only in colour', async () => {
    const screen = await open()
    const row = screen.k.all('li').find((item) => textOf(item).includes('Upload your bank details'))
    assert.ok(row)
    assert.match(textOf(row), /Overdue/)
    const other = screen.k.all('li').find((item) => textOf(item).includes('Read the staff handbook'))
    assert.ok(other)
    assert.doesNotMatch(textOf(other), /Overdue/)
  })

  it('offers Mark complete on exactly the tasks the server said can be completed - the person\'s own, still open', async () => {
    const screen = await open()
    const labels = completeButtons(screen).map((button) => button.getAttribute('aria-label'))
    assert.deepEqual(labels, ['Mark complete: Upload your bank details', 'Mark complete: Read the staff handbook'])
    for (const button of completeButtons(screen)) assert.equal(textOf(button), 'Mark complete', 'the visible words are inside the accessible name')
  })

  it('offers no button on one of the person\'s own tasks that the server says cannot be completed, and shows its status instead', async () => {
    const withBlocked = clone(ONBOARDING)
    withBlocked.tasks.push({ id: 4106, title: 'Collect your ID card', workstream: 'it', due_date: null, status: 'blocked', is_overdue: false, mine: true, can_complete: false })
    const screen = await open({ onboarding: withBlocked })

    assert.deepEqual(completeButtons(screen).map((button) => button.getAttribute('aria-label')), ['Mark complete: Upload your bank details', 'Mark complete: Read the staff handbook'])
    const row = screen.k.all('li').find((item) => textOf(item).includes('Collect your ID card'))
    assert.ok(row, 'the task is listed')
    assert.match(textOf(row), /Blocked/)
  })

  it('says "Not assigned yet" and "Not set yet" for what HR has not filled in, and every empty list says so in words', async () => {
    const bare = { journey: { ...ONBOARDING.journey, manager: null, buddy: null, joining_date: null, probation_start: null, probation_end: null, progress_percent: null, position: null, department: null, location: null }, stages: [], tasks: [], documents: [] }
    const screen = await open({ onboarding: bare })
    const page = text(screen)

    assert.match(page, /Joining date Not set yet/)
    assert.match(page, /Probation Not set yet/)
    assert.match(page, /Your manager Not assigned yet/)
    assert.match(page, /Your buddy Not assigned yet/)
    assert.match(page, /No stages have been set up yet\./)
    assert.match(page, /Nothing is assigned to you\./)
    assert.match(page, /No other tasks yet\./)
    assert.match(page, /No documents have been asked of you yet\./)
    assert.equal(screen.k.one('[role="progressbar"]'), null, 'no progress is drawn when the server sent none')
    assert.equal(completeButtons(screen).length, 0)
  })

  it('draws the screen with no uppercase labels, gradients or glass', async () => {
    const screen = await open()
    const html = screen.k.w.document.body.innerHTML
    assert.doesNotMatch(html, /uppercase|tracking-(wide|wider|widest)|gradient|backdrop-blur|sparkle/i)
  })
})

describe('when HR has not started onboarding', () => {
  it('says so, plainly, and shows nothing to press', async () => {
    const screen = await open({ onboarding: null })
    const page = text(screen)

    assert.match(page, /HR has not started your onboarding\./)
    assert.match(page, /Once they do, your stages, your tasks, your documents and the people to ask will be here\./)
    assert.equal(completeButtons(screen).length, 0)
    assert.equal(screen.k.all('[role="alert"]').length, 0, 'an empty answer is not an error')
  })
})

describe('loading and failing', () => {
  it('shows a loading placeholder, not the empty message, while the answer is on its way', async () => {
    const gate = hold()
    const screen = await open({ respond: async (call) => { if (call.path.endsWith('/me/talent/onboarding')) { await gate.promise } return undefined } })

    const loading = screen.k.one('[role="status"][aria-busy="true"]')
    assert.ok(loading, 'a loading region is drawn')
    assert.match(textOf(loading), /Loading your onboarding/)
    assert.doesNotMatch(text(screen), /HR has not started/)

    gate.release()
    await screen.k.tick(80)
    assert.match(text(screen), /Upload your bank details/)
    assert.equal(screen.k.one('[role="status"][aria-busy="true"]'), null)
  })

  it('says what failed, keeps a Retry button, and Retry asks again', async () => {
    let attempts = 0
    const screen = await open({
      respond: (call) => {
        if (call.method === 'GET' && call.path.endsWith('/me/talent/onboarding')) {
          attempts += 1
          if (attempts === 1) return failure(500, 'The onboarding service is down.')
        }
        return undefined
      },
    })

    const alert = screen.k.one('[role="alert"]')
    assert.ok(alert, 'the failure is announced')
    assert.match(textOf(alert), /The onboarding service is down\./)
    const retry = buttonLabelled(screen, 'Retry')
    assert.ok(retry, 'a fault can be tried again')
    assert.doesNotMatch(text(screen), /Upload your bank details/)

    await screen.k.click(retry)
    await screen.k.tick(80)
    assert.equal(attempts, 2)
    assert.match(text(screen), /Upload your bank details/)
    assert.equal(screen.k.all('[role="alert"]').length, 0)
  })

  it('a refusal says who can grant it and offers no Retry; a lost sign-in says to sign in', async () => {
    const refused = await open({ respond: (call) => (call.path.endsWith('/me/talent/onboarding') ? failure(403, 'You do not have permission to perform this action.') : undefined) })
    assert.match(text(refused), /You do not have access to your onboarding\. Ask an administrator for the permission\./)
    assert.equal(buttonLabelled(refused, 'Retry'), undefined, 'asking again cannot change a refusal')
    refused.restore()
    await disposeAll()

    const signedOut = await open({ respond: (call) => (call.path.endsWith('/me/talent/onboarding') ? failure(401, 'Token expired') : undefined) })
    assert.match(text(signedOut), /Your session has ended\. Sign in again to continue\./)
    assert.equal(buttonLabelled(signedOut, 'Retry'), undefined)
  })
})

describe('completing a task', () => {
  it('sends one request for that task, then shows it done and the count one lower', async () => {
    const screen = await open()
    assert.match(text(screen), /2 still to do\./)

    await screen.k.click(buttonLabelled(screen, 'Mark complete: Upload your bank details')!)
    await screen.k.tick(80)

    assert.deepEqual(screen.mine(), [
      'GET /me/talent/onboarding',
      'POST /me/talent/onboarding/tasks/4101/complete',
      'GET /me/talent/onboarding',
    ])
    const post = screen.to('/complete', 'POST')[0]
    assert.deepEqual(post.body, {}, 'the request says nothing about who is completing it')
    assert.equal(post.search, '')

    const page = text(screen)
    assert.match(page, /Marked complete: Upload your bank details\./)
    assert.match(page, /Your tasks 1 still to do\./)
    assert.equal(completeButtons(screen).length, 1, 'the finished task lost its button')
    assert.ok(!completeButtons(screen).some((button) => button.getAttribute('aria-label')?.includes('bank details')))
  })

  it('after "Mark complete" the button is gone and keyboard focus is on the line that says what happened, not lost to the page behind', async () => {
    const screen = await open()
    const button = buttonLabelled(screen, 'Mark complete: Upload your bank details')!
    button.focus()
    await screen.k.click(button)
    await screen.k.tick(120)

    const line = screen.k.all('[role="status"]').find((candidate) => textOf(candidate).includes('Marked complete: Upload your bank details'))
    assert.ok(line, 'the line is on the page')
    assert.ok(!buttonLabelled(screen, 'Mark complete: Upload your bank details'), 'the pressed button turned into text')
    assert.ok(screen.k.w.document.activeElement === line, 'focus is on the line, so the next Tab carries on from there')
  })

  it('does not take focus from a control the person has moved to', async () => {
    const screen = await open()
    await screen.k.click(buttonLabelled(screen, 'Mark complete: Upload your bank details')!)
    await screen.k.tick(120)
    const other = buttonLabelled(screen, 'Mark complete: Read the staff handbook')
    assert.ok(other, 'the other task is still open')
    other.focus()
    await screen.k.tick(500) // longer than the second look the screen takes after a question closes
    assert.ok(screen.k.w.document.activeElement === other, 'focus stays where the person put it')
  })

  it('cannot start a second completion while the first is still out', async () => {
    const gate = hold()
    const screen = await open({ respond: async (call) => { if (call.method === 'POST') await gate.promise; return undefined } })

    await screen.k.click(buttonLabelled(screen, 'Mark complete: Upload your bank details')!)
    await screen.k.tick(20)

    const first = buttonLabelled(screen, 'Mark complete: Upload your bank details')!
    assert.match(textOf(first), /Completing/, 'the button says it is working')
    const second = buttonLabelled(screen, 'Mark complete: Read the staff handbook')!
    assert.equal(second.hasAttribute('disabled'), true, 'the other button waits')
    await screen.k.click(second)
    await screen.k.click(first)
    assert.equal(screen.to('/complete', 'POST').length, 1, 'one request, however many presses')

    gate.release()
    await screen.k.tick(80)
    assert.equal(screen.to('/complete', 'POST').length, 1)
  })

  it('says why when the server refuses, leaves the task as it was, and reads the list again', async () => {
    const screen = await open({
      respond: (call) => (call.method === 'POST' ? failure(404, 'That task is not yours to complete.') : undefined),
    })

    await screen.k.click(buttonLabelled(screen, 'Mark complete: Upload your bank details')!)
    await screen.k.tick(80)

    const alert = screen.k.all('[role="alert"]').find((candidate) => textOf(candidate).includes('not yours to complete'))
    assert.ok(alert, 'the refusal is announced in words')
    assert.doesNotMatch(text(screen), /Marked complete/)
    assert.ok(buttonLabelled(screen, 'Mark complete: Upload your bank details'), 'the task is still there to try again')
    assert.match(textOf(buttonLabelled(screen, 'Mark complete: Upload your bank details')!), /^Mark complete$/, 'and the button is not stuck on "Completing"')
    assert.equal(screen.mine().filter((call) => call === 'GET /me/talent/onboarding').length, 2, 'what is true now was read again')
  })

  it('a failure to read again after a completion keeps what was on screen and says so', async () => {
    let reads = 0
    const screen = await open({
      respond: (call) => {
        if (call.method === 'GET' && call.path.endsWith('/me/talent/onboarding')) {
          reads += 1
          if (reads > 1) return failure(500, 'The list could not be refreshed.')
        }
        return undefined
      },
    })

    await screen.k.click(buttonLabelled(screen, 'Mark complete: Upload your bank details')!)
    await screen.k.tick(80)

    assert.match(text(screen), /Upload your bank details/, 'the list the person was looking at is still there')
    assert.match(text(screen), /The list could not be refreshed\./)
    assert.ok(buttonLabelled(screen, 'Retry'))
  })
})
