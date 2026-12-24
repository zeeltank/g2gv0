import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { failure, mountGuide, type GuideWorld, type Mounted } from './test-kit'
import { journey, overview, peoplePage, person, progress, setupUserStep, step, summary, useOrgStep } from './fixtures'
import { statusText } from './guide'

/**
 * The Onboarding screen, with the real components, the real client and a fake server that answers in the shapes of CONTRACT.md section 6.
 *
 * What these tests prove is what the SCREEN does with an answer: which tabs, module cards and journeys it draws, how a journey is drawn (a ribbon of numbered chevrons on a wide
 * screen, a stacked list on a narrow one, always ending in a pill), which step is "next", what the step drawer says and offers, what a manual action sends, and that nothing about
 * a step changes until the server has said so. What the server decides (which steps a person may see, whether a step is done) is the backend's and is checked there; here the
 * fake server simply says it.
 *
 * Where the old accordion rows, the "Show completed" fold and the four checkbox shapes used to stand, the same property is proved on the new drawing and the comment says so.
 */

afterEach(async () => { await disposeAll() })

/** Four HRMS steps for the organisation: one done, one to do (the next), one waiting on it, one more to do. Two more are first-use steps (the "My start" tab). */
const HRMS_STEPS = [
  step({ key: 'hrms.departments', title: 'Add departments', status: 'done', detail: '3 departments', doneWhen: 'At least one department exists', action: { label: 'Open departments', link: '/module/hrit-solutions/departments' } }),
  step({ key: 'hrms.leave_types', title: 'Add your leave types', status: 'todo', detail: null, progress: { have: 0, need: 1 }, canSkip: true, action: { label: 'Open leave types', link: '/module/hrit-solutions/leave-management/leave-configuration' } }),
  step({ key: 'hrms.holidays', title: 'Add your holidays', status: 'waiting', waitingOn: { key: 'hrms.leave_types', title: 'Add your leave types' }, action: { label: 'Open holidays', link: '/module/hrit-solutions/holidays' } }),
  step({ key: 'hrms.shifts', title: 'Set up shifts', status: 'todo', action: { label: 'Open shifts', link: '/module/hrit-solutions/shifts' } }),
  step({ key: 'hrms.first_leave', title: 'Apply for your first leave', kind: 'use', scope: 'user', status: 'todo', why: 'Try the flow once so you know what your team sees.', doneWhen: 'You have applied for leave once', action: { label: 'Apply for leave', link: '/module/hrit-solutions/leave-management/apply' } }),
  step({ key: 'hrms.profile', title: 'Check your profile', kind: 'use', scope: 'user', status: 'done', detail: 'your profile is complete', action: { label: 'Open my profile', link: '/profile' } }),
]

const SETUP_KEYS = ['hrms.departments', 'hrms.leave_types', 'hrms.holidays', 'hrms.shifts']

const world = (over: Partial<GuideWorld> = {}, journeys = [
  summary({ module: 'organization', title: 'Organisation', blurb: 'Departments, roles, people', setup: progress(4, 4), mine: progress(1, 1), next: null }),
  summary({ module: 'hrms', setup: progress(1, 4), mine: progress(1, 2), next: { key: 'hrms.leave_types', title: 'Add your leave types', scope: 'org' } }),
  summary({ module: 'crm', title: 'Sales and marketing', blurb: 'Leads and deals', setup: progress(0, 3), mine: progress(0, 1), isNew: true, next: { key: 'crm.first_lead', title: 'Add your first lead', scope: 'org' } }),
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
const active = (m: Mounted) => m.k.w.document.activeElement
const visualOf = (m: Mounted, key: string) => m.row(key)?.getAttribute('data-visual') ?? null
const statusOf = (m: Mounted, key: string) => m.row(key)?.getAttribute('data-status') ?? null
const journeyHeading = (m: Mounted) => m.k.one('section[data-journey] h2')
const drawerTitle = (m: Mounted) => m.drawer()?.querySelector('h2') ?? null
const drawerKey = (m: Mounted) => m.drawer()?.getAttribute('data-step-drawer') ?? null
const closeDrawer = async (m: Mounted) => { await m.k.press('Escape'); await m.k.tick(30) }
const ribbon = (m: Mounted) => m.k.one('div[role="group"][aria-label="Steps"]')
const stack = (m: Mounted) => m.k.one('ol[aria-label="Steps"]')
/** The keys of the steps on the page, in the order they are in the DOM. */
const stepKeys = (m: Mounted) => m.k.all('[data-step]').map((el) => el.getAttribute('data-step'))
const pill = (m: Mounted) => m.k.one('[data-finish]')
/** The server's answer after the person made a leave type: that step is done, the one that waited on it is open. */
const leaveTypesMade = () => journey([
  HRMS_STEPS[0],
  { ...HRMS_STEPS[1], status: 'done', detail: '4 leave types', progress: { have: 4, need: 1 } },
  { ...HRMS_STEPS[2], status: 'todo', waitingOn: null },
  HRMS_STEPS[3], HRMS_STEPS[4], HRMS_STEPS[5],
])
/**
 * Never hand a DOM node to `assert.equal`: when it fails, the message prints the whole node with its React fibers and the process runs out of memory. These two compare with `===` and
 * say only the sentence.
 */
const is = (actual: unknown, expected: unknown, message?: string) => assert.ok(actual === expected, message ?? 'the same element')
const gone = (actual: unknown, message?: string) => assert.ok(actual === null, message ?? 'nothing is there')
const skippedState = { status: 'skipped', by: 'Asha Patel', at: '2026-12-21T10:00:00Z', note: 'We have no night shift' } as const

describe('the central page', () => {
  it('lists the journeys as cards with "n of m", the ones with something left first, and opens the first of them with its steps', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const nav = m.k.one('nav[aria-labelledby]')!
    assert.equal(m.k.w.document.getElementById(nav.getAttribute('aria-labelledby')!)!.textContent, 'Modules', 'the list of cards is named')
    assert.deepEqual(m.k.all('nav[aria-labelledby] ul > li > button[data-module]').map((b) => b.getAttribute('data-module')), ['hrms', 'crm', 'organization'], 'unfinished first, finished last, the server\'s order within each')
    assert.deepEqual(m.k.all('nav button[data-module] [data-figure]').map((f) => f.textContent), ['1 of 4', '0 of 3', '4 of 4'])
    assert.equal(m.k.all('h2').map((h) => h.textContent).join(), 'HRMS', 'the first journey is the open one')
    assert.equal(m.k.one('section[data-journey]')!.getAttribute('data-journey'), 'hrms')
    assert.equal(m.k.one('section[data-journey]')!.getAttribute('aria-labelledby'), m.k.one('section[data-journey] h2')!.id, 'the journey is named by its heading')
    assert.equal(progressText(m), '1 of 4 done')
  })

  it('says in plain words how many journeys are not opened yet, above the cards and under the select, and marks the card it is', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const counts = m.k.all('p').filter((p) => p.textContent === '1 not opened yet')
    assert.equal(counts.length, 2, 'the count is written above the grid and under the select, so either layout has it')
    assert.deepEqual(counts.map((p) => Boolean(p.closest('.sm\\:hidden'))).sort(), [false, true])
    assert.ok(m.k.one('button[data-module="crm"]')!.textContent!.includes('Not opened yet'), 'the card of the journey that is not opened yet says so')
    assert.ok(!m.k.one('button[data-module="hrms"]')!.textContent!.includes('Not opened yet'))
    assert.doesNotMatch(m.text(), /\bNew\b/, 'no "New" badge')
  })

  it('draws the first step still to do as the next one, and pressing it opens its drawer with ONE primary button that goes to the real screen, marked so the screen can show the way back', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    // The old accordion opened the next step by itself; now it is marked on the ribbon and the drawer opens when the person presses it.
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-current'), 'step', 'the next step is marked for a screen reader')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'next')
    gone(m.drawer(), 'nothing is open until a step is pressed')
    assert.equal(m.k.all('a[data-step-link]').length, 0, 'so no button that opens a screen is drawn yet')

    const drawer = await m.openStep('hrms.leave_types')
    assert.ok(drawer.textContent!.includes('Employees cannot apply for leave until a type exists.'))
    assert.ok(drawer.textContent!.includes('Done when at least one leave type exists'))
    assert.ok(!drawer.textContent!.includes('Found'), 'nothing is found yet, so no "Found 0 of 1" (the Done when line says what is needed)')
    assert.ok(drawer.textContent!.includes('Next step'), 'the drawer says it is the next step')

    const link = drawer.querySelector('a[data-step-link]') as HTMLAnchorElement
    assert.equal(link.textContent, 'Open leave types')
    assert.equal(link.getAttribute('href'), '/module/12/leave-management/leave-configuration?ob=hrms.leave_types')
    assert.equal(link.getAttribute('data-step-link'), 'hrms.leave_types')
    assert.equal(m.k.all('a[data-step-link]').length, 1, 'exactly one button on the whole screen opens a screen')
    assert.match(link.className, /bg-primary/, 'and it is the primary one')
    assert.match(link.className, /min-h-10/, 'a target of at least 40px')
  })

  it('draws every step on the ribbon, the done ones too, with its status in words, and has no "Show completed" fold any more', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    // Where the old list folded the done steps away, the ribbon is the road: every step is on it, in the server's order, so a person sees how far they have come.
    assert.deepEqual(stepKeys(m), SETUP_KEYS)
    assert.doesNotMatch(m.text(), /(Show|Hide) completed/)
    gone(m.button('Show completed (1)'))
    assert.equal(m.k.all('[aria-expanded]').length, 0, 'and nothing on the page is an accordion that opens and closes')
    assert.ok(m.rowButton('hrms.departments')!.textContent!.includes('Done'))
    assert.ok(m.rowButton('hrms.holidays')!.textContent!.includes('Waiting on Add your leave types'))
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('To do'))
    assert.ok(m.rowButton('hrms.shifts')!.textContent!.includes('To do'))
    assert.equal(statusOf(m, 'hrms.departments'), 'done')
    assert.equal(visualOf(m, 'hrms.departments'), 'done')
    assert.equal(m.k.all('[data-step]').length, 4, 'one cell per step')

    // The moment: what the system found is in the drawer of the done step, as the real number.
    const drawer = await m.openStep('hrms.departments')
    assert.ok(drawer.querySelector('[data-badge="done"]')!.textContent!.includes('Done'))
    assert.ok(drawer.textContent!.includes('Found 3 departments'), 'the real number the system found')
    assert.ok(drawer.textContent!.includes('Done when at least one department exists'))
  })

  it('opens the step that is pressed in its own drawer, in the quiet style when it is not the next one, and the Close button closes it', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    await m.openStep('hrms.shifts')
    assert.equal(drawerKey(m), 'hrms.shifts')
    const link = m.drawer()!.querySelector('a[data-step-link]') as HTMLElement
    assert.equal(link.textContent, 'Open shifts', 'its own button')
    assert.doesNotMatch(link.className, /bg-primary/, 'in the quiet style: only the next step has the primary one')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.getAttribute('data-badge'), 'todo')
    assert.ok(!m.drawer()!.textContent!.includes('Next step'))

    // The old row closed when it was pressed again; the drawer has its Close button (Escape is in "the step drawer").
    await m.press(m.button('Close'))
    gone(m.drawer())
    assert.equal(m.k.all('a[data-step-link]').length, 0)
  })

  it('draws each step as a different visual with its own icon, so the status is never the colour alone, and keeps what the server said in `data-status`', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A first to do', status: 'todo' }),
        step({ key: 'hrms.b', title: 'B done', status: 'done' }),
        step({ key: 'hrms.c', title: 'C skipped', status: 'skipped', canSkip: true, state: { ...skippedState } }),
        step({ key: 'hrms.d', title: 'D waiting', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A first to do' } }),
        step({ key: 'hrms.e', title: 'E second to do', status: 'todo' }),
      ]) },
    }, [summary({ setup: progress(1, 4, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    // The old checkbox had four shapes (empty, tick, dash, dotted); the ribbon has five visuals, each a colour AND an icon AND words.
    const expected = [['hrms.a', 'todo', 'next'], ['hrms.b', 'done', 'done'], ['hrms.c', 'skipped', 'skipped'], ['hrms.d', 'waiting', 'waiting'], ['hrms.e', 'todo', 'todo']] as const
    for (const [key, status, visual] of expected) {
      assert.equal(statusOf(m, key), status, `${key}: the server's word is kept`)
      assert.equal(visualOf(m, key), visual, `${key}: how it is drawn`)
      assert.equal(m.rowButton(key)!.getAttribute('data-visual'), visual, `${key}: and the button is drawn the same way`)
      const icon = m.rowButton(key)!.querySelector('svg')!
      assert.ok(icon, `${key} has an icon`)
      assert.equal(icon.getAttribute('aria-hidden'), 'true', `${key}: the icon says nothing a screen reader needs, its status is written`)
      assert.ok(m.rowButton(key)!.textContent!.includes(statusText({ status, waitingOn: status === 'waiting' ? { key: 'hrms.a', title: 'A first to do' } : null })), `${key}: the status is text in the button`)
    }
    const icons = expected.map(([key]) => m.rowButton(key)!.querySelector('svg')!.getAttribute('class'))
    assert.equal(new Set(icons).size, 5, 'five visuals, five different icons')
    const fills = expected.map(([key]) => m.rowButton(key)!.getAttribute('style'))
    assert.equal(new Set(fills).size, 5, 'and five different fills')
    assert.equal(progressText(m), '1 of 4 done, 1 skipped', 'a skipped step is named apart, never folded into the figure')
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
    assert.deepEqual(m.k.all('nav button[data-module] [data-figure]').map((f) => f.textContent), ['1 of 2', '0 of 1', '1 of 1'], 'the cards show the progress of THIS tab')
  })

  it('keeps the chosen journey in the address and shows its steps, never the steps of the one before', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world()
    w.journeys!.crm = async () => { await gate; return journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) }
    const m = await mountGuide(w, { search: 'tab=setup' })
    assert.equal(m.k.one('button[data-module="hrms"]')!.getAttribute('aria-current'), 'true')

    await m.press(m.k.one('button[data-module="crm"]'), 5)
    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
    assert.ok(!m.row('hrms.leave_types'), 'the first journey\'s steps are gone while the second one is read')
    assert.ok(m.k.one('[data-loading]'), 'a loading state stands in')
    assert.equal(m.k.one('button[data-module="crm"]')!.getAttribute('aria-current'), 'true', 'the card of the chosen journey is marked')
    assert.equal(m.k.one('button[data-module="hrms"]')!.getAttribute('aria-current'), null, 'and no other card is')
    assert.equal(m.k.all('[aria-current="true"]').length, 1)

    release()
    await m.k.tick(30)
    assert.ok(m.row('crm.first_lead'))
  })

  it('offers a native select below 640px, with the same journeys and their progress', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const select = m.k.one('select[name="module"]') as HTMLSelectElement

    assert.ok(select && m.k.w.document.querySelector(`label[for="${select.id}"]`)?.textContent === 'Module')
    assert.deepEqual(Array.from(select.options).map((o) => o.textContent), ['HRMS, 1 of 4', 'Sales and marketing, 0 of 3, not opened yet', 'Organisation, 4 of 4'])
    assert.equal(select.value, 'hrms', 'the select shows the open journey')
    assert.match(select.parentElement!.className, /sm:hidden/)
    assert.match(m.k.one('nav[aria-labelledby]')!.parentElement!.className, /hidden sm:block/, 'the cards are for 640px and up, the select for below')

    await m.setValue(select, 'crm')
    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
  })
})

