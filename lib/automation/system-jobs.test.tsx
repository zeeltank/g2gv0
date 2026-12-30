import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import {
  eventsProject, FIXED_TIME, heldDocumentsPurge, heldLeaveEscalate, LEAVE_HELD_NOTE, narrowedPayload, readinessRecompute, schedulerPayload, scheduledTask as task,
} from './jobs-fixtures'
import { failure, mountWorld, type World } from './screen-kit'

/**
 * The System jobs tab in a fake browser, with rows exactly as `ScheduleReader::tasks()` sends them for the jobs the real schedule has (lib/automation/jobs-fixtures.ts says
 * where each value comes from). "Now" is fixed at 10:30 UTC on 18 December 2026.
 */

beforeEach(() => { mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-18T10:30:00Z') }) })

const HELD = heldLeaveEscalate()
const LEAVE = task()
const READINESS = readinessRecompute()
const ESTATE = eventsProject()
const PURGE = heldDocumentsPurge()

const payload = schedulerPayload

/** The real registry's modules for these jobs: three of the four are not modules a person can narrow the page to, which only `hrms` and `organization` are. */
const MODULES = [{ key: 'hrms', label: 'HRMS' }, { key: 'organization', label: 'Organisation' }, { key: 'events', label: 'Events' }]

async function open(world: World, search = '') {
  const m = await mountWorld({ platformModules: MODULES, ...world }, search, '/platform-services/scheduler')
  const { SystemJobsTab } = await import('../../app/platform-services/workflow/engine/SystemJobsTab')
  await m.k.render(m.router.wrap(m.k.h(SystemJobsTab, null)))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  return m
}

type Mounted = Awaited<ReturnType<typeof open>>
const job = (m: Mounted, key: string) => m.k.one(`li[data-job="${key}"]`)!
const jobButtons = (m: Mounted, key: string) => m.buttons(job(m, key)).map((b) => (b.textContent ?? '').replace(/\s+/g, ' ').trim()).filter(Boolean)
const view = (m: Mounted) => m.k.one('section[aria-labelledby="system-jobs-heading"]')!

/** The words a person who has never seen the scheduler should not meet, and the environment-file wording of the held sentence. */
const BANNED = ['cron', 'UTC', 'tick', 'dedupe', 'idempotent', 'lease', 'claim', 'payload', 'webhook', 'endpoint', 'JSON', 'slug', 'enum', 'N/A', 'trigger', 'scope', 'ledger', 'heartbeat', 'registry']
const ENVIRONMENT_WORDS = /SCHEDULER_HOLD|environment file|configuration cache|php artisan|preflight|HELD:/

describe('System jobs: what the screen says', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('says what the screen is, in the words the brief gives, and counts the jobs and what is wrong with them', async () => {
    const m = await open({ jobs: payload([HELD, readinessRecompute({ last_run_status: 'failed' }), ESTATE]) })
    assert.deepEqual(m.k.all('h2').map((h) => h.textContent), ['System jobs'])
    assert.ok(m.text().includes('Jobs the server runs by itself, such as clearing old files. Only administrators see this.'), 'expected: m.text().includes(Jobs the server runs by itself, such as clearing old files. On')
    assert.ok(m.text().includes('3 system jobs: 1 failed its last run and 1 held'), 'expected: m.text().includes(3 system jobs: 1 failed its last run and 1 held)')
  })

  it('shows the zone each job is read in, how long the last run took, and when it ran, in words', async () => {
    const m = await open({ jobs: payload([LEAVE, readinessRecompute({ last_run_status: 'failed' })]) })
    const text = job(m, 'leave:escalate').textContent!
    assert.ok(text.includes('Runs every hour, on the hour'), 'expected: text.includes(Runs every hour, on the hour)')
    assert.ok(text.includes('Time zone: Universal time'), 'the zone is shown, and not as the abbreviation')
    assert.ok(text.includes('Next run Fri 18 Dec 2026, 11:00 AM (Universal time)'), 'expected: text.includes(Next run Fri 18 Dec 2026, 11:00 AM (Universal time))')
    assert.ok(text.includes('Last run: Done, 3 hours ago, took 2 seconds'), 'expected: text.includes(Last run: Done, 3 hours ago, took 2 seconds)')
    assert.ok(job(m, 'readiness:recompute').textContent!.includes('Last run: Failed, 3 hours ago, took under a second'), 'expected: job(m, readiness:recompute).textContent!.includes(Last run: Failed, 3 hours ago,')
    assert.ok(job(m, 'readiness:recompute').textContent!.includes('Next run Sat 19 Dec 2026, 2:00 AM (Universal time)'), 'expected: job(m, readiness:recompute).textContent!.includes(Next run Sat 19 Dec 2026, 2:00')
  })

  it('says plainly that a held job will not start by itself, why, and who to ask, with nothing about the environment file', async () => {
    const m = await open({ jobs: payload([HELD]) })
    const text = job(m, 'leave:escalate').textContent!
    assert.ok(text.includes('Held: it will not start by itself.'), 'expected: text.includes(Held: it will not start by itself.)')
    assert.ok(!text.includes('until an administrator releases it'), 'the server says an administrator cannot release it from this screen')
    assert.ok(text.includes('Escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it.'), 'expected: text.includes(Escalating a waiting leave step is permanent, and a backlog of wai')
    assert.ok(text.includes('Ask the person who looks after the server to release it.'), 'expected: text.includes(Ask the person who looks after the server to release it.)')
    assert.ok(!ENVIRONMENT_WORDS.test(text), `no environment-file wording: ${text}`)
    assert.ok(!text.includes('Next run'), 'a held job has no next run to promise')
  })

  it('prints the reason a job is held once, although the server sends it as the job\'s description and as its held reason', async () => {
    const m = await open({ jobs: payload([HELD, PURGE]) })
    assert.equal(HELD.description, LEAVE_HELD_NOTE, 'the shape the server sends')
    const text = job(m, 'leave:escalate').textContent!
    assert.equal(text.split('permanent').length - 1, 1, `the reason appears once: ${text}`)
    assert.ok(!/HELD:/.test(m.text()), 'the server\'s own marker is not printed')
    assert.ok(!ENVIRONMENT_WORDS.test(m.text()), 'and neither is anything about the environment file, for either job')
  })

  it('keeps what a held job says about itself after the held sentence', async () => {
    const m = await open({ jobs: payload([heldLeaveEscalate({ description: `${LEAVE_HELD_NOTE} Passes steps up to the next person.` })]) })
    const text = job(m, 'leave:escalate').textContent!
    assert.ok(text.includes('Passes steps up to the next person.'), 'expected: text.includes(Passes steps up to the next person.)')
    assert.ok(!ENVIRONMENT_WORDS.test(text), 'expected: !ENVIRONMENT_WORDS.test(text)')
  })

  it('offers no Run now on a held job (a hold that a button could skip is no hold), and still offers Switch off and Edit schedule', async () => {
    const m = await open({ jobs: payload([HELD, READINESS]) })
    assert.deepEqual(jobButtons(m, 'leave:escalate').filter((n) => ['Switch off', 'Run now', 'Edit schedule'].includes(n)), ['Switch off', 'Edit schedule'])
  })

  it('shows the server\'s sentence for a hold it cannot split when there is nothing to hide in it, and says who to ask', async () => {
    const m = await open({ jobs: payload([task({ held: true, held_reason: 'It was held back on purpose.', description: null })]) })
    const text = job(m, 'leave:escalate').textContent!
    assert.ok(text.includes('Held: it will not start by itself.'), 'expected: text.includes(Held: it will not start by itself.)')
    assert.ok(text.includes('It was held back on purpose.'), 'expected: text.includes(It was held back on purpose.)')
    assert.ok(text.includes('Ask the person who looks after the server to release it.'), 'expected: text.includes(Ask the person who looks after the server to release it.)')
  })

  it('says a job that runs for the whole installation cannot be changed for one organisation, with the server\'s reason, and offers no control', async () => {
    const m = await open({ jobs: payload([ESTATE]) })
    const text = job(m, 'events:project').textContent!
    assert.ok(text.includes('Runs for the whole installation, so it cannot be changed for one organisation. One pass drains every organisation together.'), 'expected: text.includes(Runs for the whole installation, so it cannot be changed for one o')
    assert.deepEqual(jobButtons(m, 'events:project').filter((n) => ['Switch off', 'Switch on', 'Run now', 'Edit schedule'].includes(n)), [])
  })

  it('says a schedule saved for this organisation that the job does not use is kept but not used, and says a held whole-installation job is held without offering anything', async () => {
    const m = await open({ jobs: payload([PURGE]) })
    const text = job(m, 'documents:purge-trash').textContent!
    assert.ok(text.includes('A schedule saved earlier for this organisation is kept, but this job does not use it.'), 'expected: text.includes(A schedule saved earlier for this organisation is kept, but this j')
    assert.ok(text.includes('Held: it will not start by itself.'), 'expected: text.includes(Held: it will not start by itself.)')
    assert.deepEqual(jobButtons(m, 'documents:purge-trash').filter((n) => ['Switch off', 'Switch on', 'Run now', 'Edit schedule'].includes(n)), [])
  })

  it('says last-run times are not recorded, rather than "never", when there is no run record', async () => {
    const m = await open({ jobs: payload([task({ available: { last_run: false }, last_run_at: null, last_run_status: null, last_run_duration_ms: null })], { ledger_installed: false }) })
    assert.ok(m.text().includes('Last-run times are not recorded yet.'), 'expected: m.text().includes(Last-run times are not recorded yet.)')
    assert.ok(job(m, 'leave:escalate').textContent!.includes('Last run: not recorded'), 'expected: job(m, leave:escalate).textContent!.includes(Last run: not recorded)')
    assert.ok(!job(m, 'leave:escalate').textContent!.includes('Never'), 'expected: !job(m, leave:escalate).textContent!.includes(Never)')
  })

  it('says a pass that started and never reported that it finished says so, for the row the ledger really writes: no status, no time, no duration', async () => {
    const open1 = task({ last_run_status: null, last_run_at: null, last_run_duration_ms: null, available: { last_run: true } })
    const m = await open({ jobs: payload([open1, heldDocumentsPurge({ key: 'b:b', command: 'b:b', task_key: 'b.b', label: 'Another job' })]) })
    const text = job(m, 'leave:escalate').textContent!
    assert.ok(text.includes('Last run: Started, and has not reported that it finished'), text)
    assert.ok(!text.includes('Last run: Ran'), 'never "Ran", which says it finished')
    assert.ok(job(m, 'b:b').textContent!.includes('Last run: Skipped on purpose, it did not start, 30 minutes ago'), 'expected: job(m, b:b).textContent!.includes(Last run: Skipped on purpose, it did not start')
  })

  it('says which counts are for the whole installation', async () => {
    const m = await open({ jobs: payload([ESTATE]) })
    assert.ok(m.text().includes('These counts are for the whole installation, not only this organisation'), 'expected: m.text().includes(These counts are for the whole installation, not only this org')
    assert.ok(m.text().includes('Waiting to run'), 'expected: m.text().includes(Waiting to run)')
    assert.ok(m.text().includes('8'), 'expected: m.text().includes(8)')
    await disposeAll()
    const unknown = await open({ jobs: payload([ESTATE], { queue: { connection: 'sync', pending: null, failed: null, tenant_scoped: false } }) })
    assert.ok(unknown.text().includes('Not known'), 'expected: unknown.text().includes(Not known)')
  })

  it('groups the jobs by module with a count, and a heading opens that module\'s own list only where the module has one', async () => {
    const m = await open({ jobs: payload([HELD, READINESS, ESTATE]) })
    const headings = m.k.all('h3').filter((h) => /\(\d+\)/.test(h.textContent ?? ''))
    assert.deepEqual(headings.map((h) => h.textContent), ['HRMS (1)', 'Organisation (1)', 'Events (1)'])
    assert.equal(headings[0].querySelector('a')!.getAttribute('href'), '/platform-services/scheduler?module=hrms')
    assert.equal(headings[1].querySelector('a')!.getAttribute('href'), '/platform-services/scheduler?module=organization')
    assert.ok(headings[2].querySelector('a') === null, 'the events module has no screen of its own, so a link to it would lead back to this list')
  })

  it('narrows to a module with ?module=, asks the server for just that module, and drops the group headings', async () => {
    const m = await open({ jobs: narrowedPayload([HELD]) }, 'module=hrms')
    assert.equal(m.calls.find((c) => c.path === '/scheduler/tasks')!.query.get('module'), 'hrms')
    assert.equal(m.k.all('h3').filter((h) => /\(\d+\)/.test(h.textContent ?? '')).length, 0)
    assert.equal(m.rows().length, 0)
    assert.ok(job(m, 'leave:escalate'), 'expected: job(m, leave:escalate)')
  })

  it('counts the held jobs from the rows when the list is narrowed to a module, because the server\'s summary then has no count of them', async () => {
    const narrowed = narrowedPayload([HELD, readinessRecompute({ module: 'hrms' })])
    assert.equal(narrowed.summary.held, undefined, 'the shape the server sends for ?module=')
    const m = await open({ jobs: narrowed }, 'module=hrms')
    assert.ok(m.text().includes('2 system jobs: 1 held'), m.text())
  })

  it('says the module has no jobs, when it has none', async () => {
    const m = await open({ jobs: payload([]) }, 'module=lms')
    assert.ok(m.text().includes('Nothing is scheduled for this module yet.'), 'expected: m.text().includes(Nothing is scheduled for this module yet.)')
  })

  it('uses no word a person who has never seen this screen should have to know, with the server\'s own sentences in the rows', async () => {
    const m = await open({ jobs: payload([HELD, READINESS, ESTATE, PURGE, task({ held: false, description: 'Clears old files.' })]) })
    const text = m.text()
    assert.ok(text.includes('Universal time') && !text.includes('UTC'), 'the rows carry timezone "UTC" and the screen says it in words')
    for (const banned of BANNED) assert.ok(!new RegExp(`\\b${banned}\\b`, 'i').test(text), `the screen says "${banned}"`)
    assert.ok(!ENVIRONMENT_WORDS.test(text), 'expected: !ENVIRONMENT_WORDS.test(text)')
  })
})

describe('System jobs: a job whose time an organisation cannot change', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('offers no Edit schedule when the server says the time is fixed, and says why in the server\'s own sentence, so the person is not offered a form the server will refuse', async () => {
    const m = await open({ jobs: payload([READINESS]) })
    assert.equal(READINESS.retimable, false, 'the shape the server sends')
    assert.deepEqual(jobButtons(m, 'readiness:recompute').filter((n) => ['Switch off', 'Run now', 'Edit schedule'].includes(n)), ['Switch off', 'Run now'])
    assert.ok(job(m, 'readiness:recompute').textContent!.includes(FIXED_TIME), job(m, 'readiness:recompute').textContent!)
  })

  it('still offers Edit schedule for a job the server says can be retimed, and says nothing about a fixed time', async () => {
    const m = await open({ jobs: payload([LEAVE]) })
    assert.deepEqual(jobButtons(m, 'leave:escalate').filter((n) => ['Switch off', 'Run now', 'Edit schedule'].includes(n)), ['Switch off', 'Run now', 'Edit schedule'])
    assert.ok(!job(m, 'leave:escalate').textContent!.includes('fixed time'), 'expected: !job(m, leave:escalate).textContent!.includes(fixed time)')
  })

  it('still offers Edit schedule when an older server says nothing about it', async () => {
    const m = await open({ jobs: payload([task({ retimable: undefined, retime_note: undefined, override_time_ignored: undefined })]) })
    assert.ok(jobButtons(m, 'leave:escalate').includes('Edit schedule'), 'expected: jobButtons(m, leave:escalate).includes(Edit schedule)')
  })

  it('says a time saved earlier for such a job is kept and not used, which is what the server reports as override_time_ignored', async () => {
    const m = await open({ jobs: payload([readinessRecompute({ overridden: true, override_time_ignored: true })]) })
    const text = job(m, 'readiness:recompute').textContent!
    assert.ok(text.includes('A time saved earlier for this organisation is kept, but it is not used: this job runs at its fixed time.'), text)
    assert.ok(text.includes('Runs at 02:00 every day'), 'and shows the time it really runs at')
  })

  it('does not call a switched-off job\'s saved row a time that is ignored', async () => {
    const m = await open({ jobs: payload([readinessRecompute({ overridden: true, disabled_here: true, override_time_ignored: false, next_run_at: null })]) })
    assert.ok(!job(m, 'readiness:recompute').textContent!.includes('A time saved earlier'), 'expected: !job(m, readiness:recompute).textContent!.includes(A time saved earlier)')
    assert.ok(job(m, 'readiness:recompute').textContent!.includes('Off for this organisation'), 'expected: job(m, readiness:recompute).textContent!.includes(Off for this organisation)')
  })
})

