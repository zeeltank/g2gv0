import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import type { ClockHealth } from '../platform/automations'
import { clockHealth } from './fixtures'
import { failure, mountWorld, type World } from './screen-kit'

/**
 * The clock strip in a fake browser. Its job is to say whether the clock that starts scheduled workflows is running, and to NEVER say so unless the server has just said it.
 */

const STOPPED = 'The clock is not running. Scheduled workflows will not start until it is switched on again. Ask the person who looks after the server.'

async function open(world: World) {
  const m = await mountWorld(world)
  const { ClockStrip } = await import('../../components/domain/automation/panel/ClockStrip')
  await m.k.render(m.k.h(ClockStrip, null))
  await m.k.tick(30)
  await m.k.tick(30)

  return m
}

const healthCalls = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.path === '/automations/health')

describe('the clock strip: what it says', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('shows a grey bar, and NEVER the word "running", before the server has answered', async () => {
    let release: () => void = () => undefined
    const m = await mountWorld({ answers: { 'GET /automations/health': () => new Promise((resolve) => { release = () => resolve(clockHealth()) }) } })
    const { ClockStrip } = await import('../../components/domain/automation/panel/ClockStrip')
    await m.k.render(m.k.h(ClockStrip, null))
    await m.k.tick(30)
    assert.ok(m.k.one('[aria-label="Checking the clock"]'), 'a skeleton')
    assert.ok(!/running/i.test(m.text()), 'nothing claims the clock runs')
    assert.ok(!m.text().includes('The clock'), 'and nothing else about the clock either')
    release()
    await m.k.tick(30)
    assert.ok(m.text().includes('The clock is running.'), 'expected: m.text().includes(The clock is running.)')
    assert.ok(m.k.one('[aria-label="Checking the clock"]') === null, 'the grey bar is gone once the server has answered')
  })

  it('says "The clock is running." in one quiet line, announced politely and not as an alert', async () => {
    const m = await open({ health: clockHealth() })
    assert.ok(m.text().includes('The clock is running.'), 'expected: m.text().includes(The clock is running.)')
    assert.ok(m.k.one('[role="status"]')!.textContent!.includes('The clock is running.'), 'expected: m.k.one([role=status])!.textContent!.includes(The clock is running.)')
    assert.ok(m.k.one('[role="alert"]') === null, 'a running or late clock is not announced as an alert')
  })

  it('shows the server\'s message for a clock that is late, as a warning that is not an alarm', async () => {
    const message = 'The clock is running late. Workflows may start a few minutes after their time.'
    const m = await open({ health: clockHealth({ status: 'late', message, seconds_since: 200 }) })
    assert.ok(m.text().includes(message), 'expected: m.text().includes(message)')
    assert.ok(m.k.one('[role="alert"]') === null, 'a running or late clock is not announced as an alert')
  })

  it('shows the server\'s message, announced as an alert, for a clock that has stopped', async () => {
    const m = await open({ health: clockHealth({ status: 'stopped', message: STOPPED, seconds_since: 4000 }) })
    assert.equal(m.k.one('[role="alert"]')!.textContent!.includes(STOPPED), true)
    assert.ok(!m.text().includes('The clock is running.'), 'expected: !m.text().includes(The clock is running.)')
  })

  it('draws the last hour as one picture with its sentence as the name, and the same sentence in words under it', async () => {
    const now = new Date()
    const minute = (back: number) => new Date(Math.floor(now.getTime() / 60_000) * 60_000 - back * 60_000 + 3_000).toISOString().replace(/\.\d{3}Z$/, 'Z')
    const ticks = Array.from({ length: 60 }, (_, i) => ({ at: minute(59 - i), outcome: 'ok' as const })).filter((t) => Date.parse(t.at) <= now.getTime())
    const m = await open({ health: clockHealth({ rhythm: 'every_minute', cadence_seconds: 60, problem: null, ticks, message: 'The clock is running every minute.' }) })
    const picture = m.k.one('[role="img"]')!
    assert.ok(picture, 'a picture')
    assert.ok((picture.getAttribute('aria-label') ?? '').startsWith('The last hour, one mark for each minute. Ran '), picture.getAttribute('aria-label') ?? '')
    assert.equal(picture.querySelectorAll('span').length, 60, 'sixty marks')
    assert.ok(m.text().includes('An hour ago') && m.text().includes('Now'))
    assert.ok(/Ran \d+ times in the last hour\./.test(m.text()), 'the same thing in words')
    assert.equal(m.k.one('figcaption')!.getAttribute('aria-hidden'), 'true', 'the caption is for the eye: the picture\'s own name says it, and the strip is a live region')
    assert.ok(m.k.one('[role="alert"]') === null, 'a clock that starts every minute is not an alarm')
  })

  it('draws a slow clock as a warning, not as the calm line: it works, but only every 30 minutes', async () => {
    const message = 'The clock is running, but only every 30 minutes. Workflows and reminders can start up to 30 minutes late. Ask the person who looks after the server to run it every minute.'
    const m = await open({ health: clockHealth({ rhythm: 'slow', cadence_seconds: 1800, problem: null, ticks: [], message }) })
    assert.ok(m.text().includes(message))
    assert.ok(m.k.one('[role="alert"]') === null, 'a warning, not an alarm')
    const box = m.k.one('[role="status"]')!
    assert.ok(box.className.includes('border-amber-500'), 'the caution look, not the calm one: ' + box.className)
    await m.press(m.button('Details'))
    assert.ok(m.text().includes('Only every 30 minutes, so a workflow can start up to 30 minutes after its time.'))
  })

  it('draws a clock that starts but fails as an alarm, with the picture of failed starts and who to ask', async () => {
    const message = 'The clock starts every minute, but every run fails, so nothing scheduled is being done. Ask the person who looks after the server to run the clock by hand and read the first message it prints.'
    const now = new Date()
    const ticks = Array.from({ length: 30 }, (_, i) => ({ at: new Date(now.getTime() - i * 60_000 - 2_000).toISOString().replace(/\.\d{3}Z$/, 'Z'), outcome: 'failed' as const }))
    const m = await open({ health: clockHealth({ status: 'stopped', problem: 'failing', rhythm: 'every_minute', cadence_seconds: 60, ticks, ledger_last_start_at: ticks[0].at, message, seconds_since: 86_000 }) })
    assert.equal(m.k.one('[role="alert"]')!.textContent!.includes(message), true, 'announced as an alert')
    assert.ok(/Ran 30 times in the last hour, 30 failed\./.test(m.text()), 'the picture\'s sentence names the failures')
    await m.press(m.button('Details'))
    assert.ok(m.text().includes('but each time it starts it fails, so nothing it should start gets done.'))
  })

  it('draws exactly what it always drew when the server sends none of the new fields (an older server): no picture, no new line', async () => {
    const m = await open({ health: clockHealth() })
    assert.equal(m.k.one('[role="img"]'), null)
    await m.press(m.button('Details'))
    assert.ok(!m.text().includes('How often it runs'))
  })

  it('shows the server\'s message for a clock that has never run, and says who to ask', async () => {
    const message = 'The clock has never run on this system, so no scheduled workflow has started yet. Ask the person who looks after the server.'
    const m = await open({ health: clockHealth({ status: 'never', message, last_tick_at: null, seconds_since: null, hosts: [] }) })
    assert.equal(m.k.one('[role="alert"]')!.textContent!.includes(message), true)
    assert.ok(message.includes('Ask the person who looks after the server.'), 'expected: message.includes(Ask the person who looks after the server.)')
  })

  it('says it could not check, instead of a hopeful sentence, when the first look fails, and recovers on "Try again"', async () => {
    let attempt = 0
    const m = await open({ answers: { 'GET /automations/health': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : clockHealth() } } })
    assert.ok(m.text().includes('Something went wrong on our side.'), 'expected: m.text().includes(Something went wrong on our side.)')
    assert.ok(m.text().includes('Scheduled workflows may not be starting.'), 'expected: m.text().includes(Scheduled workflows may not be starting.)')
    assert.ok(!m.text().includes('The clock is running.'), 'expected: !m.text().includes(The clock is running.)')
    await m.press(m.button('Try again'))
    assert.ok(m.text().includes('The clock is running.'), 'expected: m.text().includes(The clock is running.)')
    assert.equal(healthCalls(m).length, 2)
  })

  it('puts a full stop between the server\'s words and its own sentence when the server\'s words have none', async () => {
    const m = await open({ answers: { 'GET /automations/health': failure(500, 'Server Error') } })
    assert.ok(m.text().includes('Server Error. Scheduled workflows may not be starting.'), 'expected: m.text().includes(Server Error. Scheduled workflows may not be starting.)')
    assert.ok(!m.text().includes('Server Error Scheduled'), 'the two sentences are not run together')
  })

  it('does not call a proxy\'s 403 page a refusal: it could not check, and says so with a way to try again', async () => {
    const m = await open({ answers: { 'GET /automations/health': failure(403, 'The server sent a non-JSON response.') } })
    assert.ok(m.text().includes('Scheduled workflows may not be starting.'), 'expected: the could-not-check sentence')
    assert.ok(m.button('Try again'), 'expected: a Try again button')
  })

  it('draws no picture, and no "did not run", for a clock that is running when the server has no ledger to read its starts from', async () => {
    const m = await open({ health: clockHealth({ rhythm: 'unknown', cadence_seconds: null, problem: null, ticks: [], ledger_last_start_at: null, message: 'The clock is running.' }) })
    assert.ok(m.text().includes('The clock is running.'))
    assert.equal(m.k.one('[role="img"]'), null, 'an empty hour would contradict the sentence above it')
    assert.ok(!m.text().includes('Did not run in the last hour'), 'expected: no "Did not run in the last hour"')
  })

  it('draws an empty hour, and says so, for a clock that has stopped when the ledger knows its last start is older than the hour', async () => {
    const m = await open({ health: clockHealth({ status: 'stopped', rhythm: 'every_minute', cadence_seconds: 60, problem: null, ticks: [], ledger_last_start_at: '2026-12-18T07:00:00Z', message: STOPPED, seconds_since: 4000 }) })
    assert.ok(m.k.one('[role="img"]'), 'a picture')
    assert.ok(m.text().includes('Did not run in the last hour.'), 'expected: "Did not run in the last hour."')
  })

  it('does not break when the server sends null for the list of starts', async () => {
    const m = await open({ health: clockHealth({ ticks: null as unknown as never, message: 'The clock is running.' }) })
    assert.ok(m.text().includes('The clock is running.'))
    assert.equal(m.k.one('[role="img"]'), null)
  })

  it('says "Sign in again" when the session has ended', async () => {
    const m = await open({ answers: { 'GET /automations/health': failure(401, 'Unauthenticated.') } })
    assert.ok(m.text().includes('Your session has ended. Sign in again to carry on.'), 'expected: m.text().includes(Your session has ended. Sign in again to carry on.)')
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
  })
})

