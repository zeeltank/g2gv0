import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { implementations, item } from './project-links-fixtures'
import { fakeParts, helpers, ok, projectsServer, refusal, said, screenKit, type World } from './project-links-kit'

/**
 * The two places Task Management's own screens host customer implementations: the "Customer implementations" block on a project's own page, and the shared Gantt on the Dependencies screen. The
 * real components over a fake server; the Gantt and the task panel are stand-ins that record what they were given.
 */

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

type Kit = Awaited<ReturnType<typeof screenKit>>['k']

async function mountHost(world: World, build: (k: Kit, stand: ReturnType<typeof fakeParts>) => Promise<unknown>) {
  await disposeAll()
  for (const earlier of opened.splice(0)) earlier.restore()
  const screen = await screenKit({ respond: projectsServer(world), pathname: '/module/task-management/projects-and-workstreams' })
  opened.push(screen)
  const stand = fakeParts()
  const element = await build(screen.k, stand)
  await screen.mount(element as never, 100)
  return { ...screen, ...helpers(screen.k), seen: stand.seen }
}

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

interface SectionOptions { canStart?: boolean; withOpener?: boolean }

async function openSection(world: World, options: SectionOptions = {}) {
  const started: string[] = []
  const wentTo: string[] = []
  const m = await mountHost(world, async (k) => {
    const { CustomerImplementations } = await import('../../components/domain/task/customer-implementations')
    return k.h(CustomerImplementations, {
      projectId: '7',
      canStart: options.canStart ?? true,
      onStart: () => { started.push('7') },
      ...(options.withOpener === false ? {} : { onOpenProject: (id: string) => { wentTo.push(id) } }),
    })
  })
  return { ...m, started, wentTo }
}

describe('Customer implementations on a project', () => {
  it('says how many are active and how many are late, in one quiet line, and opens the list with one press', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    const line = m.k.one('section[aria-label="Customer implementations"]')!
    assert.equal(said(line.querySelector('h2')!), 'Customer implementations')
    says(said(line), '2 active')
    says(said(line), '1 late')
    absent(m.k.one('ul[id^="implementations-"]'), 'the list is folded until it is asked for')
    assert.equal(m.button('Show')!.getAttribute('aria-expanded'), 'false')
    await m.press(m.button('Show'), 20)
    assert.equal(m.button('Hide')!.getAttribute('aria-expanded'), 'true')
    assert.equal(m.k.all('ul[id^="implementations-"] li').length, 2)
  })

  it('asks for this project\'s implementations only, on the generic route', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    assert.equal(m.to('GET', '/task-management/projects/7/implementations').length, 1)
    assert.equal(m.calls.filter((call) => call.path.includes('support-projects')).length, 0, 'nothing is asked of the old routes')
  })

  it('names each with its customer, who runs it, how far along it is, when it is due and what is late', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    await m.press(m.button('Show'), 20)
    const rows = m.k.all('ul[id^="implementations-"] li')
    const first = said(rows[0])
    for (const part of ['G2G – HRMS and Task Management Implementation', 'Organisation A', 'Priya Shah', '2 of 11', '31 Mar 2027', '1 late']) says(first, part)
    says(said(rows[1]), '14 of 15')
  })

  it('opens a customer implementation in the same screen when it is told how, and links to its address when it is not', async () => {
    const same = await openSection({ implementations: { '7': implementations() } })
    await same.press(same.button('Show'), 20)
    await same.press(same.button('G2G – HRMS and Task Management Implementation'), 20)
    assert.deepEqual(same.wentTo, ['21'])
    const named = same.k.all('ul[id^="implementations-"] li a')[0]
    assert.equal(named.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=21', 'still a real link: a new tab or a copied link opens the project')

    const plain = await openSection({ implementations: { '7': implementations() } }, { withOpener: false })
    await plain.press(plain.button('Show'), 20)
    const links = plain.k.all('ul[id^="implementations-"] li a')
    assert.equal(links[0].getAttribute('href'), '/module/task-management/projects-and-workstreams?project=21')
    assert.equal(links[1].getAttribute('href'), '/module/task-management/projects-and-workstreams?project=22')
  })

  it('says only what is true: no "late" when nothing is late, and one active in the numerals the screen uses', async () => {
    const m = await openSection({ implementations: { '7': implementations({ summary: { total: 1, active: 1, late: 0 } }) } })
    const line = said(m.k.one('section[aria-label="Customer implementations"]')!)
    says(line, '1 active')
    assert.ok(!/late/.test(line))
  })

  it('does not change what the project says about itself: it is a line beside it and says nothing about a percentage', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    assert.ok(!/%/.test(m.text()))
  })

  it('offers "New customer implementation" to a person who may start one, and asks the screen to open the form for it', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    await m.press(m.button('New customer implementation'), 40)
    assert.deepEqual(m.started, ['7'])
  })

  it('offers no button to a person who may not start one (an archived project, a project that is itself a customer implementation)', async () => {
    const m = await openSection({ implementations: { '7': implementations() } }, { canStart: false })
    assert.equal(m.button('New customer implementation'), null)
    assert.ok(m.k.one('section[aria-label="Customer implementations"]'), 'the section itself is still there')
  })

  it('draws nothing at all for a project with none: an ordinary project is unchanged, and a new one is started from the actions menu', async () => {
    const m = await openSection({})
    absent(m.k.one('section[aria-label="Customer implementations"]'), 'no section')
    assert.equal(m.text().trim(), '')
  })

  it('is absent, not broken, when the server does not know the route (a front end ahead of its back end)', async () => {
    const m = await openSection({ answers: { 'GET /task-management/projects/7/implementations': () => refusal(404, 'Not Found') } })
    absent(m.k.one('section[aria-label="Customer implementations"]'), 'no section')
    assert.equal(m.alertText(), '', 'and no error either')
  })

  it('says it in one muted line with Retry when the server fails, and Retry brings the section', async () => {
    let calls = 0
    const m = await openSection({ answers: { 'GET /task-management/projects/7/implementations': () => { calls += 1; return calls === 1 ? refusal(500, 'The summary is being rebuilt.') : ok(implementations()) } } })
    says(m.alertText(), 'The summary is being rebuilt.')
    await m.press(m.button('Retry'), 80)
    assert.ok(m.k.one('section[aria-label="Customer implementations"]'))
  })

  it('draws nothing while it loads, so a project without any is not jolted by a skeleton that then disappears', async () => {
    let release: () => void = () => undefined
    const m = await openSection({ answers: { 'GET /task-management/projects/7/implementations': () => new Promise((resolve) => { release = () => resolve(ok(implementations())) }) } })
    assert.equal(m.text().trim(), '')
    await m.k.act(async () => { release() })
    await m.k.tick(60)
    assert.ok(m.k.one('section[aria-label="Customer implementations"]'))
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const m = await openSection({ implementations: { '7': implementations() } })
    await m.press(m.button('Show'), 20)
    assert.deepEqual(await axeViolations(m.k.w.document.body), [])
  })
})

