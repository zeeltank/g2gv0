import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { at, automationDetail, automationRow, automationRun } from './fixtures'
import { realServer, type RealServerOptions } from './real-server'
import { failure, ME, mountWorld, type World } from './screen-kit'

/**
 * The Workflows tab in a fake browser: the real tab, list, rows, drawer and scaffolds, the real client, and a fake server behind `fetch` that answers in the REAL server's
 * shapes (lib/automation/real-server.ts): the list carries `now`, is ordered by status and then newest first, a refusal is the server's sentence under the status the server
 * uses, and a workflow's `can` follows its state. What a person sees, which buttons exist, what the screen asks the server, and what it says when the server says no.
 */

const ACTIVE = automationRow({ id: 1, name: 'Weekly team review' })
const PAUSED = automationRow({
  id: 2, name: 'Birthday notice', status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, trigger_kind: 'event',
  can: { edit: true, run: false, pause: true, archive: true }, sentence: 'When it is somebody\'s birthday, tell their manager.',
})
// A paused workflow cannot be run by hand: the server's `can.run` is false for it (the first version of this fixture said true, which no server sends).
const PAUSED_SCHEDULE = automationRow({
  id: 7, name: 'Friday digest', status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, can: { edit: true, run: false, pause: true, archive: true },
})
const LOOK_ONLY = automationRow({ id: 3, name: 'Quarterly audit', can: { edit: false, run: false, pause: false, archive: false }, owner: { id: 9, name: 'Meera Shah' } })
const RUN_ONLY = automationRow({ id: 4, name: 'Send the reminder', can: { edit: false, run: true, pause: false, archive: false }, trigger_kind: 'manual', next_run_at: null })
const DRAFT = automationRow({ id: 5, name: 'New hire welcome', status: 'draft', last_run: null, next_run_at: null, runs_7d: { done: 0, failed: 0, other: 0 }, can: { edit: true, run: false, pause: false, archive: true } })
const FAILED = automationRow({
  id: 6, name: 'Monthly report', needs_attention: true, last_run: { id: 77, status: 'failed', status_label: 'Failed', at: '2026-12-17T10:00:00Z' }, runs_7d: { done: 1, failed: 2, other: 0 },
})

// The fixtures' times (a next run on Mon 21 Dec 2026) are written against a fixed SERVER time, not against the machine's clock: on any later day the screen would rightly
// say that run was due and has not started. A test that wants another time passes its own `clock`.
const SERVER_NOW = Date.parse('2026-12-20T09:00:00Z')

async function open(world: World, search = '', moduleKey: 'lms' | null = null, server: RealServerOptions = {}) {
  const m = await mountWorld(realServer(world, { clock: () => SERVER_NOW, ...server }), search)
  const { WorkflowsTab } = await import('../../app/platform-services/workflow/engine/WorkflowsTab')
  await m.k.render(m.router.wrap(m.k.h(WorkflowsTab, { moduleKey })))
  await m.k.tick(30)
  await m.k.tick(30)

  return m
}

/** The reads of the LIST. The three one-row reads that fill the summary row (`limit=1`, one per status) are counted by `figureCalls`, not here. */
const listCalls = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations' && c.query.get('limit') !== '1')
const figureCalls = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations' && c.query.get('limit') === '1')
const settle = async (m: Awaited<ReturnType<typeof open>>) => { await m.k.tick(30); await m.k.tick(30) }

describe('Workflows tab: the list', () => {
  afterEach(async () => { await disposeAll() })

  it('shows each workflow as a sentence a colleague could repeat: its name, its status in a word, and the small facts', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED] })
    assert.equal(m.rows().length, 2)
    const first = m.rows()[0].textContent!
    assert.ok(first.includes('Weekly team review'))
    assert.ok(first.includes('On'), 'the status is a word')
    assert.ok(first.includes('Every week on Monday at 9:00 AM (Asia/Kolkata), give each person in the department a task.'), 'the server\'s sentence')
    assert.ok(first.includes('For: Department: Finance'))
    assert.ok(first.includes('Owner: Asha Rao'))
    assert.ok(first.includes('Next run Mon 21 Dec 2026, 9:00 AM (Asia/Kolkata)'), 'the next time, in the row\'s zone, with the zone named')
    assert.ok(/Last run: Done, .+/.test(first))
    assert.ok(first.includes('5 done, 1 failed in the last 7 days'), 'the server counts the last 7 days, not a calendar week')
  })

  it('says why a workflow needs attention, in words, on the row', async () => {
    const m = await open({ automations: [PAUSED, FAILED] })
    const paused = m.k.one('li[data-automation="2"]')!.textContent!
    assert.ok(paused.includes('Paused'))
    assert.ok(paused.includes('Paused by hand.'))
    assert.ok(m.k.one('li[data-automation="6"]')!.textContent!.includes('The last run failed.'))
  })

  it('uses no word a person who has never seen this screen should have to know, including for an organisation whose zone is UTC, which the screen must say as "Universal time"', async () => {
    // The row is in an organisation that works in UTC: this screen's OWN wording for its times ("Next run ...", "Last run: ...") has to avoid the word. (The server's sentence for
    // such a workflow names the zone itself; that is the server's text and is not in this fixture.)
    const universal = automationRow({ id: 9, name: 'Nightly check', zone: 'UTC', sentence: 'Every day at 2:00 AM, tell the owner.', next_run_at: '2026-12-21T02:00:00Z' })
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT, FAILED, universal] })
    const text = m.text()
    assert.ok(m.k.one('li[data-automation="9"]')!.textContent!.includes('Next run Mon 21 Dec 2026, 2:00 AM (Universal time)'), 'the row says it, so the check below has something to bite on')
    for (const banned of ['cron', 'UTC', 'tick', 'dedupe', 'idempotent', 'lease', 'payload', 'webhook', 'endpoint', 'JSON', 'slug', 'enum', 'N/A', 'trigger', 'scope']) {
      assert.ok(!new RegExp(`\\b${banned}\\b`, 'i').test(text), banned)
    }
    assert.ok(!/\b[a-z]+_[a-z]+\b/.test(text), 'no snake_case name')
  })

  it('draws only the buttons the server allows (`can`), row by row', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, LOOK_ONLY, RUN_ONLY, DRAFT] })
    const hasRun = (name: string) => m.button(`Run now: ${name}`) !== null

    // Run now is drawn on the row only where `can.run` is true.
    assert.equal(hasRun('Weekly team review'), true)
    assert.equal(hasRun('Birthday notice'), false)
    assert.equal(hasRun('Quarterly audit'), false)
    assert.equal(hasRun('Send the reminder'), true)
    assert.equal(hasRun('New hire welcome'), false)

    // The menu holds the rest, and only what `can` allows.
    assert.deepEqual(await m.openMenu('More actions for Weekly team review'), ['Edit', 'Pause', 'Archive'])
    await m.k.press('Escape')
    await m.k.tick(30)
    assert.deepEqual(await m.openMenu('More actions for Birthday notice'), ['Edit', 'Start again', 'Archive'])
    await m.k.press('Escape')
    await m.k.tick(30)
    assert.equal(m.buttons().some((b) => b.getAttribute('aria-label') === 'More actions for Quarterly audit'), false, 'a person who may only look has no menu')
    assert.equal(m.buttons().some((b) => b.getAttribute('aria-label') === 'More actions for Send the reminder'), false, 'only Run now: nothing left for a menu')
    assert.deepEqual(await m.openMenu('More actions for New hire welcome'), ['Edit', 'Archive'], 'a draft is neither on nor paused')
  })

  it('says a workflow whose time has long passed was due and has not started, which is what a stopped clock looks like from here', async () => {
    const m = await open({ automations: [automationRow({ id: 1, next_run_at: '2020-01-06T03:30:00Z' })] })
    assert.ok(m.rows()[0].textContent!.includes('Was due Mon 6 Jan 2020, 9:00 AM (Asia/Kolkata) and has not started'))
  })
})

