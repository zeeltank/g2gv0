import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { detail, item } from './fixtures'
import { fakeParts, type Recorded } from './parts-kit'
import { ALL_RIGHTS, helpers, LOOK_ONLY, ok, projectsServer, refusal, screenKit, type World } from './screen-kit'

/**
 * A Support Project's page: the header a first-time reader can answer the owner's questions from, the three tabs, the timeline's host, the task panel and the task form, and what the page says
 * when it is loading, missing, broken, archived or not yours. The product's own pieces (the Gantt, the task panel, the two forms) are stand-ins that record what they were given; everything else
 * is real: the page, the scaffolds, the service client and the sidebar hook.
 */

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function openProject(world: World = {}, kitOptions: Parameters<typeof screenKit>[0] = {}, id = '21') {
  // One page on the document at a time: a test that opens a second page (another person, another project) replaces the first.
  await disposeAll()
  for (const earlier of opened.splice(0)) earlier.restore()
  const screen = await screenKit({ respond: projectsServer({ projects: [item({ id: '21' })], ...world }), pathname: `/module/crm/support/projects/${id}`, ...kitOptions })
  opened.push(screen)
  const { parts, seen } = fakeParts()
  const loaded: Array<string | null> = []
  const { SupportProjectDetailView } = await import('../../components/domain/support-projects/support-project-detail-view')
  await screen.mount(screen.k.h(SupportProjectDetailView, { projectId: id, parts, onLoaded: (name: string | null) => { loaded.push(name) } }), 80)
  return { ...screen, ...helpers(screen.k), seen, loaded }
}

type Page = Awaited<ReturnType<typeof openProject>>

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

const detailReads = (p: Page) => p.to('GET', '/support-projects/21')
const lastGantt = (seen: Recorded) => seen.gantt[seen.gantt.length - 1]