describe('the clock strip: Details', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('keeps the details out of the way until they are asked for, then shows the servers, when each last ran, what is waiting and what is stuck, in words', async () => {
    // One instant for both fields: two separate reads of the clock can fall in different milliseconds, which would make the server look as if it had last run and last finished at different times.
    const twelveSecondsAgo = new Date(Date.now() - 12_000).toISOString()
    const m = await open({ health: clockHealth({ due_now: 2, stuck_runs: 1, hosts: [{ host: 'g2g-app-01', last_tick_at: twelveSecondsAgo, last_ok_at: twelveSecondsAgo, ticks: 1204, last_duration_ms: 412, last_error: null }] }) })
    const button = m.button('Details')!
    assert.equal(button.getAttribute('aria-expanded'), 'false')
    const panel = m.k.w.document.getElementById(button.getAttribute('aria-controls')!)!
    assert.equal(panel.hidden, true)
    await m.press(button)
    assert.equal(button.getAttribute('aria-expanded'), 'true')
    assert.equal(panel.hidden, false)
    const text = panel.textContent!
    assert.ok(text.includes('2 runs are due and have not started yet.'), 'expected: text.includes(2 runs are due and have not started yet.)')
    assert.ok(text.includes('1 run was left half-done when the part running it stopped.'), 'expected: text.includes(1 run was left half-done when the part running it stopped.)')
    assert.ok(text.includes('g2g-app-01: last ran just now, took under a second, has run 1,204 times in all.'), 'expected: text.includes(g2g-app-01: last ran just now, took under a second, has run 1,204 ')
    assert.ok(!/\b(tick|lease|claim|stuck)\b/i.test(text), 'none of the engine\'s words')
  })

  it('says so when no server has reported', async () => {
    const m = await open({ health: clockHealth({ status: 'never', message: 'The clock has never run on this system. Ask the person who looks after the server.', hosts: [], last_tick_at: null }) })
    await m.press(m.button('Details'))
    assert.ok(m.text().includes('No server has reported yet.'), 'expected: m.text().includes(No server has reported yet.)')
    assert.ok(m.text().includes('It has never run.'), 'expected: m.text().includes(It has never run.)')
  })
})

