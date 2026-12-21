import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure, mountGuide, type GuideWorld, type Mounted } from './test-kit'
import { journey, overview, peoplePage, person, progress, setupUserStep, step, summary, useOrgStep } from './fixtures'
import { statusText } from './guide'

/**
 * The Onboarding screen, with the real components, the real client and a fake server that answers in the shapes of CONTRACT.md section 6.
 *
 * What these tests prove is what the SCREEN does with an answer: which tabs and journeys it draws, which step is open, what the one primary button is and where it goes, what a
 * manual action sends, and that nothing about a step changes until the server has said so. What the server decides (which steps a person may see, whether a step is done) is
 * the backend's and is checked there; here the fake server simply says it.
 */

afterEach(async () => { await disposeAll() })

/** Four HRMS steps: one done, one to do (the next), one waiting on it, one that can be skipped. Two more are first-use steps. */
const HRMS_STEPS = [
  step({ key: 'hrms.departments', title: 'Add departments', status: 'done', detail: '3 departments', doneWhen: 'At least one department exists', action: { label: 'Open departments', link: '/module/hrit-solutions/departments' } }),
  step({ key: 'hrms.leave_types', title: 'Add your leave types', status: 'todo', detail: null, progress: { have: 0, need: 1 }, canSkip: true, action: { label: 'Open leave types', link: '/module/hrit-solutions/leave-management/leave-configuration' } }),
  step({ key: 'hrms.holidays', title: 'Add your holidays', status: 'waiting', waitingOn: { key: 'hrms.leave_types', title: 'Add your leave types' }, action: { label: 'Open holidays', link: '/module/hrit-solutions/holidays' } }),
  step({ key: 'hrms.shifts', title: 'Set up shifts', status: 'todo', action: { label: 'Open shifts', link: '/module/hrit-solutions/shifts' } }),
  step({ key: 'hrms.first_leave', title: 'Apply for your first leave', kind: 'use', scope: 'user', status: 'todo', why: 'Try the flow once so you know what your team sees.', doneWhen: 'You have applied for leave once', action: { label: 'Apply for leave', link: '/module/hrit-solutions/leave-management/apply' } }),
  step({ key: 'hrms.profile', title: 'Check your profile', kind: 'use', scope: 'user', status: 'done', detail: 'your profile is complete', action: { label: 'Open my profile', link: '/profile' } }),
]

const world = (over: Partial<GuideWorld> = {}, journeys = [
  summary({ module: 'organization', title: 'Organisation', blurb: 'Departments, roles, people', setup: progress(4, 4), mine: progress(1, 1), next: null }),
  summary({ module: 'hrms', setup: progress(1, 4), mine: progress(1, 2) }),
  summary({ module: 'crm', title: 'Sales and marketing', blurb: 'Leads and deals', setup: progress(0, 3), mine: progress(0, 1), isNew: true }),
]): GuideWorld => ({
  overview: overview(journeys),
  journeys: {
    hrms: journey(HRMS_STEPS),
    organization: journey([step({ key: 'organization.departments', title: 'Add departments', status: 'done', detail: '3 departments' })], { module: 'organization', title: 'Organisation', blurb: 'Departments, roles, people' }),
    crm: journey([step({ key: 'crm.first_lead', title: 'Add your first lead', status: 'todo' })], { module: 'crm', title: 'Sales and marketing', blurb: 'Leads and deals' }),
  },
  ...over,
})

const gets = (m: Mounted, path: string) => m.calls.filter((c) => c.method === 'GET' && c.path === path)
const posts = (m: Mounted) => m.calls.filter((c) => c.method === 'POST')
const progressText = (m: Mounted) => m.k.one('[data-progress]')?.textContent ?? null