describe('System jobs: the schedule editor', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const saves = (m: Mounted) => m.calls.filter((c) => c.method === 'POST' && c.path === '/scheduler/tasks')

  async function openEditor(world: World) {
    const m = await open(world)
    await m.press(m.button('Edit schedule', job(m, 'leave:escalate')))

    return m
  }
  const box = (m: Mounted, label: string) => m.selectIn(label) as HTMLInputElement

  it('has five boxes, each under its own visible label, and says what the boxes mean', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    for (const label of ['Minute', 'Hour', 'Day of the month', 'Month', 'Day of the week']) assert.ok(box(m, label), label)
    assert.equal(box(m, 'Minute').value, '0')
    assert.equal(box(m, 'Hour').value, '*')
    const text = m.text()
    assert.ok(text.includes('The boxes are, in order, the minute, the hour, the day of the month, the month and the day of the week. A star means every one.'), 'expected: text.includes(The boxes are, in order, the minute, the hour, the day of the mont')
    assert.ok(text.includes('1,15 means the 1st and the 15th, 1-5 means 1 to 5, and */10 means every 10.'), 'expected: text.includes(1,15 means the 1st and the 15th, 1-5 means 1 to 5, and */10 means ')
  })

  it('says the result in words as the boxes are typed, in the zone the job runs in', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    assert.ok(m.k.one('[aria-live="polite"]')!.textContent!.includes('Runs every hour, on the hour (Universal time)'), 'expected: m.k.one([aria-live=polite])!.textContent!.includes(Runs every hour, on the hour ')
    await m.setValue(box(m, 'Minute'), '30')
    assert.ok(m.k.one('[aria-live="polite"]')!.textContent!.includes('Runs every hour, at 30 minutes past (Universal time)'), 'expected: m.k.one([aria-live=polite])!.textContent!.includes(Runs every hour, at 30 minute')
    await m.setValue(box(m, 'Hour'), '2')
    assert.ok(m.k.one('[aria-live="polite"]')!.textContent!.includes('Runs at 02:30 every day (Universal time)'), 'expected: m.k.one([aria-live=polite])!.textContent!.includes(Runs at 02:30 every day (Univ')
    await m.setValue(box(m, 'Day of the week'), '1')
    assert.ok(m.k.one('[aria-live="polite"]')!.textContent!.includes('Runs at 02:30 every Monday (Universal time)'), 'expected: m.k.one([aria-live=polite])!.textContent!.includes(Runs at 02:30 every Monday (U')
    await m.setValue(box(m, 'Day of the week'), '1-3,6')
    assert.ok(m.k.one('[aria-live="polite"]')!.textContent!.includes('Custom schedule'), 'expected: m.k.one([aria-live=polite])!.textContent!.includes(Custom schedule)')
  })

  it('refuses a number no clock has, says why, does not let it be saved, and says why the button is off', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    await m.setValue(box(m, 'Hour'), '25')
    assert.ok(m.text().includes('The hour must be a number from 0 to 23.'), 'expected: m.text().includes(The hour must be a number from 0 to 23.)')
    const save = m.button('Save schedule') as HTMLButtonElement
    assert.equal(save.disabled, true)
    const why = m.k.w.document.getElementById(save.getAttribute('aria-describedby') ?? '')
    assert.ok(why, 'the button points at the sentence that says why it is off')
    assert.ok(why!.textContent!.includes('The hour must be a number from 0 to 23.'), 'expected: why!.textContent!.includes(The hour must be a number from 0 to 23.)')
    await m.setValue(box(m, 'Hour'), '')
    assert.ok(m.text().includes('Fill in all five boxes to see what this means.'), 'expected: m.text().includes(Fill in all five boxes to see what this means.)')
    assert.equal((m.button('Save schedule') as HTMLButtonElement).disabled, true)
    assert.ok(m.k.w.document.getElementById((m.button('Save schedule') as HTMLButtonElement).getAttribute('aria-describedby') ?? '')!.textContent!.includes('Fill in all five boxes'), 'expected: m.k.w.document.getElementById((m.button(Save schedule) as HTMLButtonElement).get')
  })

  it('does not offer to save what has not changed, and says so in a sentence the button points at', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    const save = () => m.button('Save schedule') as HTMLButtonElement
    assert.equal(save().disabled, true)
    const why = m.k.w.document.getElementById(save().getAttribute('aria-describedby') ?? '')
    assert.ok(why, 'a disabled button with no sentence about it is a dead end')
    assert.equal(why!.textContent!.trim(), 'Nothing has changed yet. Change a box to save.')
    await m.setValue(box(m, 'Minute'), '15')
    assert.equal(save().disabled, false)
    assert.equal(save().getAttribute('aria-describedby'), null, 'nothing to explain once it can be pressed')
    assert.ok(!m.text().includes('Nothing has changed yet.'), 'expected: !m.text().includes(Nothing has changed yet.)')
  })

  it('saves the five boxes for this job, tells the person, and reads the list again', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    await m.setValue(box(m, 'Hour'), '4')
    await m.press(m.button('Save schedule'))
    assert.equal(saves(m).length, 1)
    assert.deepEqual(saves(m)[0].body, { task_key: 'leave.escalate', schedule: { minute: '0', hour: '4', day: '*', month: '*', day_of_week: '*' } })
    assert.ok(m.text().includes('Schedule saved for this organisation.'), 'expected: m.text().includes(Schedule saved for this organisation.)')
    assert.ok(box(m, 'Hour') === null, 'the editor closed')
    assert.equal(m.calls.filter((c) => c.method === 'GET' && c.path === '/scheduler/tasks').length, 2)
  })

  it('keeps the editor open and shows the server\'s sentence when it refuses the schedule', async () => {
    const m = await openEditor({
      jobs: payload([LEAVE]),
      answers: { 'POST /scheduler/tasks': failure(422, '"7-" is not a valid hour — use *, a number, 1,15, 1-5 or */10.', { schedule: ['"7-" is not a valid hour — use *, a number, 1,15, 1-5 or */10.'] }) },
    })
    await m.setValue(box(m, 'Minute'), '10')
    await m.press(m.button('Save schedule'))
    assert.ok(m.text().includes('"7-" is not a valid hour'), 'expected: m.text().includes(7- is not a valid hour)')
    assert.ok(box(m, 'Minute'), 'the editor is still open, with what the person typed')
    assert.equal(box(m, 'Minute').value, '10')
  })

  it('goes back to the shipped schedule when this organisation has its own, and not otherwise', async () => {
    const own = task({ overridden: true, expression: '30 6 * * *', schedule: { minute: '30', hour: '6', day: '*', month: '*', day_of_week: '*' } })
    const m = await openEditor({ jobs: payload([own]) })
    assert.ok(job(m, 'leave:escalate').textContent!.includes('This organisation has its own schedule. By default the job runs every hour, on the hour.'), 'expected: job(m, leave:escalate).textContent!.includes(This organisation has its own sched')
    await m.press(m.button('Go back to the shipped schedule'))
    assert.deepEqual(saves(m)[0].body, { task_key: 'leave.escalate', reset: true })
    await disposeAll()

    const plain = await openEditor({ jobs: payload([LEAVE]) })
    assert.ok(plain.button('Go back to the shipped schedule') === null, 'a job on the shipped schedule has no button to go back to it')
  })

  it('says a change saved for a held job takes effect once it is released, without promising who releases it', async () => {
    const m = await open({ jobs: payload([HELD]) })
    await m.press(m.button('Edit schedule', job(m, 'leave:escalate')))
    assert.ok(m.text().includes('A change saved here takes effect once it is released.'), 'expected: m.text().includes(A change saved here takes effect once it is released.)')
    const editor = m.k.one('form')!
    assert.ok(editor.textContent!.includes('Held: it will not start by itself.'), 'expected: editor.textContent!.includes(Held: it will not start by itself.)')
    assert.ok(!/administrator/i.test(editor.textContent!), 'expected: !/administrator/i.test(editor.textContent!)')
  })

  it('closes without saving on Cancel', async () => {
    const m = await openEditor({ jobs: payload([LEAVE]) })
    await m.setValue(box(m, 'Hour'), '9')
    await m.press(m.button('Cancel', job(m, 'leave:escalate')))
    assert.ok(box(m, 'Hour') === null, 'the editor closed without a box left behind')
    assert.equal(saves(m).length, 0)
  })
})