/**
 * The page's own timers are captured, so a minute passes by calling what was scheduled instead of by waiting.
 *
 * Two clocks are moved by hand, because the strip reads two: the calendar clock (`Date`, mocked by `mock.timers`), which the person or a network time service can put back,
 * and the monotonic one (`performance.now()`), which only ever goes forward and is what "a minute since the last look" is measured on.
 */
function capture(m: Awaited<ReturnType<typeof open>>) {
  const scheduled = new Map<number, { run: () => void; ms: number }>()
  const cleared: number[] = []
  let next = 1000
  const w = m.k.w as unknown as { setTimeout: (run: () => void, ms: number) => number; clearTimeout: (id: number) => void }
  w.setTimeout = (run: () => void, ms: number) => { next += 1; scheduled.set(next, { run, ms }); return next }
  w.clearTimeout = (id: number) => { cleared.push(id); scheduled.delete(id) }

  return { scheduled, cleared }
}

/** The monotonic clock, moved by hand, and the matching move of the calendar clock: what a real minute does to both. */
function clocks(startIso: string) {
  let monotonic = 5_000
  mock.timers.enable({ apis: ['Date'], now: Date.parse(startIso) })
  mock.method(performance, 'now', () => monotonic)

  return {
    pass(ms: number) { mock.timers.tick(ms); monotonic += ms },
    /** Only the calendar clock moves: somebody set it back (or forward). The monotonic clock does not notice. */
    setCalendar(iso: string) { mock.timers.setTime(Date.parse(iso)) },
  }
}