describe('the module cards', () => {
  const cards = [
    summary({ module: 'hrms', setup: progress(1, 4), mine: progress(1, 2), next: { key: 'hrms.leave_types', title: 'Add your leave types', scope: 'org' } }),
    summary({ module: 'crm', title: 'Sales and marketing', blurb: 'Leads and deals', setup: progress(0, 1), mine: progress(0, 1), next: { key: 'crm.reply', title: 'Reply to your first lead', scope: 'user' } }),
    summary({ module: 'organization', title: 'Organisation', blurb: 'Departments, roles, people', setup: progress(2, 2), mine: progress(1, 1), next: null }),
  ]
  const card = (m: Mounted, module: string) => m.k.one(`button[data-module="${module}"]`)!
  /** What a card says, one space between its lines (the lines are separate elements, so `textContent` would run them together). */
  const labelOf = (el: HTMLElement) => Array.from(el.querySelectorAll('*')).filter((n) => n.children.length === 0 && n.textContent?.trim()).map((n) => n.textContent!.trim()).join(' ')

  it('names the next step on a card only when that step is on the tab being looked at, and says how many are left otherwise', async () => {
    const m = await mountGuide(world({}, cards), { search: 'tab=setup' })

    assert.ok(labelOf(card(m, 'hrms')).includes('Next up Add your leave types'), 'an organisation step, on the Organisation setup tab')
    assert.ok(!labelOf(card(m, 'crm')).includes('Next up'), 'the next step of this journey is the person\'s own, so it is not named on this tab')
    assert.ok(labelOf(card(m, 'crm')).includes('To do 1 left'), 'the card says what is left instead')
    assert.ok(!labelOf(card(m, 'crm')).includes('Reply to your first lead'))

    await m.press(m.button('My start'))
    assert.ok(labelOf(card(m, 'crm')).includes('Next up Reply to your first lead'), 'the same step is named on the tab it belongs to')
    assert.ok(!labelOf(card(m, 'hrms')).includes('Next up'), 'and the organisation step is not named on My start')
    assert.ok(labelOf(card(m, 'hrms')).includes('To do 1 left'))
  })

  it('marks a finished journey with a Done badge and names no next step on it, and marks only the open card', async () => {
    const m = await mountGuide(world({}, cards), { search: 'tab=setup&journey=organization' })

    const done = card(m, 'organization')
    assert.equal(done.querySelector('[data-badge="done"]')!.textContent, 'Done', 'a finished journey is a badge with words')
    assert.ok(!labelOf(done).includes('Next up') && !labelOf(done).includes('To do'))
    assert.equal(done.querySelector('[data-figure]')!.textContent, '2 of 2')
    assert.equal(m.k.all('nav [data-badge="done"]').length, 1, 'only the finished journey has the badge')
    assert.equal(done.getAttribute('aria-current'), 'true', 'the open card, which here is the finished one, is marked')
    assert.equal(m.k.all('nav [aria-current="true"]').length, 1)
  })

  it('draws no cards and no select for a person with only one journey to choose from', async () => {
    const m = await mountGuide(world({}, [cards[0]]), { search: 'tab=setup' })

    assert.equal(m.k.all('nav[aria-labelledby]').length, 0)
    assert.equal(m.k.all('select[name="module"]').length, 0)
    assert.ok(m.row('hrms.leave_types'), 'the journey is there')
  })
})

