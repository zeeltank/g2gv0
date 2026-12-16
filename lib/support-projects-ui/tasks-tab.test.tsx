import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { feed, project, task, workstream } from '../gantt/fixtures'
import { detail, item } from './fixtures'
import { fakeParts } from './parts-kit'
import { helpers, ok, projectsServer, refusal, screenKit, type World } from './screen-kit'

/**
 * The Tasks tab of a Support Project: the real page and tab, the real service client and the real feed reader, over a fake server that answers the feed in the producer's shape. What each row says, how
 * "Not on the team" is flagged and fixed, how the filter lives in the address, and the empty, slow and broken states. Today in the feed is 15 Dec 2026.
 */

const PERSON = (id: string, name: string) => ({ id, name, department: 'Customer Support' })

const FEED = () => feed([
  project(21, 'G2G – HRMS and Task Management Implementation', { project_kind: 'SUPPORT' }),
  workstream(101, 'Set-up and data', { parent: 'project:21', order: 0 }),
  task(501, 'Clean the source workbook', { parent: 'workstream:101', order: 0, status: 'COMPLETED', start: '2026-12-07', due: '2026-12-11', assignee: PERSON('31', 'Amit Rao') }),
  task(502, 'Create institutes and centres', { parent: 'workstream:101', order: 1, status: 'COMPLETED', start: '2026-12-10', due: '2026-12-15', assignee: PERSON('33', 'Neha Joshi') }),
  task(503, 'Dry run of the import', { parent: 'workstream:101', order: 2, status: 'IN-PROGRESS', start: '2026-12-14', due: '2026-12-17', assignee: PERSON('31', 'Amit Rao') }),
  workstream(102, 'Configuration', { parent: 'project:21', order: 1 }),
  task(504, 'Set reporting lines', { parent: 'workstream:102', order: 0, status: 'PENDING', start: '2026-12-09', due: '2026-12-12', overdue: true, assignee: PERSON('33', 'Neha Joshi') }),
  task(505, 'Roles and permissions', { parent: 'workstream:102', order: 1, status: 'PENDING', due: '2026-12-21', assignee: PERSON('99', 'Ravi Shah') }),
  task(506, 'Agree support hours', { parent: 'workstream:102', order: 2, status: 'PENDING', assignee: null }),
])

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function openTasks(world: World = {}, kitOptions: Parameters<typeof screenKit>[0] = {}) {
  await disposeAll()
  for (const earlier of opened.splice(0)) earlier.restore()
  const screen = await screenKit({
    respond: projectsServer({ projects: [item({ id: '21' })], feeds: { '21': FEED() }, ...world }),
    pathname: '/module/crm/support/projects/21',
    search: 'tab=tasks',
    ...kitOptions,
  })
  opened.push(screen)
  const { parts, seen } = fakeParts()
  const { SupportProjectDetailView } = await import('../../components/domain/support-projects/support-project-detail-view')
  await screen.mount(screen.k.h(SupportProjectDetailView, { projectId: '21', parts }), 100)
  return { ...screen, ...helpers(screen.k), seen }
}

type Tab = Awaited<ReturnType<typeof openTasks>>

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

const feedCalls = (t: Tab) => t.to('GET', '/task-management/gantt')
/** What a screen reader reads in each cell: the text that is not hidden from it (the round initials are decoration beside the name). */
const cells = (row: Element) => Array.from(row.querySelectorAll('td')).map((td) => {
  const copy = td.cloneNode(true) as HTMLElement
  copy.querySelectorAll('[aria-hidden="true"]').forEach((node) => node.remove())
  return (copy.textContent ?? '').replace(/\s+/g, ' ').trim()
})
const body = (t: Tab) => t.k.all('table[aria-label="Tasks"] tbody tr')

