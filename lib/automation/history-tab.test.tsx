import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { at, automationRow, automationRun, runDetail, runStep } from './fixtures'
import { underMachineZone } from './machine-zone'
import { realServer, type RealServerOptions } from './real-server'
import { failure, mountWorld, type AnswerFn, type World } from './screen-kit'

/**
 * Run history in a fake browser: the real tab, rows, run drawer and scaffolds, the real client, and a fake server behind `fetch` that answers in the REAL server's shapes
 * (lib/automation/real-server.ts): the page of runs carries the organisation's `zone` and the server's `now`, and is filtered by status, workflow, module and `from`. "Now" is
 * fixed (Saturday 19 December 2026, 06:00 UTC: 11:30 in India, 1:00 AM in New York) so "Today" and "Yesterday" mean the same thing whenever the tests run.
 */

const NOW = '2026-12-19T06:00:00Z'
const WORKFLOW = { id: 1, name: 'Weekly team review', module: 'hrms' }

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) }) })

async function open(world: World, search = '', moduleKey: 'lms' | null = null, server: RealServerOptions = {}) {
  const m = await mountWorld(realServer(world, server), search)
  const { HistoryTab } = await import('../../app/platform-services/workflow/engine/HistoryTab')
  await m.k.render(m.router.wrap(m.k.h(HistoryTab, { moduleKey })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  return m
}

const settle = async (m: Awaited<ReturnType<typeof open>>) => { for (let i = 0; i < 3; i += 1) await m.k.tick(30) }
const runCalls = (m: Awaited<ReturnType<typeof open>>) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations/runs')
const ids = (m: Awaited<ReturnType<typeof open>>) => m.runRows().map((r) => Number(r.getAttribute('data-run')))
const headings = (m: Awaited<ReturnType<typeof open>>) => m.k.all('h3').map((h) => h.textContent)

describe('Run history: the list', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const india = [
    automationRun({ id: 3, created_at: at('2026-12-18T20:00:00Z'), finished_at: at('2026-12-18T20:00:04Z') }),
    automationRun({ id: 2, created_at: at('2026-12-18T04:00:00Z'), finished_at: at('2026-12-18T04:00:04Z') }),
    automationRun({ id: 1, created_at: at('2026-12-17T10:00:00Z'), finished_at: at('2026-12-17T10:00:04Z') }),
  ]

  it('groups runs under the day of the ORGANISATION\'s calendar: for an office in India, 01:30 on the 19th is Today', async () => {
    const m = await open({ runs: india })
    assert.deepEqual(headings(m), ['Today', 'Yesterday', 'Thu 17 Dec'])
    assert.deepEqual(m.runRows().map((r) => r.getAttribute('data-run')), ['3', '2', '1'])
    const today = m.k.all('section').find((s) => s.querySelector('h3')?.textContent === 'Today')!
    assert.deepEqual(Array.from(today.querySelectorAll('li[data-run]')).map((li) => li.getAttribute('data-run')), ['3'])
  })

  it('groups the very same instants differently for an office in New York, because its days end at other moments', async () => {
    const ny = [
      automationRun({ id: 3, created_at: at('2026-12-18T20:00:00Z', 'America/New_York') }),
      automationRun({ id: 2, created_at: at('2026-12-18T04:00:00Z', 'America/New_York') }),
      automationRun({ id: 1, created_at: at('2026-12-17T10:00:00Z', 'America/New_York') }),
    ]
    const m = await open({ runs: ny }, '', null, { zone: 'America/New_York' })
    assert.deepEqual(headings(m), ['Yesterday', 'Thu 17 Dec'])
    const thursday = m.k.all('section').find((s) => s.querySelector('h3')?.textContent === 'Thu 17 Dec')!
    assert.deepEqual(Array.from(thursday.querySelectorAll('li[data-run]')).map((li) => li.getAttribute('data-run')), ['2', '1'], 'runs 2 and 1 share a New York day')
  })

  it('groups by the zone the SERVER used, whatever the zone of the machine running the browser', async () => {
    // `underMachineZone` fails when the machine's zone did not really change, so this cannot pass for the wrong reason.
    await underMachineZone(async () => {
      const m = await open({ runs: india })
      assert.deepEqual(headings(m), ['Today', 'Yesterday', 'Thu 17 Dec'])
    })
  })

  it("learns the organisation's zone from the page of runs, and never fetches the whole catalogue just to ask for it", async () => {
    // At 06:00 UTC it is 22:00 on the 18th in Los Angeles and 11:30 on the 19th in India. The page of runs says Los Angeles; the registry (which the screen must not read) says India.
    const la = [
      automationRun({ id: 3, created_at: at('2026-12-19T03:00:00Z', 'America/Los_Angeles') }),
      automationRun({ id: 2, created_at: at('2026-12-18T10:00:00Z', 'America/Los_Angeles') }),
      automationRun({ id: 1, created_at: at('2026-12-17T10:00:00Z', 'America/Los_Angeles') }),
    ]
    const m = await open({ runs: la, registry: { timezone: 'Asia/Kolkata' } }, '', null, { zone: 'America/Los_Angeles' })
    assert.equal(m.calls.filter((c) => c.path === '/automations/registry').length, 0, 'the registry was not read')
    assert.deepEqual(headings(m), ['Today', 'Yesterday'], 'today is the 18th, where the page says the organisation is')
  })

  it("writes plain dates, never \"Today\", when the page of runs does not say the organisation's zone", async () => {
    const m = await open({ runs: india }, '', null, { zone: null })
    assert.deepEqual(headings(m), ['Sat 19 Dec 2026', 'Fri 18 Dec 2026', 'Thu 17 Dec 2026'], 'full dates: "Today" would be a guess')
    assert.equal(m.runRows().length, 3, 'the runs are still shown')
  })

  it('says for each run: the workflow, what happened in a word, why it ran, when it finished, and how it went', async () => {
    const run = automationRun({
      id: 9, automation: WORKFLOW, status: 'failed', status_label: 'Failed', why: 'It was due at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).',
      reason: 'The department has no head to give the task to.', summary: null, created_at: at('2026-12-19T03:00:00Z'), finished_at: at('2026-12-19T03:00:03Z'),
    })
    const m = await open({ runs: [run] })
    const text = m.k.one('li[data-run="9"]')!.textContent!
    assert.ok(text.includes('Weekly team review'))
    assert.ok(text.includes('Failed'))
    assert.ok(text.includes('It was due at Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata).'), 'the server\'s own `why`')
    assert.ok(text.includes('The department has no head to give the task to.'), 'the reason')
    assert.ok(text.includes('Finished Sat 19 Dec 2026, 8:30 AM (Asia/Kolkata)'), 'the server\'s own label')
  })

  it('says what a run that is still going will do next, instead of a finish time it does not have', async () => {
    const run = automationRun({ id: 9, status: 'waiting', status_label: 'Waiting', finished_at: null, summary: null, next: 'It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).', created_at: at('2026-12-19T03:00:00Z') })
    const m = await open({ runs: [run] })
    const text = m.k.one('li[data-run="9"]')!.textContent!
    assert.ok(text.includes('Waiting'))
    assert.ok(text.includes('It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).'))
    assert.ok(!text.includes('Finished'))
  })

  it('uses no word a person who has never seen this screen should have to know, with the sentences the server really writes in the list and in the drawer', async () => {
    // The sentences below are the ones the real server writes today (RunPresenter): a run waiting for its next step, a run waiting to start, a step asleep until a time, a run
    // stopped by hand. They are in the fixture so that the check has something to bite on: the older server wrote "Waiting until ... UTC." and "...at the next clock tick."
    const created = at('2026-12-19T03:00:00Z')
    const waiting = automationRun({ id: 12, status: 'waiting', status_label: 'Waiting', finished_at: null, summary: null, next: 'It will carry on at Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata).', can_cancel: true, created_at: created })
    const queued = automationRun({ id: 11, status: 'queued', status_label: 'Waiting to start', trigger_kind: 'manual', why: 'Asha Rao pressed Run.', started_at: null, finished_at: null, duration_seconds: null, summary: null, next: 'It will start within a minute.', can_cancel: true, created_at: created })
    const cancelled = automationRun({ id: 10, status: 'cancelled', status_label: 'Cancelled', summary: null, reason: 'Cancelled by hand.', created_at: created })
    const asleep = runDetail({ ...waiting, steps: [runStep({ key: 's1', status: 'waiting', status_label: 'Waiting', result: 'Waiting until Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata).', finished_at: null, records_affected: 0 })] })
    const m = await open({ runs: [waiting, queued, cancelled, ...india], runDetails: { 12: asleep } })
    await m.press(m.buttonStarting('Open this run', m.k.one('li[data-run="12"]')!))
    const text = m.text()
    for (const said of ['It will start within a minute.', 'Cancelled by hand.', 'Waiting until Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata).', 'It will carry on at Fri 18 Dec 2026, 4:00 PM (Asia/Kolkata).']) assert.ok(text.includes(said), said)
    for (const banned of ['cron', 'UTC', 'tick', 'dedupe', 'idempotent', 'lease', 'claim', 'payload', 'webhook', 'endpoint', 'JSON', 'slug', 'enum', 'N/A', 'trigger', 'scope']) {
      assert.ok(!new RegExp(`\\b${banned}\\b`, 'i').test(text), banned)
    }
  })

  it('adds the next page under the runs with "Show more"', async () => {
    const many = Array.from({ length: 30 }, (_, i) => automationRun({ id: 100 + i, created_at: at('2026-12-19T03:00:00Z') }))
    const m = await open({ runs: many })
    assert.equal(m.runRows().length, 25)
    await m.press(m.button('Show more'))
    assert.equal(runCalls(m).at(-1)!.query.get('page'), '2')
    assert.equal(m.runRows().length, 30)
    assert.equal(m.button('Show more'), null)
    assert.deepEqual(ids(m).slice(0, 2), [129, 128], 'newest first, and the first rows did not move')
  })
})

describe('Run history: the outcome chips', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const failed = (id: number) => automationRun({ id, status: 'failed', status_label: 'Failed', reason: 'It stopped.', created_at: at('2026-12-19T03:00:00Z') })
  const missed = (id: number) => automationRun({ id, status: 'missed', status_label: 'Missed', reason: 'The clock was not running.', created_at: at('2026-12-19T03:00:00Z') })
  const done = (id: number) => automationRun({ id, created_at: at('2026-12-19T03:00:00Z') })

  it('"Needs attention" is TWO statuses, asked for with two calls and merged newest first', async () => {
    const m = await open({ runs: [done(5), failed(4), missed(3), done(2), failed(1)] })
    await m.press(m.button('Needs attention'))
    const asked = runCalls(m).slice(-2)
    assert.deepEqual(asked.map((c) => c.query.get('status')).sort(), ['failed', 'missed'])
    assert.deepEqual(ids(m), [4, 3, 1], 'both statuses, interleaved by id, and the done runs left out')
    assert.equal(m.router.lastSearch(), 'outcome=attention')
    assert.equal(m.button('Needs attention')!.getAttribute('aria-pressed'), 'true')
  })

  it('"Running and waiting" is THREE statuses', async () => {
    // A run that is still going has no finish time: the first version of these fixtures gave them one, which no server sends.
    const going = { finished_at: null, summary: null, duration_seconds: null }
    const m = await open({ runs: [done(5), automationRun({ id: 4, status: 'running', status_label: 'Running', ...going }), automationRun({ id: 3, status: 'queued', status_label: 'Waiting to start', ...going }), automationRun({ id: 2, status: 'waiting', status_label: 'Waiting', ...going })] })
    await m.press(m.button('Running and waiting'))
    assert.deepEqual(runCalls(m).slice(-3).map((c) => c.query.get('status')).sort(), ['queued', 'running', 'waiting'])
    assert.deepEqual(ids(m), [4, 3, 2])
  })

  it('"Done" and "Skipped" are one status each, and "All" asks for no status', async () => {
    const m = await open({ runs: [done(3), automationRun({ id: 2, status: 'skipped', status_label: 'Skipped', reason: 'The previous run was still going.' }), failed(1)] })
    assert.equal(runCalls(m)[0].query.get('status'), null)
    await m.press(m.button('Done'))
    assert.equal(runCalls(m).at(-1)!.query.get('status'), 'succeeded')
    assert.deepEqual(ids(m), [3])
    await m.press(m.button('Skipped'))
    assert.equal(runCalls(m).at(-1)!.query.get('status'), 'skipped')
    assert.deepEqual(ids(m), [2])
  })

  it('does not put a run in the wrong place when one status has more pages: the run it might belong above waits until it is read', async () => {
    const lots = Array.from({ length: 30 }, (_, i) => failed(200 - i))
    const few = [missed(100), missed(99), missed(98)]
    const m = await open({ runs: [...lots, ...few] }, 'outcome=attention')
    assert.equal(m.runRows().length, 25, 'only the failed page: the 3 missed runs are older than failed runs not yet read')
    assert.ok(!ids(m).some((id) => id < 100))
    assert.ok(m.button('Show more'), 'there is more')
    const before = ids(m)

    await m.press(m.button('Show more'))
    assert.equal(m.runRows().length, 33)
    assert.deepEqual(ids(m).slice(0, before.length), before, 'what was shown stays exactly where it was')
    assert.deepEqual(ids(m).slice(-3), [100, 99, 98], 'the missed runs now come last, in their right place')
    assert.equal(m.button('Show more'), null)
  })
})