describe('the central page', () => {
  it('lists the journeys with "n of m", the ones with something left first, and opens the first of them with its steps', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const names = m.k.all('nav[aria-label="Modules"] li button, nav li button').map((b) => b.getAttribute('data-module'))
    assert.deepEqual(names, ['hrms', 'crm', 'organization'], 'unfinished first, finished last, the server\'s order within each')
    assert.ok(m.text().includes('1 of 4') && m.text().includes('0 of 3') && m.text().includes('4 of 4'))
    assert.equal(m.k.all('h2').map((h) => h.textContent).join(), 'HRMS', 'the first journey is the open one')
    assert.equal(progressText(m), '1 of 4 done')
    assert.ok(m.text().includes('1 not opened yet'), 'the count of journeys the person has not opened, in plain words')
    assert.ok(m.text().includes('Not opened yet'), 'and the one it is')
  })

  it('opens the next step with ONE primary button that goes to the real screen, marked so the screen can show the way back', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const next = m.row('hrms.leave_types')!
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-expanded'), 'true', 'the next step is open')
    assert.ok(next.textContent!.includes('Employees cannot apply for leave until a type exists.'))
    assert.ok(next.textContent!.includes('Done when at least one leave type exists'))
    assert.ok(!next.textContent!.includes('Found'), 'nothing is found yet, so no "Found 0 of 1" (the Done when line says what is needed)')

    const link = next.querySelector('a[data-step-link]') as HTMLAnchorElement
    assert.equal(link.textContent, 'Open leave types')
    assert.equal(link.getAttribute('href'), '/module/12/leave-management/leave-configuration?ob=hrms.leave_types')
    assert.equal(m.k.all('a[data-step-link]').length, 1, 'no other step is open, so there is exactly one button that opens a screen')
    assert.match(link.className, /bg-primary/, 'and it is the primary one')
    assert.match(link.className, /min-h-10/, 'a target of at least 40px')
  })

  it('draws every other step on one line, with its status in words, and folds the done ones under "Show completed (n)"', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    for (const key of ['hrms.holidays', 'hrms.shifts']) assert.equal(m.rowButton(key)!.getAttribute('aria-expanded'), 'false', `${key} is closed`)
    assert.ok(m.row('hrms.holidays')!.textContent!.includes('Waiting on Add your leave types'))
    assert.ok(m.row('hrms.shifts')!.textContent!.includes('To do'))
    assert.equal(m.row('hrms.departments'), null, 'a done step is not on the list yet')

    const toggle = m.button('Show completed (1)')!
    assert.equal(toggle.getAttribute('aria-expanded'), 'false')
    await m.press(toggle)
    assert.equal(m.button('Hide completed (1)')!.getAttribute('aria-expanded'), 'true')
    const done = m.row('hrms.departments')!
    assert.ok(done.textContent!.includes('Done'))
    assert.ok(done.textContent!.includes('Found 3 departments'), 'the moment: the real number the system found')
    assert.ok(done.querySelector('svg[data-mark="done"]'))
  })

  it('opens another step when it is pressed, and the status of each is a word, never only a colour or a shape', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    await m.press(m.rowButton('hrms.shifts'))
    assert.equal(m.rowButton('hrms.shifts')!.getAttribute('aria-expanded'), 'true')
    assert.ok(m.row('hrms.shifts')!.querySelector('a[data-step-link]'), 'its own button, in the quiet style')
    assert.doesNotMatch((m.row('hrms.shifts')!.querySelector('a[data-step-link]') as HTMLElement).className, /bg-primary/)

    await m.press(m.rowButton('hrms.shifts'))
    assert.equal(m.rowButton('hrms.shifts')!.getAttribute('aria-expanded'), 'false')
  })

  it('shows the checkbox in four shapes, hides each from a screen reader, and writes the status beside it', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A todo', status: 'todo' }),
        step({ key: 'hrms.b', title: 'B done', status: 'done' }),
        step({ key: 'hrms.c', title: 'C skipped', status: 'skipped', canSkip: true, state: { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' } }),
        step({ key: 'hrms.d', title: 'D waiting', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A todo' } }),
      ]) },
    }, [summary({ setup: progress(1, 3, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })
    await m.press(m.button('Show completed (1)'))

    for (const [key, status] of [['hrms.a', 'todo'], ['hrms.b', 'done'], ['hrms.c', 'skipped'], ['hrms.d', 'waiting']] as const) {
      const mark = m.row(key)!.querySelector('svg[data-mark]')!
      assert.equal(mark.getAttribute('data-mark'), status, key)
      assert.equal(mark.getAttribute('aria-hidden'), 'true', `${key}: the box says nothing a screen reader needs, its status is written`)
      assert.ok(m.rowButton(key)!.textContent!.includes(statusText({ status, waitingOn: status === 'waiting' ? { key: 'hrms.a', title: 'A todo' } : null })), `${key}: the status is text in the row`)
    }
    assert.ok(m.row('hrms.d')!.querySelector('rect[stroke-dasharray]'), 'waiting is a dotted box')
    assert.ok(m.row('hrms.c')!.querySelector('svg path'), 'skipped has its dash')
    assert.ok(m.row('hrms.b')!.querySelector('svg path[d^="M5.75"]'), 'done has its tick')
  })

  it('opens on Organisation setup and shows the My start steps on their own tab, with their own progress in the list', async () => {
    const m = await mountGuide(world())

    assert.deepEqual(m.k.all('[role="tab"]').map((t) => t.textContent), ['Organisation setup', 'My start'])
    assert.equal(m.k.one('[role="tab"][aria-selected="true"]')!.textContent, 'Organisation setup', 'a person who may configure the organisation starts there')
    assert.ok(m.row('hrms.leave_types') && !m.row('hrms.first_leave'), 'setup steps only')

    await m.press(m.button('My start'))
    assert.ok(m.row('hrms.first_leave') && !m.row('hrms.leave_types'), 'first-use steps only')
    assert.equal(progressText(m), '1 of 2 done')
    assert.equal(m.router.lastSearch(), 'tab=start', 'the tab is in the address')
  })

  it('keeps the chosen journey in the address and shows its steps, never the steps of the one before', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world()
    w.journeys!.crm = async () => { await gate; return journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) }
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.k.one('button[data-module="crm"]'), 5)
    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
    assert.ok(!m.row('hrms.leave_types'), 'the first journey\'s steps are gone while the second one is read')
    assert.ok(m.k.one('[data-loading]'), 'a loading state stands in')
    assert.equal(m.k.one('button[data-module="crm"]')!.getAttribute('aria-current'), 'true')

    release()
    await m.k.tick(30)
    assert.ok(m.row('crm.first_lead'))
  })

  it('offers a native select below 640px, with the same journeys and their progress', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const select = m.k.one('select[name="module"]') as HTMLSelectElement

    assert.ok(select && m.k.w.document.querySelector(`label[for="${select.id}"]`)?.textContent === 'Module')
    assert.deepEqual(Array.from(select.options).map((o) => o.textContent), ['HRMS, 1 of 4', 'Sales and marketing, 0 of 3, not opened yet', 'Organisation, 4 of 4'])
    assert.match(select.parentElement!.className, /sm:hidden/)
    assert.match(m.k.one('nav')!.parentElement!.className, /hidden sm:block/)

    await m.setValue(select, 'crm')
    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
  })
})