describe('the ribbon and the stacked list: one layout at a time', () => {
  const seven = journey(Array.from({ length: 7 }, (_, i) => step({ key: `hrms.s${i + 1}`, title: `Step title ${i + 1}`, status: i === 0 ? 'done' : 'todo' })))
  const sevenWorld = () => world({ journeys: { hrms: seven } }, [summary({ setup: progress(1, 7), mine: progress(0, 0) })])
  const perRow = (m: Mounted) => Array.from(ribbon(m)!.children).map((row) => row.querySelectorAll('[data-step]').length)
  const idsAreUnique = (m: Mounted) => {
    const ids = m.k.all('[id]').map((el) => el.id)
    assert.equal(new Set(ids).size, ids.length, `every id on the page is unique: ${ids.filter((id, i) => ids.indexOf(id) !== i).join()}`)
  }

  it('wide: a ribbon with three segments a row, a number above each, ids that are unique and the steps in the DOM in step order', async () => {
    const m = await mountGuide(sevenWorld(), { search: 'tab=setup' })

    assert.ok(ribbon(m), 'the ribbon is drawn')
    gone(stack(m), 'and the stacked list is not: one layout at a time')
    assert.deepEqual(stepKeys(m), seven.steps.map((s) => s.key), 'DOM order is step order, so Tab follows the steps whichever way the band runs')
    assert.deepEqual(perRow(m), [3, 2, 2], 'three segments in the first row; a row between two turns holds one fewer; the end pill is the last cell of the last row')
    assert.deepEqual(m.k.all('[data-marker]').map((el) => el.textContent), ['1', '2', '3', '4', '5', '6', '7'], 'each segment has its number above it')
    assert.ok(m.k.all('[data-marker]').every((el) => el.getAttribute('aria-hidden') === 'true'), 'the number is decoration: the button says it for a screen reader')
    for (const s of seven.steps) assert.equal(m.k.all(`[id="onboarding-step-${s.key}"]`).length, 1, `${s.key} has one button`)
    idsAreUnique(m)
    assert.deepEqual(m.k.all('button[id^="onboarding-step-"]').map((el) => el.id.replace('onboarding-step-', '')), seven.steps.map((s) => s.key))
    assert.equal(m.rowButton('hrms.s3')!.querySelector('.sr-only')!.textContent, ', step 3, To do', 'the number and the status are read after the title')
    assert.equal(m.rowButton('hrms.s3')!.getAttribute('title'), 'Step title 3: To do')
    assert.equal(m.rowButton('hrms.s3')!.getAttribute('aria-haspopup'), 'dialog', 'it opens a drawer, and says so')
    gone(pill(m)!.closest('[data-step]'))
    const cells = Array.from(ribbon(m)!.querySelectorAll('[data-step], [data-finish]'))
    assert.equal(cells[cells.length - 1], pill(m), 'the end pill is the last thing on the road')
  })

  it('medium: the same ribbon with two segments a row', async () => {
    const m = await mountGuide(sevenWorld(), { search: 'tab=setup', viewport: 'medium' })

    assert.ok(ribbon(m) && !stack(m))
    assert.deepEqual(perRow(m), [2, 1, 1, 1, 1, 1], 'two in the first row, one in each row between two turns, the last row ends with the pill')
    assert.deepEqual(stepKeys(m), seven.steps.map((s) => s.key))
    idsAreUnique(m)
  })

  it('narrow: a stacked list with a numbered disc, the title and the status under it, the end pill last, no ribbon and no markers', async () => {
    const m = await mountGuide(sevenWorld(), { search: 'tab=setup', viewport: 'narrow' })

    assert.ok(stack(m), 'the stacked list is drawn')
    gone(ribbon(m), 'and the ribbon is not')
    assert.equal(m.k.all('[data-marker]').length, 0, 'there are no markers above anything')
    assert.deepEqual(m.k.all('ol[aria-label="Steps"] > li[data-step]').map((el) => el.getAttribute('data-step')), seven.steps.map((s) => s.key))
    const items = Array.from(stack(m)!.children)
    assert.equal(items.length, 8, 'seven steps and the end pill')
    assert.ok(items[7].querySelector('[data-finish="locked"]') && !items[7].hasAttribute('data-step'), 'the pill is the last item')
    assert.equal(m.row('hrms.s3')!.tagName, 'LI')
    assert.ok(m.row('hrms.s3')!.textContent!.includes('3'), 'the number')
    const button = m.rowButton('hrms.s3')!
    is(button.closest('li'), m.row('hrms.s3'), 'the same button, in the list item')
    assert.ok(button.textContent!.includes('Step title 3') && button.textContent!.includes('To do'), 'the title and the status under it')
    assert.equal(button.querySelector('span[data-visual]')!.textContent, '3', 'the disc carries the number')
    assert.equal(button.getAttribute('aria-haspopup'), 'dialog')
    idsAreUnique(m)
    assert.equal(m.k.all('[id="onboarding-step-hrms.s3"]').length, 1)
  })

  it('narrow: a step opens its drawer, and closing it puts the cursor back on that step in the list', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })

    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-current'), 'step', 'the next step is marked here too')
    assert.equal(m.k.all('[aria-current="step"]').length, 1)
    await m.openStep('hrms.holidays')
    assert.equal(drawerKey(m), 'hrms.holidays')
    await closeDrawer(m)
    gone(m.drawer())
    is(active(m), m.rowButton('hrms.holidays'))
  })

  it('draws the same visuals and statuses in the stacked list as on the ribbon', async () => {
    const wide = await mountGuide(world(), { search: 'tab=setup' })
    const onRibbon = SETUP_KEYS.map((key) => [statusOf(wide, key), visualOf(wide, key)])
    await disposeAll()
    const narrow = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })

    assert.deepEqual(SETUP_KEYS.map((key) => [statusOf(narrow, key), visualOf(narrow, key)]), onRibbon)
    assert.deepEqual(onRibbon, [['done', 'done'], ['todo', 'next'], ['waiting', 'waiting'], ['todo', 'todo']])
  })
})

