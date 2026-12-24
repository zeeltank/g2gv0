import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { choose, settle, textOf, typeInto } from '../fields/dom-helpers'
import { DIRECTORY_PATH, PERSON } from './employee-drawer-kit'
import { buttonLabelled, buttonNamed, foldNamed, levelRadio, menuWith, openFold, openInner, press, readinessAnswer, roleProfile, seedMenu } from './employee-job-skills-kit'
import type { Employee } from '../../types/employee'
import type { EmployeeProfileFullResponse } from '../../services/organization/employee-profile-service'

/**
 * The Job role tab as a person meets it: the real tab in a fake browser, only the network replaced. It proves what is said for a role, for no role and for an empty one, how
 * readiness is worded, and how the level of responsibility and the responsibilities are read and changed.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const envelope = (data: unknown) => ({ status: 1, message: 'ok', data })
const refused = (code: number, message: string) => ({ status: 0, message, __status: code })
const is = (call: Call, suffix: string) => call.path.endsWith(suffix)

type Mount = { employee?: Employee; profileData?: EmployeeProfileFullResponse | null; canEdit?: boolean; menu?: unknown }

async function mount(respond: Responder, over: Mount = {}) {
  const screen = await screenKit({ pathname: DIRECTORY_PATH, respond })
  active = screen
  if (over.menu) seedMenu(screen.k, over.menu)
  const notices: string[] = []
  let reloads = 0
  const { JobRoleTab } = await import('../../components/domain/organization/edit-employee/job-role-tab')
  await screen.mount(screen.k.h(JobRoleTab, {
    employee: over.employee ?? PERSON,
    profileData: over.profileData === undefined ? roleProfile() : over.profileData,
    referenceData: null,
    canEdit: over.canEdit ?? true,
    onNotice: (message: string) => { notices.push(message) },
    onProfileChanged: async () => { reloads += 1 },
  }), 60)
  await settle(screen.k, 6)
  return { ...screen, notices, reloads: () => reloads }
}

const readiness: Responder = (call) => (is(call, '/competency/task-map/readiness') ? readinessAnswer() : undefined)

/* ── Role and tasks ─────────────────────────────────────────────────────────────────────────────────────────────────────── */

/** The panel of the open inner tab. */
const shown = (k: Awaited<ReturnType<typeof mount>>['k']) => textOf(k.one('[role="tabpanel"]:not([hidden])'))

/** The readiness answer with the server's `counts` block set to something larger than the listed tasks (the shape that made "Tasks 30" sit beside "84 not mapped"), and its rows changed. */
const readinessWith = (states: Record<number, string>, counts: Record<string, number>): Responder => (call) => {
  if (!is(call, '/competency/task-map/readiness')) return undefined
  const answer = readinessAnswer()
  const rows = answer.data.tasks.filter((row) => row.user_jobrole_task_id in states).map((row) => ({ ...row, state: states[row.user_jobrole_task_id] }))
  return { ...answer, data: { ...answer.data, tasks: rows }, counts }
}