describe('Workflows tab: Run now', () => {
  afterEach(async () => { await disposeAll() })

  const runCalls = (m: Awaited<ReturnType<typeof open>>, id = 1) => m.calls.filter((c) => c.method === 'POST' && c.path === `/automations/${id}/run`)
  const KEY = /^[A-Za-z0-9_-]{8,64}$/

  it('sends ONE call with ONE key for two clicks at the same instant, and says it started with a way to see it', async () => {
    let release: () => void = () => undefined
    const world: World = { automations: [ACTIVE], answers: { 'POST /automations/1/run': () => new Promise((resolve) => { release = () => resolve({ run_id: 900, created: true, status: 'queued' }) }) } }
    const m = await open(world)
    const run = m.button('Run now: Weekly team review')!
    const click = () => run.dispatchEvent(new m.k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    // Both clicks land before React can draw the disabled button, so only the guard in the code stops the second.
    await m.k.act(async () => { click(); click() })
    await m.k.tick(20)

    assert.equal(runCalls(m).length, 1, 'one call')
    assert.match(String(runCalls(m)[0].body?.idempotency_key), KEY)
    const busy = m.button('Working…: Weekly team review') as HTMLButtonElement
    assert.ok(busy, 'while the call is out the button is named by what it shows, followed by the workflow')
    assert.equal(busy.disabled, true, 'the button is disabled while the call is out')
    assert.equal(busy.getAttribute('aria-busy'), 'true')

    release()
    await settle(m)
    assert.equal(runCalls(m).length, 1, 'still one')
    assert.ok(m.text().includes('Started. It runs within a minute.'))
    const link = m.button('See it in Run history') as HTMLAnchorElement
    assert.ok(link, 'a way to see it')
    assert.equal(link.getAttribute('href'), '/platform-services/workflow?tab=history&workflow=1')
    assert.equal(listCalls(m).length, 2, 'the list is read again')
    assert.equal((m.button('Run now: Weekly team review') as HTMLButtonElement).disabled, false, 'the button is free again')
  })

  it('uses a different key for each separate click once the server has answered', async () => {
    const m = await open({ automations: [ACTIVE] })
    await m.press(m.button('Run now: Weekly team review'))
    await m.press(m.button('Run now: Weekly team review'))
    const keys = runCalls(m).map((c) => String(c.body?.idempotency_key))
    assert.equal(keys.length, 2)
    assert.match(keys[0], KEY)
    assert.notEqual(keys[0], keys[1])
  })

  it('keeps the SAME key when the call got no answer at all (a dropped connection), so a second press cannot make a second run', async () => {
    const seen: string[] = []
    let attempt = 0
    const m = await open({
      automations: [ACTIVE],
      answers: {
        'POST /automations/1/run': (call) => {
          seen.push(String(call.body?.idempotency_key))
          attempt += 1
          if (attempt === 1) throw new TypeError('Failed to fetch')

          return { run_id: 901, created: true, status: 'queued' }
        },
      },
    })
    await m.press(m.button('Run now: Weekly team review'))
    assert.ok(m.text().includes('It could not be started. Check your connection and try again.'), 'a sentence, not "Failed to fetch"')
    assert.ok(!m.text().includes('Failed to fetch'))

    await m.press(m.button('Run now: Weekly team review'))
    assert.ok(m.text().includes('Started. It runs within a minute.'))
    assert.equal(seen[0], seen[1], 'the retry is the same click as far as the server is concerned')

    await m.press(m.button('Run now: Weekly team review'))
    assert.notEqual(seen[2], seen[0], 'a click after an answer is a new click')
  })

  it('says the server\'s own sentence when it refuses, and does not keep the key of a click the server has answered', async () => {
    const seen: string[] = []
    const m = await open({
      automations: [ACTIVE],
      answers: { 'POST /automations/1/run': (call) => { seen.push(String(call.body?.idempotency_key)); return failure(409, 'Switch the workflow on before running it.') } },
    })
    await m.press(m.button('Run now: Weekly team review'))
    assert.ok(m.text().includes('Switch the workflow on before running it.'))
    assert.equal(m.k.one('li[data-automation="1"] [role="alert"]')?.textContent?.includes('Switch the workflow on before running it.'), true, 'announced as an alert')
    await m.press(m.button('Run now: Weekly team review'))
    assert.notEqual(seen[0], seen[1])
  })

  it('says "Sign in again" when the session has ended, with a link to the sign-in page', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'POST /automations/1/run': failure(401, 'Unauthenticated.') } })
    await m.press(m.button('Run now: Weekly team review'))
    assert.ok(m.text().includes('Your session has ended.'))
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
  })

  it("names the button by what it shows, with the workflow after it, both when it is free and while it works (a name that does not start with the visible words is not one a voice user can say)", async () => {
    let release: () => void = () => undefined
    const m = await open({ automations: [ACTIVE], answers: { 'POST /automations/1/run': () => new Promise((resolve) => { release = () => resolve({ run_id: 900, created: true, status: 'queued' }) }) } })
    const row = m.k.one('li[data-automation="1"]')!
    const namedByWhatItShows = () => m.buttons(row).filter((b) => b.getAttribute('aria-label') !== null && (b.textContent ?? '').trim() !== '')
      .every((b) => b.getAttribute('aria-label')!.startsWith((b.textContent ?? '').trim().replace(/…$/, '')))
    assert.ok(m.button('Run now: Weekly team review'), 'free')
    assert.ok(namedByWhatItShows(), 'free: every named button starts with its visible text')
    await m.k.act(async () => { m.button('Run now: Weekly team review')!.dispatchEvent(new m.k.w.MouseEvent('click', { bubbles: true, cancelable: true })) })
    await m.k.tick(20)
    const working = m.buttons(row).find((b) => (b.textContent ?? '').trim() === 'Working…')
    assert.ok(working, 'it shows Working…')
    assert.equal(working!.getAttribute('aria-label'), 'Working…: Weekly team review', 'and says the same, then which workflow')
    assert.ok(namedByWhatItShows(), 'working: every named button starts with its visible text')
    release()
    await settle(m)
  })

  it("keeps a key for a press that got no answer only for a short while: a press two minutes later is a new, deliberate run, not the same click (the server would say it had already been started)", async () => {
    // The key's life is measured on a clock that only moves forward (performance.now), which the test moves by hand.
    let clock = 5_000
    const read = mock.method(performance, 'now', () => clock)
    try {
      const seen: string[] = []
      let attempt = 0
      const m = await open({
        automations: [ACTIVE],
        answers: { 'POST /automations/1/run': (call) => { seen.push(String(call.body?.idempotency_key)); attempt += 1; if (attempt === 1) throw new TypeError('Failed to fetch'); return { run_id: 901, created: true, status: 'queued' } } },
      })
      await m.press(m.button('Run now: Weekly team review'))
      assert.ok(m.text().includes('It could not be started. Check your connection and try again.'))

      clock += 119_000
      await m.press(m.button('Run now: Weekly team review'))
      assert.equal(seen[1], seen[0], 'two minutes less a second later it is still the same click')
      assert.ok(m.text().includes('Started.'))
      await disposeAll()

      // The same story, but the person comes back after more than two minutes.
      const later: string[] = []
      let tries = 0
      const w = await open({
        automations: [ACTIVE],
        answers: { 'POST /automations/1/run': (call) => { later.push(String(call.body?.idempotency_key)); tries += 1; if (tries === 1) throw new TypeError('Failed to fetch'); return { run_id: 902, created: true, status: 'queued' } } },
      })
      await w.press(w.button('Run now: Weekly team review'))
      clock += 121_000
      await w.press(w.button('Run now: Weekly team review'))
      assert.equal(later.length, 2)
      assert.notEqual(later[1], later[0], 'after its life the key is gone, so this press is a new run')
    } finally {
      read.mock.restore()
    }
  })

  it('makes a second run for a second deliberate press, and says "already started" only for the same click: the real server counts a key it has seen as the same run', async () => {
    const m = await open({ automations: [ACTIVE] })
    await m.press(m.button('Run now: Weekly team review'))
    assert.ok(m.text().includes('Started. It runs within a minute.'))
    await m.press(m.button('Run now: Weekly team review'))
    const keys = m.calls.filter((c) => c.method === 'POST' && c.path === '/automations/1/run').map((c) => c.body?.idempotency_key)
    assert.equal(keys.length, 2)
    assert.notEqual(keys[0], keys[1])
    assert.ok(!m.text().includes('It had already been started'), 'two deliberate presses are two runs')
  })
})