describe('"next" is a way of drawing, not a status', () => {
  it('draws the first step still to do as next while the server still says "todo", and marks exactly one step as the current one', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    assert.equal(statusOf(m, 'hrms.leave_types'), 'todo', 'the server\'s word is kept')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'next')
    assert.equal(visualOf(m, 'hrms.shifts'), 'todo', 'a second step to do is drawn as to do')
    assert.equal(statusOf(m, 'hrms.shifts'), 'todo')
    assert.deepEqual(m.k.all('[aria-current="step"]').map((el) => el.id), ['onboarding-step-hrms.leave_types'], 'exactly one')
    assert.deepEqual(m.k.all('[data-visual="next"][data-step]').map((el) => el.getAttribute('data-step')), ['hrms.leave_types'])
    assert.equal(posts(m).length, 0, 'drawing it said nothing to the server')
  })

  it('never takes a waiting or a skipped step for the next one, and marks none when nothing is to do', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A skipped', status: 'skipped', canSkip: true, state: { ...skippedState } }),
        step({ key: 'hrms.b', title: 'B waiting', status: 'waiting', waitingOn: { key: 'hrms.c', title: 'C to do' } }),
        step({ key: 'hrms.c', title: 'C to do', status: 'todo' }),
        step({ key: 'hrms.d', title: 'D to do', status: 'todo' }),
      ]) },
    }, [summary({ setup: progress(0, 3, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    assert.deepEqual(m.k.all('[aria-current="step"]').map((el) => el.id), ['onboarding-step-hrms.c'], 'the first step that is to do, not the skipped one before it nor the waiting one')
    assert.deepEqual(['hrms.a', 'hrms.b', 'hrms.c', 'hrms.d'].map((key) => visualOf(m, key)), ['skipped', 'waiting', 'next', 'todo'])
    await disposeAll()

    const none = await mountGuide(world({
      journeys: { hrms: journey([step({ key: 'hrms.a', title: 'A done', status: 'done' }), step({ key: 'hrms.b', title: 'B waiting', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A done' } })]) },
    }, [summary({ setup: progress(1, 2), mine: progress(0, 0) })]), { search: 'tab=setup' })
    assert.equal(none.k.all('[aria-current="step"]').length, 0, 'with nothing to do there is no current step')
    assert.equal(none.k.all('[data-visual="next"]').length, 0)
  })

  it('shows the drawer of the next step with the word the server used, "To do", in a badge of its own colour', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const drawer = await m.openStep('hrms.leave_types')

    const badge = drawer.querySelector('[data-badge]')!
    assert.equal(badge.getAttribute('data-badge'), 'next', 'drawn as the next step')
    assert.equal(badge.textContent, 'To do', 'but said in the server\'s words')
    assert.ok(badge.querySelector('svg'), 'with an icon')
  })

  it('moves to the step that is now first to do when the server says the one before it is done', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    w.journeys!.hrms = leaveTypesMade()
    w.overview = overview([summary({ setup: progress(2, 4), mine: progress(1, 2) })])
    await m.comeBack()

    assert.deepEqual(m.k.all('[aria-current="step"]').map((el) => el.id), ['onboarding-step-hrms.holidays'], 'the step that was waiting is the next one')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'done')
    assert.equal(statusOf(m, 'hrms.holidays'), 'todo')
    assert.equal(visualOf(m, 'hrms.holidays'), 'next')
  })
})

describe('the end of the road: the pill', () => {
  it('is locked while something is left, says how many (to do and waiting steps), and is not a button', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })

    const locked = pill(m)!
    assert.equal(locked.getAttribute('data-finish'), 'locked')
    assert.equal(locked.textContent, '3 left', 'one step to do, one waiting and one more to do: the done step is not counted')
    assert.equal(locked.getAttribute('role'), 'status')
    assert.notEqual(locked.tagName, 'BUTTON')
    gone(locked.querySelector('button, a'), 'nothing in it can be pressed')
    assert.equal(m.k.all('[data-finish]').length, 1)
    gone(m.k.one('[data-finished]'), 'and the journey does not say it is finished')
  })

  it('does not count a skipped step as left: a journey of done and skipped steps is finished and its pill is not locked', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([step({ key: 'hrms.a', title: 'A done', status: 'done' }), step({ key: 'hrms.b', title: 'B skipped', status: 'skipped', canSkip: true, state: { ...skippedState } })]) },
    }, [summary({ setup: progress(1, 1, 1), mine: progress(0, 0), next: null })]), { search: 'tab=setup' })

    assert.equal(m.k.one('[data-finished]')!.textContent, 'Everything in HRMS is done.')
    assert.equal(pill(m)!.getAttribute('data-finish'), 'done', 'as the module cards count it: a skipped step is not left')
    assert.equal(progressText(m), '1 of 1 done, 1 skipped')
  })

  it('says "All done" as plain text, not a button, when everything is done and no other journey has anything left', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)) },
    }, [summary({ setup: progress(1, 1), mine: progress(0, 0), next: null })]), { search: 'tab=setup' })

    const done = pill(m)!
    assert.equal(done.getAttribute('data-finish'), 'done')
    assert.equal(done.textContent, 'All done')
    assert.equal(done.getAttribute('role'), 'status')
    assert.notEqual(done.tagName, 'BUTTON')
    gone(done.querySelector('button, a'))
    gone(m.button('All done'), 'there is nothing to press, so nothing is a button')
    assert.equal(m.k.all('[data-finish="next"]').length, 0)
    assert.ok(m.text().includes('Everything in HRMS is done.'))
  })

  it('is a button "Next: <journey>" when finished and another journey has something left, and pressing it opens that journey', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)), crm: journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) },
    }, [summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup&journey=hrms' })

    const next = pill(m)!
    assert.equal(next.getAttribute('data-finish'), 'next')
    assert.equal(next.tagName, 'BUTTON')
    assert.equal(next.textContent, 'Next: Sales and marketing')
    assert.ok(next.className.includes('focus-visible:outline'), 'it shows where the cursor is')
    await m.press(next)

    assert.equal(m.router.lastSearch(), 'tab=setup&journey=crm')
    assert.ok(m.row('crm.first_lead'), 'that journey is the open one')
    assert.equal(m.k.one('button[data-module="crm"]')!.getAttribute('aria-current'), 'true')
  })

  it('is the last item of the stacked list on a narrow screen, and the same three states are there', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })

    const items = Array.from(stack(m)!.children)
    assert.equal(items[items.length - 1].querySelector('[data-finish]'), pill(m))
    assert.equal(pill(m)!.getAttribute('data-finish'), 'locked')
    assert.equal(pill(m)!.textContent, '3 left')
  })

  it('counts down as the server says steps are done: one fewer left after the person comes back', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    assert.equal(pill(m)!.textContent, '3 left')
    w.journeys!.hrms = leaveTypesMade()
    await m.comeBack()

    assert.equal(pill(m)!.textContent, '2 left', 'holidays (now to do) and shifts')
  })

  it('stays locked with ONE step left: "1 left", not a button, not finished, and unlocks only when that step is done', async () => {
    const w = world({
      journeys: { hrms: journey([step({ key: 'hrms.a', title: 'A done', status: 'done' }), step({ key: 'hrms.b', title: 'B to do', status: 'todo' })]) },
    }, [summary({ setup: progress(1, 2), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })

    const locked = pill(m)!
    assert.equal(locked.getAttribute('data-finish'), 'locked', 'one step is still to do: the road has not ended')
    assert.equal(locked.textContent, '1 left')
    assert.notEqual(locked.tagName, 'BUTTON')
    gone(m.k.one('[data-finished]'), 'and the journey does not say it is finished while a step is left')
    assert.equal(m.k.all('[data-finish="next"], [data-finish="done"]').length, 0)

    // the last step is done on the server: only now does the road end
    w.journeys!.hrms = journey([step({ key: 'hrms.a', title: 'A done', status: 'done' }), step({ key: 'hrms.b', title: 'B to do', status: 'done' })])
    await m.comeBack()
    assert.equal(pill(m)!.getAttribute('data-finish'), 'done')
    assert.equal(pill(m)!.textContent, 'All done')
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
  it('asks for that module only, draws no cards and no select, and the journey fills the page', async () => {
    const m = await mountGuide(world(), { search: 'module=hrms&tab=setup', module: 'hrms' })

    assert.equal(gets(m, '/onboarding/overview')[0].query.get('module'), 'hrms')
    assert.equal(m.k.all('nav[aria-labelledby]').length, 0, 'no module cards')
    assert.equal(m.k.all('button[data-module]').length, 0)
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

  it('a viewer who can manage gets the People tab: a compact table in a card with name, role, "n of m" and a small bar, and next step, in pages', async () => {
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
    const region = m.k.one('[role="region"][aria-label="People and their progress"]')!
    assert.equal(region.getAttribute('tabindex'), '0', 'the table can be scrolled from the keyboard')
    assert.match(region.className, /rounded-2xl/, 'the table sits in a rounded card')
    assert.ok(region.contains(m.k.one('table')))

    // The bar beside each "n of m": decoration (the figure is the words), as wide as the share done.
    const bar = (row: HTMLElement) => row.querySelector('td [aria-hidden="true"] > span') as HTMLElement | null
    assert.ok(bar(rows[0]) && bar(rows[1]), 'each row has its bar')
    assert.match(bar(rows[0])!.getAttribute('style')!, /width:\s*33%/, '1 of 3')
    assert.match(bar(rows[1])!.getAttribute('style')!, /width:\s*100%/, '3 of 3')
    assert.equal(bar(rows[0])!.parentElement!.getAttribute('aria-hidden'), 'true')
    assert.ok(rows[0].querySelector('td')!.textContent === '1 of 3', 'the bar adds no words')

    assert.equal((m.button('Previous page') as HTMLButtonElement).disabled, true)
    await m.press(m.button('Next page'))
    assert.equal(gets(m, '/onboarding/people')[1].query.get('page'), '2')
  })

  it('refuses a person the server refuses, in the server\'s words, with no Retry that cannot help', async () => {
    const m = await mountGuide(world({ people: failure(403, 'You do not have access to this list.'), overview: overview([summary()], { canManage: true }) }))
    await m.press(m.button('People'))

    assert.ok(m.text().includes('You do not have access to this list.'))
    gone(m.button('Try again'))
  })

  it('filters by module on the central page, and starts again from page 1', async () => {
    const two = overview([summary(), summary({ module: 'crm', title: 'Sales and marketing' })], { canManage: true })
    const m = await mountGuide(world({ people, overview: two }))
    await m.press(m.button('People'))
    await m.press(m.button('Next page'))
    await m.setValue(m.k.one('select[name="module"]')!, 'crm')
    await m.k.tick(30)

    const last = gets(m, '/onboarding/people').at(-1)!
    assert.equal(last.query.get('module'), 'crm')
    assert.equal(last.query.get('page'), '1')
  })
})

describe('a step flipping after a refetch', () => {
  it('reads again when the person comes back to the window: the step is done and stays where it was on the ribbon, the next one is marked, and the sentence says so', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    assert.equal(progressText(m), '1 of 4 done')
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-current'), 'step')

    // The person made a leave type on the real screen. The server now proves it.
    w.journeys!.hrms = leaveTypesMade()
    w.overview = overview([summary({ setup: progress(2, 4), mine: progress(1, 2) })])
    const before = gets(m, '/onboarding/journeys/hrms').length
    await m.comeBack()

    assert.equal(gets(m, '/onboarding/journeys/hrms').length, before + 1, 'the journey was read again')
    assert.equal(progressText(m), '2 of 4 done')
    assert.equal(m.k.one('[data-progress]')!.getAttribute('aria-live'), 'polite', 'the change is announced')
    // The old list moved the step under "Show completed"; the ribbon keeps the road whole, so the step is where it was and now drawn done.
    assert.deepEqual(stepKeys(m), SETUP_KEYS)
    assert.equal(statusOf(m, 'hrms.leave_types'), 'done')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'done')
    assert.equal(m.rowButton('hrms.leave_types')!.getAttribute('aria-current'), null)
    assert.equal(m.rowButton('hrms.holidays')!.getAttribute('aria-current'), 'step', 'the next step is the one that was waiting')
    assert.deepEqual(m.k.all('[aria-current="step"]').map((el) => el.id), ['onboarding-step-hrms.holidays'])
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('Done'))
    const drawer = await m.openStep('hrms.leave_types')
    assert.ok(drawer.textContent!.includes('Found 4 leave types'))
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
    assert.deepEqual(stepKeys(m), SETUP_KEYS)
    assert.ok(m.text().includes('These steps could not be refreshed. The server could not answer.'))
    assert.ok(m.button('Try again'))
  })
})

describe('the step drawer', () => {
  it('opens on the step that is pressed with its place, title, status, why and what the system looks for, and puts the cursor on the title', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const drawer = await m.openStep('hrms.shifts')

    assert.equal(drawer.getAttribute('data-step-drawer'), 'hrms.shifts')
    assert.equal(drawer.getAttribute('role'), 'dialog')
    assert.ok(drawer.textContent!.includes('Step 4 of 4'), 'the place of the step in the journey')
    const title = drawerTitle(m)!
    assert.equal(title.textContent, 'Set up shifts')
    assert.equal(drawer.getAttribute('aria-labelledby'), title.id, 'the dialog is named by the title')
    is(active(m), title, 'the cursor goes to the title when it opens')
    assert.equal(title.getAttribute('tabindex'), '-1', 'a focus target, not an extra tab stop')
    assert.equal(drawer.querySelector('[data-badge]')!.textContent, 'To do')
    assert.ok(drawer.textContent!.includes('Employees cannot apply for leave until a type exists.'), 'why the step matters')
    assert.ok(drawer.textContent!.includes('What the system looks for'))
    assert.ok(drawer.textContent!.includes('Done when at least one leave type exists'))
    assert.equal(m.k.all('[data-step-drawer]').length, 1, 'one drawer at a time')
    assert.ok(m.button('Close'), 'and a Close button')
  })

  it('closes on Escape and puts the cursor back on the step\'s button', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.openStep('hrms.shifts')

    await closeDrawer(m)

    gone(m.drawer())
    is(active(m), m.rowButton('hrms.shifts'), 'the cursor is back on the step it came from')
    assert.equal(posts(m).length, 0, 'closing asks the server for nothing')
  })

  it('closes with the Close button and puts the cursor back on the step\'s button there too', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.openStep('hrms.holidays')
    await m.press(m.button('Close'))

    gone(m.drawer())
    is(active(m), m.rowButton('hrms.holidays'))
  })

  it('shows the newer answer, not a copy, when the list is read again while it is open', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.getAttribute('data-badge'), 'next')
    assert.ok(m.drawer()!.querySelector('a[data-step-link]')!.className.includes('bg-primary'))

    w.journeys!.hrms = leaveTypesMade()
    await m.comeBack()

    assert.equal(drawerKey(m), 'hrms.leave_types', 'the same step is still open')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.getAttribute('data-badge'), 'done', 'and says what the server says now')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.textContent, 'Done')
    assert.ok(m.drawer()!.textContent!.includes('Found 4 leave types'))
    assert.ok(!m.drawer()!.textContent!.includes('Next step'))
    assert.doesNotMatch(m.drawer()!.querySelector('a[data-step-link]')!.className, /bg-primary/, 'it is not the primary button any more: the next step is another one')
    assert.ok(m.drawer()!.textContent!.includes('Step 2 of 4'))
  })

  it('closes when the step is no longer in a newer read, and does not open on its own if the step comes back', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.shifts')

    w.journeys!.hrms = journey(HRMS_STEPS.filter((s) => s.key !== 'hrms.shifts'))
    await m.comeBack()
    gone(m.drawer(), 'the drawer is not left open on nothing')
    gone(m.row('hrms.shifts'))
    assert.deepEqual(stepKeys(m), ['hrms.departments', 'hrms.leave_types', 'hrms.holidays'])

    w.journeys!.hrms = journey(HRMS_STEPS)
    await m.k.tick(1100) // a focus within a second of the last is ignored
    await m.comeBack()
    assert.ok(m.row('hrms.shifts'), 'the step is back on the road')
    gone(m.drawer(), 'and its drawer did not open by itself')
  })

  it('shows the status badge in the server\'s words for every kind of step, each with its icon', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A first to do', status: 'todo' }),
        step({ key: 'hrms.b', title: 'B done', status: 'done', detail: 'Filled in' }),
        step({ key: 'hrms.c', title: 'C skipped', status: 'skipped', canSkip: true, state: { ...skippedState } }),
        step({ key: 'hrms.d', title: 'D waiting', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A first to do' } }),
      ]) },
    }, [summary({ setup: progress(1, 3, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    for (const [key, visual, words] of [['hrms.a', 'next', 'To do'], ['hrms.b', 'done', 'Done'], ['hrms.c', 'skipped', 'Skipped'], ['hrms.d', 'waiting', 'Waiting on A first to do']] as const) {
      await m.openStep(key)
      const badge = m.drawer()!.querySelector('[data-badge]')!
      assert.equal(badge.getAttribute('data-badge'), visual, key)
      assert.equal(badge.textContent, words, key)
      assert.ok(badge.querySelector('svg[aria-hidden="true"]'), `${key}: an icon beside the words`)
      await closeDrawer(m)
    }
  })

  it('shows who set a step aside, when, and why, and a "Found" line that is a sentence when the server wrote one', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'Night shift', status: 'skipped', canSkip: true, state: { ...skippedState } }),
        step({ key: 'hrms.b', title: 'Company profile', status: 'todo', detail: 'Still blank: address, industry' }),
      ]) },
    }, [summary({ setup: progress(0, 1, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    await m.openStep('hrms.a')
    assert.ok(m.drawer()!.textContent!.includes('Skipped by Asha Patel on 21 Dec 2026'))
    assert.ok(m.drawer()!.textContent!.includes('We have no night shift'))
    await closeDrawer(m)

    await m.openStep('hrms.b')
    assert.ok(m.drawer()!.textContent!.includes('Still blank: address, industry'))
    assert.ok(!m.drawer()!.textContent!.includes('Found Still blank'), 'a sentence is shown as it is, not after "Found"')
  })
})