describe('which tab a step sits on (by scope, not by kind)', () => {
  const mixed = journey([
    step({ key: 'talent.a', title: 'Set up hiring stages', kind: 'setup', scope: 'org' }),
    useOrgStep({ key: 'talent.b', title: 'Post your first job' }),
    setupUserStep({ key: 'talent.c', title: 'Add your bank details' }),
    step({ key: 'talent.d', title: 'Apply for your first leave', kind: 'use', scope: 'user' }),
  ], { module: 'talent', title: 'Talent', blurb: 'Hiring' })
  const talent = [summary({ module: 'talent', title: 'Talent', blurb: 'Hiring', setup: progress(0, 2), mine: progress(0, 2), next: null })]

  it('puts a use step the organisation shares on Organisation setup, and a personal setup step on My start', async () => {
    const m = await mountGuide(world({ journeys: { talent: mixed } }, talent), { search: 'tab=setup' })

    assert.deepEqual(['talent.a', 'talent.b'].map((key) => m.row(key) !== null), [true, true])
    assert.deepEqual(['talent.c', 'talent.d'].map((key) => m.row(key) !== null), [false, false])
    assert.equal(progressText(m), '0 of 2 done')

    await m.press(m.button('My start'))
    assert.deepEqual(['talent.c', 'talent.d'].map((key) => m.row(key) !== null), [true, true])
    assert.deepEqual(['talent.a', 'talent.b'].map((key) => m.row(key) !== null), [false, false])
  })

  it('lists a journey on a tab by the overview groups, so a person with only organisation steps has no My start', async () => {
    const m = await mountGuide(world({ journeys: { talent: journey([useOrgStep()], { module: 'talent', title: 'Talent' }) } }, [summary({ module: 'talent', title: 'Talent', setup: progress(0, 1), mine: progress(0, 0) })]))

    assert.deepEqual(m.k.all('[role="tab"]').map((t) => t.textContent), ['Organisation setup'])
    assert.ok(m.row('talent.first_job'))
  })
})