describe('Workflows tab: Pause, Start again and Archive', () => {
  afterEach(async () => { await disposeAll() })

  const posts = (m: Awaited<ReturnType<typeof open>>, id: number, verb: string) => m.calls.filter((c) => c.method === 'POST' && c.path === `/automations/${id}/${verb}`)

  it('asks before pausing, says what pausing does and leaves alone, and pauses only on yes', async () => {
    const m = await open({ automations: [ACTIVE] })
    await m.openMenu('More actions for Weekly team review')
    await m.k.click(m.menuItem('Pause')!)
    await m.k.tick(30)
    assert.equal(posts(m, 1, 'pause').length, 0, 'nothing is sent until the person answers')
    const ask = m.alertDialog()!.textContent!
    assert.ok(ask.includes('Pause “Weekly team review”?'))
    assert.ok(ask.includes('A run that is already going carries on.'))

    await m.press(m.button('Cancel', m.alertDialog()!))
    assert.equal(posts(m, 1, 'pause').length, 0, 'Cancel sends nothing')

    await m.openMenu('More actions for Weekly team review')
    await m.k.click(m.menuItem('Pause')!)
    await m.k.tick(30)
    await m.press(m.button('Pause', m.alertDialog()!))
    assert.equal(posts(m, 1, 'pause').length, 1)
    assert.ok(m.text().includes('Paused. It will not start by itself until you press Start again.'))
    assert.equal(listCalls(m).length, 2, 'the list is read again')
  })

  it('starts a paused workflow again with no question, and says a schedule does not make up what it missed', async () => {
    const m = await open({ automations: [PAUSED_SCHEDULE, PAUSED] })
    await m.openMenu('More actions for Friday digest')
    await m.k.click(m.menuItem('Start again')!)
    await m.k.tick(30)
    assert.equal(m.alertDialog(), null, 'no question')
    assert.equal(posts(m, 7, 'resume').length, 1)
    assert.ok(m.text().includes('Started again. It does not make up the runs it missed while it was paused.'))

    await m.openMenu('More actions for Birthday notice')
    await m.k.click(m.menuItem('Start again')!)
    await m.k.tick(30)
    assert.ok(m.k.one('li[data-automation="2"]')!.textContent!.includes('Started again.'))
    assert.ok(!m.k.one('li[data-automation="2"]')!.textContent!.includes('does not make up'), 'an event workflow has nothing to make up')
  })

  it('asks before archiving, says it stops for good and keeps its history, and the row leaves the list', async () => {
    const world: World = {
      automations: [ACTIVE, FAILED],
      answers: { 'DELETE /automations/1': () => { world.automations = world.automations!.filter((row) => row.id !== 1); return { id: 1 } } },
    }
    const m = await open(world)
    await m.openMenu('More actions for Weekly team review')
    await m.k.click(m.menuItem('Archive')!)
    await m.k.tick(30)
    assert.equal(m.calls.filter((c) => c.method === 'DELETE').length, 0, 'asked first')
    const ask = m.alertDialog()!.textContent!
    assert.ok(ask.includes('Archive “Weekly team review”?'))
    assert.ok(ask.includes('It stops for good and leaves the list. Its history stays.'))

    await m.press(m.button('Archive', m.alertDialog()!))
    assert.equal(m.calls.filter((c) => c.method === 'DELETE').length, 1)
    assert.ok(m.text().includes('Archived “Weekly team review”. Its history stays.'), 'said above the list, because the row is gone')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['6'])
  })

  it('says the server\'s sentence on the row when a change is refused, and leaves the row as it was', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'POST /automations/1/pause': failure(403, 'You may look at this workflow but not change it.') } })
    await m.openMenu('More actions for Weekly team review')
    await m.k.click(m.menuItem('Pause')!)
    await m.k.tick(30)
    await m.press(m.button('Pause', m.alertDialog()!))
    assert.ok(m.k.one('li[data-automation="1"]')!.textContent!.includes('You may look at this workflow but not change it.'))
    assert.ok(m.k.one('li[data-automation="1"]')!.textContent!.includes('On'))
    assert.equal(listCalls(m).length, 1, 'a refusal for lack of a right says nothing about the list being out of date: it is not read again')
    assert.ok(!m.text().includes('The list has been updated.'))
  })
})