describe('the header answers the owner\'s questions without a paragraph', () => {
  it('shows the name and status, which organisation it is for, which main project it belongs to, who runs it, the department and the dates', async () => {
    const p = await openProject()
    assert.equal(p.k.one('h1')!.textContent, 'G2G – HRMS and Task Management Implementation')
    says(p.k.one('h1')!.parentElement!.textContent, 'In progress')

    const org = p.k.all('a').find((a) => a.textContent === 'Organisation A')!
    assert.equal(org.getAttribute('href'), '/module/crm/support/organizations/14', 'the organisation, a link')
    const main = p.k.all('a').find((a) => a.textContent === 'G2G')!
    assert.equal(main.getAttribute('href'), '/module/task-management/projects-and-workstreams?project=7', 'the main project, a link')
    assert.ok(main.parentElement!.textContent!.startsWith('Main project'), 'with the words that say what it is')
    says(p.text(), 'Priya Shah')
    says(p.text(), 'Customer Support')
    says(p.text(), '1 Dec 2026 to 31 Mar 2027')
    assert.deepEqual(p.loaded, [null, 'G2G – HRMS and Task Management Implementation'], 'the breadcrumb is told there is no name while it loads, and then the name')
  })

  it('says each part of the header to a screen reader too: the organisation, the manager and the department are named, not just shown', async () => {
    const p = await openProject()
    const sub = p.k.one('h1')!.closest('header')!.querySelector('p')!
    for (const word of ['Organisation: ', 'Manager: ', 'Department: ']) assert.ok(sub.textContent!.includes(word), word)
  })

  it('says "2 of 11 tasks done, 1 late, 2 tickets open" in one line, with the late part marked by an icon and its colour as well as its word', async () => {
    const p = await openProject()
    const line = p.k.all('p').find((el) => el.textContent!.includes('tasks done'))!
    assert.equal(line.textContent!.replace(/\s+/g, ' ').trim(), '2 of 11 tasks done1 late2 tickets open')
    const spans = Array.from(line.querySelectorAll(':scope > span')).map((s) => s.textContent!.trim())
    assert.deepEqual(spans, ['2 of 11 tasks done', '1 late', '2 tickets open'])
    const late = line.querySelectorAll(':scope > span')[1]
    assert.ok(late.querySelector('svg'), 'an alert icon')
    assert.match(late.className, /destructive/)
    const track = line.querySelector('span[aria-hidden="true"] > span') as HTMLElement
    assert.equal(track.style.width, '18%')
  })

  it('says one ticket in the singular, none in words, and leaves "late" out when nothing is late', async () => {
    const one = await openProject({ projects: [item({ id: '21', counts: { tasks: 11, overdue: 0, tickets_open: 1 } })] })
    const line = one.k.all('p').find((el) => el.textContent!.includes('tasks done'))!
    assert.ok(!/late/.test(line.textContent!), 'nothing is late, so it is not mentioned')
    says(line.textContent, '1 ticket open')
    assert.ok(!/1 tickets/.test(line.textContent!))
    const none = await openProject({ projects: [item({ id: '21', counts: { tasks: 11, overdue: 0, tickets_open: 0 } })] })
    says(none.k.all('p').find((el) => el.textContent!.includes('tasks done'))!.textContent, 'No open tickets')
  })

  it('says "No tasks yet" and draws no empty track for a project with nothing in it', async () => {
    const p = await openProject({ projects: [item({ id: '21', progress: { percent: 0, done: 0, total: 0 }, counts: { tasks: 0, overdue: 0, tickets_open: 0 } })] })
    const line = p.k.all('p').find((el) => el.textContent!.includes('No tasks yet'))!
    assert.ok(line)
    assert.equal(line.querySelectorAll('span[aria-hidden="true"]').length, 0)
  })

  it('says it plainly when there is no main project, no manager, no organisation or no dates', async () => {
    const p = await openProject({ projects: [item({ id: '21', parent: null, parent_project_id: null, manager: null, customer: null, departments: [], start: null, due: null, start_date: null, due_date: null })] })
    for (const sentence of ['No main project', 'No manager', 'No organisation', 'No dates yet']) says(p.text(), sentence)
    assert.ok(!/null|undefined|NaN/.test(p.text()))
  })

  it('never shows a raw id, a technical word or a snake_case name', async () => {
    const p = await openProject()
    const text = p.text()
    for (const banned of ['null', 'undefined', 'NaN', 'uuid', 'endpoint', 'payload', 'JSON', 'slug', 'enum', 'N/A', 'project_kind', 'crm_']) assert.ok(!new RegExp(`\\b${banned}`, 'i').test(text), banned)
    assert.ok(!/\b[a-z]+_[a-z]+\b/.test(text))
    assert.ok(!/#\d+/.test(text))
  })

  it('goes back to the list with the back button, named for a screen reader', async () => {
    const p = await openProject()
    await p.press(p.button('Back to Support Projects'), 20)
    assert.equal(p.router.written[p.router.written.length - 1], '/module/crm/support/projects')
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const p = await openProject()
    assert.deepEqual(await axeViolations(p.k.w.document.body), [])
  })
})

describe('the three tabs', () => {
  it('are Timeline, Tasks and Tickets, with the task count and the open-ticket count, the first one open', async () => {
    const p = await openProject()
    const tabs = p.k.all('[role="tab"]')
    assert.deepEqual(tabs.map((t) => t.getAttribute('aria-label') ?? t.textContent), ['Timeline', 'Tasks 11', 'Tickets 2'])
    assert.deepEqual(tabs.map((t) => t.getAttribute('aria-selected')), ['true', 'false', 'false'])
    assert.equal(p.k.one('[role="tablist"]')!.getAttribute('aria-label'), 'Support Project sections')
    assert.ok(p.k.one('[data-gantt]'), 'the timeline is what opens')
  })

  it('opens the tab the address names, and writes the open tab into the address when another is chosen (the first tab leaves it out)', async () => {
    const p = await openProject({ feeds: { '*': { meta: { today: '2026-12-15', week_start: 1, weekend_days: [6, 7], task_links_enabled: true }, rows: [] } } }, { search: 'tab=tasks' })
    assert.equal(p.k.all('[role="tab"]')[1].getAttribute('aria-selected'), 'true')
    assert.ok(!p.k.one('[data-gantt]'), 'only the open tab is built')
    await p.press(p.k.all('[role="tab"]')[2], 40)
    assert.equal(p.router.lastSearch(), 'tab=tickets')
    await p.press(p.k.all('[role="tab"]')[0], 40)
    assert.equal(p.router.lastSearch(), '', 'the timeline is the default and is left out')
  })

  it('moves between tabs with the arrow keys, Home and End', async () => {
    const p = await openProject()
    await p.k.press('ArrowRight', p.k.all('[role="tab"]')[0])
    await p.k.tick(30)
    assert.equal(p.router.lastSearch(), 'tab=tasks')
    await p.k.press('End', p.k.all('[role="tab"]')[1])
    await p.k.tick(30)
    assert.equal(p.router.lastSearch(), 'tab=tickets')
  })
})

describe('the timeline tab hosts the shared Gantt', () => {
  it('asks it to draw this project, in the week view, with no filters', async () => {
    const p = await openProject()
    const props = lastGantt(p.seen)
    assert.deepEqual(props.params, { projectId: '21' })
    assert.equal(props.scale, 'week')
    assert.deepEqual(props.filters, { assigneeIds: [], statuses: [], departmentId: null })
    assert.equal(props.readOnlyReason, undefined)
    assert.equal(typeof props.onScaleChange, 'function')
  })

  it('keeps the scale and the filters in the address, so a link opens the same view, and writes a change back into it without losing the tab', async () => {
    const p = await openProject({}, { search: 'scale=month&people=31,33&status=pending,in-progress&department=7' })
    const props = lastGantt(p.seen)
    assert.equal(props.scale, 'month')
    assert.deepEqual(props.filters, { assigneeIds: ['31', '33'], statuses: ['PENDING', 'IN-PROGRESS'], departmentId: '7' })
    assert.equal(p.k.one('[data-gantt]')!.getAttribute('data-scale'), 'month')

    await p.k.act(async () => { lastGantt(p.seen).onScaleChange('day') })
    await p.k.tick(30)
    assert.equal(p.router.lastSearch(), 'scale=day&people=31%2C33&status=pending%2Cin-progress&department=7')

    await p.k.act(async () => { lastGantt(p.seen).onFiltersChange({ assigneeIds: [], statuses: ['COMPLETED'], departmentId: null }) })
    await p.k.tick(30)
    assert.equal(p.router.lastSearch(), 'scale=day&status=completed')
    assert.equal(lastGantt(p.seen).scale, 'day')
    assert.deepEqual(lastGantt(p.seen).filters, { assigneeIds: [], statuses: ['COMPLETED'], departmentId: null })

    await p.k.act(async () => { lastGantt(p.seen).onScaleChange('week'); })
    await p.k.tick(30)
    assert.equal(p.router.lastSearch(), 'status=completed', 'the default scale is left out')
  })

  it('gives the Gantt one params object for as long as the project is the same, so it does not ask the server again on every render', async () => {
    const p = await openProject()
    await p.k.act(async () => { lastGantt(p.seen).onScaleChange('day') })
    await p.k.tick(30)
    const objects = new Set(p.seen.gantt.map((g) => g.params))
    assert.equal(objects.size, 1)
    assert.equal(p.seen.ganttMounts, 1, 'one mount: a change of scale is not a new Gantt')
  })

  it('puts "Link ticket" and the task button at the right end of its toolbar', async () => {
    const p = await openProject()
    const bar = p.k.one('[data-gantt-toolbar]')!
    assert.deepEqual(p.controls(bar).map((c) => p.nameOf(c)), ['Link ticket', 'Add a task'])
    assert.match(p.button('Add a task', bar)!.textContent!, /Task/, 'the name contains the word on the button')
  })

  it('opens the task form with this project already chosen, says so when the task is saved, and asks the Gantt and the header again', async () => {
    const p = await openProject()
    assert.equal(p.seen.ganttMounts, 1)
    assert.equal(detailReads(p).length, 1)
    await p.press(p.button('Add a task', p.k.one('[data-gantt-toolbar]')!), 20)
    assert.equal(p.k.one('[data-task-creator]')!.getAttribute('data-task-creator'), '21')
    await p.press(p.button('Save the task'), 80)
    assert.ok(!p.k.one('[data-task-creator]'), 'the form closes')
    const status = p.k.one('[role="status"]')!
    says(status.textContent, 'Task created successfully.')
    assert.equal(p.seen.ganttMounts, 2, 'the Gantt is built again, so it asks the server')
    assert.equal(detailReads(p).length, 2, 'and the counts in the header are read again')
  })

  it('says it as a problem, not as good news, when the task was saved but could not be put into the project', async () => {
    const p = await openProject()
    await p.press(p.button('Add a task', p.k.one('[data-gantt-toolbar]')!), 20)
    await p.press(p.button('Save the task, link refused'), 60)
    const alert = p.k.one('[role="alert"]')!
    says(alert.textContent, 'It could not be put into this project.')
    assert.equal(p.k.one('[role="status"]')!.textContent, '', 'not announced as a success')
  })

  it('opens the product\'s task panel for the task the Gantt reports, and refreshes everything when the panel saves a change', async () => {
    const p = await openProject()
    absent(p.k.one('[data-task-drawer]'), 'closed until a task is chosen')
    await p.press(p.k.one('[data-gantt-open]'), 20)
    assert.equal(p.k.one('[data-task-drawer]')!.getAttribute('data-task-drawer'), '501')
    await p.press(p.button('Save a change to the task'), 80)
    assert.equal(p.seen.ganttMounts, 2)
    assert.equal(detailReads(p).length, 2)
    await p.press(p.button('Close the task'), 20)
    absent(p.k.one('[data-task-drawer]'), 'closed again')
  })

  it('has an empty state that says what to do first, with the button that does it', async () => {
    const p = await openProject()
    const empty = p.k.one('[data-gantt-empty]')!
    says(empty.textContent, 'No tasks on the timeline yet')
    says(empty.textContent, 'Add the first task, then drag its bar to plan it.')
    says(empty.textContent, 'Unscheduled tray')
    assert.ok(p.button('Add a task', empty))
    assert.ok(p.button('Link ticket', empty))
  })

  it('refuses every move, with the reason, when the project is archived', async () => {
    const p = await openProject({ projects: [item({ id: '21', archived_at: '2026-12-01 10:00:00' })] })
    assert.equal(lastGantt(p.seen).readOnlyReason, 'This project is archived, so its dates cannot be changed.')
    says(p.text(), 'This project is archived. Its dates, team and tickets cannot be changed.')
  })

  it('draws "Link ticket" disabled, with the reason, for a person who may not edit Support Projects or read Tickets', async () => {
    const noTickets = await openProject({}, { tickets: null })
    const link = noTickets.button('Link ticket', noTickets.k.one('[data-gantt-toolbar]')!)!
    assert.ok(link.hasAttribute('disabled'))
    assert.match(link.getAttribute('title')!, /needs the right to edit Support Projects and to read Tickets/)
    const lookOnly = await openProject({}, { projects: LOOK_ONLY })
    assert.ok(lookOnly.button('Link ticket', lookOnly.k.one('[data-gantt-toolbar]')!)!.hasAttribute('disabled'))
    const allowed = await openProject({}, { projects: ALL_RIGHTS, tickets: LOOK_ONLY })
    assert.ok(!allowed.button('Link ticket', allowed.k.one('[data-gantt-toolbar]')!)!.hasAttribute('disabled'), 'edit on projects and view on tickets is enough')
  })
})

describe('when it is not yours, loading, missing or broken', () => {
  it('says plainly that the person does not run the project, when they do not', async () => {
    const p = await openProject({ projects: [item({ id: '21', can: { edit: false } })] })
    says(p.text(), 'You do not run this project, so you cannot change its team.')
    const mine = await openProject()
    assert.ok(!/You do not run this project/.test(mine.text()))
  })

  it('says "Opening…" while it loads, and does not draw the header or the tabs yet', async () => {
    let release: () => void = () => undefined
    const p = await openProject({ answers: { 'GET /support-projects/21': () => new Promise((resolve) => { release = () => resolve(ok(detail({ id: '21' }))) }) } })
    says(p.k.one('[role="status"]')!.textContent, 'Opening')
    assert.equal(p.k.all('[role="tab"]').length, 0)
    absent(p.k.one('h1'), 'no title yet')
    await p.k.act(async () => { release() })
    await p.k.tick(60)
    assert.equal(p.k.all('[role="tab"]').length, 3)
  })

  it('says a project that is not there, or not the viewer\'s, is not found, with a way back, and never says it exists', async () => {
    const p = await openProject({ projects: [] }, {}, '77')
    says(p.text(), 'Not found')
    says(p.text(), 'This Support Project could not be found, or you do not have access to it.')
    assert.equal(p.k.all('[role="tab"]').length, 0)
    await p.press(p.button('Back to Support Projects'), 20)
    assert.equal(p.router.written[p.router.written.length - 1], '/module/crm/support/projects')
  })

  it('says what went wrong in the server\'s words, with Retry, and Retry opens the project', async () => {
    let calls = 0
    const p = await openProject({ answers: { 'GET /support-projects/21': () => { calls += 1; return calls === 1 ? refusal(500, 'The database is busy. Try again in a minute.') : ok(detail({ id: '21' })) } } })
    says(p.text(), 'This could not be opened')
    says(p.text(), 'The database is busy. Try again in a minute.')
    await p.press(p.button('Retry'), 80)
    assert.equal(p.k.one('h1')!.textContent, 'G2G – HRMS and Task Management Implementation')
  })

  it('says to check the connection when the server cannot be reached', async () => {
    const p = await openProject({ answers: { 'GET /support-projects/21': () => { throw new TypeError('Failed to fetch') } } })
    says(p.text(), 'We could not reach the server. Check your connection, then try again.')
    assert.ok(!/Failed to fetch/.test(p.text()))
  })

  it('keeps the page on screen when only the re-read after a change fails', async () => {
    let calls = 0
    const p = await openProject({ answers: { 'GET /support-projects/21': () => { calls += 1; return calls === 1 ? ok(detail({ id: '21' })) : refusal(500, 'The database is busy.') } } })
    await p.press(p.button('Add a task', p.k.one('[data-gantt-toolbar]')!), 20)
    await p.press(p.button('Save the task'), 80)
    assert.equal(p.k.one('h1')!.textContent, 'G2G – HRMS and Task Management Implementation', 'the project is still there')
    assert.ok(!/This could not be opened/.test(p.text()))
  })
})

describe('what the page says about what it just did', () => {
  it('has both live regions on the page before anything happens, so a change is announced', async () => {
    const p = await openProject()
    assert.ok(p.k.one('[role="status"][aria-live="polite"]'))
    assert.ok(p.k.one('[role="alert"]'))
  })

  it('can be dismissed with a named button', async () => {
    const p = await openProject()
    await p.press(p.button('Add a task', p.k.one('[data-gantt-toolbar]')!), 20)
    await p.press(p.button('Save the task'), 80)
    await p.press(p.button('Dismiss this message'), 20)
    assert.equal(p.k.one('[role="status"]')!.textContent, '')
  })
})