describe('the page pinned to one module (?module=)', () => {
  it('asks for that module only, draws no list and no select, and the journey fills the page', async () => {
    const m = await mountGuide(world(), { search: 'module=hrms&tab=setup', module: 'hrms' })

    assert.equal(gets(m, '/onboarding/overview')[0].query.get('module'), 'hrms')
    assert.equal(m.k.all('nav').length, 0, 'no module list')
    assert.equal(m.k.all('select').length, 0, 'no module select')
    assert.equal(m.k.all('h2').map((h) => h.textContent).join(), 'HRMS')
    assert.ok(m.row('hrms.leave_types'))
    assert.deepEqual(gets(m, '/onboarding/journeys/hrms').length, 1)
    assert.equal(gets(m, '/onboarding/journeys/crm').length, 0, 'nothing else is read')
  })

  it('says so, in a plain sentence, when the person has nothing in that module', async () => {
    const m = await mountGuide(world({ overview: overview([]) }), { search: 'module=lms', module: 'lms' })

    assert.ok(m.text().includes('There is nothing to set up or start in this module for your role yet'))
    assert.equal(gets(m, '/onboarding/journeys/lms').length, 0)
  })
})

describe('who may manage', () => {
  const people = peoplePage([
    person({ id: 12, name: 'Asha Patel', roleLabel: 'Employee', done: 1, total: 3, next: 'Apply for your first leave' }),
    person({ id: 13, name: 'Ravi Shah', roleLabel: 'HR manager', done: 3, total: 3, next: null }),
  ], { page: 1, pages: 3, total: 52 })

  it('a viewer who cannot manage gets no People tab and the screen never asks for people', async () => {
    const m = await mountGuide(world({ people }))

    assert.ok(!m.k.all('[role="tab"]').some((t) => t.textContent === 'People'))
    assert.equal(gets(m, '/onboarding/people').length, 0)
  })

  it('a viewer who can manage gets the People tab: a compact table with name, role, "n of m" and next step, in pages', async () => {
    const m = await mountGuide(world({ people, overview: overview([summary()], { canManage: true }) }))

    assert.ok(m.k.all('[role="tab"]').some((t) => t.textContent === 'People'))
    assert.equal(gets(m, '/onboarding/people').length, 0, 'nothing is asked for until the tab is opened')
    await m.press(m.button('People'))

    assert.deepEqual(m.k.all('thead th').map((th) => th.textContent), ['Person', 'Progress', 'Next step'])
    const rows = m.k.all('tbody tr')
    assert.equal(rows.length, 2)
    assert.ok(rows[0].textContent!.includes('Asha Patel') && rows[0].textContent!.includes('Employee') && rows[0].textContent!.includes('1 of 3') && rows[0].textContent!.includes('Apply for your first leave'))
    assert.ok(rows[1].textContent!.includes('3 of 3') && rows[1].textContent!.includes('Everything is done'))
    assert.ok(m.text().includes('Page 1 of 3, 52 people'))
    assert.ok(m.k.one('table caption')!.textContent === 'People and their progress')
    assert.equal(m.k.one('[role="region"][aria-label="People and their progress"]')!.getAttribute('tabindex'), '0', 'the table can be scrolled from the keyboard')

    assert.equal((m.button('Previous page') as HTMLButtonElement).disabled, true)
    await m.press(m.button('Next page'))
    assert.equal(gets(m, '/onboarding/people')[1].query.get('page'), '2')
  })

  it('refuses a person the server refuses, in the server\'s words, with no Retry that cannot help', async () => {
    const m = await mountGuide(world({ people: failure(403, 'You do not have access to this list.'), overview: overview([summary()], { canManage: true }) }))
    await m.press(m.button('People'))

    assert.ok(m.text().includes('You do not have access to this list.'))
    assert.equal(m.button('Try again'), null)
  })

  it('filters by module on the central page, and starts again from page 1', async () => {
    const two = overview([summary(), summary({ module: 'crm', title: 'Sales and marketing' })], { canManage: true })
    const m = await mountGuide(world({ people, overview: two }))
    await m.press(m.button('People'))
    await m.press(m.button('Next page'))
    await m.setValue(m.k.one('select[name="module"]:not([id*="module-list"])') ?? m.k.all('select[name="module"]').at(-1)!, 'crm')
    await m.k.tick(30)

    const last = gets(m, '/onboarding/people').at(-1)!
    assert.equal(last.query.get('module'), 'crm')
    assert.equal(last.query.get('page'), '1')
  })
})