describe('System jobs: switching off, switching on and running now', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const saves = (m: Mounted) => m.calls.filter((c) => c.method === 'POST' && c.path === '/scheduler/tasks')
  const runs = (m: Mounted) => m.calls.filter((c) => c.method === 'POST' && c.path === '/scheduler/tasks/run')
  const asks = async (m: Mounted, key: string, label: string) => {
    await m.press(m.button(label, job(m, key)))
    await m.press(m.button(label, m.alertDialog()!))
  }

  /** What `SchedulerController::runNow()` really answers, which is more than the screen shows: the command, the label and the organisation as well. */
  const ran = (over: Record<string, unknown> = {}) => ({ task_key: 'readiness.recompute', command: 'readiness:recompute', label: 'Recompute readiness gates', sub_institute_id: 1, exit_code: 0, ok: true, output: 'Recalculated 120 people.', ...over })

  it('asks before switching a job off for this organisation, and switches it off only on yes', async () => {
    const m = await open({ jobs: payload([READINESS]) })
    await m.press(m.button('Switch off', job(m, 'readiness:recompute')))
    assert.equal(saves(m).length, 0, 'asked first')
    assert.ok(m.alertDialog()!.textContent!.includes('Switch off “Recompute readiness gates” for this organisation?'), 'expected: m.alertDialog()!.textContent!.includes(Switch off “Recompute readiness gates” fo')
    assert.ok(m.alertDialog()!.textContent!.includes('Other organisations are not affected.'), 'expected: m.alertDialog()!.textContent!.includes(Other organisations are not affected.)')
    await m.press(m.button('Cancel', m.alertDialog()!))
    assert.equal(saves(m).length, 0)
    await m.press(m.button('Switch off', job(m, 'readiness:recompute')))
    await m.press(m.button('Switch off', m.alertDialog()!))
    assert.deepEqual(saves(m).map((c) => c.body), [{ task_key: 'readiness.recompute', disabled: true }])
    assert.ok(m.text().includes('Switched off for this organisation.'), 'expected: m.text().includes(Switched off for this organisation.)')
  })

  it('keeps two jobs that share one command apart: both are drawn, one React key each, and what is said about one is not said about the other', async () => {
    // The knowledge-graph load for leave and for payroll is `kg:ingest-hr-activity` twice (routes/console.php); only the catalogue key tells them apart. Before, both rows had one
    // key: React warned ("two children with the same key") and a notice, or an open editor, appeared on both.
    const leave = task({ key: 'kg:ingest-hr-activity', command: 'kg:ingest-hr-activity', task_key: 'kg.ingest_hr_activity_leave', label: 'Load leave activity' })
    const payroll = task({ key: 'kg:ingest-hr-activity', command: 'kg:ingest-hr-activity', task_key: 'kg.ingest_hr_activity_payroll', label: 'Load payroll activity' })
    const warned: string[] = []
    const original = console.error
    console.error = (...args: unknown[]) => { warned.push(args.map(String).join(' ')); }
    try {
      const m = await open({ jobs: payload([leave, payroll]) })
      const rows = m.k.all('li[data-job="kg:ingest-hr-activity"]')
      assert.equal(rows.length, 2, 'both jobs are drawn')
      await m.press(m.button('Switch off', rows[0]))
      await m.press(m.button('Switch off', m.alertDialog()!))
      assert.deepEqual(saves(m).map((c) => c.body), [{ task_key: 'kg.ingest_hr_activity_leave', disabled: true }])
      const after = m.k.all('li[data-job="kg:ingest-hr-activity"]')
      assert.ok((after[0].textContent ?? '').includes('Switched off for this organisation.'), 'said on the job it was about')
      assert.ok(!(after[1].textContent ?? '').includes('Switched off for this organisation.'), 'and not on the other')
    } finally {
      console.error = original
    }
    assert.deepEqual(warned.filter((line) => /same key|unique "key"|Keys should be unique/i.test(line)), [], 'React did not warn about a repeated key')
  })

  it('keeps two jobs that share one command apart even when the catalogue describes neither (22 of the 41 real jobs have no catalogue key): the schedule tells them apart', async () => {
    const at = (expression: string) => task({ key: 'kg:ingest-hr-activity', command: 'kg:ingest-hr-activity', task_key: null, label: null, module: null, expression, shipped_expression: expression, tenant_scoped: false })
    const warned: string[] = []
    const original = console.error
    console.error = (...args: unknown[]) => { warned.push(args.map(String).join(' ')) }
    try {
      const m = await open({ jobs: payload([at('25 3 * * *'), at('35 3 * * *')]) })
      assert.equal(m.k.all('li[data-job="kg:ingest-hr-activity"]').length, 2, 'both jobs are drawn')
    } finally {
      console.error = original
    }
    assert.deepEqual(warned.filter((line) => /same key|Keys should be unique/i.test(line)), [], 'React did not warn about a repeated key')
  })

  it('switches a job back on without asking, by going back to the shipped schedule, and says so when it had its own', async () => {
    const off = task({ disabled_here: true, overridden: true, expression: '30 6 * * *', next_run_at: null })
    const m = await open({ jobs: payload([off]) })
    assert.ok(job(m, 'leave:escalate').textContent!.includes('Off for this organisation'), 'expected: job(m, leave:escalate).textContent!.includes(Off for this organisation)')
    assert.ok(job(m, 'leave:escalate').textContent!.includes('Switching it on also goes back to the schedule the system ships with.'), 'expected: job(m, leave:escalate).textContent!.includes(Switching it on also goes back to t')
    assert.deepEqual(jobButtons(m, 'leave:escalate').filter((n) => ['Switch on', 'Run now', 'Edit schedule'].includes(n)), ['Switch on'], 'nothing else for a job that is off')
    await m.press(m.button('Switch on', job(m, 'leave:escalate')))
    assert.ok(m.alertDialog() === null, 'switching on asks nothing')
    assert.deepEqual(saves(m).map((c) => c.body), [{ task_key: 'leave.escalate', reset: true }])
  })

  it('asks before running a job now, runs it for this organisation, and says how it went with what it printed', async () => {
    const m = await open({ jobs: payload([READINESS]), answers: { 'POST /scheduler/tasks/run': ran() } })
    await m.press(m.button('Run now', job(m, 'readiness:recompute')))
    assert.equal(runs(m).length, 0, 'asked first')
    assert.ok(m.alertDialog()!.textContent!.includes('Run “Recompute readiness gates” now?'), 'expected: m.alertDialog()!.textContent!.includes(Run “Recompute readiness gates” now?)')
    assert.ok(m.alertDialog()!.textContent!.includes('It runs once, right now, for this organisation only.'), 'expected: m.alertDialog()!.textContent!.includes(It runs once, right now, for this organis')
    await m.press(m.button('Run now', m.alertDialog()!))
    assert.deepEqual(runs(m).map((c) => c.body), [{ task_key: 'readiness.recompute' }])
    const text = job(m, 'readiness:recompute').textContent!
    assert.ok(text.includes('It ran and finished without a problem.'), 'expected: text.includes(It ran and finished without a problem.)')
    assert.ok(text.includes('What it said'), 'expected: text.includes(What it said)')
    assert.ok(text.includes('Recalculated 120 people.'), 'expected: text.includes(Recalculated 120 people.)')
  })

  it('says it reported a problem when the run did, without showing an exit code as the headline', async () => {
    const m = await open({ jobs: payload([READINESS]), answers: { 'POST /scheduler/tasks/run': ran({ exit_code: 1, ok: false, output: 'The calculation stopped.' }) } })
    await asks(m, 'readiness:recompute', 'Run now')
    const text = job(m, 'readiness:recompute').textContent!
    assert.ok(text.includes('It ran and reported a problem.'), 'expected: text.includes(It ran and reported a problem.)')
    assert.ok(!/exit/i.test(text.replace('The calculation stopped.', '')), 'expected: !/exit/i.test(text.replace(The calculation stopped., ))')
  })

  // What `SchedulerController` really sends for each refusal: the explanation is the `message`, and the field map carries only a short label ("On hold.").
  const REFUSALS = [
    {
      name: 'a hold the list did not know about',
      message: 'This task is on hold, so it was not run. Escalating a waiting leave step is permanent, and a backlog of waiting steps exists, so the first start of the clock must not act on it. '
        + 'Whoever looks after the server has to release the hold; it cannot be released from this screen.',
      label: 'On hold.',
    },
    { name: 'a pass that is already going', message: 'This task is already running, started by the schedule, so it was not run again. Try again in a few minutes.', label: 'Already running.' },
  ]
  for (const refusal of REFUSALS) {
    it(`says the server's explanation when it refuses a run, and not the short label it puts on the field: ${refusal.name}`, async () => {
      const m = await open({ jobs: payload([READINESS]), answers: { 'POST /scheduler/tasks/run': failure(422, refusal.message, { task_key: [refusal.label] }) } })
      await asks(m, 'readiness:recompute', 'Run now')
      const text = job(m, 'readiness:recompute').textContent!
      assert.ok(text.includes(refusal.message), text)
      assert.ok(!text.replace(refusal.message, '').includes(refusal.label), 'and not the label as well')
    })
  }

  it('says the server\'s explanation when a save is refused because the job runs for the whole installation (a list that was out of date)', async () => {
    const message = 'This task runs for the whole installation and cannot be scheduled per organisation. One pass drains every organisation together.'
    const m = await open({ jobs: payload([LEAVE]), answers: { 'POST /scheduler/tasks': failure(422, message, { task_key: ['Not configurable per organisation.'] }) } })
    await asks(m, 'leave:escalate', 'Switch off')
    assert.ok(job(m, 'leave:escalate').textContent!.includes(message), job(m, 'leave:escalate').textContent!)
    assert.ok(!job(m, 'leave:escalate').textContent!.replace(message, '').includes('Not configurable per organisation.'), 'expected: !job(m, leave:escalate).textContent!.replace(message, ).includes(Not configurabl')
  })

  it('says the server\'s explanation when a schedule save is refused because the time is fixed, in the editor', async () => {
    const m = await open({ jobs: payload([LEAVE]), answers: { 'POST /scheduler/tasks': failure(422, FIXED_TIME, { hour: [FIXED_TIME] }) } })
    await m.press(m.button('Edit schedule', job(m, 'leave:escalate')))
    await m.setValue(m.selectIn('Hour')!, '4')
    await m.press(m.button('Save schedule'))
    assert.ok(m.k.one('form [role="alert"]')!.textContent!.includes(FIXED_TIME), 'expected: m.k.one(form [role=alert])!.textContent!.includes(FIXED_TIME)')
  })

  it('says the server\'s sentence when a save is refused for a person who may not', async () => {
    const m = await open({ jobs: payload([READINESS]), answers: { 'POST /scheduler/tasks': failure(403, 'Only administrators can change a system job.') } })
    await asks(m, 'readiness:recompute', 'Switch off')
    assert.ok(job(m, 'readiness:recompute').textContent!.includes('Only administrators can change a system job.'), 'expected: job(m, readiness:recompute).textContent!.includes(Only administrators can change')
  })
})