async function mountCaptured(world: World) {
  const m = await mountWorld(world)
  const timers = capture(m)
  const { ClockStrip } = await import('../../components/domain/automation/panel/ClockStrip')
  await m.k.render(m.k.h(ClockStrip, null))
  await m.k.tick(30)
  await m.k.tick(30)

  return { m, ...timers }
}

const visibility = (m: Awaited<ReturnType<typeof open>>, state: 'visible' | 'hidden') => {
  Object.defineProperty(m.k.w.document, 'visibilityState', { value: state, configurable: true })
}

describe('the clock strip: once a minute, and only while the tab is shown', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset(); mock.restoreAll() })

  it('looks once, then waits a minute (never less) before the next look, and looks again when that minute is up', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    const { m, scheduled } = await mountCaptured({ health: clockHealth() })
    assert.equal(healthCalls(m).length, 1)
    assert.equal(scheduled.size, 1)
    const [[id, only]] = [...scheduled.entries()]
    assert.ok(only.ms > 59_000 && only.ms <= 60_000, `waits about a minute, not ${only.ms} ms`)

    clock.pass(60_000)
    scheduled.delete(id) // a timer that fires is gone, as a real one is
    await m.k.act(async () => { only.run() })
    await m.k.tick(30)
    assert.equal(healthCalls(m).length, 2)
    assert.equal(scheduled.size, 1, 'and schedules the next one')
  })

  it('does not keep saying "running" when a later look fails: it says it could not check, with a way to try again', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    let attempt = 0
    const { m, scheduled } = await mountCaptured({ answers: { 'GET /automations/health': () => { attempt += 1; return attempt === 1 ? clockHealth() : failure(500, 'Something went wrong on our side.') } } })
    assert.ok(m.text().includes('The clock is running.'), 'expected: m.text().includes(The clock is running.)')
    const [[id, only]] = [...scheduled.entries()]
    clock.pass(60_000)
    scheduled.delete(id)
    await m.k.act(async () => { only.run() })
    await m.k.tick(30)
    assert.ok(!m.text().includes('The clock is running.'), 'what was true a minute ago is not claimed now')
    assert.ok(m.text().includes('Something went wrong on our side.'), 'expected: m.text().includes(Something went wrong on our side.)')
    assert.ok(m.button('Try again'), 'expected: m.button(Try again)')
  })

  it('stops looking while the tab is hidden, and looks at once on return when a minute has passed', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    const { m, scheduled, cleared } = await mountCaptured({ health: clockHealth() })
    assert.equal(scheduled.size, 1)

    visibility(m, 'hidden')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    assert.equal(scheduled.size, 0, 'no timer while hidden')
    assert.equal(cleared.length >= 1, true)
    assert.equal(healthCalls(m).length, 1)

    clock.pass(5 * 60_000)
    visibility(m, 'visible')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    await m.k.tick(30)
    assert.equal(healthCalls(m).length, 2, 'looks at once when the person comes back')
  })

  it('cannot be made to look faster by hiding and showing the tab', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    const { m } = await mountCaptured({ health: clockHealth() })
    for (let i = 0; i < 5; i += 1) {
      clock.pass(1000)
      visibility(m, 'hidden')
      await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
      visibility(m, 'visible')
      await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    }
    await m.k.tick(30)
    assert.equal(healthCalls(m).length, 1)
  })

  it('leaves no timer behind when it goes away', async () => {
    clocks('2026-12-19T06:00:00Z')
    const { m, scheduled } = await mountCaptured({ health: clockHealth() })
    assert.equal(scheduled.size, 1)
    await m.k.unmount()
    assert.equal(scheduled.size, 0)
  })

  it('does not stall when the computer\'s clock is put back an hour while a look is in progress: the next look is still about a minute away', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    let release: () => void = () => undefined
    const m = await mountWorld({ answers: { 'GET /automations/health': () => new Promise((resolve) => { release = () => resolve(clockHealth()) }) } })
    const { scheduled } = capture(m)
    const { ClockStrip } = await import('../../components/domain/automation/panel/ClockStrip')
    await m.k.render(m.k.h(ClockStrip, null))
    await m.k.tick(30)
    clock.setCalendar('2026-12-19T05:00:00Z')
    release()
    await m.k.tick(30)
    await m.k.tick(30)
    assert.equal(scheduled.size, 1, 'a next look is planned')
    const [[, only]] = [...scheduled.entries()]
    assert.ok(only.ms <= 60_000, `the next look is at most a minute away, not ${Math.round(only.ms / 60_000)} minutes`)
    assert.ok(only.ms > 59_000, `and not at once either: ${only.ms} ms`)
  })

  it('does not look early when the computer\'s clock is put forward either', async () => {
    const clock = clocks('2026-12-19T06:00:00Z')
    const { m, scheduled } = await mountCaptured({ health: clockHealth() })
    clock.setCalendar('2026-12-19T09:00:00Z')
    visibility(m, 'hidden')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    visibility(m, 'visible')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    await m.k.tick(30)
    assert.equal(healthCalls(m).length, 1, 'three hours on the calendar are not a minute on the monotonic clock')
    assert.equal(scheduled.size, 1)
  })
})