describe('a step flipping after a refetch', () => {
  it('reads again when the person comes back to the window: the step is done, the next one is open, and the sentence says so', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    assert.equal(progressText(m), '1 of 4 done')
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-expanded'), 'true')

    // The person made a leave type on the real screen. The server now proves it.
    w.journeys!.hrms = journey([
      HRMS_STEPS[0],
      { ...HRMS_STEPS[1], status: 'done', detail: '4 leave types', progress: { have: 4, need: 1 } },
      { ...HRMS_STEPS[2], status: 'todo', waitingOn: null },
      HRMS_STEPS[3], HRMS_STEPS[4], HRMS_STEPS[5],
    ])
    w.overview = overview([summary({ setup: progress(2, 4), mine: progress(1, 2) })])
    const before = gets(m, '/onboarding/journeys/hrms').length
    await m.comeBack()

    assert.equal(gets(m, '/onboarding/journeys/hrms').length, before + 1, 'the journey was read again')
    assert.equal(progressText(m), '2 of 4 done')
    assert.equal(m.k.one('[data-progress]')!.getAttribute('aria-live'), 'polite', 'the change is announced')
    assert.equal(m.row('hrms.leave_types'), null, 'it moved under the completed steps')
    assert.equal(m.rowButton('hrms.holidays')!.getAttribute('aria-expanded'), 'true', 'the next step is the one that was waiting')
    await m.press(m.button('Show completed (2)'))
    assert.ok(m.row('hrms.leave_types')!.textContent!.includes('Found 4 leave types'))
  })

  it('does not change anything by itself: with the server\'s answer unchanged, nothing on the page moves', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const html = m.k.one('[data-journey]')!.innerHTML
    await m.comeBack()

    assert.equal(m.k.one('[data-journey]')!.innerHTML, html)
  })

  it('keeps what it showed, and says so, when the second read fails', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    w.journeys!.hrms = failure(500, 'The server could not answer.')
    await m.comeBack()

    assert.ok(m.row('hrms.leave_types'), 'the steps stay')
    assert.ok(m.text().includes('These steps could not be refreshed. The server could not answer.'))
    assert.ok(m.button('Try again'))
  })
})