describe('Workflows tab: loading, empty, error and no match', () => {
  afterEach(async () => { await disposeAll() })

  it('shows a skeleton while the first read is out, and then the rows', async () => {
    let release: () => void = () => undefined
    const world: World = { automations: [ACTIVE], answers: { 'GET /automations': () => new Promise((resolve) => { release = () => resolve({ rows: [ACTIVE], total: 1, page: 1, per_page: 25, has_more: false }) }) } }
    const m = await open(world)
    assert.ok(m.k.one('[aria-label="Loading workflows"]'), 'a skeleton')
    assert.equal(m.rows().length, 0)
    release()
    await settle(m)
    assert.equal(m.k.one('[aria-label="Loading workflows"]'), null)
    assert.equal(m.rows().length, 1)
  })

  it('invites a first step when there are no workflows at all, with the one primary button', async () => {
    const m = await open({ automations: [] })
    assert.ok(m.text().includes('No workflows yet'))
    assert.ok(m.text().includes('Nothing here yet. Start from a ready-made workflow.'))
    assert.equal(m.buttons().filter((b) => (b.textContent ?? '').trim() === 'New workflow').length, 2, 'the toolbar button and the invitation')
  })

  it('says the server\'s sentence with a way to try again, and shows the rows once it works', async () => {
    let attempt = 0
    const m = await open({ automations: [ACTIVE], answers: { 'GET /automations': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : { rows: [ACTIVE], total: 1, page: 1, per_page: 25, has_more: false } } } })
    assert.ok(m.text().includes('The workflows could not be loaded'))
    assert.ok(m.text().includes('Something went wrong on our side.'))
    await m.press(m.button('Try again'))
    assert.equal(m.rows().length, 1)
    assert.ok(!m.text().includes('The workflows could not be loaded'))
  })

  it('says a refusal as a calm note with nothing to retry', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'GET /automations': failure(403, 'You may not look at workflows.') } })
    assert.ok(m.text().includes('You cannot see these workflows'), 'expected: m.text().includes(You cannot see these workflows)')
    assert.ok(m.text().includes('You may not look at workflows. Ask an administrator if you need access.'), 'the server\'s sentence, then who to ask')
    assert.ok(!m.text().includes('could not be loaded'), 'a refusal is not a failure')
    assert.equal(m.button('Try again'), null, 'trying again cannot help')
  })

  it('does not call a proxy\'s 403 page a refusal: the server never answered, so it is an ordinary failure with a way to try again and no "ask an administrator"', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'GET /automations': failure(403, 'The server sent a non-JSON response.') } })
    assert.ok(m.text().includes('The workflows could not be loaded'), 'expected: m.text().includes(The workflows could not be loaded)')
    assert.ok(m.button('Try again'), 'it can be tried again')
    assert.ok(!m.text().includes('Ask an administrator'), 'and says nothing of rights')
  })

  it('says "Sign in again", not "Try again", when the session has ended', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'GET /automations': failure(401, 'Unauthenticated.') } })
    assert.ok(m.text().includes('Your session has ended. Sign in again to carry on.'))
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
    assert.equal(m.button('Try again'), null)
  })

  it('does not show a dropped connection as "Failed to fetch"', async () => {
    const m = await open({ automations: [ACTIVE], answers: { 'GET /automations': () => { throw new TypeError('Failed to fetch') } } })
    assert.ok(m.text().includes('The workflows could not be loaded. Check your connection and try again.'))
    assert.ok(!m.text().includes('Failed to fetch'))
  })

  it('says nothing matches, and Clear filters takes the filters out of the address and shows the rows again', async () => {
    const m = await open({ automations: [ACTIVE] }, 'q=zzz')
    assert.ok(m.text().includes('No workflow matches'))
    assert.equal(m.rows().length, 0)
    await m.press(m.buttons().filter((b) => (b.textContent ?? '').trim() === 'Clear filters').pop()!)
    assert.equal(m.router.lastSearch(), '')
    assert.equal(m.rows().length, 1)
  })

  it('says it is good news when "Needs attention" is empty', async () => {
    const m = await open({ automations: [ACTIVE] }, 'status=attention')
    assert.ok(m.text().includes('Nothing needs attention'))
    assert.ok(m.text().includes('No workflow is paused, and none has a last run that failed.'))
  })
})