describe('the clock strip: a failure that says nothing about the clock', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset(); mock.restoreAll() })

  it('says only that the session has ended for a 401, with no claim about scheduled workflows, and stops looking: nothing can be seen until the person signs in', async () => {
    clocks('2026-12-19T06:00:00Z')
    const { m, scheduled } = await mountCaptured({ answers: { 'GET /automations/health': failure(401, 'Unauthenticated.') } })
    assert.ok(m.text().includes('Your session has ended. Sign in again to carry on.'), 'expected: m.text().includes(Your session has ended. Sign in again to carry on.)')
    assert.ok(!m.text().includes('may not be starting'), 'a lapsed session is not a statement about the clock')
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
    assert.ok(m.button('Try again') === null, 'a retry cannot succeed')
    assert.equal(scheduled.size, 0, 'no further look is planned')
    visibility(m, 'hidden')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    visibility(m, 'visible')
    await m.k.act(async () => { m.k.w.document.dispatchEvent(new m.k.w.Event('visibilitychange')) })
    await m.k.tick(30)
    assert.equal(healthCalls(m).length, 1, 'and coming back to the tab does not ask again')
    assert.equal(scheduled.size, 0)
  })

  it('says the server\'s sentence for a 403 and nothing about scheduled workflows, and does not offer a retry that cannot work', async () => {
    clocks('2026-12-19T06:00:00Z')
    const { m } = await mountCaptured({ answers: { 'GET /automations/health': failure(403, 'You may not look at workflows.') } })
    assert.ok(m.text().includes('You may not look at workflows.'), 'expected: m.text().includes(You may not look at workflows.)')
    assert.ok(!m.text().includes('may not be starting'), 'being refused is not a statement about the clock')
    assert.ok(m.button('Try again') === null, 'a refusal has nothing to retry')
    assert.ok(m.button('Sign in again') === null, 'and nothing to sign in again for')
  })

  it('keeps saying scheduled workflows may not be starting only when it could not find out (the server did not answer, or answered with an error)', async () => {
    const { m } = await mountCaptured({ answers: { 'GET /automations/health': failure(500, 'Something went wrong on our side.') } })
    assert.ok(m.text().includes('Something went wrong on our side.'), 'expected: m.text().includes(Something went wrong on our side.)')
    assert.ok(m.text().includes('Scheduled workflows may not be starting.'), 'expected: m.text().includes(Scheduled workflows may not be starting.)')
    assert.ok(m.button('Try again'), 'expected: m.button(Try again)')
  })

  it('says it for a clock the server calls stopped through the server\'s own message, and adds nothing', async () => {
    const m = await open({ health: clockHealth({ status: 'stopped', message: STOPPED, seconds_since: 4000 }) })
    assert.ok(m.text().includes(STOPPED), 'expected: m.text().includes(STOPPED)')
    assert.ok(!m.text().includes('may not be starting'), 'expected: !m.text().includes(may not be starting)')
  })
})