describe('the table', () => {
  it('asks for this project\'s tasks only, without the tickets, milestones and dependency lines it does not draw', async () => {
    const t = await openTasks()
    assert.equal(feedCalls(t).length, 1)
    assert.equal(feedCalls(t)[0].query.get('project_id'), '21')
    assert.equal(feedCalls(t)[0].query.get('include'), 'none')
  })

  it('shows the tasks by workstream, each group with its done count, and each task with its state, owner and due date', async () => {
    const t = await openTasks()
    assert.deepEqual(t.k.all('thead th').map((th) => th.textContent), ['Task', 'Status', 'Assignee', 'Due'])
    const rows = body(t).map(cells)
    assert.deepEqual(rows[0], ['Set-up and data 2 of 3'])
    assert.deepEqual(rows[1], ['Clean the source workbook', 'Done', 'Amit Rao', '11 Dec 2026'])
    assert.deepEqual(rows[2], ['Create institutes and centres', 'Done', 'Neha Joshi', '15 Dec 2026'])
    assert.deepEqual(rows[3], ['Dry run of the import', 'In progress', 'Amit Rao', '17 Dec 2026'])
    assert.deepEqual(rows[4], ['Configuration 0 of 3'])
    assert.equal(rows.length, 1 + 3 + 1 + 3)
  })

  it('says a late task is late, with how many days, in the red the product reserves for late, with an icon as well', async () => {
    const t = await openTasks()
    const late = body(t).find((row) => cells(row)[0].startsWith('Set reporting lines'))!
    assert.equal(cells(late)[1], 'Late 3d')
    const status = late.querySelectorAll('td')[1]
    assert.ok(status.querySelector('svg'), 'the icon')
    assert.match(Array.from(status.querySelectorAll('span')).reverse().find((span) => span.textContent === 'Late 3d')!.className, /destructive/, 'the word itself is in the red')
    const done = body(t).find((row) => cells(row)[0].startsWith('Clean the source'))!
    assert.ok(!/destructive/.test(done.querySelectorAll('td')[1].innerHTML), 'red is for late and nothing else')
  })

  it('says a task with no date has none yet, and a task with nobody says nobody', async () => {
    const t = await openTasks()
    const row = body(t).find((r) => cells(r)[0].startsWith('Agree support hours'))!
    assert.equal(cells(row)[2], 'No one yet')
    assert.equal(cells(row)[3], 'No date yet')
  })

  it('opens the product\'s task panel for the task that is chosen, from the task\'s own name, and marks that name so focus can return to it', async () => {
    const t = await openTasks()
    const open = t.button('Dry run of the import')!
    assert.equal(open.getAttribute('data-task-open'), '503')
    await t.press(open, 20)
    assert.equal(t.k.one('[data-task-drawer]')!.getAttribute('data-task-drawer'), '503')
  })

  it('says how many tasks there are, how many are done and how many are late, beneath the table', async () => {
    const t = await openTasks()
    says(t.text(), '6 tasks · 2 done · 1 late')
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const t = await openTasks()
    assert.deepEqual(await axeViolations(t.k.w.document.body), [])
  })
})

describe('the filter lives in the address', () => {
  it('draws All, Late, Not done and Done with their counts, and says which is on with a tick as well as a border', async () => {
    const t = await openTasks()
    const chips = t.k.all('[role="group"][aria-label="Show tasks"] button')
    assert.deepEqual(chips.map((c) => c.getAttribute('aria-label')), ['All 6', 'Late 1', 'Not done 4', 'Done 2'], 'each chip is named with its count after a space, so a screen reader does not say "All6"')
    assert.deepEqual(chips.map((c) => c.getAttribute('aria-pressed')), ['true', 'false', 'false', 'false'])
    assert.ok(chips[0].querySelector('svg'), 'a tick on the chip that is on')
    assert.ok(!chips[1].querySelector('svg'))
  })

  it('shows only the late work when Late is pressed, and writes it into the address; pressing All clears it', async () => {
    const t = await openTasks()
    await t.press(t.button('Late 1'), 30)
    assert.equal(t.router.lastSearch(), 'tab=tasks&show=late')
    assert.deepEqual(body(t).map((r) => cells(r)[0]), ['Configuration 0 of 3', 'Set reporting lines'])
    assert.equal(feedCalls(t).length, 1, 'the filter narrows what is already here: no new request')
    await t.press(t.button('All 6'), 30)
    assert.equal(t.router.lastSearch(), 'tab=tasks')
    assert.equal(body(t).length, 8)
  })

  it('opens already narrowed when the address says so', async () => {
    const t = await openTasks({}, { search: 'tab=tasks&show=done' })
    assert.deepEqual(body(t).map((r) => cells(r)[0]), ['Set-up and data 2 of 3', 'Clean the source workbook', 'Create institutes and centres'])
    assert.equal(t.k.all('[role="group"][aria-label="Show tasks"] button')[3].getAttribute('aria-pressed'), 'true')
  })

  it('says "Nothing is late" with a way back when the filter leaves nothing', async () => {
    const onTime = feed([project(21, 'P'), task(1, 'On time', { parent: 'project:21', status: 'PENDING', due: '2026-12-20', assignee: PERSON('31', 'Amit Rao') })])
    const t = await openTasks({ feeds: { '21': onTime } }, { search: 'tab=tasks&show=late' })
    says(t.text(), 'Nothing is late')
    says(t.text(), 'Every task is on time or finished.')
    await t.press(t.button('Show all tasks'), 30)
    assert.equal(t.router.lastSearch(), 'tab=tasks')
    assert.equal(body(t).length, 1)
  })
})