describe('System jobs: loading, error and details', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  it('shows a skeleton while the jobs are read', async () => {
    let release: () => void = () => undefined
    const m = await open({ answers: { 'GET /scheduler/tasks': () => new Promise((resolve) => { release = () => resolve(payload([READINESS])) }) } })
    assert.ok(m.k.one('[aria-label="Reading the system jobs"]'), 'expected: m.k.one([aria-label=Reading the system jobs])')
    release()
    for (let i = 0; i < 3; i += 1) await m.k.tick(30)
    assert.ok(m.k.one('[aria-label="Reading the system jobs"]') === null, 'the skeleton is gone once the jobs are shown')
    assert.ok(job(m, 'readiness:recompute'), 'expected: job(m, readiness:recompute)')
  })

  it('says the server\'s sentence with a way to try again', async () => {
    let attempt = 0
    const m = await open({ answers: { 'GET /scheduler/tasks': () => { attempt += 1; return attempt === 1 ? failure(500, 'Something went wrong on our side.') : payload([READINESS]) } } })
    assert.ok(m.text().includes('The system jobs could not be loaded'), 'expected: m.text().includes(The system jobs could not be loaded)')
    assert.ok(m.text().includes('Something went wrong on our side.'), 'expected: m.text().includes(Something went wrong on our side.)')
    await m.press(m.button('Try again'))
    assert.ok(job(m, 'readiness:recompute'), 'expected: job(m, readiness:recompute)')
  })

  it('says a refusal as a calm note: who it is for, who to ask, nothing to retry and nothing red', async () => {
    const m = await open({ answers: { 'GET /scheduler/tasks': failure(403, 'Your role does not have access to this screen.') } })
    assert.ok(m.text().includes('System jobs are for administrators'), 'expected: m.text().includes(System jobs are for administrators)')
    assert.ok(m.text().includes('Your role does not have access to this screen. Ask an administrator if you need access.'), 'the server\'s sentence, then who to ask')
    assert.ok(!m.text().includes('could not be loaded'), 'a refusal is not a failure')
    assert.equal(m.button('Try again'), null, 'trying again cannot help')
    assert.equal(m.k.all('[class*="destructive"]').length, 0, 'nothing is drawn as an error')
  })

  it('does not call a proxy\'s 403 page a refusal: an ordinary failure with a way to try again, and nothing about rights', async () => {
    const m = await open({ answers: { 'GET /scheduler/tasks': failure(403, 'The server sent a non-JSON response.') } })
    assert.ok(m.text().includes('The system jobs could not be loaded'), 'expected: m.text().includes(The system jobs could not be loaded)')
    assert.ok(m.button('Try again'), 'expected: a Try again button')
    assert.ok(!m.text().includes('Ask an administrator'), 'and no word about rights')
  })

  it('says "Sign in again" when the session has ended', async () => {
    const m = await open({ answers: { 'GET /scheduler/tasks': failure(401, 'Unauthenticated.') } })
    assert.equal(m.button('Sign in again')?.getAttribute('href'), '/login')
  })

  it('keeps the detail of a job behind a button: the schedule as written, what the system ships, its name and how it is guarded', async () => {
    const own = task({ overridden: true, expression: '30 6 * * *', schedule: { minute: '30', hour: '6', day: '*', month: '*', day_of_week: '*' } })
    const m = await open({ jobs: payload([own]) })
    const button = m.button('More about this job', job(m, 'leave:escalate'))!
    const panel = m.k.w.document.getElementById(button.getAttribute('aria-controls')!)!
    assert.equal(panel.hidden, true)
    await m.press(button)
    assert.equal(panel.hidden, false)
    const text = panel.textContent!
    assert.ok(text.includes('30 6 * * *') && text.includes('0 * * * *'), 'expected: text.includes(30 6 * * *) && text.includes(0 * * * *)')
    assert.ok(text.includes('leave:escalate'), 'expected: text.includes(leave:escalate)')
    assert.ok(text.includes('Skips a run if the last one has not finished'), 'expected: text.includes(Skips a run if the last one has not finished)')
  })

  it('has the clock strip above it, because none of these jobs start while the clock is stopped', async () => {
    const m = await open({ jobs: payload([READINESS]) })
    assert.ok(m.text().includes('The clock is running.'), 'expected: m.text().includes(The clock is running.)')
  })
})