describe('Workflows tab: filters kept in the address', () => {
  afterEach(async () => { await disposeAll() })

  it('writes the status chip into the address and asks the server for that status', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT] })
    await m.press(m.button('Paused'))
    assert.equal(m.router.lastSearch(), 'status=paused')
    assert.equal(listCalls(m).at(-1)!.query.get('status'), 'paused')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2'])
    assert.equal(m.button('Paused')!.getAttribute('aria-pressed'), 'true')
    assert.equal(m.button('All')!.getAttribute('aria-pressed'), 'false')
    await m.press(m.button('All'))
    assert.equal(m.router.lastSearch(), '', 'the default leaves the address clean')
  })

  it('opens at the filters the address names', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT] }, 'status=draft')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['5'])
    assert.equal(m.button('Drafts')!.getAttribute('aria-pressed'), 'true')
  })

  it('"Needs attention" asks for no status (the server has none for it), reads bigger pages, and keeps only the rows that need it', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, FAILED, DRAFT] })
    await m.press(m.button('Needs attention'))
    const call = listCalls(m).at(-1)!
    assert.equal(call.query.get('status'), null)
    assert.equal(call.query.get('limit'), '100')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['6', '2'], 'the server puts the ones that are on before the paused ones')
    assert.ok(m.text().includes('2 workflows need attention'))
  })

  it('"Needs attention" keeps reading pages until it has something to show', async () => {
    const quiet = Array.from({ length: 100 }, (_, i) => automationRow({ id: 100 + i, name: `Quiet ${i}` }))
    const m = await open({ automations: [...quiet, FAILED] }, 'status=attention')
    assert.equal(listCalls(m).filter((c) => c.query.get('page') !== null).length, 2, 'page 1 had none, so page 2 was read')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['6'])
  })

  it('does not say "nothing needs attention" while workflows it has not read are left: it says so and offers to keep looking', async () => {
    const quiet = Array.from({ length: 1000 }, (_, i) => automationRow({ id: 1000 + i, name: `Quiet ${i}` }))
    const m = await open({ automations: [...quiet, FAILED] }, 'status=attention')
    assert.equal(m.rows().length, 0)
    assert.ok(!m.text().includes('Nothing needs attention'), 'ten pages read is not the whole list')
    assert.ok(m.text().includes('None of the workflows read so far match. Show more to keep looking.'))
    await m.press(m.button('Show more'))
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['6'])
  })

  it('"Only mine" is a switch that writes mine=1 and shows only what this person owns', async () => {
    const mine = automationRow({ id: 10, name: 'My own', owner: { id: ME, name: 'Me' } })
    const someoneElses = automationRow({ id: 11, name: 'Not mine', owner: { id: ME + 4, name: 'Meera Shah' } })
    const m = await open({ automations: [someoneElses, mine] })
    const toggle = m.k.one('input[role="switch"][name="mine"]') as HTMLInputElement
    assert.ok(toggle, 'a switch')
    const labels = Array.from(m.k.w.document.querySelectorAll('label') as NodeListOf<HTMLLabelElement>)
    assert.ok(labels.some((l) => (l.textContent ?? '').includes('Only mine') && l.contains(toggle)), 'with its label')
    await m.k.click(toggle)
    await settle(m)
    assert.equal(m.router.lastSearch(), 'mine=1')
    assert.equal(listCalls(m).at(-1)!.query.get('mine'), '1')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['10'], 'the one owned by someone else is gone')
  })

  it('writes "Who it is for" and "When it starts" into the address, each under a visible label', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED] })
    await m.setValue(m.selectIn('Who it is for')!, 'department')
    await settle(m)
    assert.equal(listCalls(m).at(-1)!.query.get('scope'), 'department')
    await m.setValue(m.selectIn('When it starts')!, 'event')
    await settle(m)
    assert.equal(m.router.lastSearch(), 'scope=department&trigger=event')
    assert.equal(listCalls(m).at(-1)!.query.get('trigger'), 'event')
  })

  it('shows an Area box on the central view, and none on a module\'s screen, which sends its own module and nothing else', async () => {
    const central = await open({ automations: [ACTIVE] })
    assert.ok(central.selectIn('Area'), 'the central view can choose an area')
    await central.setValue(central.selectIn('Area')!, 'hrms')
    await settle(central)
    assert.equal(listCalls(central).at(-1)!.query.get('module'), 'hrms')
    assert.equal(central.router.lastSearch(), 'area=hrms', 'not `module`, which pins the whole page')
    await disposeAll()

    const lms = await open({ automations: [automationRow({ id: 20, module: 'lms', name: 'Learning nudge' }), ACTIVE] }, '', 'lms')
    assert.equal(lms.selectIn('Area'), null, 'the module is fixed and hidden')
    assert.equal(listCalls(lms)[0].query.get('module'), 'lms')
    assert.deepEqual(lms.rows().map((r) => r.getAttribute('data-automation')), ['20'])
    assert.ok(!lms.rows()[0].textContent!.includes('Area:'), 'and not repeated on every row')
  })

  it('searches by name after typing pauses, and writes the search into the address', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED] })
    await m.setValue(m.k.one('input[type="search"]')!, 'birthday')
    await m.k.tick(400)
    assert.equal(m.router.lastSearch(), 'q=birthday')
    assert.equal(listCalls(m).at(-1)!.query.get('q'), 'birthday')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2'])
  })

  it('adds the next page under the rows with "Show more", and says how many there are', async () => {
    const many = Array.from({ length: 30 }, (_, i) => automationRow({ id: 100 + i, name: `Workflow ${i + 1}` }))
    const m = await open({ automations: many })
    assert.equal(m.rows().length, 25)
    assert.ok(m.text().includes('Showing 25 of 30'))
    await m.press(m.button('Show more'))
    assert.equal(listCalls(m).at(-1)!.query.get('page'), '2')
    assert.equal(m.rows().length, 30)
    assert.equal(m.button('Show more'), null, 'nothing more')
    assert.ok(m.text().includes('30 workflows'))
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')).slice(0, 2), ['129', '128'], 'newest first, and the first rows did not move')
  })
})