describe('Job role: Role and tasks', () => {
  it('draws the job role card first, with its name, department and four numbers that all count the listed tasks', async () => {
    const screen = await mount(readiness)
    const text = shown(screen.k)

    assert.match(text, /Job role Teacher Science/)
    assert.match(text, /Critical work functions 2/)
    assert.match(text, /Tasks 3/)
    assert.match(text, /Responsibilities 7/)
    assert.match(text, /Mapped to competencies 3 of 3/)
    assert.match(text, /1 cleared/)
    assert.match(text, /1 not cleared/)
    assert.match(text, /1 not assessed/)
    assert.match(text, /0 not mapped/)
    assert.equal(screen.to('/competency/task-map/readiness').length, 1)
  })

  it('starts with every dropdown closed: no function, no responsibility and no explanation is open, and none of their words are on the card', async () => {
    const screen = await mount(readiness)
    const toggles = screen.k.all('[role="tabpanel"]:not([hidden]) [aria-expanded]')
    assert.ok(toggles.length >= 4, 'the info button, the responsibilities and two functions')
    for (const toggle of toggles) assert.equal(toggle.getAttribute('aria-expanded'), 'false', textOf(toggle))

    const text = shown(screen.k)
    assert.match(text, /Teaching/)
    assert.match(text, /Records/)
    for (const hidden of [/Plan a lesson/, /Mark a test/, /Write a report card/, /Lesson design/, /Plan lessons for each class/, /Mapped and not mapped always add up/]) assert.doesNotMatch(text, hidden)
  })

  it('shows the hierarchy top down: the role, then its responsibilities, then each critical work function', async () => {
    const screen = await mount(readiness)
    const text = shown(screen.k)
    const at = (needle: string) => text.indexOf(needle)
    // "Critical work functions" is also the name of the first number on the role card, so the section heading is the LAST one.
    const heading = text.lastIndexOf('Critical work functions 2')

    assert.ok(at('Job role') >= 0)
    assert.ok(at('Job role') < at('Responsibilities of the role'))
    assert.ok(at('Responsibilities of the role') < heading)
    assert.ok(at('Critical work functions 2') < at('Responsibilities of the role'), 'the role card’s numbers come before its responsibilities')
    assert.ok(heading < text.indexOf('Teaching', heading))
    assert.ok(text.indexOf('Teaching', heading) < text.indexOf('Records', heading))
  })

  it('counts the same tasks everywhere: the tasks add up, mapped and not mapped add up to them, and the server’s larger count is not shown', async () => {
    // The server's own block says 84, the role lists 3; one task is mapped, one is not mapped, and one has no row at all.
    const screen = await mount(readinessWith({ 1: 'cleared', 3: 'unmapped' }, { total: 84, cleared: 1, not_cleared: 0, unknown: 0, unmapped: 83 }))
    const text = shown(screen.k)

    assert.match(text, /Tasks 3/)
    assert.match(text, /Mapped to competencies 1 of 3/)
    assert.match(text, /1 cleared 0 not cleared 0 not assessed 2 not mapped/)
    assert.doesNotMatch(text, /\b84\b|\b83\b/)

    const figures = Array.from(screen.k.all('dl > div')).map((figure) => textOf(figure))
    const tasks = Number(/Tasks (\d+)/.exec(figures.join(' '))?.[1])
    const [, mapped, notMapped] = /(\d+) of \d+.*?(\d+) not mapped/.exec(figures.find((figure) => figure.startsWith('Mapped')) ?? '') ?? []
    assert.equal(Number(mapped) + Number(notMapped), tasks)
  })

  it('gives each function card its task count and a bar of the tasks mapped, and opens it on request to show the tasks and what decides each verdict', async () => {
    const screen = await mount(readiness)
    const teaching = foldNamed(screen.k, 'Teaching')!
    assert.match(textOf(teaching), /2 tasks/)
    assert.match(textOf(teaching), /2 of 2 mapped to competencies/)
    assert.match(textOf(teaching), /1 not cleared/)
    assert.equal(teaching.getAttribute('aria-expanded'), 'false')
    assert.ok(teaching.querySelector('[data-percent="100"]'), 'the bar holds the share')
    assert.ok(teaching.getAttribute('aria-controls'), 'the button names the panel it opens')

    await openFold(screen.k, 'Teaching')
    const text = shown(screen.k)
    assert.match(text, /Plan a lesson/)
    assert.match(text, /Mark a test/)
    assert.match(text, /Cleared/)
    assert.match(text, /Lesson design/, 'the competency behind a verdict is shown')
    assert.match(text, /Mandatory/, 'in sentence case')
    assert.match(text, /Level 2\.8, target 3/, 'a level between two is written with its decimal')
    assert.match(text, /40% measured/)
    assert.doesNotMatch(text, /Write a report card/, 'the other function stays closed')
    assert.equal(foldNamed(screen.k, 'Teaching')!.getAttribute('aria-expanded'), 'true')

    await openFold(screen.k, 'Records')
    assert.match(shown(screen.k), /Write a report card/)
    assert.match(shown(screen.k), /Not assessed/)
  })

  it('draws a task the server sent no row for as not mapped, in the same words as the numbers', async () => {
    const screen = await mount(readinessWith({ 1: 'cleared' }, { total: 1, cleared: 1, not_cleared: 0, unknown: 0, unmapped: 0 }))
    await openFold(screen.k, 'Records')
    const text = shown(screen.k)
    assert.match(text, /Write a report card Not mapped/)
    assert.match(textOf(foldNamed(screen.k, 'Records')), /0 of 1 mapped to competencies/)
  })

  it('opens and closes every function at once', async () => {
    const screen = await mount(readiness)
    await press(screen.k, 'Open all')
    assert.match(shown(screen.k), /Plan a lesson/)
    assert.match(shown(screen.k), /Write a report card/)
    await press(screen.k, 'Close all')
    assert.doesNotMatch(shown(screen.k), /Plan a lesson/)
    assert.ok(buttonNamed(screen.k, 'Open all'))
  })

  it('keeps the explanations in an info button instead of on the card', async () => {
    const screen = await mount(readiness)
    const info = buttonLabelled(screen.k, 'How these numbers are counted')
    assert.ok(info, 'a button with a name')
    assert.equal(info.getAttribute('aria-expanded'), 'false')
    assert.doesNotMatch(shown(screen.k), /add up to the tasks/)

    await screen.k.click(info)
    await settle(screen.k, 8)
    assert.match(screen.k.bodyText(), /Mapped and not mapped always add up to the tasks/)
    assert.match(screen.k.bodyText(), /Critical work functions: the main areas of work the role covers/)
  })

  it('lists the first five responsibilities of the role in a closed card and the rest behind "Show all", with no link between them and the tasks', async () => {
    const screen = await mount(readiness)
    assert.equal(foldNamed(screen.k, 'Responsibilities of the role')?.getAttribute('aria-expanded'), 'false')
    await openFold(screen.k, 'Responsibilities of the role')

    let text = shown(screen.k)
    assert.match(text, /Plan lessons for each class/)
    assert.match(text, /Join staff meetings/, 'the fifth line')
    assert.doesNotMatch(text, /Supervise the science club/)
    assert.doesNotMatch(text, /Order laboratory supplies/)

    await press(screen.k, 'Show all 7')
    text = shown(screen.k)
    assert.match(text, /Supervise the science club/)
    assert.match(text, /Order laboratory supplies/)
    assert.ok(buttonNamed(screen.k, 'Show fewer'))
    assert.doesNotMatch(text, /^- |\* Report|1\. Keep/, 'the bullet marks are taken off')
  })

  it('says in one sentence that no job role is assigned, asks for nothing, and does not read readiness', async () => {
    const none = { ...PERSON, jobRole: '', jobrole_id: null }
    const screen = await mount(readiness, { employee: none, profileData: roleProfile({ data: {}, usersJobroleComponent: null, jobroleTasks: [] }) })
    assert.match(shown(screen.k), /No job role is assigned yet\. Choose one in Profile, Work\./)
    assert.equal(screen.to('/competency/task-map/readiness').length, 0)
  })

  it('shows the tasks without verdicts, and says why once, when readiness is refused', async () => {
    const screen = await mount((call) => (is(call, '/competency/task-map/readiness') ? refused(403, 'This action is unauthorized.') : undefined))
    await openFold(screen.k, 'Teaching')
    const text = shown(screen.k)
    assert.match(text, /Plan a lesson/)
    assert.match(text, /Tasks 3/)
    assert.match(text, /Mapped to competencies – You do not have access to this person's task readiness\./)
    assert.doesNotMatch(text, /unauthorized/)
    assert.doesNotMatch(text, /Not mapped/, 'no verdict is invented for a task')
    assert.equal(foldNamed(screen.k, 'Teaching')!.querySelector('[data-percent]'), null, 'no bar without the server’s answer')
  })

  it('offers a search box only for a role with more than twelve tasks, and filters by it', async () => {
    const few = await mount(readiness)
    assert.equal(few.k.one('input[aria-label="Search tasks"]'), null)
    await disposeAll()
    active?.restore()

    const many = Array.from({ length: 13 }, (_, index) => ({ id: 100 + index, critical_work_function: 'Teaching', task: `Task number ${index + 1}` }))
    const screen = await mount(readiness, { profileData: roleProfile({ jobroleTasks: many }) })
    const box = screen.k.one('input[aria-label="Search tasks"]')
    assert.ok(box, 'a search box for thirteen tasks')
    assert.doesNotMatch(shown(screen.k), /Task number 13/, 'closed until it is searched for')
    await typeInto(screen.k, box, 'number 13')
    const text = shown(screen.k)
    assert.match(text, /Task number 13/)
    assert.doesNotMatch(text, /Task number 2\b/)
    await typeInto(screen.k, box, 'nothing like it')
    assert.match(shown(screen.k), /No task matches that search\./)
  })

  it('says a role has no tasks and links to the Library and Task Management only when the person may open them', async () => {
    const empty = roleProfile({ jobroleTasks: [] })
    const granted = await mount(readiness, { profileData: empty, menu: menuWith() })
    assert.match(shown(granted.k), /Tasks 0/)
    assert.match(shown(granted.k), /This role has no tasks yet\./)
    const hrefs = granted.k.all('a').map((link) => link.getAttribute('href'))
    assert.ok(hrefs.includes('/module/capability-intelligence/capability-library'), 'the Library')
    assert.ok(hrefs.includes('/module/task-management/my-tasks'), 'Task Management')
    await disposeAll()
    active?.restore()

    const denied = await mount(readiness, { profileData: empty, menu: menuWith(['competency']) })
    assert.equal(denied.k.all('a').length, 0, 'no link to a screen the person cannot open')
  })

  it('waits for the payload instead of saying the role has no tasks', async () => {
    const screen = await mount(readiness, { profileData: null })
    assert.match(shown(screen.k), /Loading the job role…/)
  })

  it('uses no paragraph of explanation on the card, no gradient, and motion that respects reduced-motion', async () => {
    const screen = await mount(readiness)
    const panel = screen.k.one('[role="tabpanel"]:not([hidden])')!
    assert.equal(panel.querySelector('[class*="gradient"]'), null)
    for (const paragraph of Array.from(panel.querySelectorAll('p'))) assert.ok(textOf(paragraph).split(' ').length <= 12, `a long line: ${textOf(paragraph)}`)
    await openFold(screen.k, 'Teaching')
    assert.match(foldNamed(screen.k, 'Teaching')!.closest('div.rounded-xl')!.innerHTML, /motion-reduce:animate-none/)
  })
})

/* ── Level of responsibility ────────────────────────────────────────────────────────────────────────────────────────────── */

describe('Job role: Level of responsibility', () => {
  const LEVELS = [1, 2, 3, 4, 5, 6, 7].map((number) => ({ number, name: ['Follow', 'Assist', 'Apply', 'Enable', 'Ensure', 'Initiate', 'Set strategy'][number - 1] }))
  const item = (id: number, level: number, title: string, details: string | null = null) => ({ id, level, level_name: LEVELS[level - 1].name, title, details, created_at: '2026-12-01 09:00:00' })

  /** A small server: the level, the responsibilities, and the routes that change them. */
  function server(start: { level?: { number: number; name: string; essence: string } | null; items?: ReturnType<typeof item>[]; canEdit?: boolean; settleLevelAs?: number } = {}) {
    const state = {
      level: start.level === undefined ? { number: 3, name: 'Apply', essence: 'Works on their own and plans their day' } : start.level,
      items: start.items ?? [item(11, 3, 'Plan lessons', 'For every class'), item(12, 4, 'Run the science club')],
      canEdit: start.canEdit ?? true,
    }
    const respond: Responder = (call) => {
      if (is(call, '/employee-record/7/responsibility')) return envelope({ level: state.level, levels: LEVELS, items: state.items, can_edit: state.canEdit, max: 20 })
      if (call.method === 'PUT' && is(call, '/employee-record/7/level')) {
        const asked = (call.body as { level: number | null }).level
        const number = start.settleLevelAs ?? asked
        state.level = number === null ? null : { number, name: LEVELS[number - 1].name, essence: `Essence of ${LEVELS[number - 1].name}` }
        return envelope({ level: state.level })
      }
      if (call.method === 'POST' && is(call, '/employee-record/7/responsibilities')) {
        const body = call.body as { level: number; title: string; details: string | null }
        state.items = [...state.items, item(20, body.level, body.title, body.details)]
        return envelope({ item: state.items.at(-1) })
      }
      if (call.method === 'PUT' && /\/employee-record\/7\/responsibilities\/\d+$/.test(call.path)) {
        const id = Number(call.path.split('/').at(-1))
        const body = call.body as { level: number; title: string; details: string | null }
        state.items = state.items.map((entry) => (entry.id === id ? item(id, body.level, body.title, body.details) : entry))
        return envelope({ item: state.items.find((entry) => entry.id === id) })
      }
      if (call.method === 'DELETE' && /\/employee-record\/7\/responsibilities\/\d+$/.test(call.path)) {
        const id = Number(call.path.split('/').at(-1))
        state.items = state.items.filter((entry) => entry.id !== id)
        return envelope(null)
      }
      return undefined
    }
    return { respond, state }
  }

  async function open(respond: Responder, over: Mount = {}) {
    const screen = await mount(respond, over)
    await openInner(screen.k, 'Level of responsibility')
    return screen
  }

  const radios = (k: Awaited<ReturnType<typeof open>>['k']) => k.all('input[type="radio"]') as HTMLInputElement[]
  const checked = (k: Awaited<ReturnType<typeof open>>['k']) => radios(k).find((radio) => radio.checked)?.value ?? ''
  const panel = (k: Awaited<ReturnType<typeof open>>['k']) => textOf(k.one('[role="tabpanel"]:not([hidden])'))

  /** Opens "Change level" and chooses one of the seven. */
  async function chooseLevel(screen: Awaited<ReturnType<typeof open>>, number: number) {
    if (radios(screen.k).length === 0) await openFold(screen.k, 'Change level')
    await screen.k.click(levelRadio(screen.k, number)!)
    await settle(screen.k, 4)
  }

  it('draws the current level as a card with its name, its number out of seven and a seven-step meter, with the other parts closed', async () => {
    const { respond } = server()
    const screen = await open(respond)
    const text = panel(screen.k)

    assert.match(text, /Level 3 of 7/)
    assert.match(text, /Apply/)
    assert.match(text, /Works on their own and plans their day/)
    assert.equal(screen.k.one('[role="img"][aria-label="Level 3 of 7"]')?.querySelectorAll('[data-filled="true"]').length, 3, 'three of the seven steps are filled')
    assert.equal(screen.k.one('[role="img"][aria-label="Level 3 of 7"]')?.querySelectorAll('[data-filled]').length, 7)
    assert.equal(screen.k.one('[class*="gradient"]'), null, 'no gradient banner')

    for (const toggle of screen.k.all('[role="tabpanel"]:not([hidden]) [aria-expanded]')) assert.equal(toggle.getAttribute('aria-expanded'), 'false', textOf(toggle))
    assert.ok(foldNamed(screen.k, 'Change level'))
    assert.ok(foldNamed(screen.k, 'Responsibilities'))
    assert.doesNotMatch(text, /Plan lessons|Run the science club|You can keep up to 20 responsibilities/, 'the responsibilities are inside their closed card')
    assert.equal(radios(screen.k).length, 0, 'the seven levels are inside their closed card')
  })

  it('shows the responsibilities when their card is opened, with their levels and the limit as one line', async () => {
    const { respond } = server()
    const screen = await open(respond)
    await openFold(screen.k, 'Responsibilities')
    const text = panel(screen.k)

    assert.match(text, /Plan lessons/)
    assert.match(text, /Level 3 · Apply/)
    assert.match(text, /For every class/)
    assert.match(text, /Run the science club/)
    assert.match(text, /You can keep up to 20 responsibilities\./)
  })

  it('starts the seven level cards from the level the server holds, and saves the NUMBER the person chose', async () => {
    const { respond, state } = server()
    const screen = await open(respond)
    await openFold(screen.k, 'Change level')

    assert.equal(radios(screen.k).length, 7)
    assert.equal(checked(screen.k), '3', 'the server’s level, not a row id')
    assert.match(panel(screen.k), /3 Apply Current/)
    assert.equal(buttonNamed(screen.k, 'Save level')?.disabled, true, 'nothing to save yet')

    await chooseLevel(screen, 5)
    assert.equal(buttonNamed(screen.k, 'Save level')?.disabled, false)
    await press(screen.k, 'Save level')

    const put = screen.calls.find((call) => call.method === 'PUT' && is(call, '/employee-record/7/level'))
    assert.deepEqual(put?.body, { level: 5 }, 'a number from 1 to 7')
    assert.equal(state.level?.number, 5)
    assert.equal(checked(screen.k), '5')
    assert.match(panel(screen.k), /Level 5 of 7/)
    assert.ok(screen.notices.includes('Level saved'))
    assert.equal(screen.reloads(), 1, 'the shell is told, so the History tab reads again')
  })

  it('follows the server when it answers with a different level than the one chosen', async () => {
    const { respond } = server({ settleLevelAs: 4 })
    const screen = await open(respond)
    await chooseLevel(screen, 6)
    await press(screen.k, 'Save level')

    assert.equal(checked(screen.k), '4', 'the cards re-sync to what the server holds')
    assert.match(panel(screen.k), /Enable/)
  })

  it('clears the level by sending null', async () => {
    const { respond } = server()
    const screen = await open(respond)
    await openFold(screen.k, 'Change level')
    await press(screen.k, 'Clear level')
    assert.equal(checked(screen.k), '')
    assert.match(panel(screen.k), /The level will be cleared\./)
    await press(screen.k, 'Save level')

    assert.deepEqual(screen.calls.find((call) => call.method === 'PUT' && is(call, '/employee-record/7/level'))?.body, { level: null })
    assert.match(panel(screen.k), /No level of responsibility is set yet\./)
    assert.ok(screen.notices.includes('Level cleared'))
  })

  it('shows the server’s refusal of a level beside the cards, in its own words', async () => {
    const { respond } = server()
    const screen = await open((call) => (call.method === 'PUT' && is(call, '/employee-record/7/level') ? { status: 0, message: 'That level of responsibility is not available on this server.', __status: 422 } : respond(call)))
    await chooseLevel(screen, 7)
    await press(screen.k, 'Save level')
    assert.match(panel(screen.k), /That level of responsibility is not available on this server\./)
    assert.equal(checked(screen.k), '7', 'the choice stays so it can be changed')
  })

  it('adds a responsibility through the small form, with the level as a number, and opens the card for it', async () => {
    const { respond } = server()
    const screen = await open(respond)
    assert.equal(foldNamed(screen.k, 'Responsibilities')?.getAttribute('aria-expanded'), 'false')
    await press(screen.k, 'Add responsibility')
    assert.equal(foldNamed(screen.k, 'Responsibilities')?.getAttribute('aria-expanded'), 'true', 'the card opens for its form')

    const form = screen.k.one('form[aria-label="Add responsibility"]')
    assert.ok(form, 'the form opens in place')
    const [level, title, details] = [form.querySelector('select')!, form.querySelector('input')!, form.querySelector('textarea')!]
    await choose(screen.k, level, '2')
    await typeInto(screen.k, title, 'Keep the laboratory safe')
    await typeInto(screen.k, details, 'Check equipment each Friday')
    await press(screen.k, 'Add')

    const post = screen.calls.find((call) => call.method === 'POST' && is(call, '/employee-record/7/responsibilities'))
    assert.deepEqual(post?.body, { level: 2, title: 'Keep the laboratory safe', details: 'Check equipment each Friday' })
    assert.match(panel(screen.k), /Keep the laboratory safe/)
    assert.equal(screen.k.one('form[aria-label="Add responsibility"]'), null, 'the form closes')
    assert.ok(screen.notices.includes('Responsibility added'))
  })

  it('asks for a title and a level before it asks the server, and shows the server’s own sentence for a field it refuses', async () => {
    const { respond } = server()
    const screen = await open((call) => (call.method === 'POST' && is(call, '/employee-record/7/responsibilities')
      ? { status: 0, message: 'The title needs at least 3 characters.', errors: { title: ['The title needs at least 3 characters.'] }, __status: 422 }
      : respond(call)))
    await press(screen.k, 'Add responsibility')
    await press(screen.k, 'Add')
    assert.equal(screen.calls.filter((call) => call.method === 'POST').length, 0, 'nothing was sent')
    assert.match(panel(screen.k), /Choose a level from 1 to 7\./)
    assert.match(panel(screen.k), /Enter what the person is responsible for\./)

    const form = screen.k.one('form[aria-label="Add responsibility"]')!
    await choose(screen.k, form.querySelector('select')!, '3')
    await typeInto(screen.k, form.querySelector('input')!, 'ab')
    await press(screen.k, 'Add')
    assert.match(panel(screen.k), /The title needs at least 3 characters\./)
  })

  it('drops a form that is hidden with its card, so "Add responsibility" is not left disabled', async () => {
    const { respond } = server()
    const screen = await open(respond)
    await press(screen.k, 'Add responsibility')
    assert.equal(buttonNamed(screen.k, 'Add responsibility')?.disabled, true)
    await screen.k.click(foldNamed(screen.k, 'Responsibilities')!)
    await settle(screen.k, 4)
    assert.equal(screen.k.one('form[aria-label="Add responsibility"]'), null)
    assert.equal(buttonNamed(screen.k, 'Add responsibility')?.disabled, false)
  })

  it('changes a responsibility in place', async () => {
    const { respond, state } = server()
    const screen = await open(respond)
    await openFold(screen.k, 'Responsibilities')
    await screen.k.click(buttonLabelled(screen.k, 'Edit Plan lessons')!)
    await settle(screen.k, 4)

    const form = screen.k.one('form[aria-label="Change responsibility"]')!
    assert.equal((form.querySelector('input') as HTMLInputElement).value, 'Plan lessons')
    await typeInto(screen.k, form.querySelector('input')!, 'Plan and review lessons')
    await press(screen.k, 'Save changes')

    const put = screen.calls.find((call) => call.method === 'PUT' && /responsibilities\/11$/.test(call.path))
    assert.deepEqual(put?.body, { level: 3, title: 'Plan and review lessons', details: 'For every class' })
    assert.equal(state.items[0].title, 'Plan and review lessons')
    assert.match(panel(screen.k), /Plan and review lessons/)
  })

  it('asks once before removing a responsibility, and removes nothing when the answer is no', async () => {
    const { respond, state } = server()
    const screen = await open(respond)
    await openFold(screen.k, 'Responsibilities')

    await screen.k.click(buttonLabelled(screen.k, 'Remove Run the science club')!)
    await settle(screen.k, 6)
    assert.ok(screen.k.one('[role="alertdialog"]'), 'a question is asked')
    await screen.k.click(screen.k.withText('Cancel', '[role="alertdialog"] button')!)
    await settle(screen.k, 6)
    assert.equal(screen.calls.filter((call) => call.method === 'DELETE').length, 0)

    await screen.k.click(buttonLabelled(screen.k, 'Remove Run the science club')!)
    await settle(screen.k, 6)
    await screen.k.click(screen.k.withText('Remove', '[role="alertdialog"] button')!)
    await settle(screen.k, 8)

    assert.equal(screen.calls.filter((call) => call.method === 'DELETE' && /responsibilities\/12$/.test(call.path)).length, 1)
    assert.equal(state.items.length, 1)
    assert.doesNotMatch(panel(screen.k), /Run the science club/)
  })

  it('says the limit as a sentence and offers no more when it is reached', async () => {
    const twenty = Array.from({ length: 20 }, (_, index) => item(100 + index, 1, `Responsibility ${index + 1}`))
    const { respond } = server({ items: twenty })
    const screen = await open(respond)
    assert.match(textOf(foldNamed(screen.k, 'Responsibilities')), /20 of 20/)
    await openFold(screen.k, 'Responsibilities')
    assert.match(panel(screen.k), /20 of 20 added\. You can keep up to 20 responsibilities\./)
    assert.equal(buttonNamed(screen.k, 'Add responsibility'), undefined)
  })

  it('draws no control for a viewer who may not edit, whichever way that is decided, and still shows the levels and the list', async () => {
    const byProp = await open(server().respond, { canEdit: false })
    assert.equal(foldNamed(byProp.k, 'Change level'), undefined)
    await openFold(byProp.k, 'All seven levels')
    assert.equal(radios(byProp.k).length, 0)
    assert.equal(byProp.k.all('ol li[aria-current="true"]').length, 1, 'the current level is marked')
    assert.match(textOf(byProp.k.one('ol li[aria-current="true"]')), /3 Apply Current/)
    assert.equal(buttonNamed(byProp.k, 'Save level'), undefined)
    assert.equal(buttonNamed(byProp.k, 'Add responsibility'), undefined)
    await openFold(byProp.k, 'Responsibilities')
    assert.equal(buttonLabelled(byProp.k, 'Edit Plan lessons'), null)
    assert.equal(buttonLabelled(byProp.k, 'Remove Plan lessons'), null)
    assert.match(panel(byProp.k), /Plan lessons/)
    await disposeAll()
    active?.restore()

    const byServer = await open(server({ canEdit: false }).respond, { canEdit: true })
    assert.equal(foldNamed(byServer.k, 'Change level'), undefined, 'the server’s own answer is respected too')
    assert.equal(buttonNamed(byServer.k, 'Add responsibility'), undefined)
    await openFold(byServer.k, 'Responsibilities')
    assert.match(panel(byServer.k), /Run the science club/)
  })

  it('says a server without the routes does not have them yet', async () => {
    const screen = await open((call) => (is(call, '/employee-record/7/responsibility') ? refused(404, 'Not Found') : undefined))
    assert.match(panel(screen.k), /This part is not available on this server yet\./)
    assert.ok(buttonNamed(screen.k, 'Try again'))
  })

  it('says one plain sentence when the person may not read it', async () => {
    const screen = await open((call) => (is(call, '/employee-record/7/responsibility') ? refused(403, 'This action is unauthorized.') : undefined))
    assert.match(panel(screen.k), /You do not have access to this person's level of responsibility\./)
    assert.doesNotMatch(panel(screen.k), /unauthorized/)
  })

  it('explains the current level from the Library on request, and leaves out what has no description', async () => {
    const { respond } = server()
    const ladder = [{
      level: '3', guiding_phrase: 'Apply in SFIA terms', essence: 'Works on their own', guidance_notes: null,
      groups: [{ name: 'Attributes', attributes: [
        { code: 'AUT', name: 'Autonomy', overall_description: 'Works under general direction', guidance_notes: null, description: null },
        { code: 'INF', name: 'Influence', overall_description: '', guidance_notes: null, description: null },
      ] }],
    }]
    const screen = await open((call) => (is(call, '/competency/library/levels-of-responsibility') ? envelope(ladder) : respond(call)))
    assert.equal(screen.to('/levels-of-responsibility').length, 0, 'nothing is read until it is asked for')

    await press(screen.k, 'What this level means')
    const text = panel(screen.k)
    assert.match(text, /Apply terms/, 'the standard’s name is taken out')
    assert.match(text, /Autonomy: Works under general direction/)
    assert.doesNotMatch(text, /Influence/)
    assert.doesNotMatch(text, /SFIA/)
    assert.equal(screen.calls.filter((call) => call.method !== 'GET').length, 0, 'the explanation writes nothing')
  })
})