describe('the clock strip: measured against the server\'s clock, not the visitor\'s', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset(); mock.restoreAll() })

  // The visitor's computer says 10:40; the server answered at 10:30:00 and its clock last ran at 10:29:48. Twelve seconds ago, not eleven minutes.
  const serverSays = '2026-12-18T10:30:00Z'

  it('says it last ran just now when the visitor\'s computer is ten minutes fast', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T10:40:00Z') })
    const m = await open({ health: clockHealth({ now: serverSays }) })
    await m.press(m.button('Details'))
    const panel = m.k.w.document.getElementById(m.button('Details')!.getAttribute('aria-controls')!)!
    assert.ok(panel.textContent!.includes('Last time it ran'), 'expected: panel.textContent!.includes(Last time it ran)')
    assert.ok(panel.textContent!.includes('just now'), panel.textContent!)
    assert.ok(!/minutes ago/.test(panel.textContent!), panel.textContent!)
    assert.ok(panel.textContent!.includes('g2g-app-01: last ran just now'), panel.textContent!)
  })

  it('says it last ran just now when the visitor\'s computer is an hour slow', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T09:30:00Z') })
    const m = await open({ health: clockHealth({ now: serverSays }) })
    await m.press(m.button('Details'))
    const panel = m.k.w.document.getElementById(m.button('Details')!.getAttribute('aria-controls')!)!
    assert.ok(panel.textContent!.includes('just now'), panel.textContent!)
  })
})

describe('the clock strip: the day it last ran, in the organisation\'s zone, which the clock\'s own answer carries', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset(); mock.restoreAll() })

  // 17 Dec 10:00 UTC is 23:00 on the 17th in Auckland; the server answers at 18 Dec 11:30 UTC, which is 00:30 on the 19th there.
  const LAST = '2026-12-17T10:00:00Z'
  const SERVER_NOW = '2026-12-18T11:30:00Z'
  const stopped = (over: Partial<ClockHealth> = {}) => clockHealth({
    status: 'stopped', message: STOPPED, last_tick_at: LAST, seconds_since: 91_800, now: SERVER_NOW, zone: 'Pacific/Auckland',
    hosts: [{ host: 'g2g-app-01', last_tick_at: LAST, last_ok_at: LAST, ticks: 1204, last_duration_ms: 412, last_error: null }],
    ...over,
  })
  const otherCalls = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.path !== '/automations/health')
  const detailsText = (m: Awaited<ReturnType<typeof open>>) => m.k.w.document.getElementById(m.button('Details')!.getAttribute('aria-controls')!)!.textContent!

  it('counts the days on the organisation\'s own calendar, from the zone in the health answer', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(SERVER_NOW) })
    const m = await open({ health: stopped() })
    await m.press(m.button('Details'))
    const text = detailsText(m)
    assert.ok(text.includes('2 days ago'), text)
    assert.ok(!text.includes('yesterday'), 'Universal time would say yesterday')
    assert.ok(text.includes('g2g-app-01: last ran 2 days ago'), text)
  })

  it('asks for nothing but the health: no second request to learn the zone, whether or not the details are opened', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(SERVER_NOW) })
    const m = await open({ health: stopped() })
    assert.equal(otherCalls(m).length, 0, 'closed')
    await m.press(m.button('Details'))
    assert.equal(otherCalls(m).length, 0, `open: ${otherCalls(m).map((c) => c.path).join(', ')}`)
  })

  it('names the day in the zone the server sent, not in Universal time and not in the browser\'s', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(SERVER_NOW) })
    const m = await open({ health: stopped({ zone: 'UTC' }) })
    await m.press(m.button('Details'))
    assert.ok(detailsText(m).includes('yesterday'), detailsText(m))
  })

  it('says how many days ago, and names no day, when an older server sends no zone, or one nobody knows', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse(SERVER_NOW) })
    const none = await open({ health: stopped({ zone: undefined }) })
    await none.press(none.button('Details'))
    assert.ok(detailsText(none).includes('1 day ago'), detailsText(none))
    assert.ok(!detailsText(none).includes('yesterday') && !detailsText(none).includes('2 days ago'), 'no day is named in a zone nobody chose')
    assert.equal(otherCalls(none).length, 0)
    await disposeAll()
    const odd = await open({ health: stopped({ zone: 'Mars/Olympus' }) })
    await odd.press(odd.button('Details'))
    assert.ok(detailsText(odd).includes('1 day ago'), detailsText(odd))
  })
})