describe('Workflows tab: one workflow in a drawer', () => {
  afterEach(async () => { await disposeAll() })

  const runs = [
    automationRun({ id: 41, automation: { id: 1, name: 'Weekly team review', module: 'hrms' }, status: 'failed', status_label: 'Failed', reason: 'The department has no head to give the task to.', summary: null, finished_at: at('2026-12-14T03:30:05Z') }),
    automationRun({ id: 40, automation: { id: 1, name: 'Weekly team review', module: 'hrms' } }),
  ]

  async function openDrawer(world: World, id = 1) {
    const m = await open(world)
    const name = m.k.all(`li[data-automation="${id}"] button`)[0]
    await m.press(name)

    return m
  }

  it('shows the sentence, the next five times, the recent runs, the versions and the settings, in words', async () => {
    const m = await openDrawer({ automations: [ACTIVE], runs })
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('Every week on Monday at 9:00 AM (Asia/Kolkata), give each person in the department a task.'))
    assert.ok(text.includes('The next 5 times it runs:'))
    for (const label of ['Mon 21 Dec 2026, 9:00 AM (Asia/Kolkata)', 'Mon 28 Dec 2026, 9:00 AM (Asia/Kolkata)', 'Mon 18 Jan 2027, 9:00 AM (Asia/Kolkata)']) assert.ok(text.includes(label), label)
    assert.ok(text.includes('Recent runs'))
    assert.ok(text.includes('The department has no head to give the task to.'), 'a failed run says why')
    assert.ok(text.includes('Gave 4 people a task'))
    assert.ok(text.includes('Version 2'))
    assert.ok(text.includes('by Asha Rao, Thu 10 Dec 2026, 10:30 AM (Asia/Kolkata)'), 'who and when, in the row\'s zone')
    assert.ok(text.includes('If the last run is still going when the next one is due, the next one is skipped.'))
    assert.ok(text.includes('A step that fails for a reason that may pass is tried again, up to 2 more times.'))
    assert.ok(text.includes('It pauses itself after 5 failed runs in a row.'))
  })

  it('links to Run history for this workflow', async () => {
    const m = await openDrawer({ automations: [ACTIVE], runs })
    assert.equal(m.button('See all in Run history', m.dialog()!)?.getAttribute('href'), '/platform-services/workflow?tab=history&workflow=1')
  })

  it('asked the server for the workflow and for its last five runs, and nothing else', async () => {
    const m = await openDrawer({ automations: [ACTIVE], runs })
    assert.ok(m.calls.some((c) => c.method === 'GET' && c.path === '/automations/1'))
    const asked = m.calls.find((c) => c.path === '/automations/runs')!
    assert.equal(asked.query.get('automation_id'), '1')
    assert.equal(asked.query.get('limit'), '5')
  })

  it('shows what a draft still needs as a list of sentences, never the names of its fields', async () => {
    const m = await openDrawer({
      automations: [DRAFT],
      details: { 5: { problems: { 'steps.0.params.to': 'Choose who this reaches.', name: 'Give it a name.' }, versions: [], is_draft: true, next_runs: [] } },
    }, 5)
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('Still to do'))
    assert.ok(text.includes('Choose who this reaches.'))
    assert.ok(text.includes('Give it a name.'))
    assert.ok(!text.includes('steps.0.params.to'))
    assert.ok(text.includes('It is a draft, so it does not run yet.'))
    assert.ok(text.includes('Nothing has been published yet. It is still a draft.'))
  })

  it('has the same buttons as the row, from the same `can`, and no more', async () => {
    const m = await openDrawer({ automations: [ACTIVE] })
    const names = m.buttons(m.dialog()!).map((b) => (b.textContent ?? '').trim()).filter(Boolean)
    for (const name of ['Close', 'Archive', 'Pause', 'Run now', 'Edit']) assert.ok(names.includes(name), name)
    await disposeAll()

    const look = await openDrawer({ automations: [LOOK_ONLY] }, 3)
    const lookNames = look.buttons(look.dialog()!).map((b) => (b.textContent ?? '').trim()).filter(Boolean)
    for (const name of ['Archive', 'Pause', 'Run now', 'Edit', 'Start again']) assert.ok(!lookNames.includes(name), name)
    assert.ok(lookNames.includes('Close'))
  })

  it('pauses from the drawer after asking, and reads the workflow again so it shows what is now true', async () => {
    const m = await openDrawer({ automations: [ACTIVE] })
    const before = m.calls.filter((c) => c.method === 'GET' && c.path === '/automations/1').length
    await m.press(m.button('Pause', m.dialog()!))
    await m.press(m.button('Pause', m.alertDialog()!))
    assert.equal(m.calls.filter((c) => c.method === 'POST' && c.path === '/automations/1/pause').length, 1)
    assert.equal(m.calls.filter((c) => c.method === 'GET' && c.path === '/automations/1').length, before + 1, 'the workflow was read again')
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('Paused'))
    assert.ok(text.includes('It is paused, so it will not start by itself.'))
    assert.ok(text.includes('Start again'))
  })

  it('says it could not load the workflow, with a way to try again', async () => {
    let attempt = 0
    const m = await openDrawer({ automations: [ACTIVE], answers: { 'GET /automations/1': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : automationDetail() } } })
    assert.ok(m.dialog()!.textContent!.includes('This workflow could not be loaded'))
    await m.press(m.button('Try again', m.dialog()!))
    assert.ok(m.dialog()!.textContent!.includes('The next 5 times it runs:'))
  })
})