describe('skipping, marking done and reopening', () => {
  it('skip asks first, sends the reason, and changes nothing on the page until the server has answered and the list is read again', async () => {
    const w = world()
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')

    await m.press(m.button('Skip this step'))
    const dialog = m.k.one('[role="alertdialog"]')!
    assert.ok(dialog.textContent!.includes('Skip this step?') && dialog.textContent!.includes('Reason (optional)'))
    assert.equal(posts(m).length, 0, 'asking sends nothing')

    await m.setValue(m.k.one('textarea[name="note"]')!, '  We have no night shift  ')
    // The server will say yes; by the time the list is read again it shows the step as skipped.
    w.journeys!.hrms = journey([HRMS_STEPS[0], { ...HRMS_STEPS[1], status: 'skipped', state: { ...skippedState } }, ...HRMS_STEPS.slice(2)])
    const before = gets(m, '/onboarding/journeys/hrms').length
    await m.press(m.button('Skip step'))

    assert.deepEqual(posts(m).map((c) => [c.path, c.body]), [['/onboarding/steps/hrms.leave_types', { action: 'skip', note: 'We have no night shift' }]], 'the key in the address, the reason trimmed')
    assert.equal(gets(m, '/onboarding/journeys/hrms').length, before + 1, 'read again, not edited')
    gone(m.k.one('[role="alertdialog"]'), 'the question is closed')
    assert.equal(statusOf(m, 'hrms.leave_types'), 'skipped')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'skipped')
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('Skipped'))
    assert.equal(drawerKey(m), 'hrms.leave_types', 'the drawer the person acted in is still open, and shows the server\'s newer answer')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.getAttribute('data-badge'), 'skipped')
    assert.ok(m.drawer()!.textContent!.includes('Skipped by Asha Patel on 21 Dec 2026'))
    assert.ok(m.button('Reopen'), 'and now offers to bring it back')
    gone(m.button('Skip this step'))
    assert.ok(m.k.one('[role="status"].sr-only')!.textContent!.includes('Add your leave types: skipped'), 'announced')
    is(active(m), drawerTitle(m), 'and the cursor is on the drawer\'s title, where the person was')
    assert.equal(pill(m)!.textContent, '2 left', 'a skipped step is not left')
  })

  it('puts the cursor on the journey\'s heading when the step they acted on has left the list (marked done and no longer offered)', async () => {
    const read = step({ key: 'hrms.read', title: 'Read how approvals work', status: 'todo', canAcknowledge: true })
    const other = step({ key: 'hrms.other', title: 'Add departments', status: 'todo' })
    const w = world({ journeys: { hrms: journey([read, other]) } }, [summary({ setup: progress(0, 2), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.read')

    await m.press(m.button('Mark as done'))
    w.journeys!.hrms = journey([other])
    await m.press(m.button('Mark as done', m.k.one('[role="alertdialog"]')!))

    gone(m.row('hrms.read'), 'the server no longer offers it')
    gone(m.drawer(), 'so its drawer closed instead of staying open on nothing')
    is(active(m), journeyHeading(m), 'and the cursor is on the heading of the journey, not lost')
  })

  it('puts the cursor on the step\'s own button when the drawer was closed while the request was out', async () => {
    const skipped = step({ key: 'hrms.a', title: 'Night shift', status: 'skipped', canSkip: true, state: { ...skippedState } })
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world({ journeys: { hrms: journey([skipped, step({ key: 'hrms.b', title: 'Add shifts', status: 'todo' })]) }, answers: { 'POST /onboarding/steps/hrms.a': async () => { await gate; return { ok: true } } } }, [summary({ setup: progress(0, 1, 1), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.a')
    await m.press(m.button('Reopen'), 5)
    assert.equal(posts(m).length, 1, 'the request is out')

    await closeDrawer(m)
    // Closing put the cursor back on the step's button. Move it elsewhere, so what is asserted below is where the screen puts it once the server has answered.
    journeyHeading(m)!.focus()
    is(active(m), journeyHeading(m))
    w.journeys!.hrms = journey([{ ...skipped, status: 'todo', state: null }, step({ key: 'hrms.b', title: 'Add shifts', status: 'todo' })])
    release()
    await m.k.tick(30)
    await m.k.tick(30)

    assert.equal(statusOf(m, 'hrms.a'), 'todo', 'the server says it is open again')
    is(active(m), m.rowButton('hrms.a'), 'the cursor is on the step they acted on')
  })

  it('while the request is out the step still reads "To do": nothing is edited ahead of the server, and it changes only when the list is read again', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const w = world({ answers: { 'POST /onboarding/steps/hrms.leave_types': async () => { await gate; return { ok: true } } } })
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')

    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'), 5)
    assert.ok(m.button('Working…'), 'the request is out')
    assert.equal(statusOf(m, 'hrms.leave_types'), 'todo', 'the server\'s word is unchanged')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'next', 'and so is the drawing')
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('To do'))
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.textContent, 'To do', 'the drawer shows what the server last said')
    assert.equal(progressText(m), '1 of 4 done')
    assert.equal(pill(m)!.textContent, '3 left')

    w.journeys!.hrms = journey([HRMS_STEPS[0], { ...HRMS_STEPS[1], status: 'skipped' }, ...HRMS_STEPS.slice(2)])
    release()
    await m.k.tick(30)
    await m.k.tick(30)
    assert.equal(statusOf(m, 'hrms.leave_types'), 'skipped', 'now the server says so')
    assert.equal(m.drawer()!.querySelector('[data-badge]')!.textContent, 'Skipped')
  })

  it('sends no note when none was written', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')
    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'skip' }])
  })

  it('an error: the server\'s own sentence is shown in the question, the step is unchanged, and the person can cancel or try again', async () => {
    const w = world({ answers: { 'POST /onboarding/steps/hrms.leave_types': failure(422, 'This step cannot be skipped.') } })
    const m = await mountGuide(w, { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')

    await m.press(m.button('Skip this step'))
    await m.press(m.button('Skip step'))

    const dialog = m.k.one('[role="alertdialog"]')!
    assert.ok(dialog, 'still open')
    assert.equal(dialog.querySelector('[role="alert"]')!.textContent, 'This step cannot be skipped.')
    assert.equal(statusOf(m, 'hrms.leave_types'), 'todo', 'nothing was changed ahead of the answer')
    assert.equal(visualOf(m, 'hrms.leave_types'), 'next')
    assert.ok(m.rowButton('hrms.leave_types')!.textContent!.includes('To do'))
    assert.equal(posts(m).length, 1)

    await m.press(m.button('Cancel'))
    gone(m.k.one('[role="alertdialog"]'))
    assert.equal(posts(m).length, 1, 'cancelling sends nothing more')
    assert.equal(drawerKey(m), 'hrms.leave_types', 'the drawer is still there')
  })

  it('offers Skip only on a step the server says can be skipped, and Mark as done only on one it says can be acknowledged, and no Skip on a step that is done or skipped, no Mark as done on one that is done or waiting', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A', status: 'todo', canSkip: false, canAcknowledge: false }),
        step({ key: 'hrms.b', title: 'B', status: 'todo', canAcknowledge: true }),
        step({ key: 'hrms.c', title: 'C', status: 'done', canSkip: true, canAcknowledge: true }),
        step({ key: 'hrms.d', title: 'D', status: 'skipped', canSkip: true, canAcknowledge: false, state: { ...skippedState } }),
        step({ key: 'hrms.e', title: 'E', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A' }, canSkip: true, canAcknowledge: true }),
        step({ key: 'hrms.f', title: 'F', status: 'skipped', canSkip: true, canAcknowledge: true, state: { ...skippedState } }),
      ]) },
    }, [summary({ setup: progress(1, 4, 2), mine: progress(0, 0) })]), { search: 'tab=setup' })

    gone(m.button('Skip this step'))
    gone(m.button('Mark as done'), 'nothing is offered until a step is open')
    const offered = async (key: string) => {
      await m.openStep(key)
      const names = [m.button('Skip this step'), m.button('Mark as done'), m.button('Reopen')].map((b) => b !== null)
      await closeDrawer(m)

      return names
    }
    assert.deepEqual(await offered('hrms.a'), [false, false, false], 'the server did not offer a skip or an acknowledge')
    assert.deepEqual(await offered('hrms.b'), [false, true, false], 'only Mark as done')
    assert.deepEqual(await offered('hrms.c'), [false, false, false], 'a done step needs neither')
    assert.deepEqual(await offered('hrms.d'), [false, false, true], 'a skipped step can only be reopened')
    assert.deepEqual(await offered('hrms.e'), [true, false, false], 'a waiting step can be skipped when the server says so, but never marked done: nothing is there to do yet')
    assert.deepEqual(await offered('hrms.f'), [false, true, true], 'a skipped step the server lets be acknowledged can be marked done, or brought back')
  })

  it('mark as done asks first, then sends "acknowledge"', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([step({ key: 'hrms.read', title: 'Read how approvals work', status: 'todo', canAcknowledge: true })]) },
    }, [summary({ setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })
    await m.openStep('hrms.read')

    await m.press(m.button('Mark as done'))
    assert.ok(m.k.one('[role="alertdialog"]')!.textContent!.includes('Mark this step as done?'))
    assert.equal(posts(m).length, 0)
    await m.press(m.button('Mark as done', m.k.one('[role="alertdialog"]')!))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'acknowledge' }])
  })

  it('reopen sends "reopen" at once (it asks for nothing), and an error shows in the drawer', async () => {
    const skipped = step({ key: 'hrms.a', title: 'Night shift', status: 'skipped', canSkip: true, state: { ...skippedState } })
    const w = world({ journeys: { hrms: journey([skipped]) }, answers: { 'POST /onboarding/steps/hrms.a': failure(404, 'That step is not available to you.') } }, [summary({ setup: progress(0, 0, 1), mine: progress(0, 0) })])
    const m = await mountGuide(w, { search: 'tab=setup' })

    await m.openStep('hrms.a')
    assert.ok(m.drawer()!.textContent!.includes('Skipped by Asha Patel on 21 Dec 2026'))
    assert.ok(m.drawer()!.textContent!.includes('We have no night shift'))
    await m.press(m.button('Reopen'))

    assert.deepEqual(posts(m).map((c) => c.body), [{ action: 'reopen' }])
    gone(m.k.one('[role="alertdialog"]'), 'it asked nothing first')
    assert.equal(m.drawer()!.querySelector('[role="alert"]')!.textContent, 'This step is no longer available to you.', 'a 404 reads the same whether the step was hidden or never existed, and is not the wording of the server')
    assert.equal(gets(m, '/onboarding/journeys/hrms').length >= 2, true, 'and the list is read again')
  })

  it('a double press makes one request: the controls are off while the first is out', async () => {
    let release!: () => void
    const gate = new Promise<void>((resolve) => { release = resolve })
    const m = await mountGuide(world({ answers: { 'POST /onboarding/steps/hrms.leave_types': async () => { await gate; return { ok: true } } } }), { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')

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

    const drawer = await m.openStep('hrms.holidays')
    assert.ok(drawer.textContent!.includes('Waiting on Add your leave types.'))
    assert.equal(drawer.querySelector('[data-badge]')!.getAttribute('data-badge'), 'waiting')
    assert.equal(drawer.querySelector('[data-badge]')!.textContent, 'Waiting on Add your leave types')
    gone(drawer.querySelector('a[data-step-link]'), 'its screen would not let the person finish it yet')
    assert.equal(m.k.all('a[data-step-link]').length, 0)
    assert.ok(!drawer.textContent!.includes('Open holidays'), 'not even as words')
    gone(m.button('Open holidays'))

    await m.press(m.button('Go to that step'))
    assert.equal(drawerKey(m), 'hrms.leave_types', 'the drawer is now on the step it waited for')
    assert.equal(drawerTitle(m)!.textContent, 'Add your leave types')
    assert.ok(m.drawer()!.querySelector('a[data-step-link]'), 'which has its button')
    assert.equal(m.k.all('[data-step-drawer]').length, 1, 'still one drawer, now on that step')
    assert.ok(!m.drawer()!.textContent!.includes('Waiting on'), 'and it does not say it is waiting')
    // Where the cursor goes after the switch is the dialog's (Radix keeps it inside): the fake browser does not move focus off a button that was removed, so it cannot be asserted here.
  })

  it('has no "Go to that step" when the step it waits for is not on this tab, but still says what it waits for', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.map((s) => (s.key === 'hrms.holidays' ? { ...s, waitingOn: { key: 'hrms.first_leave', title: 'Apply for your first leave' } } : s))) },
    }), { search: 'tab=setup' })

    const drawer = await m.openStep('hrms.holidays')
    assert.ok(drawer.textContent!.includes('Waiting on Apply for your first leave.'))
    gone(m.button('Go to that step'), 'that step is on My start, so there is nothing here to go to')
  })
})