describe('the clock strip: what it says about each server, for an administrator and for everyone else', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset(); mock.restoreAll() })

  /** What an administrator reads in `last_error`; see clock-words.test.ts. */
  const SQL_PROBLEM = "SQLSTATE[42S02]: Base table or view not found: 1146 Table 'g2g.g2g_automation_runs' doesn't exist (Connection: mysql, SQL: select count(*) as aggregate from `g2g_automation_runs` where `status` = queued)"
  const panelOf = (m: Awaited<ReturnType<typeof open>>) => m.k.w.document.getElementById(m.button('Details')!.getAttribute('aria-controls')!)!
  const occurrences = (text: string, what: string) => text.split(what).length - 1

  it('shows an administrator the server\'s own name and the real text of the problem, once, inside the details, and nowhere else on the screen', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T10:30:00Z') })
    const ok = '2026-12-18T10:20:00Z'
    const tick = '2026-12-18T10:29:48Z'
    const m = await open({
      health: clockHealth({ status: 'late', message: 'The clock is running late. Workflows may start a few minutes after their time.', now: '2026-12-18T10:30:00Z',
        hosts: [{ host: 'g2g-app-01', last_tick_at: tick, last_ok_at: ok, ticks: 1204, last_duration_ms: 412, last_error: SQL_PROBLEM }] }),
    })
    const html = m.k.w.document.body.innerHTML
    // The text is in the page (the panel is hidden, not absent), exactly once, and in no attribute.
    assert.equal(occurrences(m.text(), SQL_PROBLEM), 1, 'once in the text of the page')
    assert.equal(occurrences(html, SQL_PROBLEM), 1, 'and not again in an attribute, a title or an aria-label')
    assert.equal(occurrences(html, 'SQLSTATE'), 1, 'not even a part of it anywhere else')
    const row = m.k.one('[role="status"]')!
    assert.ok(!row.textContent!.includes('SQLSTATE'), 'not in the strip itself')
    await m.press(m.button('Details'))
    assert.ok(panelOf(m).textContent!.includes(`g2g-app-01: last ran just now`), panelOf(m).textContent!)
    assert.ok(panelOf(m).textContent!.includes(`last problem: ${SQL_PROBLEM}.`), panelOf(m).textContent!)
  })

  it('shows anybody else the plain sentence and a number, and says it in words that read as a sentence', async () => {
    mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T10:30:00Z') })
    const ok = '2026-12-18T10:20:00Z'
    const tick = '2026-12-18T10:29:48Z'
    const m = await open({
      health: clockHealth({ now: '2026-12-18T10:30:00Z', hosts: [
        { host: 'Server 1', last_tick_at: tick, last_ok_at: ok, ticks: 1204, last_duration_ms: 412, last_error: 'It reported a problem.' },
        { host: 'Server 2', last_tick_at: tick, last_ok_at: tick, ticks: 3, last_duration_ms: 90, last_error: null },
      ] }),
    })
    await m.press(m.button('Details'))
    const text = panelOf(m).textContent!
    assert.ok(text.includes('Server 1: last ran just now, took under a second, has run 1,204 times in all, last finished without a problem 10 minutes ago, and its last pass reported a problem.'), text)
    assert.ok(text.includes('Server 2: last ran just now, took under a second, has run 3 times in all.'), text)
    assert.ok(!/last problem:/i.test(text), text)
    assert.ok(!/sqlstate|g2g_|select /i.test(m.text()), 'nothing that names a table or a query is on the screen')
  })
})
