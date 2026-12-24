import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { choose, settle, textOf, typeInto } from '../fields/dom-helpers'
import { DIRECTORY_PATH, PERSON } from './employee-drawer-kit'
import { buttonLabelled, buttonNamed, menuWith, openInner, press, readinessAnswer, roleProfile, seedMenu } from './employee-job-skills-kit'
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

describe('Job role: Role and tasks', () => {
  it('shows the role and its department, the role’s own responsibilities, the groups with their tasks, and what the server said about readiness', async () => {
    const screen = await mount(readiness)
    const text = textOf(screen.k.one('[role="tabpanel"]:not([hidden])'))

    assert.match(text, /Teacher · Science/)
    assert.match(text, /Plan lessons for each class/)
    assert.match(text, /Teaching/)
    assert.match(text, /Plan a lesson/, 'the first group is open')
    assert.match(text, /Mark a test/)
    assert.match(text, /Cleared 1|1 Cleared/)
    assert.match(text, /Not cleared for 1 of 3 tasks/)
    assert.match(text, /Lesson design/, 'the competency behind a verdict is shown')
    assert.match(text, /Mandatory/, 'in sentence case')
    assert.match(text, /Level 2\.8, target 3/, 'a level between two is written with its decimal')
    assert.match(text, /40% measured/)
    assert.doesNotMatch(text, /Write a report card/, 'the second group starts closed')
    assert.equal(screen.to('/competency/task-map/readiness').length, 1)
  })

  it('lists the first five responsibilities of the role and the rest behind "Show all", with no link between them and the tasks', async () => {
    const screen = await mount(readiness)
    let text = textOf(screen.k.one('[role="tabpanel"]:not([hidden])'))
    assert.match(text, /Join staff meetings/, 'the fifth line')
    assert.doesNotMatch(text, /Supervise the science club/)
    assert.doesNotMatch(text, /Order laboratory supplies/)

    await press(screen.k, 'Show all 7')
    text = textOf(screen.k.one('[role="tabpanel"]:not([hidden])'))
    assert.match(text, /Supervise the science club/)
    assert.match(text, /Order laboratory supplies/)
    assert.ok(buttonNamed(screen.k, 'Show fewer'))
    assert.doesNotMatch(text, /^- |\* Report|1\. Keep/, 'the bullet marks are taken off')
  })

  it('opens a closed group when asked, and says how many tasks of a group the person is not cleared for', async () => {
    const screen = await mount(readiness)
    const group = screen.k.all('button[aria-expanded]').find((button) => textOf(button).startsWith('Teaching'))
    assert.ok(group)
    assert.match(textOf(group), /1 not cleared/)
    assert.equal(group.getAttribute('aria-expanded'), 'true')

    const records = screen.k.all('button[aria-expanded]').find((button) => textOf(button).startsWith('Records'))
    assert.ok(records)
    assert.equal(records.getAttribute('aria-expanded'), 'false')
    await screen.k.click(records)
    assert.match(screen.k.bodyText(), /Write a report card/)
    assert.match(screen.k.bodyText(), /Not assessed/)
  })

  it('says in one sentence that no job role is assigned, asks for nothing, and does not read readiness', async () => {
    const none = { ...PERSON, jobRole: '', jobrole_id: null }
    const screen = await mount(readiness, { employee: none, profileData: roleProfile({ data: {}, usersJobroleComponent: null, jobroleTasks: [] }) })
    assert.match(textOf(screen.k.one('[role="tabpanel"]:not([hidden])')), /No job role is assigned yet\. Choose one in Profile, Work\./)
    assert.equal(screen.to('/competency/task-map/readiness').length, 0)
  })

  it('shows tasks without verdicts, and says why, when readiness is refused', async () => {
    const screen = await mount((call) => (is(call, '/competency/task-map/readiness') ? refused(403, 'This action is unauthorized.') : undefined))
    const text = textOf(screen.k.one('[role="tabpanel"]:not([hidden])'))
    assert.match(text, /Plan a lesson/)
    assert.match(text, /You do not have access to this person's task readiness\./)
    assert.doesNotMatch(text, /unauthorized/)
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
    await typeInto(screen.k, box, 'number 13')
    const text = textOf(screen.k.one('[role="tabpanel"]:not([hidden])'))
    assert.match(text, /Task number 13/)
    assert.doesNotMatch(text, /Task number 2\b/)
    await typeInto(screen.k, box, 'nothing like it')
    assert.match(textOf(screen.k.one('[role="tabpanel"]:not([hidden])')), /No task matches that search\./)
  })

  it('says a role has no tasks and links to the Library and Task Management only when the person may open them', async () => {
    const empty = roleProfile({ jobroleTasks: [] })
    const granted = await mount(readiness, { profileData: empty, menu: menuWith() })
    assert.match(textOf(granted.k.one('[role="tabpanel"]:not([hidden])')), /This role has no tasks yet\./)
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
    assert.match(textOf(screen.k.one('[role="tabpanel"]:not([hidden])')), /Loading the job role…/)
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

  const picker = (k: Awaited<ReturnType<typeof open>>['k']) => k.one('select') as HTMLSelectElement | null
  const panel = (k: Awaited<ReturnType<typeof open>>['k']) => textOf(k.one('[role="tabpanel"]:not([hidden])'))

  it('says what it is for, shows the current level as a plain row and the responsibilities with their levels', async () => {
    const { respond } = server()
    const screen = await open(respond)
    const text = panel(screen.k)

    assert.match(text, /Where this person’s work sits on the seven-level scale\./)
    assert.match(text, /Apply/)
    assert.match(text, /Works on their own and plans their day/)
    assert.match(text, /Plan lessons/)
    assert.match(text, /Run the science club/)
    assert.match(text, /You can keep up to 20 responsibilities\./)
    assert.equal(screen.k.one('[class*="gradient"]'), null, 'no gradient banner')
  })

  it('starts the picker from the level the server holds, and saves the NUMBER the person chose', async () => {
    const { respond, state } = server()
    const screen = await open(respond)
    const select = picker(screen.k)
    assert.ok(select)
    assert.equal(select.value, '3', 'the server’s level, not a row id')
    assert.equal(buttonNamed(screen.k, 'Save level')?.disabled, true, 'nothing to save yet')

    await choose(screen.k, select, '5')
    assert.equal(buttonNamed(screen.k, 'Save level')?.disabled, false)
    await press(screen.k, 'Save level')

    const put = screen.calls.find((call) => call.method === 'PUT' && is(call, '/employee-record/7/level'))
    assert.deepEqual(put?.body, { level: 5 }, 'a number from 1 to 7')
    assert.equal(state.level?.number, 5)
    assert.equal(picker(screen.k)?.value, '5')
    assert.ok(screen.notices.includes('Level saved'))
    assert.equal(screen.reloads(), 1, 'the shell is told, so the History tab reads again')
  })

  it('follows the server when it answers with a different level than the one chosen', async () => {
    const { respond } = server({ settleLevelAs: 4 })
    const screen = await open(respond)
    await choose(screen.k, picker(screen.k)!, '6')
    await press(screen.k, 'Save level')

    assert.equal(picker(screen.k)?.value, '4', 'the picker re-syncs to what the server holds')
    assert.match(panel(screen.k), /Enable/)
  })

  it('clears the level by sending null', async () => {
    const { respond } = server()
    const screen = await open(respond)
    await choose(screen.k, picker(screen.k)!, '')
    await press(screen.k, 'Save level')

    assert.deepEqual(screen.calls.find((call) => call.method === 'PUT' && is(call, '/employee-record/7/level'))?.body, { level: null })
    assert.match(panel(screen.k), /No level of responsibility is set yet\./)
    assert.ok(screen.notices.includes('Level cleared'))
  })

  it('shows the server’s refusal of a level beside the picker, in its own words', async () => {
    const { respond } = server()
    const screen = await open((call) => (call.method === 'PUT' && is(call, '/employee-record/7/level') ? { status: 0, message: 'That level of responsibility is not available on this server.', __status: 422 } : respond(call)))
    await choose(screen.k, picker(screen.k)!, '7')
    await press(screen.k, 'Save level')
    assert.match(panel(screen.k), /That level of responsibility is not available on this server\./)
    assert.equal(picker(screen.k)?.value, '7', 'the choice stays so it can be changed')
  })

  it('adds a responsibility through the small form, with the level as a number', async () => {
    const { respond } = server()
    const screen = await open(respond)
    await press(screen.k, 'Add responsibility')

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

  it('changes a responsibility in place', async () => {
    const { respond, state } = server()
    const screen = await open(respond)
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
    assert.match(panel(screen.k), /20 of 20 added\. You can keep up to 20 responsibilities\./)
    assert.equal(buttonNamed(screen.k, 'Add responsibility'), undefined)
  })

  it('draws no control for a viewer who may not edit, whichever way that is decided, and still shows the list', async () => {
    const byProp = await open(server().respond, { canEdit: false })
    assert.equal(picker(byProp.k), null)
    assert.equal(buttonNamed(byProp.k, 'Add responsibility'), undefined)
    assert.equal(buttonLabelled(byProp.k, 'Edit Plan lessons'), null)
    assert.equal(buttonLabelled(byProp.k, 'Remove Plan lessons'), null)
    assert.match(panel(byProp.k), /Plan lessons/)
    await disposeAll()
    active?.restore()

    const byServer = await open(server({ canEdit: false }).respond, { canEdit: true })
    assert.equal(picker(byServer.k), null, 'the server’s own answer is respected too')
    assert.equal(buttonNamed(byServer.k, 'Add responsibility'), undefined)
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