describe('the end of a journey', () => {
  it('says it is finished in a plain sentence and offers the next journey with something left', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)), crm: journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) },
    }, [summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup&journey=hrms' })

    assert.ok(m.text().includes('Everything in HRMS is done.'))
    assert.equal(m.k.one('[data-finished]')!.textContent, 'Everything in HRMS is done.')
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
    gone(m.k.one('[data-loading]'))
    assert.ok(m.row('hrms.leave_types'))
  })

  it('shows the server\'s sentence and a Try again that reads it again', async () => {
    const w = world({ overview: failure(500, 'Platform Services is not available just now.') })
    const m = await mountGuide(w)

    assert.equal(m.k.one('[role="alert"]')!.textContent!.startsWith('Platform Services is not available just now.'), true)
    w.overview = overview([summary()])
    await m.press(m.button('Try again'))

    gone(m.k.one('[role="alert"]'))
    assert.ok(m.k.one('[role="tablist"]'))
  })

  it('a journey the server says is not there (404) is one sentence, not an error', async () => {
    const m = await mountGuide(world({ journeys: { hrms: failure(404, 'There is nothing here for you.') } }), { search: 'tab=setup' })

    assert.ok(m.text().includes('There are no steps here for your role.'))
    assert.equal(m.k.all('[role="alert"]').length, 0)
    gone(m.k.one('[data-step]'), 'no road is drawn')
    gone(m.k.one('[data-finish]'), 'and no pill that would say "0 left"')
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
  it('says so in words in the drawer, and draws no button that would lead nowhere', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', links: { resolve: () => null, ready: true } })

    await m.openStep('hrms.leave_types')
    assert.equal(m.k.all('a[data-step-link]').length, 0)
    assert.equal(m.k.all('span[aria-disabled="true"]').length, 0, 'not even a switched-off one')
    assert.ok(m.drawer()!.textContent!.includes('This screen is not in your menu.'))
    assert.ok(m.button('Skip this step'), 'what the person may do with the step itself is still there')
  })

  it('draws it switched off while the menu is still being read, without that sentence', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', links: { resolve: () => null, ready: false } })

    await m.openStep('hrms.leave_types')
    assert.equal(m.k.all('a[data-step-link]').length, 0)
    assert.equal(m.k.all('span[aria-disabled="true"]').length, 1)
    assert.equal(m.k.one('span[aria-disabled="true"]')!.textContent, 'Open leave types')
    assert.ok(!m.text().includes('This screen is not in your menu.'))
  })
})