describe('skipping, marking done and reopening', () => {
  it('skip asks first, sends the reason, and changes nothing on the page until the server has answered and the list is read again', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.button('Skip this step'))
    const dialog = m.k.one('[role="alertdialog"]')!
    assert.ok(dialog.textContent!.includes('Skip this step?') && dialog.textContent!.includes('Reason (optional)'))
    assert.equal(posts(m).length, 0, 'asking sends nothing')

    await m.setValue(m.k.one('textarea[name="note"]')!, '  We have no night shift  ')
    // The server will say yes; by the time the list is read again it shows the step as skipped.
    w.journeys!.hrms = journey([HRMS_STEPS[0], { ...HRMS_STEPS[1], status: 'skipped', state: { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' } }, ...HRMS_STEPS.slice(2)])
    const before = gets(m, '/onboarding/journeys/hrms').length
    await m.press(m.button('Skip step'))

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/onboarding/steps/hrms.leave_types', { action: 'skip', note: 'We have no night shift' }]], 'the key in the address, the reason trimmed')
    assert.equal(gets(m, '/onboarding/journeys/hrms').length, before + 1, 'read again, not edited')
    assert.equal(m.k.one('[role="alertdialog"]'), null, 'the question is closed')
    assert.ok(m.row('hrms.leave_types')!.textContent!.includes('Skipped'))
    assert.ok(m.row('hrms.leave_types')!.querySelector('svg[data-mark="skipped"]'))
    assert.ok(m.k.one('[role="status"].sr-only')!.textContent!.includes('Add your leave types: skipped'), 'announced')
    assert.equal(m.k.w.document.activeElement, m.rowButton('hrms.leave_types'), 'and the cursor is back on the step the person acted on')
  })

  it('puts the cursor on the heading when the step they acted on has moved out of the list (marked done)', async () => {
    const w = world({ journeys: { hrms: journey([step({ key: 'hrms.read', title: 'Read how approvals work', status: 'todo', canAcknowledge: true })]) } }, [summary({ setup: progress(0, 1), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.button('Mark as done'))
    w.journeys!.hrms = journey([step({ key: 'hrms.read', title: 'Read how approvals work', status: 'done', state: { status: 'acknowledged', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: null } })])
    await m.press(m.button('Mark as done', m.k.one('[role="alertdialog"]')!))

    assert.equal(m.row('hrms.read'), null, 'it is under "Show completed" now')
    assert.equal(m.k.w.document.activeElement, m.k.one('h2'), 'so the cursor is on the heading of the journey, not lost')
  })

  it('while the request is out the step still reads "To do": nothing is edited ahead of the server, and it changes only when the list is read again', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world({ answers: { 'POST /onboarding/steps/hrms.leave_types': async () => { await gate; return { ok: true } } } })
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'), 5)
    assert.ok(m.button('Working…'), 'the request is out')
    assert.ok(m.row('hrms.leave_types')!.querySelector('svg[data-mark="todo"]'), 'still an empty box')
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('To do'))
    assert.equal(progressText(m), '1 of 4 done')

    w.journeys!.hrms = journey([HRMS_STEPS[0], { ...HRMS_STEPS[1], status: 'skipped' }, ...HRMS_STEPS.slice(2)])
    release()
    await m.k.tick(30)
    await m.k.tick(30)
    assert.ok(m.row('hrms.leave_types')!.querySelector('svg[data-mark="skipped"]'), 'now the server says so')
  })

  it('sends no note when none was written', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'skip' }])
  })

  it('an error: the server\'s own sentence is shown in the question, the step is unchanged, and the person can cancel or try again', async () => {
    const w = world({ answers: { 'POST /onboarding/steps/hrms.leave_types': failure(422, 'This step cannot be skipped.') } })
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'))

    const dialog = m.k.one('[role="alertdialog"]')!
    assert.ok(dialog, 'still open')
    assert.equal(dialog.querySelector('[role="alert"]')!.textContent, 'This step cannot be skipped.')
    assert.ok(m.row('hrms.leave_types')!.textContent!.includes('To do'), 'nothing was changed ahead of the answer')
    assert.ok(m.row('hrms.leave_types')!.querySelector('svg[data-mark="todo"]'))
    assert.equal(posts(m).length, 1)

    await m.press(m.button('Cancel'))
    assert.equal(m.k.one('[role="alertdialog"]'), null)
    assert.equal(posts(m).length, 1, 'cancelling sends nothing more')
  })

  it('offers Skip only on a step the server says can be skipped, and Mark as done only on one it says can be acknowledged', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A', status: 'todo', canSkip: false, canAcknowledge: false }),
        step({ key: 'hrms.b', title: 'B', status: 'todo', canAcknowledge: true }),
      ]) },
    }, [summary({ setup: progress(0, 2), mine: progress(0, 0) })]), { search: 'tab=setup' })

    assert.equal(m.button('Skip this step'), null)
    assert.equal(m.button('Mark as done'), null, 'the second step is closed')
    await m.press(m.rowButton('hrms.b'))
    assert.ok(m.button('Mark as done'))
    assert.equal(m.button('Skip this step'), null, 'the server did not offer a skip')
  })

  it('mark as done asks first, then sends "acknowledge"', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([step({ key: 'hrms.read', title: 'Read how approvals work', status: 'todo', canAcknowledge: true })]) },
    }, [summary({ setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    await m.press(m.button('Mark as done'))
    assert.ok(m.k.one('[role="alertdialog"]')!.textContent!.includes('Mark this step as done?'))
    assert.equal(posts(m).length, 0)
    await m.press(m.button('Mark as done', m.k.one('[role="alertdialog"]')!))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'acknowledge' }])
  })

  it('reopen sends "reopen" at once (it asks for nothing), and an error shows on the step', async () => {
    const skipped = step({ key: 'hrms.a', title: 'Night shift', status: 'skipped', canSkip: true, state: { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' } })
    const w = world({ journeys: { hrms: journey([skipped]) }, answers: { 'POST /onboarding/steps/hrms.a': failure(404, 'That step is not available to you.') } }, [summary({ setup: progress(0, 0, 1), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.press(m.rowButton('hrms.a'))
    assert.ok(m.row('hrms.a')!.textContent!.includes('Skipped by Asha Patel on 21 Dec 2026'))
    assert.ok(m.row('hrms.a')!.textContent!.includes('We have no night shift'))
    await m.press(m.button('Reopen'))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'reopen' }])
    assert.equal(m.row('hrms.a')!.querySelector('[role="alert"]')!.textContent, 'This step is no longer available to you.', 'a 404 reads the same whether the step was hidden or never existed, and is not the wording of the server')
    assert.equal(gets(m, '/onboarding/journeys/hrms').length >= 2, true, 'and the list is read again')
  })

  it('a double press makes one request: the controls are off while the first is out', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const m = await mountGuide(world({ answers: { 'POST /onboarding/steps/hrms.leave_types': async () => { await gate; return { ok: true } } } }), { search: 'tab=setup' })

    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'), 5)
    assert.equal((m.button('Working…') as HTMLButtonElement).disabled, true)
    assert.equal((m.button('Cancel') as HTMLButtonElement).disabled, true)
    await m.press(m.button('Working…'), 5)
    assert.equal(posts(m).length, 1)
    release()
    await m.k.tick(30)
  })
})

describe('a waiting step', () => {
  it('names what it waits for, offers no button to open its screen, and can take the person to that step', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    await m.press(m.rowButton('hrms.holidays'))
    const panel = m.row('hrms.holidays')!
    assert.ok(panel.textContent!.includes('Waiting on Add your leave types.'))
    assert.equal(panel.querySelector('a[data-step-link]'), null, 'its screen would not let the person finish it yet')

    await m.press(m.button('Go to that step'))
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-expanded'), 'true')
    assert.equal(m.k.w.document.activeElement, m.rowButton('hrms.leave_types'), 'and puts the cursor there')
  })
})