describe('"Not on the team"', () => {
  it('flags a task given to someone who is not on the team, and no one else', async () => {
    const t = await openTasks()
    const flagged = body(t).filter((r) => cells(r).some((c) => c.includes('Not on the team')))
    assert.deepEqual(flagged.map((r) => cells(r)[0]), ['Roles and permissions'])
  })

  it('names who is flagged: Neha Joshi, who is a member, is not; Ravi Shah, who is not, is', async () => {
    const t = await openTasks()
    const row = (name: string) => body(t).find((r) => cells(r)[0].startsWith(name))!
    assert.ok(!cells(row('Set reporting lines'))[2].includes('Not on the team'), 'Neha Joshi is a member of the fixture project')
    assert.ok(cells(row('Roles and permissions'))[2].includes('Not on the team'), 'Ravi Shah is not')
    assert.ok(!cells(row('Agree support hours'))[2].includes('Not on the team'), 'a task nobody has is not flagged')
  })

  it('adds the person to the team with one press, with the team as the server holds it plus that one, and says so', async () => {
    const t = await openTasks()
    await t.press(t.button('Add Ravi Shah to the team'), 80)
    const put = t.to('PUT', '/task-management/projects/21/members')
    assert.equal(put.length, 1)
    assert.deepEqual(put[0].body!.member_ids, ['28', '31', '33', '99'], 'the three members of the fixture project, and Ravi')
    says(t.k.one('[role="status"]')!.textContent, 'Ravi Shah is on the team now.')
    assert.equal(t.to('GET', '/support-projects/21').length, 2, 'the project is read again, so the team is up to date')
  })

  it('says why in the server\'s words when the team could not be changed, and keeps the flag', async () => {
    const t = await openTasks({ answers: { 'PUT /task-management/projects/21/members': () => refusal(403, 'You cannot manage this team.') } })
    await t.press(t.button('Add Ravi Shah to the team'), 80)
    says(t.alertText(), 'You cannot manage this team.')
    assert.ok(t.button('Add Ravi Shah to the team'), 'still there to press again')
  })

  it('shows the flag but not the button to a person who does not run the project, and not on an archived project', async () => {
    const notMine = await openTasks({ projects: [item({ id: '21', can: { edit: false } })] })
    assert.ok(body(notMine).some((r) => cells(r)[2]?.includes('Not on the team')))
    assert.equal(notMine.button('Add Ravi Shah to the team'), null)
    const archived = await openTasks({ projects: [item({ id: '21', archived_at: '2026-12-01 10:00:00' })] })
    assert.ok(body(archived).some((r) => cells(r)[2]?.includes('Not on the team')))
    assert.equal(archived.button('Add Ravi Shah to the team'), null)
  })

  it('counts the manager and the sponsor as the team', async () => {
    const t = await openTasks({ details: { '21': detail({ id: '21', members: [], manager: { id: '99', name: 'Ravi Shah' } }) } })
    const row = body(t).find((r) => cells(r)[0].startsWith('Roles and permissions'))!
    assert.ok(!cells(row)[2].includes('Not on the team'))
  })
})

describe('empty, slow and broken', () => {
  it('teaches the first step when the project has no task, with the button that does it, which opens the task form for this project', async () => {
    const t = await openTasks({ feeds: { '21': feed([project(21, 'P')]) } })
    says(t.text(), 'No tasks yet')
    says(t.text(), 'Add the first task, give it to someone on the team and set its dates.')
    const buttons = t.buttons('Add a task')
    assert.equal(buttons.length, 2, 'the one in the tab\'s header and the one in the empty state')
    await t.press(buttons[1], 20)
    assert.equal(t.k.one('[data-task-creator]')!.getAttribute('data-task-creator'), '21')
  })

  it('shows a skeleton of the table while the tasks are on their way', async () => {
    let release: () => void = () => undefined
    const t = await openTasks({ answers: { 'GET /task-management/gantt': () => new Promise((resolve) => { release = () => resolve(ok(FEED())) }) } })
    says(t.k.all('[role="status"]').map((s) => s.textContent).join(' '), 'Loading the tasks')
    assert.ok(t.k.all('.animate-pulse').length >= 3)
    await t.k.act(async () => { release() })
    await t.k.tick(60)
    assert.equal(t.k.all('.animate-pulse').length, 0)
    assert.equal(body(t).length, 8)
  })

  it('says what went wrong, in the server\'s words, with Retry that asks again', async () => {
    let calls = 0
    const t = await openTasks({ answers: { 'GET /task-management/gantt': () => { calls += 1; return calls === 1 ? refusal(500, 'The tasks are being rebuilt. Try again in a minute.') : ok(FEED()) } } })
    says(t.alertText(), 'The tasks are being rebuilt. Try again in a minute.')
    await t.press(t.button('Retry'), 80)
    assert.equal(body(t).length, 8)
  })

  it('says to check the connection when the server cannot be reached', async () => {
    const t = await openTasks({ answers: { 'GET /task-management/gantt': () => { throw new TypeError('Failed to fetch') } } })
    says(t.text(), 'We could not reach the server. Check your connection, then try again.')
  })

  it('says it was not a feed when the answer is not one, instead of drawing nothing', async () => {
    const t = await openTasks({ answers: { 'GET /task-management/gantt': () => ok({ nothing: 'here' }) } })
    absent(t.k.one('table[aria-label="Tasks"]'), 'no table')
    assert.ok(t.alertText() !== '', 'an alert, with Retry')
    assert.ok(t.button('Retry'))
  })

  it('reads the tasks again when something on the page changed them (a task saved in the panel)', async () => {
    const t = await openTasks()
    await t.press(t.button('Dry run of the import'), 20)
    await t.press(t.button('Save a change to the task'), 80)
    assert.equal(feedCalls(t).length, 2)
  })
})