describe('the keyboard', () => {
  it('has no positive tab stop and follows reading order: the tabs, then the cards, then the steps in order, then the end pill when it can be pressed', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    const stops = Array.from(m.k.w.document.querySelectorAll('button, a[href], select, textarea, input, [tabindex]') as NodeListOf<HTMLElement>).filter((el) => {
      const index = el.getAttribute('tabindex')
      return !(el as HTMLButtonElement).disabled && index !== '-1' && !el.closest('.sm\\:hidden')
    }) as HTMLElement[]

    assert.ok(stops.every((el) => !(Number(el.getAttribute('tabindex')) > 0)), 'no positive tabindex anywhere')
    const names = stops.map((el) => el.getAttribute('data-module') ?? el.getAttribute('data-step-link') ?? el.getAttribute('role') ?? el.id.replace(/^onboarding-step-/, ''))
    const at = (needle: string) => names.findIndex((name) => name === needle)

    assert.ok(at('tab') >= 0 && at('tab') < at('hrms'), 'the tabs come before the cards')
    assert.ok(at('hrms') < at('crm') && at('crm') < at('organization'), 'the cards are in order')
    assert.ok(at('organization') < at('hrms.departments'), 'the cards come before the steps')
    assert.deepEqual(names.filter((name) => name.startsWith('hrms.')), SETUP_KEYS, 'every step is a stop, once, in the server\'s order')
    assert.equal(names.filter((name) => name === 'hrms.leave_types').length, 1)
    assert.ok(!stops.some((el) => el.getAttribute('data-finish') !== null), 'the locked pill is not a stop: nothing in it can be pressed')
  })

  it('puts the end pill after the last step in the tab order once it is a button', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)), crm: journey([step({ key: 'crm.first_lead', title: 'Add your first lead' })], { module: 'crm', title: 'Sales and marketing' }) },
    }, [summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) })]), { search: 'tab=setup&journey=hrms' })

    const order = m.k.all('button').map((el) => el.id || el.getAttribute('data-finish'))
    assert.ok(order.indexOf('onboarding-step-hrms.departments') >= 0 && order.indexOf('onboarding-step-hrms.departments') < order.indexOf('next'))
  })

  it('moves between tabs with the arrow keys', async () => {
    const m = await mountGuide(world())
    const first = m.k.one('[role="tab"][aria-selected="true"]')!

    await m.k.press('ArrowRight', first)
    assert.equal(m.router.lastSearch(), 'tab=start')
    assert.equal(m.k.one('[role="tab"][aria-selected="true"]')!.textContent, 'My start')
  })

  it('puts the focus ring on every control by class: the tabs, the cards, the steps, the pill, the drawer and the People table', async () => {
    const focusRing = /focus-visible:(ring|border|outline)/
    const everyControl = (m: Mounted, within: ParentNode = m.k.w.document) => {
      const controls = Array.from(within.querySelectorAll('button, a[href], select, textarea')) as HTMLElement[]
      assert.ok(controls.length > 0)
      for (const el of controls) assert.match(el.className, focusRing, `${m.nameOf(el)} shows where the focus is`)
    }

    // The ribbon with a pill that is a button, the cards and the tabs.
    const finished = await mountGuide(world({ journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)) } }, [
      summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) }),
    ]), { search: 'tab=setup&journey=hrms' })
    assert.ok(finished.k.one('button[data-finish="next"]'))
    everyControl(finished)
    await disposeAll()

    // The stacked list and its select.
    const narrow = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })
    everyControl(narrow)
    await disposeAll()

    // The drawer: its own controls, with the Sheet's Close button, which is the shared one and shows focus by `focus:ring` on any focus.
    const m = await mountGuide(world({ journeys: { hrms: journey(HRMS_STEPS.map((s) => (s.key === 'hrms.holidays' ? { ...s, canSkip: true, canAcknowledge: false } : s))) } }), { search: 'tab=setup' })
    everyControl(m)
    await m.openStep('hrms.holidays')
    for (const el of Array.from(m.drawer()!.querySelectorAll('button, a[href]')) as HTMLElement[]) {
      assert.match(el.className, m.nameOf(el) === 'Close' ? /focus:ring/ : focusRing, `${m.nameOf(el)} in the drawer shows where the focus is`)
    }
    await closeDrawer(m)
    await m.openStep('hrms.leave_types')
    assert.ok(m.drawer()!.querySelectorAll('a[data-step-link], button').length >= 3, 'the link, Skip and Close')
    for (const el of Array.from(m.drawer()!.querySelectorAll('button, a[href]')) as HTMLElement[]) {
      assert.match(el.className, m.nameOf(el) === 'Close' ? /focus:ring/ : focusRing, `${m.nameOf(el)} in the drawer shows where the focus is`)
    }
    await disposeAll()

    // The People table: its pagination, its filter and the region that scrolls.
    const people = await mountGuide(world({ people: peoplePage([person()], { pages: 2, total: 60 }), overview: overview([summary(), summary({ module: 'crm', title: 'Sales and marketing' })], { canManage: true }) }))
    await people.press(people.button('People'))
    everyControl(people)
    assert.match(people.k.one('[role="region"][aria-label="People and their progress"]')!.className, focusRing)
  })
})