describe('the end of a journey', () => {
  it('says it is finished in a plain sentence and offers the next journey with something left', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)), crm: journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) },
    }, [summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup&journey=hrms' })

    assert.ok(m.text().includes('Everything in HRMS is done.'))
    assert.ok(!m.text().includes('!'))
    await m.press(m.button('Next: Sales and marketing'))
    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
  })
})

describe('the first read, and when it fails', () => {
  it('stands a loading state in place, with words for a screen reader, until the first answer', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world({ overview: async () => { await gate; return overview([summary()]) } })
    const m = await mountGuide(w, { search: 'tab=setup' })

    assert.ok(m.k.one('[data-loading]'))
    assert.equal(m.k.one('[data-loading]')!.getAttribute('aria-busy'), 'true')
    assert.ok(m.text().includes('Loading your steps…'))
    assert.equal(m.k.all('[class*="animate-pulse"]').length, 0, 'nothing pulses')

    release()
    await m.k.tick(30)
    await m.k.tick(30)
    assert.equal(m.k.one('[data-loading]'), null)
    assert.ok(m.row('hrms.leave_types'))
  })

  it('shows the server\'s sentence and a Try again that reads it again', async () => {
    const w = world({ overview: failure(500, 'Platform Services is not available just now.') })
    const m = await mountGuide(w)

    assert.equal(m.k.one('[role="alert"]')!.textContent!.startsWith('Platform Services is not available just now.'), true)
    w.overview = overview([summary()])
    await m.press(m.button('Try again'))

    assert.equal(m.k.one('[role="alert"]'), null)
    assert.ok(m.k.one('[role="tablist"]'))
  })

  it('a journey the server says is not there (404) is one sentence, not an error', async () => {
    const m = await mountGuide(world({ journeys: { hrms: failure(404, 'There is nothing here for you.') } }), { search: 'tab=setup' })

    assert.ok(m.text().includes('There are no steps here for your role.'))
    assert.equal(m.k.all('[role="alert"]').length, 0)
  })
})

describe('a person with no role', () => {
  it('sees one plain sentence, no tabs, and the screen asks for nothing else', async () => {
    const m = await mountGuide(world({ overview: overview([], { notice: 'no_role', role: '', roleLabel: '' }) }))

    assert.ok(m.text().includes('Your account has no role yet, so there are no steps to show. Contact your administrator to have one given to you.'))
    assert.equal(m.k.all('[role="tab"]').length, 0)
    assert.equal(m.calls.length, 1, 'one read, of the overview')
    assert.equal(m.k.all('button').length, 0)
  })
})

describe('opening a journey', () => {
  it('tells the server once that a new journey was opened, and reads again so "Not opened yet" goes', async () => {
    const w = world({}, [summary({ isNew: true })])
    const m = await mountGuide(w, { search: 'tab=setup' })

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/onboarding/seen', { modules: ['hrms'] }]])
    assert.ok(gets(m, '/onboarding/overview').length >= 2, 'the overview was read again after')
    await m.comeBack()
    assert.equal(posts(m).length, 1, 'and it is not sent again')
  })

  it('does not tell the server about a journey that is not new', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    assert.equal(posts(m).length, 0)
  })
})