describe('the Dependencies screen\'s Timeline tab', () => {
  async function openDependencies(ids: string[]) {
    await disposeAll()
    for (const earlier of opened.splice(0)) earlier.restore()
    const screen = await screenKit({ respond: projectsServer({}), pathname: '/module/task-management/dependencies' })
    opened.push(screen)
    const stand = fakeParts()
    const { DependenciesTimeline } = await import('../../components/domain/task/dependencies-timeline')
    const element = (list: string[]) => screen.k.h(DependenciesTimeline, { projectIds: list, Gantt: stand.parts.Gantt, TaskDrawer: stand.parts.TaskDrawer })
    await screen.mount(element(ids), 60)
    return { ...screen, ...helpers(screen.k), seen: stand.seen, rerender: async (list: string[]) => { await screen.k.render(screen.wrap(element(list))); await screen.k.tick(40) } }
  }

  it('draws the shared Gantt for the projects the screen holds, in the week view, with no filters', async () => {
    const m = await openDependencies(['9', '7', '9'])
    const props = m.seen.gantt[m.seen.gantt.length - 1]
    assert.deepEqual(props.params, { projectIds: ['7', '9'] }, 'each project once, always in the same order')
    assert.equal(props.scale, 'week')
    assert.deepEqual(props.filters, { assigneeIds: [], statuses: [], departmentId: null })
    assert.equal(props.actions, undefined)
  })

  it('does not ask the server again when the same projects come back in another order or a new array', async () => {
    const m = await openDependencies(['7', '9'])
    await m.rerender(['9', '7'])
    await m.rerender(['7', '9'])
    assert.equal(new Set(m.seen.gantt.map((g) => g.params)).size, 1)
    assert.equal(m.seen.ganttMounts, 1)
  })

  it('draws a new Gantt when the projects are different (the screen\'s project filter was changed)', async () => {
    const m = await openDependencies(['7', '9'])
    await m.rerender(['7'])
    assert.deepEqual(m.seen.gantt[m.seen.gantt.length - 1].params, { projectIds: ['7'] })
  })

  it('opens the product\'s task panel for the chosen task and draws the Gantt again after the panel saved a change', async () => {
    const m = await openDependencies(['7'])
    absent(m.k.one('[data-task-drawer]'), 'closed')
    await m.press(m.k.one('[data-gantt-open]'), 20)
    assert.equal(m.k.one('[data-task-drawer]')!.getAttribute('data-task-drawer'), '501')
    await m.press(m.button('Save a change to the task'), 40)
    assert.equal(m.seen.ganttMounts, 2, 'asked the server again')
  })

  it('says what puts something on the timeline when there is nothing to plan, and does not draw an empty Gantt', async () => {
    const m = await openDependencies([])
    says(m.text(), 'Nothing to plan yet')
    says(m.text(), 'Create a dependency between two tasks of a project, and they appear here.')
    assert.equal(m.seen.gantt.length, 0)
  })

  it('keeps the scale and the filters it was given back, not as the screen\'s own state', async () => {
    const m = await openDependencies(['7'])
    await m.k.act(async () => { m.seen.gantt[m.seen.gantt.length - 1].onScaleChange('day') })
    await m.k.tick(20)
    assert.equal(m.seen.gantt[m.seen.gantt.length - 1].scale, 'day')
    assert.equal(m.seen.ganttMounts, 1)
  })
})

describe('the fixtures a project that is part of a main project needs', () => {
  it('carry the customer and the main project on a line of the list', () => {
    assert.equal(item({ id: '21' }).parent?.name, 'G2G')
    assert.equal(item({ id: '21' }).customer?.name, 'Organisation A')
  })
})