// The screen is in the K12 look now: gradients, the product's blue, semibold weights and uppercase micro-labels are part of it, so the old test that banned them ("draws none of the things the
// design direction rules out") is replaced by the rules that still hold and are worth a test: status is never colour alone, no banned word, no exclamation mark, no emoji, no "New"
// badge, nothing that pulses, every figure in tabular numbers, a visible focus on every control, and a target of at least 40px.
describe('the words and the look of the screen', () => {
  /** Everything the screen says, in text and in the words for a screen reader (titles and labels), with the state it is in. */
  const everythingSaid = (m: Mounted) => [m.text(), ...m.k.all('[title], [aria-label]').flatMap((el) => [el.getAttribute('title') ?? '', el.getAttribute('aria-label') ?? ''])].join('\n')

  it('uses no word from the banned list, no exclamation mark, no emoji and no "New" badge in anything it draws: the ribbon, every drawer, the question, the stacked list and the People table', async () => {
    const spoken: string[] = []
    const w = world({
      journeys: { hrms: journey([
        ...HRMS_STEPS.slice(0, 4).map((s) => (s.key === 'hrms.shifts' ? { ...s, canAcknowledge: true } : s)),
        step({ key: 'hrms.night', title: 'Set up a night shift', status: 'skipped', canSkip: true, state: { ...skippedState } }),
      ]) },
      people: peoplePage([person()]),
      overview: overview([summary({ isNew: true }), summary({ module: 'crm', title: 'Sales' })], { canManage: true }),
    })
    const m = await mountGuide(w, { search: 'tab=setup' })
    spoken.push(everythingSaid(m))
    for (const key of [...SETUP_KEYS, 'hrms.night']) {
      await m.openStep(key)
      spoken.push(everythingSaid(m))
      if (key === 'hrms.leave_types') {
        await m.press(m.button('Skip this step'))
        spoken.push(everythingSaid(m))
        await m.press(m.button('Cancel'))
      }
      if (key === 'hrms.shifts') {
        await m.press(m.button('Mark as done'))
        spoken.push(everythingSaid(m))
        await m.press(m.button('Cancel'))
      }
      await closeDrawer(m)
    }
    await m.press(m.button('People'))
    spoken.push(everythingSaid(m))
    await disposeAll()
    const narrow = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })
    spoken.push(everythingSaid(narrow))

    assert.ok(spoken.length >= 9)
    for (const drawn of spoken) {
      assert.doesNotMatch(drawn, /\b(cron|utc|payload|endpoint|json|slug|enum|scope|trigger|tenant|token|entity)\b/i)
      assert.doesNotMatch(drawn, /!/)
      assert.doesNotMatch(drawn, /\p{Extended_Pictographic}/u)
      assert.doesNotMatch(drawn, /\bNew\b/, 'no "New" badge: a journey not opened yet is "Not opened yet"')
    }
  })

  it('never carries a status by colour alone: every step has an icon and its status as words, every legend entry has words, and so has every card and badge', async () => {
    const m = await mountGuide(world({
      journeys: { hrms: journey([
        step({ key: 'hrms.a', title: 'A first to do', status: 'todo' }),
        step({ key: 'hrms.b', title: 'B done', status: 'done' }),
        step({ key: 'hrms.c', title: 'C skipped', status: 'skipped', canSkip: true, state: { ...skippedState } }),
        step({ key: 'hrms.d', title: 'D waiting', status: 'waiting', waitingOn: { key: 'hrms.a', title: 'A first to do' } }),
        step({ key: 'hrms.e', title: 'E second to do', status: 'todo' }),
      ]) },
    }, [summary({ setup: progress(1, 4, 1), mine: progress(0, 0) })]), { search: 'tab=setup' })

    for (const cell of m.k.all('[data-step]')) {
      const key = cell.getAttribute('data-step')!
      const button = m.rowButton(key)!
      assert.ok(button.querySelector('svg[aria-hidden="true"]'), `${key}: an icon`)
      const status = { todo: 'To do', done: 'Done', skipped: 'Skipped', waiting: 'Waiting on A first to do' }[cell.getAttribute('data-status') as 'todo']
      assert.ok(button.querySelector('.sr-only')!.textContent!.endsWith(status), `${key}: its status as words for a screen reader`)
      assert.ok(button.getAttribute('title')!.endsWith(status), `${key}: and in its tooltip`)
    }

    const legend = m.k.one('ul[aria-label="What the colours mean"]')!
    assert.deepEqual(Array.from(legend.querySelectorAll('li')).map((li) => [li.getAttribute('data-legend'), li.textContent]), [['done', 'Done'], ['next', 'Next'], ['todo', 'To do'], ['waiting', 'Waiting'], ['skipped', 'Skipped']], 'the five ways a step is drawn, each with its word')
    assert.ok(Array.from(legend.querySelectorAll('li > span')).every((dot) => dot.getAttribute('aria-hidden') === 'true' && dot.textContent === ''), 'the colour dot carries nothing but the colour')
    assert.ok(m.k.all('nav button[data-module]').every((card) => card.querySelector('svg[aria-hidden="true"]') && /\d+ of \d+/.test(card.textContent!)), 'a card has an icon and its figure in words')

    for (const key of ['hrms.a', 'hrms.b', 'hrms.c', 'hrms.d']) {
      await m.openStep(key)
      const badge = m.drawer()!.querySelector('[data-badge]')!
      assert.ok(badge.querySelector('svg') && badge.textContent!.length > 0, `${key}: the drawer badge is an icon and words`)
      await closeDrawer(m)
    }
  })

  it('draws the stacked list with the status as words under each title, and the numbered disc as an extra, not the only sign', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })

    for (const key of SETUP_KEYS) {
      const button = m.rowButton(key)!
      assert.ok(button.querySelector('svg[aria-hidden="true"]'), `${key}: an icon`)
      assert.ok(button.textContent!.includes(statusText(HRMS_STEPS.find((s) => s.key === key)!)), `${key}: its status as words`)
    }
  })

  it('makes every step control at least 40px high: the segment is 56px, a stacked card, the pill, and the controls in the drawer carry min-h-10', async () => {
    const tall = (el: HTMLElement) => /\b(min-h-(10|11|12|14|16)|h-(10|11|12|14|16)|size-(10|11|12))\b/.test(el.className) || Number.parseInt(el.style.height || '0', 10) >= 40
    const finished = await mountGuide(world({ journeys: { hrms: journey(HRMS_STEPS.slice(0, 1)) } }, [
      summary({ setup: progress(1, 1), mine: progress(0, 0) }), summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 1), mine: progress(0, 0) }),
    ]), { search: 'tab=setup&journey=hrms' })

    for (const key of ['hrms.departments']) assert.equal(finished.rowButton(key)!.style.height, '56px', 'a ribbon segment is 56px high')
    assert.equal((finished.k.one('[data-finish="next"]') as HTMLElement).style.height, '56px', 'and so is the pill')
    assert.ok(tall(finished.k.one('select[name="module"]')!), 'the select')
    await disposeAll()

    const narrow = await mountGuide(world(), { search: 'tab=setup', viewport: 'narrow' })
    for (const key of SETUP_KEYS) assert.ok(tall(narrow.rowButton(key)!), `${key}: a card of the stacked list`)
    await disposeAll()

    const m = await mountGuide(world({ journeys: { hrms: journey(HRMS_STEPS.map((s) => (s.key === 'hrms.leave_types' ? { ...s, canAcknowledge: true } : s))) } }), { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')
    const controls = Array.from(m.drawer()!.querySelectorAll('button, a[href]')) as HTMLElement[]
    assert.deepEqual(controls.map((el) => m.nameOf(el)).sort(), ['Close', 'Mark as done', 'Open leave types', 'Skip this step'])
    for (const el of controls) assert.ok(tall(el), `${m.nameOf(el)} is at least 40px high`)
    await closeDrawer(m)
    await m.openStep('hrms.holidays')
    assert.ok(tall(m.button('Go to that step')!), 'Go to that step')
    await disposeAll()

    const people = await mountGuide(world({ people: peoplePage([person()], { pages: 2, total: 60 }), overview: overview([summary(), summary({ module: 'crm', title: 'Sales and marketing' })], { canManage: true }) }))
    await people.press(people.button('People'))
    assert.ok(tall(people.button('Previous page')!) && tall(people.button('Next page')!) && tall(people.k.one('select[name="module"]')!))
  })

  it('draws nothing that pulses, bounces or pings', async () => {
    const m = await mountGuide(world(), { search: 'tab=setup' })
    await m.openStep('hrms.leave_types')

    assert.doesNotMatch(m.k.w.document.body.innerHTML, /\banimate-(pulse|ping|bounce)\b/)
  })

  it('sets every figure in tabular numbers: the progress sentence, the cards, the markers, the pill, the drawer\'s place and found line, and the People table', async () => {
    const m = await mountGuide(world({
      people: peoplePage([person()], { pages: 2, total: 60 }),
      overview: overview([
        summary({ setup: progress(1, 4), mine: progress(1, 2), next: { key: 'hrms.leave_types', title: 'Add your leave types', scope: 'org' } }),
        summary({ module: 'crm', title: 'Sales and marketing', setup: progress(0, 3), mine: progress(0, 1), isNew: true }),
      ], { canManage: true }),
      journeys: { hrms: journey([...HRMS_STEPS.slice(0, 4).map((s) => (s.key === 'hrms.departments' ? { ...s, detail: '3 departments' } : s)), ...HRMS_STEPS.slice(4)]) },
    }), { search: 'tab=setup' })

    const figures = m.k.all('[data-progress], [data-figure]')
    assert.ok(figures.length >= 3, 'the progress sentence and one figure per journey')
    for (const el of figures) assert.match(el.className, /tabular-nums/, el.textContent!)
    for (const marker of m.k.all('[data-marker] > span:first-child')) assert.match(marker.className, /tabular-nums/, `marker ${marker.textContent}`)
    assert.equal(m.k.all('[data-marker] > span:first-child').length, 4)
    assert.match(pill(m)!.querySelector('span:last-child')!.className, /tabular-nums/, 'the "n left" of the pill')
    assert.match(m.k.all('p').find((p) => p.textContent === '1 not opened yet')!.className, /tabular-nums/, 'the count of journeys not opened yet')

    await m.openStep('hrms.departments')
    const place = m.k.all('[data-step-drawer] p').find((p) => /^Step \d+ of \d+$/.test(p.textContent!))!
    assert.match(place.className, /tabular-nums/, 'the place of the step')
    assert.match(m.k.all('[data-step-drawer] p').find((p) => p.textContent === 'Found 3 departments')!.className, /tabular-nums/, 'the found line')
    await closeDrawer(m)

    await m.press(m.button('People'))
    const row = m.k.one('tbody tr td')!
    assert.match(row.className, /tabular-nums/, 'the "n of m" of a person')
    assert.match(m.k.all('p').find((p) => p.textContent!.startsWith('Page 1 of 2'))!.className, /tabular-nums/, 'the page count')
  })
})