describe("Workflows tab: the server's clock, not the visitor's", () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  /** The server says it is 06:00 UTC on 19 December 2026 (11:30 in India). The visitor's computer says something else. */
  const SERVER = Date.parse('2026-12-19T06:00:00Z')
  const onComputerAt = (ms: number) => mock.timers.enable({ apis: ['Date'], now: ms })

  it("does not call a healthy workflow late because the visitor's computer is ten minutes fast: the next run is two minutes ahead on the SERVER's clock", async () => {
    onComputerAt(SERVER + 10 * 60_000)
    const row = automationRow({ id: 1, next_run_at: '2026-12-19T06:02:00Z', last_run: { id: 40, status: 'succeeded', status_label: 'Done', at: '2026-12-19T05:59:30Z' } })
    const m = await open({ automations: [row] }, '', null, { clock: () => SERVER })
    const text = m.rows()[0].textContent!
    assert.ok(text.includes('Next run Sat 19 Dec 2026, 11:32 AM (Asia/Kolkata)'), text)
    assert.ok(!text.includes('Was due'), 'it was not due: the computer is fast')
    assert.ok(text.includes('Last run: Done, just now'), 'and the last run finished half a minute ago on the server')
  })

  it("does not hide a workflow that really is late because the visitor's computer is ten minutes slow", async () => {
    onComputerAt(SERVER - 10 * 60_000)
    const row = automationRow({ id: 1, next_run_at: '2026-12-19T05:30:00Z' })
    const m = await open({ automations: [row] }, '', null, { clock: () => SERVER })
    assert.ok(m.rows()[0].textContent!.includes('Was due Sat 19 Dec 2026, 11:00 AM (Asia/Kolkata) and has not started'), 'thirty minutes late on the server, whatever the computer says')
  })

  it('says "Due now" for a time that has just passed on the server, and not before it has', async () => {
    onComputerAt(SERVER + 3_600_000)
    const m = await open({ automations: [automationRow({ id: 1, next_run_at: '2026-12-19T05:58:00Z' }), automationRow({ id: 2, name: 'Not yet', next_run_at: '2026-12-19T06:01:00Z' })] }, '', null, { clock: () => SERVER })
    assert.ok(m.k.one('li[data-automation="1"]')!.textContent!.includes('Due now'))
    assert.ok(m.k.one('li[data-automation="2"]')!.textContent!.includes('Next run Sat 19 Dec 2026, 11:31 AM (Asia/Kolkata)'))
  })
})

describe('Workflows tab: an action keeps what the person was looking at', () => {
  afterEach(async () => { await disposeAll() })

  const MANY = Array.from({ length: 30 }, (_, i) => automationRow({ id: 101 + i, name: `Workflow ${i + 1}` }))
  const pauseFromMenu = async (m: Awaited<ReturnType<typeof open>>, name: string) => {
    await m.openMenu(`More actions for ${name}`)
    await m.k.click(m.menuItem('Pause')!)
    await m.k.tick(30)
    await m.press(m.button('Pause', m.alertDialog()!))
  }

  it('keeps the two pages the person had loaded when one workflow is paused: it reads both pages again and the list does not collapse to the first', async () => {
    const m = await open({ automations: MANY.map((row) => ({ ...row })) })
    assert.equal(m.rows().length, 25)
    await m.press(m.button('Show more'))
    assert.equal(m.rows().length, 30)
    const before = listCalls(m).length

    // The list is newest first, so the 30th workflow is the first row.
    await pauseFromMenu(m, 'Workflow 30')
    const after = listCalls(m).slice(before)
    assert.deepEqual(after.map((c) => c.query.get('page')).sort(), ['1', '2'], 'both pages were read again, and no more')
    assert.equal(m.rows().length, 30, 'the list kept its thirty rows')
    assert.equal(m.button('Show more'), null, 'and nothing more to show')
    // The server puts a paused workflow after the ones that are on, so the row moved to the end; it is still there, and it still carries what was said about it.
    const moved = m.rows().at(-1)!
    assert.equal(moved.getAttribute('data-automation'), String(MANY[29].id))
    assert.ok(moved.textContent!.includes('Paused. It will not start by itself until you press Start again.'), 'the sentence about the action is on the row')
  })

  it('keeps the pages after Run now too, and after Start again', async () => {
    const world: World = { automations: [...MANY.map((row) => ({ ...row })), automationRow({ id: 140, name: 'Sleeper', status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, can: { edit: true, run: false, pause: true, archive: true } })] }
    const m = await open(world)
    await m.press(m.button('Show more'))
    assert.equal(m.rows().length, 31)
    await m.press(m.button('Run now: Workflow 30'))
    assert.equal(m.rows().length, 31, 'after Run now')
    await m.openMenu('More actions for Sleeper')
    await m.k.click(m.menuItem('Start again')!)
    await m.k.tick(30)
    await m.k.tick(30)
    assert.equal(m.rows().length, 31, 'after Start again')
  })

  it('keeps the drawer open, and its notice, when the workflow is paused from the drawer', async () => {
    const m = await open({ automations: [automationRow({ id: 1 }), automationRow({ id: 2, name: 'Second' })] })
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    await m.press(m.button('Pause', m.dialog()!))
    await m.press(m.button('Pause', m.alertDialog()!))
    assert.ok(m.dialog(), 'the drawer is still open')
    assert.ok(m.dialog()!.textContent!.includes('Paused. It will not start by itself until you press Start again.'), 'with what was said')
    assert.ok(m.dialog()!.textContent!.includes('It is paused, so it will not start by itself.'), 'and what is now true of the workflow')
  })

  it('does not close the drawer under the person when the workflow leaves the list because of a filter: it says so', async () => {
    // "On" is the filter in the address. Pausing the workflow takes it out of "On", so the list no longer holds it.
    const m = await open({ automations: [automationRow({ id: 1 }), automationRow({ id: 2, name: 'Second' })] }, 'status=active')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2', '1'])
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    await m.press(m.button('Pause', m.dialog()!))
    await m.press(m.button('Pause', m.alertDialog()!))

    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2'], 'the list no longer has it')
    assert.ok(m.dialog(), 'but the drawer is still open under the person')
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('It is not in the list now because it no longer matches the filters you chose.'), 'and says why it is not in the list')
    assert.ok(text.includes('Paused'), 'and shows what it is now')
    assert.ok(text.includes('Start again'), 'with the button that fits')

    await m.press(m.button('Close', m.dialog()!))
    assert.equal(m.dialog(), null)
  })

  it('does not say the workflow no longer matches when it is still in the list, moved down', async () => {
    const world: World = { automations: [automationRow({ id: 1, name: 'Old one' }), ...Array.from({ length: 30 }, (_, i) => automationRow({ id: 10 + i, name: `Newer ${i}` }))] }
    const m = await open(world)
    // Workflow 1 is the oldest: on the second page. Open it there, then pause it from the drawer.
    await m.press(m.button('Show more'))
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    await m.press(m.button('Pause', m.dialog()!))
    await m.press(m.button('Pause', m.alertDialog()!))
    assert.ok(m.dialog())
    assert.ok(!m.dialog()!.textContent!.includes('no longer matches'), 'it is still in the list, moved down')
  })

  it('says what happened to a workflow that left the list, on the page, with its name: the row that carried the sentence is gone', async () => {
    const m = await open({ automations: [automationRow({ id: 1 }), automationRow({ id: 2, name: 'Second' })] }, 'status=active')
    await pauseFromMenu(m, 'Weekly team review')
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2'])
    assert.ok(m.text().includes('“Weekly team review”: Paused. It will not start by itself until you press Start again.'))
  })
})