describe('the button of a step the person\'s menu cannot reach', () => {
  it('says so in words, and draws no button that would lead nowhere', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', links: { resolve: () => null, ready: true } })

    assert.equal(m.k.all('a[data-step-link]').length, 0)
    assert.ok(m.text().includes('This screen is not in your menu.'))
  })

  it('draws it switched off while the menu is still being read, without that sentence', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', links: { resolve: () => null, ready: false } })

    assert.equal(m.k.all('a[data-step-link]').length, 0)
    assert.equal(m.k.all('span[aria-disabled="true"]').length, 1)
    assert.ok(!m.text().includes('This screen is not in your menu.'))
  })
})

describe('the keyboard', () => {
  it('has no positive tab stop and follows reading order: the tabs, then the list, then the steps and the open step\'s controls', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const stops = Array.from(m.k.w.document.querySelectorAll('button, a[href], select, textarea, input, [tabindex]') as NodeListOf<HTMLElement>).filter((el) => {
      const index = el.getAttribute('tabindex')
      return !(el as HTMLButtonElement).disabled && index !== '-1' && !el.closest('.sm\\:hidden')
    }) as HTMLElement[]

    assert.ok(stops.every((el) => !(Number(el.getAttribute('tabindex')) > 0)), 'no positive tabindex anywhere')
    const names = stops.map((el) => el.getAttribute('data-module') ?? el.getAttribute('data-step-link') ?? el.getAttribute('role') ?? el.id.replace(/^onboarding-step-/, '') ?? el.tagName)
    const at = (needle: string) => names.findIndex((name) => name === needle)

    assert.ok(at('tab') >= 0 && at('tab') < at('hrms'), 'the tabs come before the list')
    assert.ok(at('hrms') < at('crm') && at('crm') < at('organization'), 'the list is in order')
    assert.ok(at('organization') < at('hrms.leave_types'), 'the list comes before the steps')
    assert.ok(at('hrms.leave_types') < at('hrms.leave_types') + 1 && names[at('hrms.leave_types') + 1] === 'hrms.leave_types', 'the open step\'s button is next after its row')
    assert.ok(at('hrms.leave_types') < at('hrms.holidays') && at('hrms.holidays') < at('hrms.shifts'), 'the rows are in the server\'s order')
  })

  it('moves between tabs with the arrow keys and puts the focus ring on every control by class', async () => {
    const m = await mountGuide(world())
    const first = m.k.one('[role="tab"][aria-selected="true"]')!

    await m.k.press('ArrowRight', first)
    assert.equal(m.router.lastSearch(), 'tab=start')
    for (const el of m.k.all('button, a[href], select, textarea')) {
      assert.match(el.className, /focus-visible:(ring|border|outline)/, `${m.nameOf(el)} shows where the focus is`)
    }
  })
})

describe('the words and the look of the screen', () => {
  it('uses no word from the banned list, no exclamation mark and no emoji in anything it draws, open or closed', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.press(m.button('Show completed (1)'))
    await m.press(m.rowButton('hrms.shifts'))
    await m.press(m.button('Skip this step'))
    const drawn = m.text()

    assert.doesNotMatch(drawn, /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b/i)
    assert.doesNotMatch(drawn, /!/)
    assert.doesNotMatch(drawn, /\p{Extended_Pictographic}/u)
    assert.doesNotMatch(drawn, /\bNew\b/, 'no "New" badge: a journey not opened yet is "Not opened yet"')
  })

  it('draws none of the things the design direction rules out', async () => {
    const m = await mountGuide(world({}, [summary({ isNew: true }), summary({ module: 'crm', title: 'Sales' })]), { search: 'tab=setup' })
    await m.press(m.button('Show completed (1)'))
    const html = m.k.w.document.body.innerHTML

    for (const banned of [/bg-gradient/, /from-\w+-\d+/, /\banimate-(pulse|ping|bounce)\b/, /transition-all/, /hover:scale/, /\buppercase\b/, /\btracking-(wide|wider|widest)\b/, /g2g-premium/, /shadow-\[0_0/, /\bblur-/, /\bitalic\b/, /text-\[\d+px\]/]) {
      assert.doesNotMatch(html, banned, String(banned))
    }
    assert.equal(m.k.all('[class*="font-bold"], [class*="font-semibold"], [class*="font-extrabold"]').length, 0, 'weights are 400 and 500')
  })

  it('sets every figure in tabular numbers', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const figures = m.k.all('[data-progress], [data-figure]')
    assert.ok(figures.length >= 4, 'the progress sentence and one figure per journey')
    for (const el of figures) assert.match(el.className, /tabular-nums/)
  })
})