describe('System jobs: names and headings for a person who cannot see the page', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  const levels = (m: Mounted) => Array.from(view(m).querySelectorAll('h1, h2, h3, h4, h5, h6')).map((h) => ({ level: Number(h.tagName.slice(1)), text: (h.textContent ?? '').trim() }))
  const dangling = (m: Mounted) => m.k.all('[aria-labelledby]').flatMap((el) => (el.getAttribute('aria-labelledby') ?? '').split(/\s+/).filter((id) => id !== '' && !m.k.w.document.getElementById(id)))

  it('points every aria-labelledby at an element that exists, in the list of all jobs', async () => {
    const m = await open({ jobs: payload([HELD, READINESS, ESTATE]) })
    assert.deepEqual(dangling(m), [])
  })

  it('points every aria-labelledby at an element that exists, in the list narrowed to one module, where the group headings are left out', async () => {
    const m = await open({ jobs: narrowedPayload([HELD, readinessRecompute({ module: 'hrms' })]) }, 'module=hrms')
    assert.deepEqual(dangling(m), [])
  })

  it('never jumps down a heading level in the list of all jobs: the page heading, a heading for each module, and each job under its module', async () => {
    const m = await open({ jobs: payload([HELD, READINESS]) })
    const seen = levels(m)
    assert.deepEqual(seen.slice(0, 3).map((h) => h.level), [2, 3, 4], JSON.stringify(seen))
    for (let i = 1; i < seen.length; i += 1) assert.ok(seen[i].level <= seen[i - 1].level + 1, `${seen[i].text} (h${seen[i].level}) follows ${seen[i - 1].text} (h${seen[i - 1].level})`)
  })

  it('never jumps down a heading level in the list narrowed to one module, where a job title sits straight under the page heading', async () => {
    const m = await open({ jobs: narrowedPayload([HELD, readinessRecompute({ module: 'hrms' })]) }, 'module=hrms')
    const seen = levels(m)
    assert.equal(seen[0].level, 2)
    assert.equal(seen[1].level, 3, `a job title is a level 3 heading here: ${JSON.stringify(seen)}`)
    for (let i = 1; i < seen.length; i += 1) assert.ok(seen[i].level <= seen[i - 1].level + 1, `${seen[i].text} (h${seen[i].level}) follows ${seen[i - 1].text} (h${seen[i - 1].level})`)
  })

  it('puts the schedule editor one level under the job it belongs to', async () => {
    const grouped = await open({ jobs: payload([LEAVE]) })
    await grouped.press(grouped.button('Edit schedule', job(grouped, 'leave:escalate')))
    const jobLevel = Number(job(grouped, 'leave:escalate').querySelector('h3, h4')!.tagName.slice(1))
    assert.equal(Number(job(grouped, 'leave:escalate').querySelector('form h4, form h5')!.tagName.slice(1)), jobLevel + 1)
    await disposeAll()

    const narrowed = await open({ jobs: narrowedPayload([LEAVE]) }, 'module=hrms')
    await narrowed.press(narrowed.button('Edit schedule', job(narrowed, 'leave:escalate')))
    const narrowedLevel = Number(job(narrowed, 'leave:escalate').querySelector('h3, h4')!.tagName.slice(1))
    assert.equal(Number(job(narrowed, 'leave:escalate').querySelector('form h4, form h5')!.tagName.slice(1)), narrowedLevel + 1)
  })

  /** WCAG 2.5.3: what is written on a button must be in the name a screen reader says, so that "click Run now" works for a person who speaks to the page. */
  const labelInName = (m: Mounted, where: string) => {
    for (const el of m.buttons(view(m))) {
      const visible = (el.textContent ?? '').replace(/\s+/g, ' ').trim()
      if (visible === '') continue
      const name = (el.getAttribute('aria-label') ?? visible).toLowerCase()
      assert.ok(name.includes(visible.toLowerCase()), `${where}: the button reads "${visible}" but is named "${name}"`)
    }
  }

  it('names every button by what it says, while it is working as well as at rest', async () => {
    let finish: () => void = () => undefined
    const m = await open({
      jobs: payload([READINESS, LEAVE]),
      answers: { 'POST /scheduler/tasks/run': () => new Promise((resolve) => { finish = () => resolve({ task_key: 'readiness.recompute', command: 'readiness:recompute', label: 'x', sub_institute_id: 1, exit_code: 0, ok: true, output: '' }) }) },
    })
    labelInName(m, 'at rest')
    await m.press(m.button('Run now', job(m, 'readiness:recompute')))
    await m.press(m.button('Run now', m.alertDialog()!), 5)
    assert.ok(job(m, 'readiness:recompute').textContent!.includes('Running…'), 'it is working')
    labelInName(m, 'while running')
    finish()
    await m.k.tick(30)
    await m.press(m.button('Edit schedule', job(m, 'leave:escalate')))
    labelInName(m, 'with the editor open')
  })
})