describe('Workflows tab: a refusal that means the row on screen was out of date', () => {
  afterEach(async () => { await disposeAll() })

  /** What somebody else did to the workflow after this list was read: paused it. */
  const pausedBySomeoneElse = (world: World) => {
    const row = world.automations![0]
    world.automations![0] = { ...row, status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, can: { ...row.can, run: false } }
  }

  it('reads the list again when the server says the workflow is not what the row said (409), and says so', async () => {
    const world: World = { automations: [automationRow({ id: 1 })] }
    const m = await open(world)
    pausedBySomeoneElse(world)
    const before = listCalls(m).length
    await m.press(m.button('Run now: Weekly team review'))

    assert.equal(listCalls(m).length, before + 1, 'the list was read again')
    const row = m.k.one('li[data-automation="1"]')!.textContent!
    assert.ok(row.includes('Switch the workflow on before running it. The list has been updated.'), row)
    assert.ok(row.includes('Paused'), 'and the row is the truth now')
    assert.equal(m.button('Run now: Weekly team review'), null, 'with no Run now button for a paused workflow')
  })

  it('reads the list again when the workflow is gone (404), and says so on the page, because the row that would carry the sentence is gone with it', async () => {
    const world: World = { automations: [automationRow({ id: 1 }), automationRow({ id: 2, name: 'Second' })] }
    const m = await open(world)
    world.automations = world.automations!.filter((row) => row.id !== 1)
    const before = listCalls(m).length
    await m.press(m.button('Run now: Weekly team review'))

    assert.equal(listCalls(m).length, before + 1)
    assert.deepEqual(m.rows().map((r) => r.getAttribute('data-automation')), ['2'])
    assert.ok(m.text().includes('“Weekly team review”: There is no such workflow. The list has been updated.'))
  })

  it('does not read the list again after a connection that dropped', async () => {
    const m = await open({ automations: [automationRow({ id: 1 })], answers: { 'POST /automations/1/run': () => { throw new TypeError('Failed to fetch') } } })
    const before = listCalls(m).length
    await m.press(m.button('Run now: Weekly team review'))
    assert.equal(listCalls(m).length, before)
    assert.ok(!m.text().includes('The list has been updated.'))
  })

  it('shows the truth in the drawer too when it is the drawer that pressed the button', async () => {
    const world: World = { automations: [automationRow({ id: 1 })] }
    const m = await open(world)
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    pausedBySomeoneElse(world)
    await m.press(m.button('Run now', m.dialog()!))
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('Switch the workflow on before running it. The list has been updated.'), text)
    assert.ok(text.includes('It is paused, so it will not start by itself.'), 'the drawer read the workflow again')
    assert.equal(m.button('Run now', m.dialog()!), null)
  })
})

describe('Workflows tab: a schedule that has finished', () => {
  afterEach(async () => { await disposeAll() })

  it('says it has finished, not that no time could be worked out, for a once-only schedule that has fired', async () => {
    const row = automationRow({ id: 1, name: 'One-off reminder', next_run_at: null })
    const m = await open({
      automations: [row],
      details: { 1: { next_runs: [], schedule: { next_fire_at: null, last_fire_at: '2026-12-14T03:30:00Z', fired_count: 1, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60, finished: true } } },
    })
    await m.press(m.k.all('li[data-automation="1"] button')[0])
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('It has finished: its last time has passed.'), text)
    assert.ok(!text.includes('No upcoming time could be worked out'))
  })
})

describe('Workflows tab: the question before archiving', () => {
  afterEach(async () => { await disposeAll() })

  it('says that the runs waiting to start AND the runs waiting for a later step are cancelled, which is what the server does', async () => {
    const m = await open({ automations: [automationRow({ id: 1 })] })
    await m.openMenu('More actions for Weekly team review')
    await m.k.click(m.menuItem('Archive')!)
    await m.k.tick(30)
    const ask = m.alertDialog()!.textContent!
    assert.ok(ask.includes('Runs that are waiting to start, and runs that are waiting for a later step, are cancelled.'), ask)
  })
})
