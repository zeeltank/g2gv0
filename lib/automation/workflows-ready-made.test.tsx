import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { registryFixture } from './builder/test-fixtures'
import { automationRow } from './fixtures'
import { realServer } from './real-server'
import { failure, mountWorld, type World } from './screen-kit'

/**
 * The two things the Workflows tab got from the K12 look, in a fake browser: the summary row (three figures that are the server's own counts) and, for an organisation with no
 * workflow yet, the ready-made workflows with a one-click "Switch on". The real tab and the real client; only the server is faked, and it answers in the real shapes.
 */

const SERVER_NOW = Date.parse('2026-12-20T09:00:00Z')

const ACTIVE = automationRow({ id: 1, name: 'Weekly team review' })
const PAUSED = automationRow({ id: 2, name: 'Birthday notice', status: 'paused', needs_attention: true, paused_reason: 'Paused by hand.', next_run_at: null, trigger_kind: 'event', can: { edit: true, run: false, pause: true, archive: true } })
const DRAFT = automationRow({ id: 5, name: 'New hire welcome', status: 'draft', last_run: null, next_run_at: null, runs_7d: { done: 0, failed: 0, other: 0 }, can: { edit: true, run: false, pause: false, archive: true } })

async function open(world: World, search = '', moduleKey: 'lms' | null = null) {
  const m = await mountWorld(realServer(world, { clock: () => SERVER_NOW }), search)
  const { WorkflowsTab } = await import('../../app/platform-services/workflow/engine/WorkflowsTab')
  await m.k.render(m.router.wrap(m.k.h(WorkflowsTab, { moduleKey })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  return m
}

type Mounted = Awaited<ReturnType<typeof open>>
const listCalls = (m: Mounted) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations' && c.query.get('limit') !== '1')
const figureCalls = (m: Mounted) => m.calls.filter((c) => c.method === 'GET' && c.path === '/automations' && c.query.get('limit') === '1')
const posts = (m: Mounted, path: string) => m.calls.filter((c) => c.method === 'POST' && c.path === path)
const tile = (m: Mounted, id: string) => (m.k.one(`[data-tile="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()
const WELCOME = 'Welcome a new joiner'

describe('Workflows tab: the week bar on a row', () => {
  afterEach(async () => { await disposeAll() })

  it('draws the share of done, failed and other runs as a bar beside the sentence, hidden from a screen reader, and nothing for a workflow that has not run', async () => {
    const busy = automationRow({ id: 1, name: 'Weekly team review', runs_7d: { done: 1, failed: 2, other: 1 } })
    const quiet = automationRow({ id: 2, name: 'Never run', runs_7d: { done: 0, failed: 0, other: 0 } })
    const m = await open({ automations: [busy, quiet] })
    const bars = m.k.all('[data-week-bar]')
    assert.equal(bars.length, 1, 'one bar, for the workflow that ran')
    assert.equal(bars[0].getAttribute('aria-hidden'), 'true')
    const widths = Array.from(bars[0].children).map((part) => Math.round(parseFloat((part as HTMLElement).style.width)))
    assert.deepEqual(widths, [25, 50, 25], 'done, failed, other')
    assert.ok(bars[0].children[0].className.includes('bg-primary') && bars[0].children[1].className.includes('bg-destructive'))
    const row = m.rows().find((r) => r.getAttribute('data-automation') === '1')!
    assert.ok((row.textContent ?? '').match(/1 done|done/i), 'the same numbers are in words beside it: ' + (row.textContent ?? '').slice(0, 200))
  })
})

describe('Workflows tab: the summary row', () => {
  afterEach(async () => { await disposeAll() })

  it('shows what is on, paused and a draft, as the server counts them, with a word under each', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT] })
    assert.equal(tile(m, 'on'), 'Switched on1Doing their work by themselves')
    assert.equal(tile(m, 'paused'), 'Paused1Not running for now')
    assert.equal(tile(m, 'draft'), 'Drafts1Not switched on yet')
    assert.equal(m.k.all('section[aria-label="Workflow figures"] dt').length, 3)
  })

  it('asks the server for ONE row of each status and nothing else, and reads them again when the list is read again', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT] })
    assert.deepEqual(figureCalls(m).map((c) => c.query.get('status')).sort(), ['active', 'draft', 'paused'])
    for (const call of figureCalls(m)) {
      assert.equal(call.query.get('limit'), '1')
      for (const narrowing of ['q', 'scope', 'trigger', 'mine']) assert.equal(call.query.get(narrowing), null, `a figure is the whole picture, not narrowed by ${narrowing}`)
    }
    await m.press(m.button('Refresh the list') ?? m.button('Refresh'))
    assert.equal(figureCalls(m).length, 6, 'the figures follow the list')
    assert.equal(listCalls(m).length, 2)
  })

  it('does not read the figures again when only a filter or a search changes: they are the whole picture, not the person\'s view', async () => {
    const m = await open({ automations: [ACTIVE, PAUSED, DRAFT] })
    assert.equal(figureCalls(m).length, 3)
    await m.setValue(m.k.one('input[type="search"]')!, 'birthday')
    await m.k.tick(400)
    await m.setValue(m.selectIn('Who it is for')!, 'department')
    await m.k.tick(60)
    assert.ok(listCalls(m).length >= 3, 'the list followed the filters')
    assert.equal(figureCalls(m).length, 3, 'the figures did not')
    assert.equal(tile(m, 'on'), 'Switched on1Doing their work by themselves', 'and still say the whole picture')
  })

  it('is not drawn for an organisation with no workflow: four zeros would say nothing', async () => {
    const m = await open({ automations: [] })
    assert.equal(m.k.all('[data-tile]').length, 0)
  })

  it('shows a dash and says it could not count, never a zero, when a count could not be read', async () => {
    const world: World = {
      automations: [ACTIVE],
      answers: {
        'GET /automations': (call) => (call.query.get('limit') === '1'
          ? (call.query.get('status') === 'paused' ? failure(500, 'Something went wrong on our side.') : { rows: [ACTIVE], total: 1, page: 1, per_page: 1, has_more: false })
          : { rows: [ACTIVE], total: 1, page: 1, per_page: 25, has_more: false }),
      },
    }
    const m = await open(world)
    assert.equal(tile(m, 'paused'), 'Paused–Could not be counted just now')
    assert.equal(tile(m, 'on'), 'Switched on1Doing their work by themselves')
  })
})

describe('Workflows tab: ready-made workflows when nothing is switched on yet', () => {
  afterEach(async () => { await disposeAll() })

  const world = (over: Partial<World> = {}): World => ({
    automations: [],
    registry: registryFixture(),
    answers: { 'POST /automations': { id: 9, problems: {}, version: null }, 'POST /automations/9/activate': { id: 9, status: 'active' } },
    ...over,
  })

  it('offers the company-wide ready-made workflows with who they reach, in plain words, and not the personal ones', async () => {
    const m = await open(world())
    assert.ok(m.text().includes('Start from a ready-made workflow'))
    const titles = m.k.all('li[data-template] h3').map((h) => h.textContent)
    assert.ok(titles.includes(WELCOME), titles.join(' | '))
    assert.ok(titles.includes('Tell managers when a course is due'))
    assert.ok(!titles.includes('A reminder for me'), 'a personal workflow is not for the company')
    assert.ok(m.text().includes('Tells their manager (when one is recorded). Gives a task to people with the HR manager role.'))
    assert.ok(m.button(`Switch on: ${WELCOME}`), 'a button that says what it does and which workflow')
    assert.ok(m.button(`Change it first: ${WELCOME}`))
    assert.equal(m.calls.filter((c) => c.method !== 'GET').length, 0, 'looking makes nothing')
  })

  it('draws only Refresh and New workflow above the ready-made workflows: with nothing to search or filter, the search box, the chips and the filter boxes are not drawn, and New workflow steps back', async () => {
    const m = await open(world())
    assert.equal(m.k.all('input[type="search"]').length, 0, 'no search box')
    assert.equal(m.k.all('[aria-pressed]').length, 0, 'no status chips')
    assert.equal(m.k.all('select').length, 0, 'no filter boxes')
    assert.ok(m.button('Refresh the list'), 'Refresh stays')
    const create = m.buttons().find((b) => (b.textContent ?? '').trim() === 'New workflow')
    assert.ok(create, 'New workflow stays')
    assert.ok(!create.className.includes('bg-primary'), `the ready-made "Switch on" is the one primary button, not this one: ${create.className}`)
    assert.ok((m.button(`Switch on: ${WELCOME}`) as HTMLButtonElement).className.includes('bg-primary'), 'and "Switch on" is')
  })

  it('keeps the whole toolbar when a filter is on, even if it finds nothing, so the person can clear it', async () => {
    const m = await open(world(), 'status=paused')
    assert.equal(m.k.all('input[type="search"]').length, 1, 'the search box is there')
    assert.ok(m.k.all('[aria-pressed]').length > 0, 'and the status chips')
    assert.ok(m.button('Clear filters'), 'and a way to clear')
    assert.ok(!m.text().includes('Start from a ready-made workflow'), 'while a filter is on this is not "nothing yet"')
  })

  it('makes the workflow from the template and switches it on with ONE click, then says so and reads the list again', async () => {
    const m = await open(world())
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations').length, 1, 'one workflow made')
    const made = posts(m, '/automations')[0].body as Record<string, unknown>
    assert.equal(made.template_key, 'hr.new_hire_welcome')
    assert.equal(made.scope_type, 'tenant')
    assert.equal(posts(m, '/automations/9/activate').length, 1, 'and switched on')
    assert.ok(m.text().includes(`Switched on: ${WELCOME}. It is in your list now, and you can pause it at any time.`))
    assert.equal(listCalls(m).length, 2, 'the list is read again')
  })

  it('moves the focus to the sentence that says it was switched on, because the button that was pressed goes away with its card', async () => {
    const m = await open(world())
    await m.press(m.button(`Switch on: ${WELCOME}`))
    const said = m.k.w.document.activeElement as HTMLElement | null
    assert.equal(said?.getAttribute('role'), 'status', 'the focus is on the sentence, not on the page')
    assert.ok((said?.textContent ?? '').includes(`Switched on: ${WELCOME}`), said?.textContent ?? '')
  })

  it('keeps the room for the summary row and draws it, with the new figure, once the first workflow is switched on', async () => {
    const w = world()
    // The fake server keeps what the test tells it to keep: a workflow made by "POST" is a row from then on, and switching it on makes it a live one.
    w.answers = {
      ...w.answers,
      'POST /automations': () => { w.automations = [{ ...ACTIVE, id: 9, status: 'draft', name: WELCOME }]; return { id: 9, problems: {}, version: null } },
      'POST /automations/9/activate': () => { w.automations = [{ ...ACTIVE, id: 9, name: WELCOME }]; return { id: 9, status: 'active' } },
    }
    const m = await open(w)
    assert.equal(m.k.all('[data-tile]').length, 0, 'nothing to count yet')
    await m.press(m.button(`Switch on: ${WELCOME}`))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.equal(m.rows().length, 1, 'the workflow is a row now')
    assert.equal(tile(m, 'on'), 'Switched on1Doing their work by themselves')
    assert.equal(m.k.one('[aria-label="Loading the figures"]'), null, 'and the placeholder is gone')
  })

  it('makes ONE workflow for two clicks at the same instant', async () => {
    let release: () => void = () => undefined
    const w = world()
    w.answers = { ...w.answers, 'POST /automations': () => new Promise((resolve) => { release = () => resolve({ id: 9, problems: {}, version: null }) }) }
    const m = await open(w)
    const button = m.button(`Switch on: ${WELCOME}`)!
    const click = () => button.dispatchEvent(new m.k.w.MouseEvent('click', { bubbles: true, cancelable: true }))
    await m.k.act(async () => { click(); click() })
    await m.k.tick(20)
    assert.equal(posts(m, '/automations').length, 1, 'one call')
    const busy = m.button(`Switching on…: ${WELCOME}`) as HTMLButtonElement
    assert.ok(busy, 'named by what it shows')
    assert.equal(busy.disabled, false, 'the button that was pressed stays focusable: a button disabled at that moment drops the keyboard focus')
    assert.equal(busy.getAttribute('aria-disabled'), 'true')
    assert.equal(busy.getAttribute('aria-busy'), 'true')
    assert.equal((m.button(`Switch on: Tell managers when a course is due`) as HTMLButtonElement).disabled, true, 'no other card can start while one is working')

    release()
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.equal(posts(m, '/automations').length, 1, 'still one')
    assert.equal(posts(m, '/automations/9/activate').length, 1)
  })

  it('keeps what was made as a draft, says so, and offers to open it, when the server says it needs one more detail', async () => {
    const w = world()
    w.answers = { ...w.answers, 'POST /automations': { id: 9, problems: { 'steps.0.params.to': 'Choose who to tell.' }, version: null } }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations/9/activate').length, 0, 'it was not switched on')
    assert.ok(m.text().includes('It was saved as a draft, but it needs one more detail before it can be switched on. Open it to finish.'))
    assert.ok(m.button('Open it'))
    assert.ok(!m.text().includes('Switched on:'), 'nothing is said to have been switched on')
  })

  it('keeps the draft and says the server\'s own sentence when switching on is refused', async () => {
    const w = world()
    w.answers = { ...w.answers, 'POST /automations/9/activate': failure(422, 'It cannot be switched on yet.', { steps: ['Add a step.'] }) }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations').length, 1)
    assert.ok(m.text().includes('It was saved as a draft, but it could not be switched on.'))
    assert.ok(m.text().includes('Add a step.'), 'what the server said')
    assert.ok(m.button('Open it'))
  })

  it('does not say it failed when the server did not answer: nobody knows, so it says that, reads the list and makes nothing twice', async () => {
    const w = world()
    w.answers = { ...w.answers, 'POST /automations': () => { throw new TypeError('Failed to fetch') } }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.ok(m.text().includes('We could not tell whether it was switched on. The list was read again: look in it before you try again.'))
    assert.equal(posts(m, '/automations').length, 1, 'no second attempt behind the person\'s back')
    assert.equal(listCalls(m).length, 2, 'the list was read again so the person can look')
    assert.equal(m.button('Open it'), null, 'there is nothing known to open')
  })

  it('keeps saying it could not tell even when the list then shows a row: the cards are gone, the sentence is not', async () => {
    const w = world()
    // The workflow WAS made (as a draft); only the answer was lost.
    w.answers = { ...w.answers, 'POST /automations': () => { w.automations = [{ ...ACTIVE, id: 9, status: 'draft', name: WELCOME }]; throw new TypeError('Failed to fetch') } }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.equal(m.rows().length, 1, 'the list shows the draft that was made')
    assert.equal(m.k.all('li[data-template]').length, 0, 'and the cards are gone')
    assert.ok(m.text().includes('We could not tell whether it was switched on. The list was read again: look in it before you try again.'), 'but the person is still told')
  })

  it('cannot make a second workflow in the moment between the first being switched on and the list showing it', async () => {
    const w = world()
    let reads = 0
    let release: () => void = () => undefined
    const rows = (list: unknown[]) => ({ rows: list, total: list.length, page: 1, per_page: 25, has_more: false })
    w.answers = {
      ...w.answers,
      // The first read is the empty list; the read after the switch-on is held, so the cards are still on the screen.
      'GET /automations': (call) => (call.query.get('limit') === '1' ? rows([]) : (reads += 1) === 1 ? rows([]) : new Promise((resolve) => { release = () => resolve(rows([{ ...ACTIVE, id: 9, name: WELCOME }])) })),
    }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations').length, 1)
    assert.ok(m.text().includes(`Switched on: ${WELCOME}`))
    assert.ok(m.k.all('li[data-template]').length > 0, 'the cards are still drawn while the list is read again')
    for (const button of m.buttons().filter((b) => /^Switch on: /.test(b.getAttribute('aria-label') ?? ''))) assert.equal((button as HTMLButtonElement).disabled, true, button.getAttribute('aria-label') ?? '')
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations').length, 1, 'a second press makes nothing')
    release()
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.equal(m.rows().length, 1)
  })

  it('does not offer "Switch on" again for a workflow that was made as a draft: it is opened and finished, not made a second time', async () => {
    const w = world()
    w.answers = { ...w.answers, 'POST /automations': { id: 9, problems: { 'steps.0.params.to': 'Choose who to tell.' }, version: null } }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal((m.button(`Switch on: ${WELCOME}`) as HTMLButtonElement).disabled, true, 'that card')
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.equal(posts(m, '/automations').length, 1, 'no second draft')
    assert.ok(m.button('Open it'), 'the way forward is still there')
    assert.equal((m.button('Switch on: Tell managers when a course is due') as HTMLButtonElement).disabled, false, 'another card is not affected')
  })

  it('says a refusal for lack of a right calmly (a warning, not an alarm), and offers no card that cannot work for this person', async () => {
    const w = world()
    w.answers = { ...w.answers, 'POST /automations': failure(403, 'Only an administrator may own an organisation-wide workflow.') }
    const m = await open(w)
    await m.press(m.button(`Switch on: ${WELCOME}`))
    assert.ok(m.text().includes('Only an administrator may own an organisation-wide workflow.'), 'the server\'s own sentence, which names who may')
    assert.equal(m.k.one('[role="alert"]'), null, 'nothing here is an alarm')
    for (const button of m.buttons().filter((b) => /^Switch on: /.test(b.getAttribute('aria-label') ?? ''))) assert.equal((button as HTMLButtonElement).disabled, true, button.getAttribute('aria-label') ?? '')
    await m.press(m.button(`Switch on: Tell managers when a course is due`))
    assert.equal(posts(m, '/automations').length, 1, 'pressing again makes no second call')
  })

  it('offers only the ready-made workflows of the module a screen is pinned to, because the server files a workflow under its trigger\'s module', async () => {
    const lms = await open(world(), '', 'lms')
    const titles = lms.k.all('li[data-template] h3').map((h) => h.textContent)
    assert.deepEqual(titles, ['Tell managers when a course is due'], titles.join(' | '))
    await disposeAll()
    const central = await open(world())
    assert.ok(central.k.all('li[data-template]').length >= 3, 'the central screen offers every company-wide one')
  })

  it('offers none where nobody may choose the whole organisation (My workflows is personal only): the plain invitation stays', async () => {
    const m = await mountWorld(realServer(world(), { clock: () => SERVER_NOW }))
    const { AutomationsPanel } = await import('../../components/domain/automation/panel/AutomationsPanel')
    await m.k.render(m.k.h(AutomationsPanel, { module: 'platform', allowedScopes: ['personal'] }))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.equal(m.k.all('li[data-template]').length, 0, 'no company-wide card on a page about one\'s own workflows')
    assert.ok(m.text().includes('No workflows yet'))
  })

  it('opens the builder with the same workflow filled in when "Change it first" is pressed, and makes nothing', async () => {
    const m = await open(world())
    await m.press(m.button(`Change it first: ${WELCOME}`))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    assert.ok(m.dialog(), 'the builder opened')
    assert.equal((m.k.one('#wfb-name') as HTMLInputElement | null)?.value, WELCOME)
    assert.equal(posts(m, '/automations').length, 0, 'nothing is made until the person saves')
  })

  it('falls back to the plain invitation when the choices cannot be read, so the screen is never blank', async () => {
    const m = await open(world({ answers: { 'GET /automations/registry': failure(500, 'Something went wrong on our side.') } }))
    assert.ok(m.text().includes('No workflows yet'))
    assert.equal(m.k.all('li[data-template]').length, 0)
  })

  it('does not draw the ready-made workflows once there is a workflow, or while a filter hides everything', async () => {
    const some = await open(world({ automations: [ACTIVE] }))
    assert.equal(some.k.all('li[data-template]').length, 0)
    assert.equal(some.rows().length, 1)
    await disposeAll()
    const filtered = await open(world({ automations: [] }), '?q=nothing')
    assert.equal(filtered.k.all('li[data-template]').length, 0, 'a search that finds nothing is not an empty organisation')
  })
})