describe('System jobs: measured against the server\'s clock, not the visitor\'s', () => {
  afterEach(async () => { await disposeAll(); mock.timers.reset() })

  // The server answered at 10:30:00; the job last finished at 10:20 (ten minutes before, by the server's clock); the ledger writes its times in Universal time.
  const finished = (over = {}) => task({ last_run_at: '2026-12-18 10:20:00.000', ...over })
  const lastLine = (m: Mounted, key = 'leave:escalate') => (job(m, key).textContent!.match(/Last run: [^]*?(?=Switch|Run now|Edit schedule|$)/) ?? [''])[0]

  it('says the same thing whatever the visitor\'s computer says: ten minutes fast, ten minutes slow, an hour slow', async () => {
    for (const [computer, fake] of [['2026-12-18T10:30:00Z', 'on time'], ['2026-12-18T10:40:00Z', 'ten minutes fast'], ['2026-12-18T10:20:00Z', 'ten minutes slow'], ['2026-12-18T09:30:00Z', 'an hour slow']]) {
      mock.timers.setTime(Date.parse(computer))
      const m = await open({ jobs: payload([finished()]) })
      assert.ok(lastLine(m).startsWith('Last run: Done, 10 minutes ago, took 2 seconds'), `${fake}: ${lastLine(m)}`)
      await disposeAll()
    }
  })

  it('says a run that finished a few seconds before the answer finished just now, even when the visitor\'s computer is a long way behind', async () => {
    mock.timers.setTime(Date.parse('2026-12-18T07:00:00Z'))
    const m = await open({ jobs: payload([finished({ last_run_at: '2026-12-18 10:29:50.000' })]) })
    assert.ok(lastLine(m).startsWith('Last run: Done, just now'), lastLine(m))
  })

  it('reads the server\'s clock from the list narrowed to one module as well', async () => {
    mock.timers.setTime(Date.parse('2026-12-18T10:40:00Z'))
    const m = await open({ jobs: narrowedPayload([finished()]) }, 'module=hrms')
    assert.ok(lastLine(m).startsWith('Last run: Done, 10 minutes ago'), lastLine(m))
  })

  it('does not change the next run, which is a time and not a distance: it reads the same on every computer', async () => {
    mock.timers.setTime(Date.parse('2026-12-18T10:40:00Z'))
    const fast = await open({ jobs: payload([finished()]) })
    const text = job(fast, 'leave:escalate').textContent!
    assert.ok(text.includes('Next run Fri 18 Dec 2026, 11:00 AM (Universal time)'), text)
    await disposeAll()
    mock.timers.setTime(Date.parse('2026-12-18T09:30:00Z'))
    const slow = await open({ jobs: payload([finished()]) })
    assert.ok(job(slow, 'leave:escalate').textContent!.includes('Next run Fri 18 Dec 2026, 11:00 AM (Universal time)'), 'the same line an hour behind')
  })

  it('falls back to the visitor\'s computer only when an older server sends no clock', async () => {
    mock.timers.setTime(Date.parse('2026-12-18T10:50:00Z'))
    const { now: _gone, ...older } = payload([finished()])
    const m = await open({ answers: { 'GET /scheduler/tasks': older } })
    assert.ok(lastLine(m).startsWith('Last run: Done, 30 minutes ago'), lastLine(m))
  })
})