describe('Run history: the workflow, the range and the module', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('picks a workflow by name and asks the server for that workflow\'s runs', async () => {
    const other = automationRow({ id: 2, name: 'Birthday notice' })
    const m = await open({ automations: [automationRow({ id: 1 }), other], runs: [automationRun({ id: 2, automation: { id: 2, name: 'Birthday notice', module: 'hrms' } }), automationRun({ id: 1, automation: WORKFLOW })] })
    const picker = m.selectIn('Workflow')!
    assert.deepEqual(Array.from((picker as HTMLSelectElement).options).map((o) => o.textContent), ['All workflows', 'Birthday notice', 'Weekly team review'], 'by name, in order')
    await m.setValue(picker, '2')
    await settle(m)
    assert.equal(m.router.lastSearch(), 'workflow=2')
    assert.equal(runCalls(m).at(-1)!.query.get('automation_id'), '2')
    assert.deepEqual(ids(m), [2])
  })

  it('opens already filtered to the workflow a link names, and shows its name even if it is not among the first hundred', async () => {
    const m = await open({ automations: [automationRow({ id: 1 })], runs: [automationRun({ id: 7, automation: { id: 77, name: 'Far away', module: 'hrms' } })], answers: { 'GET /automations/77': automationRow({ id: 77, name: 'Far away' }) } }, 'workflow=77')
    assert.equal(runCalls(m)[0].query.get('automation_id'), '77')
    const picker = m.selectIn('Workflow') as HTMLSelectElement
    assert.equal(picker.options[picker.selectedIndex].textContent, 'Far away')
  })

  it('names a workflow the person cannot see plainly, instead of a number', async () => {
    const m = await open({ automations: [], runs: [] }, 'workflow=404')
    const picker = m.selectIn('Workflow') as HTMLSelectElement
    assert.equal(picker.options[picker.selectedIndex].textContent, 'A workflow you cannot see')
  })

  it('starts "Today" at midnight on the ORGANISATION\'s clock: 18:30 the evening before, for an office in India', async () => {
    const m = await open({ runs: [automationRun({ id: 3, created_at: at('2026-12-18T20:00:00Z') }), automationRun({ id: 2, created_at: at('2026-12-18T04:00:00Z') })] })
    await m.press(m.button('Today'))
    assert.equal(m.router.lastSearch(), 'range=today')
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-18T18:30:00Z')
    assert.deepEqual(ids(m), [3], 'run 2 was yesterday for the organisation, though it was only 26 hours ago')
  })

  it('starts "Last 7 days" at the start of the day six days back, and "Last 30 days" 29 back', async () => {
    const m = await open({ runs: [automationRun({ id: 1 })] })
    await m.press(m.button('Last 7 days'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-12T18:30:00Z')
    await m.press(m.button('Last 30 days'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-11-19T18:30:00Z')
    await m.press(m.button('Any time'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), null)
    assert.equal(m.router.lastSearch(), '')
  })

  it("reads the organisation's zone from the first page of runs, so choosing a range after the list is shown costs no extra call and never touches the registry", async () => {
    const m = await open({ runs: [automationRun({ id: 1 })] })
    assert.equal(runCalls(m).length, 1)
    await m.press(m.button('Today'))
    assert.equal(runCalls(m).length, 2, 'one call for the range: the zone was already known')
    assert.equal(m.calls.filter((c) => c.path === '/automations/registry').length, 0)
  })

  it('with a range in the address and nothing read yet, asks for ONE run first to learn the zone, and then reads with the range', async () => {
    const m = await open({ runs: [automationRun({ id: 1, created_at: at('2026-12-19T03:00:00Z') })] }, 'range=today')
    const reads = runCalls(m)
    assert.equal(reads.length, 2)
    assert.equal(reads[0].query.get('limit'), '1', 'the smallest page there is')
    assert.equal(reads[0].query.get('from'), null, 'with no range: the range cannot be worked out yet')
    assert.equal(reads[1].query.get('from'), '2026-12-18T18:30:00Z')
    assert.equal(m.calls.filter((c) => c.path === '/automations/registry').length, 0)
    assert.equal(m.runRows().length, 1)
  })

  it('says it could not load, with a way to try again, when the page that tells the zone cannot be read; and reads with the range once it can', async () => {
    const world: World = { runs: [automationRun({ id: 1, created_at: at('2026-12-19T03:00:00Z') })] }
    realServer(world)
    const real = world.answers!['GET /automations/runs'] as AnswerFn
    let attempt = 0
    world.answers!['GET /automations/runs'] = (call) => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : real(call) }
    const m = await open(world, 'range=today')
    assert.ok(m.text().includes('The run history could not be loaded'))
    assert.ok(m.text().includes('Something went wrong on our side.'))
    assert.equal(runCalls(m).length, 1, 'no call is made with a guess for "midnight"')
    await m.press(m.button('Try again'))
    assert.equal(m.runRows().length, 1)
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-18T18:30:00Z')
  })

  it('works the start of "Today" out again each time it reads: after midnight, Refresh asks for the new day and not the one that was chosen', async () => {
    const m = await open({ runs: [automationRun({ id: 1 })] })
    await m.press(m.button('Today'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-18T18:30:00Z')
    mock.timers.tick(24 * 3_600_000)
    await m.press(m.button('Refresh the list'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-19T18:30:00Z', "the start of the next day, in the organisation's zone")
  })

  it("counts \"Today\" from the SERVER's clock, not from the visitor's: a computer that is a day wrong does not move the range", async () => {
    mock.timers.reset()
    mock.timers.enable({ apis: ['Date'], now: Date.parse(NOW) + 24 * 3_600_000 })
    const m = await open({ runs: [automationRun({ id: 1 })] }, '', null, { clock: () => Date.parse(NOW) })
    await m.press(m.button('Today'))
    assert.equal(runCalls(m).at(-1)!.query.get('from'), '2026-12-18T18:30:00Z', 'it is still the 19th on the server')
  })

  it("on a module's screen asks the SERVER for that module's runs, once, and shows what it sends: nothing is filtered or read further here", async () => {
    const elsewhere = Array.from({ length: 30 }, (_, i) => automationRun({ id: 200 - i, automation: { id: 1, name: 'HR thing', module: 'hrms' } }))
    const mine = [automationRun({ id: 50, automation: { id: 9, name: 'Learning nudge', module: 'lms' } }), automationRun({ id: 49, automation: { id: 9, name: 'Learning nudge', module: 'lms' } })]
    const m = await open({ runs: [...elsewhere, ...mine] }, '', 'lms')
    assert.equal(runCalls(m).length, 1, 'one read: the server already left the other modules out')
    assert.equal(runCalls(m)[0].query.get('module'), 'lms')
    assert.deepEqual(ids(m), [50, 49])
    assert.ok(!m.text().includes('HR thing'))
  })

  it('sends the module with every page, and with every status of a chip that is several statuses', async () => {
    const lms = (id: number, status: 'failed' | 'missed') => automationRun({ id, status, status_label: status === 'failed' ? 'Failed' : 'Missed', reason: 'It stopped.', automation: { id: 9, name: 'Learning nudge', module: 'lms' } })
    const many = Array.from({ length: 30 }, (_, i) => lms(300 - i, 'failed'))
    const m = await open({ runs: [...many, lms(100, 'missed')] }, 'outcome=attention', 'lms')
    assert.ok(runCalls(m).length >= 2)
    assert.ok(runCalls(m).every((c) => c.query.get('module') === 'lms'), 'every call names the module')
    await m.press(m.button('Show more'))
    assert.ok(runCalls(m).every((c) => c.query.get('module') === 'lms'), 'and so does every call after Show more')
  })

  it("does not hide a workflow's runs behind the module filter when that workflow was asked for by name: it asks for the workflow and for no module", async () => {
    const m = await open({ runs: [automationRun({ id: 5, automation: { id: 1, name: 'HR thing', module: 'hrms' } })] }, 'workflow=1', 'lms')
    assert.equal(runCalls(m)[0].query.get('automation_id'), '1')
    assert.equal(runCalls(m)[0].query.get('module'), null)
    assert.deepEqual(ids(m), [5])
  })

  it('sends no module on the central view', async () => {
    const m = await open({ runs: [automationRun({ id: 5 })] })
    assert.equal(runCalls(m)[0].query.get('module'), null)
  })
})

describe('Run history: loading, empty, error and no match', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('shows a skeleton while the first read is out', async () => {
    let release: () => void = () => undefined
    const m = await open({ runs: [automationRun({ id: 1 })], answers: { 'GET /automations/runs': () => new Promise((resolve) => { release = () => resolve({ rows: [], total: 0, page: 1, per_page: 25, has_more: false }) }) } })
    assert.ok(m.k.one('[aria-label="Loading runs"]'))
    release()
    await settle(m)
    assert.equal(m.k.one('[aria-label="Loading runs"]'), null)
  })

  it('teaches when nothing has ever run', async () => {
    const m = await open({ runs: [] })
    assert.ok(m.text().includes('Nothing has run yet'))
    assert.ok(m.text().includes('Turn a workflow on, or press Run now on one, and its runs appear here.'))
  })

  it('says nothing matches when filters hide everything, and Clear filters brings the runs back', async () => {
    const m = await open({ runs: [automationRun({ id: 1 })] }, 'outcome=skipped')
    assert.ok(m.text().includes('No runs match'))
    await m.press(m.buttons().filter((b) => (b.textContent ?? '').trim() === 'Clear filters').pop()!)
    assert.equal(m.router.lastSearch(), '')
    assert.equal(m.runRows().length, 1)
  })

  it('says it is good news when nothing needs attention', async () => {
    const m = await open({ runs: [automationRun({ id: 1 })] }, 'outcome=attention')
    assert.ok(m.text().includes('Nothing needs attention'))
    assert.ok(m.text().includes('No run has failed or been missed.'))
  })

  it('says the server\'s sentence with a way to try again', async () => {
    let attempt = 0
    const m = await open({ runs: [automationRun({ id: 1 })], answers: { 'GET /automations/runs': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : { rows: [automationRun({ id: 1 })], total: 1, page: 1, per_page: 25, has_more: false } } } })
    assert.ok(m.text().includes('The run history could not be loaded'))
    assert.ok(m.text().includes('Something went wrong on our side.'))
    await m.press(m.button('Try again'))
    assert.equal(m.runRows().length, 1)
  })

  it('says "Sign in again" when the session has ended', async () => {
    const m = await open({ runs: [], answers: { 'GET /automations/runs': failure(401, 'Unauthenticated.') } })
    assert.ok(m.text().includes('Your session has ended. Sign in again to carry on.'))
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
  })
})

describe('Run history: one run in a drawer', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const FAILED = automationRun({ id: 30, automation: WORKFLOW, status: 'failed', status_label: 'Failed', reason: 'The department has no head to give the task to.', can_retry: true, summary: null, created_at: at('2026-12-19T03:00:00Z') })
  const FAILED_DETAIL = runDetail({
    ...FAILED,
    steps: [
      runStep({ key: 's1', sentence: 'Tell the department head', status: 'succeeded', status_label: 'Done', result: 'Told 1 person.', records_affected: 1 }),
      runStep({ key: 's2', sentence: 'Give each person in the department a task', status: 'failed', status_label: 'Failed', result: null, error: 'The department has no head to give the task to.', records_affected: 0 }),
      runStep({ key: 's3', sentence: 'Wait a day', status: 'pending', status_label: 'Not started', result: null, records_affected: 0, started_at: null, finished_at: null }),
    ],
  })
  const GOING = automationRun({ id: 31, status: 'waiting', status_label: 'Waiting', can_cancel: true, finished_at: null, summary: null, next: 'It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).', created_at: at('2026-12-19T03:00:00Z') })
  const FINISHED = automationRun({ id: 32, created_at: at('2026-12-19T03:00:00Z') })

  async function openRun(id: number, world: World) {
    const m = await open(world)
    await m.press(m.buttonStarting('Open this run', m.k.one(`li[data-run="${id}"]`)!))

    return m
  }

  it('shows why it ran, the steps as a list with a word each, and a failed step\'s plain sentence', async () => {
    const m = await openRun(30, { runs: [FAILED], runDetails: { 30: FAILED_DETAIL } })
    const text = m.dialog()!.textContent!
    assert.ok(text.includes('It was due at Mon 14 Dec 2026, 9:00 AM (Asia/Kolkata).'))
    const steps = m.k.all('[role="dialog"] ol > li')
    assert.equal(steps.length, 3)
    assert.ok(steps[0].textContent!.includes('Tell the department head') && steps[0].textContent!.includes('Done') && steps[0].textContent!.includes('Told 1 person.'))
    assert.ok(steps[0].textContent!.includes('Reached 1 person'))
    assert.ok(steps[1].textContent!.includes('Failed'))
    assert.ok(steps[1].textContent!.includes('The department has no head to give the task to.'), 'a failed step says what went wrong in one plain sentence')
    assert.ok(steps[2].textContent!.includes('Not started'))
    assert.ok(!/\b(exception|stack|sql|trace|null|undefined)\b/i.test(text), 'nothing technical')
  })

  it('says when a step that failed will try again', async () => {
    const detail = runDetail({ ...FAILED, status: 'running', status_label: 'Running', can_retry: false, steps: [runStep({ key: 's1', status: 'retry_wait', status_label: 'Will try again', result: null, error: 'The service did not answer.', next_attempt_at: at('2026-12-19T06:05:00Z') })] })
    const m = await openRun(30, { runs: [FAILED], runDetails: { 30: detail } })
    assert.ok(m.dialog()!.textContent!.includes('It will try again at Sat 19 Dec 2026, 11:35 AM (Asia/Kolkata).'))
  })

  it('offers Try again for a run that failed, says it can be done up to five times by hand, and never Cancel', async () => {
    const m = await openRun(30, { runs: [FAILED], runDetails: { 30: FAILED_DETAIL } })
    const names = m.buttons(m.dialog()!).map((b) => (b.textContent ?? '').trim()).filter(Boolean)
    assert.ok(names.includes('Try again'))
    assert.ok(!names.includes('Cancel run'))
    assert.ok(m.dialog()!.textContent!.includes('You can do this up to five times by hand.'))
  })

  it('offers Cancel run for a run that is still going, and the server\'s words about what happens next, and never Try again', async () => {
    const m = await openRun(31, { runs: [GOING], runDetails: { 31: runDetail({ ...GOING, steps: [] }) } })
    const names = m.buttons(m.dialog()!).map((b) => (b.textContent ?? '').trim()).filter(Boolean)
    assert.ok(names.includes('Cancel run'))
    assert.ok(!names.includes('Try again'))
    assert.ok(m.dialog()!.textContent!.includes('It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).'))
    assert.ok(!m.dialog()!.textContent!.includes('up to five times'))
  })

  it('offers neither for a run that finished, whatever else it shows', async () => {
    const m = await openRun(32, { runs: [FINISHED], runDetails: { 32: runDetail({ ...FINISHED }) } })
    const names = m.buttons(m.dialog()!).map((b) => (b.textContent ?? '').trim()).filter(Boolean)
    assert.ok(!names.includes('Try again') && !names.includes('Cancel run'))
    assert.ok(names.includes('Close'))
  })

  it('asks before stopping a run, says what stays done, and stops it only on yes', async () => {
    const m = await openRun(31, { runs: [GOING], runDetails: { 31: runDetail({ ...GOING, steps: [] }) } })
    await m.press(m.button('Cancel run', m.dialog()!))
    assert.equal(m.calls.filter((c) => c.path === '/automations/runs/31/cancel').length, 0, 'asked first')
    assert.ok(m.alertDialog()!.textContent!.includes('Stop this run?'))
    assert.ok(m.alertDialog()!.textContent!.includes('What it has already done stays done.'))
    await m.press(m.button('Cancel', m.alertDialog()!))
    assert.equal(m.calls.filter((c) => c.path === '/automations/runs/31/cancel').length, 0, 'Cancel sends nothing')

    await m.press(m.button('Cancel run', m.dialog()!))
    await m.press(m.button('Stop this run', m.alertDialog()!))
    assert.equal(m.calls.filter((c) => c.path === '/automations/runs/31/cancel').length, 1)
    assert.ok(m.dialog()!.textContent!.includes('Stopped. It will not do any more steps.'))
  })

  it('asks before trying a run again, tries it, reads the list again, and keeps the drawer open though the run left "Needs attention"', async () => {
    const world: World = { runs: [FAILED], runDetails: { 30: FAILED_DETAIL }, answers: { 'POST /automations/runs/30/retry': () => { world.runs = []; return { run_id: 30, status: 'queued' } } } }
    const m = await open(world, 'outcome=attention')
    await m.press(m.buttonStarting('Open this run', m.k.one('li[data-run="30"]')!))
    const listReads = runCalls(m).length
    await m.press(m.button('Try again', m.dialog()!))
    assert.ok(m.alertDialog()!.textContent!.includes('Try this run again?'))
    assert.equal(m.calls.filter((c) => c.path === '/automations/runs/30/retry').length, 0, 'asked first')
    await m.press(m.button('Try again', m.alertDialog()!))
    assert.equal(m.calls.filter((c) => c.path === '/automations/runs/30/retry').length, 1)
    assert.ok(runCalls(m).length > listReads, 'the list was read again')
    assert.equal(m.runRows().length, 0, 'the run is no longer under "Needs attention"')
    assert.ok(m.dialog(), 'but the drawer is still open under the person')
    assert.ok(m.dialog()!.textContent!.includes('Trying again. It runs within a minute.'))
  })

  it('says the server\'s sentence when it refuses, in the drawer', async () => {
    const m = await openRun(30, { runs: [FAILED], runDetails: { 30: FAILED_DETAIL }, answers: { 'POST /automations/runs/30/retry': failure(409, 'Switch the workflow on before trying this run again.') } })
    await m.press(m.button('Try again', m.dialog()!))
    await m.press(m.button('Try again', m.alertDialog()!))
    assert.ok(m.dialog()!.textContent!.includes('Switch the workflow on before trying this run again.'))
  })

  it('says it could not load the run, with a way to try again', async () => {
    let attempt = 0
    const m = await openRun(30, { runs: [FAILED], answers: { 'GET /automations/runs/30': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : FAILED_DETAIL } } })
    assert.ok(m.dialog()!.textContent!.includes('This run could not be loaded'))
    await m.press(m.button('Try again', m.dialog()!))
    assert.equal(m.k.all('[role="dialog"] ol > li').length, 3)
  })

  it('keeps the two pages the person had loaded when a run is stopped from the drawer, and keeps the drawer open', async () => {
    const many = Array.from({ length: 30 }, (_, i) => automationRun({ id: 100 + i, created_at: at('2026-12-19T03:00:00Z') }))
    // The newest run is still waiting for its next step, so it can be stopped.
    many[29] = automationRun({ id: 129, status: 'waiting', status_label: 'Waiting', can_cancel: true, finished_at: null, summary: null, next: 'It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).', created_at: at('2026-12-19T03:00:00Z') })
    const m = await open({ runs: many, runDetails: { 129: runDetail({ ...many[29], steps: [] }) } })
    await m.press(m.button('Show more'))
    assert.equal(m.runRows().length, 30)
    const before = runCalls(m).length
    await m.press(m.buttonStarting('Open this run', m.k.one('li[data-run="129"]')!))
    await m.press(m.button('Cancel run', m.dialog()!))
    await m.press(m.button('Stop this run', m.alertDialog()!))

    assert.deepEqual(runCalls(m).slice(before).map((c) => c.query.get('page')).sort(), ['1', '2'], 'both pages were read again, and no more')
    assert.equal(m.runRows().length, 30, 'the list kept its thirty runs')
    assert.ok(m.dialog(), 'and the drawer is still open')
    assert.ok(m.dialog()!.textContent!.includes('Stopped. It will not do any more steps.'))
  })

  it('shows what a run is now, in the list, after it was stopped: the list was read again and the run is the one the server has', async () => {
    const going = automationRun({ id: 31, status: 'waiting', status_label: 'Waiting', can_cancel: true, finished_at: null, summary: null, next: 'It will carry on at Sun 20 Dec 2026, 9:00 AM (Asia/Kolkata).', created_at: at('2026-12-19T03:00:00Z') })
    const m = await open({ runs: [going], runDetails: { 31: runDetail({ ...going, steps: [] }) } })
    await m.press(m.buttonStarting('Open this run', m.k.one('li[data-run="31"]')!))
    await m.press(m.button('Cancel run', m.dialog()!))
    await m.press(m.button('Stop this run', m.alertDialog()!))
    const row = m.k.one('li[data-run="31"]')!.textContent!
    assert.ok(row.includes('Cancelled'), row)
    assert.ok(row.includes('Cancelled by hand.'), 'the sentence the server wrote for a run stopped by hand')
  })
})

describe("Run history: at the start of the organisation's next day", () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('reads again by itself, so a screen left open overnight does not go on calling yesterday "Today"', async () => {
    // Time is moved by hand here: the clock and setTimeout are fake, React is flushed with act and macrotasks that are not timers. 06:00 UTC is 11:30 in India: the next day
    // starts 12 and a half hours later.
    mock.timers.reset()
    mock.timers.enable({ apis: ['Date', 'setTimeout'], now: Date.parse(NOW) })
    const world: World = { runs: [automationRun({ id: 1, created_at: at('2026-12-19T03:00:00Z'), finished_at: at('2026-12-19T03:00:04Z') })] }
    const m = await mountWorld(realServer(world), '')
    const { HistoryTab } = await import('../../app/platform-services/workflow/engine/HistoryTab')
    const flush = async () => { for (let i = 0; i < 8; i += 1) await m.k.act(async () => { await new Promise((resolve) => setImmediate(resolve)) }) }
    await m.k.render(m.router.wrap(m.k.h(HistoryTab, { moduleKey: null })))
    await flush()
    assert.equal(runCalls(m).length, 1)
    assert.deepEqual(headings(m), ['Today'])

    await m.k.act(async () => { mock.timers.tick(12 * 3_600_000 + 29 * 60_000) })
    await flush()
    assert.equal(runCalls(m).length, 1, 'half an hour before the next day it has not read again')

    await m.k.act(async () => { mock.timers.tick(2 * 60_000) })
    await flush()
    assert.equal(runCalls(m).length, 2, 'it read again once the next day had started')
    assert.deepEqual(headings(m), ['Yesterday'], 'and the run of the 19th now sits under Yesterday')
  })
})
