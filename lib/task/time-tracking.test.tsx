import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import { clockText, elapsedSeconds, formatMinutes, startHint, type TimeEntriesData } from './time-tracking'

/**
 * The time tracking button of a task (Chain C2 / W8, 25 Dec 2026): the Time tab of the task panel.
 *
 * The real tab, the real panel and the real task service client in a fake browser; only the network is replaced. What is checked is who is offered Start and Stop (the server's
 * `can.update_status` for Start, a timer of one's own for Stop), that a refused press says why, that the tab reads its entries only when it is opened, and that the clock and the
 * minutes are said in whole words. The minutes themselves are the server's: nothing here adds them up.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const SESSION = { token: 'test-token', sub_institute_id: 1, user_id: 2, user_profile_id: 16, syear: '2026' }

type Responder = (call: Call) => unknown

const entry = (over: Partial<TimeEntriesData['entries'][number]> = {}): TimeEntriesData['entries'][number] => ({
  id: '1', user_id: '2', user: 'Ann Assignee', started_at: '2026-12-24T09:00:00+00:00', ended_at: '2026-12-24T10:00:00+00:00', minutes: 60, running: false, ...over,
})

/** A server for one task's timers: it answers the list, and Start and Stop change what the list says next. */
function timerServer(initial: Partial<TimeEntriesData> = {}, refusal?: { path: string; status: number; message: string }) {
  const data: TimeEntriesData = { entries: [], total_minutes: 0, running: null, ...initial }
  const respond: Responder = (call) => {
    if (refusal && call.method === 'POST' && call.path.endsWith(refusal.path)) return { __status: refusal.status, status: 0, message: refusal.message }
    if (call.method === 'GET' && call.path.endsWith('/time-entries')) return { status: 1, message: 'ok', data }
    if (call.method === 'POST' && call.path.endsWith('/time-entries/start')) {
      const started = new Date(Date.now() - 125_000).toISOString()
      data.running = { id: '7', started_at: started }
      data.entries = [entry({ id: '7', started_at: started, ended_at: null, minutes: null, running: true }), ...data.entries]
      return { status: 1, message: 'Timer started.', data: { id: '7', started_at: started } }
    }
    if (call.method === 'POST' && call.path.endsWith('/time-entries/stop')) {
      data.running = null
      data.entries = data.entries.map((row) => (row.running ? { ...row, running: false, ended_at: new Date().toISOString(), minutes: 3 } : row))
      data.total_minutes += 3
      return { status: 1, message: 'Timer stopped.', data: { id: '7', minutes: 3 } }
    }
    return undefined
  }
  return { data, respond }
}

async function mountTab(props: { canTrack: boolean; completed?: boolean; onChanged?: () => void }, respond: Responder) {
  const screen = await screenKit({ pathname: '/module/task-management', respond })
  active = screen
  screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
  const { TimeTab } = await import('../../components/domain/task/task-detail/time-tab')
  await screen.mount(screen.k.h(TimeTab as never, { taskId: '41', completed: false, onChanged: () => {}, ...props } as never), 80)

  return screen
}

type Screen = Awaited<ReturnType<typeof mountTab>>

const button = (screen: Screen, label: string) => screen.k.withText(label)
const text = (screen: Screen) => textOf(screen.k.w.document.body)

describe('how a time is said', () => {
  it('says minutes in whole words', () => {
    assert.equal(formatMinutes(0), '0 min')
    assert.equal(formatMinutes(25), '25 min')
    assert.equal(formatMinutes(60), '1 h')
    assert.equal(formatMinutes(65), '1 h 05 min')
    assert.equal(formatMinutes(125), '2 h 05 min')
    assert.equal(formatMinutes(null), '0 min')
    assert.equal(formatMinutes(-4), '0 min')
  })

  it('says a running clock as hours, minutes and seconds', () => {
    assert.equal(clockText(0), '00:00:00')
    assert.equal(clockText(1540), '00:25:40')
    assert.equal(clockText(3661), '01:01:01')
    assert.equal(clockText(-5), '00:00:00')
  })

  it('counts from the moment the server named, in whatever zone the browser is in', () => {
    const now = new Date('2026-12-25T04:31:00Z')
    assert.equal(elapsedSeconds('2026-12-25T10:00:00+05:30', now), 60, 'an offset is read as written')
    assert.equal(elapsedSeconds('2026-12-25T04:30:00+00:00', now), 60)
    assert.equal(elapsedSeconds('2026-12-25 04:30:00', now), 60, 'a time with no zone is UTC, as every task time is')
    assert.equal(elapsedSeconds('2026-12-25T04:40:00+00:00', now), 0, 'a clock a little behind the server never reads negative')
    assert.equal(elapsedSeconds(null, now), 0)
    assert.equal(elapsedSeconds('not a time', now), 0)
  })

  it('says why Start is not offered', () => {
    assert.equal(startHint({ canTrack: false, completed: false, running: false }), 'Only the person this task is assigned to can track time on it.')
    assert.equal(startHint({ canTrack: true, completed: true, running: false }), 'This task is completed. Reopen it to track more time.')
    assert.equal(startHint({ canTrack: true, completed: false, running: false }), '')
    assert.equal(startHint({ canTrack: false, completed: true, running: true }), '', 'a running timer needs no excuse')
  })
})

describe('the Time tab', () => {
  it('shows the total and who worked when, and no button to a person who cannot track', async () => {
    const server = timerServer({
      total_minutes: 85,
      entries: [entry({ id: '2', user: 'Bob Colleague', minutes: 25 }), entry({ id: '1', user: 'Ann Assignee', minutes: 60 })],
    })
    const screen = await mountTab({ canTrack: false }, server.respond)

    assert.equal(textOf(screen.k.one('[data-testid="time-total"]')), '1 h 25 min')
    const rows = screen.k.all('ul[aria-label="Time entries"] li').map(textOf)
    assert.equal(rows.length, 2)
    assert.match(rows[0], /Bob Colleague/)
    assert.match(rows[0], /25 min/)
    assert.match(rows[1], /Ann Assignee/)
    assert.match(rows[1], /1 h$/)
    assert.ok(button(screen, 'Start timer') === null, 'Start is the assignee\'s')
    assert.ok(button(screen, 'Stop timer') === null, 'nothing is shown')
    assert.match(text(screen), /Only the person this task is assigned to can track time on it\./)
    assert.equal(screen.to('/time-entries/start').length, 0)
  })

  it('says so when nothing has been tracked yet', async () => {
    const screen = await mountTab({ canTrack: true }, timerServer().respond)

    assert.match(text(screen), /No time has been tracked on this task yet\./)
    assert.ok(button(screen, 'Start timer'))
  })

  it('starts a timer and then stops it, reading the list again after each press', async () => {
    const changes: number[] = []
    const server = timerServer({ total_minutes: 60, entries: [entry()] })
    const screen = await mountTab({ canTrack: true, onChanged: () => { changes.push(changes.length) } }, server.respond)

    const start = button(screen, 'Start timer')
    assert.ok(start, 'the assignee is offered Start')
    await screen.k.click(start)
    await screen.k.tick(80)

    assert.equal(screen.to('/time-entries/start').length, 1)
    assert.equal(screen.to('/time-entries').filter((call) => call.method === 'GET').length, 2, 'the list was read when the tab opened and again after the press')
    assert.ok(button(screen, 'Start timer') === null, 'one timer at a time')
    const clock = screen.k.one('[role="timer"]')
    assert.ok(clock, 'the running clock is on screen')
    assert.match(textOf(clock), /^00:02:\d\d$/, 'it shows how long the timer has run, counted from the moment the server gave')
    assert.equal(changes.length, 1, 'the panel is told, so it can re-read the task')

    const stop = button(screen, 'Stop timer')
    assert.ok(stop)
    await screen.k.click(stop)
    await screen.k.tick(80)

    assert.equal(screen.to('/time-entries/stop').length, 1)
    assert.ok(screen.k.one('[role="timer"]') === null, 'the clock goes')
    assert.equal(textOf(screen.k.one('[data-testid="time-total"]')), '1 h 03 min', 'the server\'s own total, not a sum made here')
    assert.ok(button(screen, 'Start timer'), 'Start is back')
    assert.equal(changes.length, 2)
  })

  it('does not offer Start on a completed task, and says why', async () => {
    const screen = await mountTab({ canTrack: true, completed: true }, timerServer().respond)

    assert.ok(button(screen, 'Start timer') === null, 'nothing is shown')
    assert.match(text(screen), /This task is completed\. Reopen it to track more time\./)
  })

  it('still offers Stop on a completed task when a timer was left running', async () => {
    const started = new Date(Date.now() - 600_000).toISOString()
    const screen = await mountTab({ canTrack: true, completed: true }, timerServer({ running: { id: '7', started_at: started }, entries: [entry({ id: '7', started_at: started, ended_at: null, minutes: null, running: true })] }).respond)

    assert.ok(button(screen, 'Stop timer'), 'the time already spent is not lost because the task was closed first')
    assert.ok(button(screen, 'Start timer') === null, 'nothing is shown')
  })

  it('offers Stop to a person who has a timer of their own running, even when the task is not theirs any more', async () => {
    const started = new Date(Date.now() - 60_000).toISOString()
    const screen = await mountTab({ canTrack: false }, timerServer({ running: { id: '7', started_at: started }, entries: [entry({ id: '7', started_at: started, ended_at: null, minutes: null, running: true })] }).respond)

    assert.ok(button(screen, 'Stop timer'), 'the server lets a person close their own timer, so the button is there')
    assert.ok(button(screen, 'Start timer') === null, 'nothing is shown')
    assert.doesNotMatch(text(screen), /Only the person this task is assigned to/, 'a running timer needs no excuse')
  })

  it('shows the server\'s own sentence when a press is refused, and leaves the tab as it was', async () => {
    const server = timerServer({}, { path: '/time-entries/start', status: 409, message: 'A timer is already running on this task.' })
    const screen = await mountTab({ canTrack: true }, server.respond)

    const start = button(screen, 'Start timer')
    assert.ok(start)
    await screen.k.click(start)
    await screen.k.tick(60)

    assert.equal(textOf(screen.k.one('[role="alert"]')), 'A timer is already running on this task.')
    assert.ok(button(screen, 'Start timer'), 'still offered: nothing changed')
    assert.ok(screen.k.one('[role="timer"]') === null, 'nothing is shown')
  })

  it('says it when the entries cannot be read', async () => {
    const screen = await mountTab({ canTrack: true }, (call) => (call.path.endsWith('/time-entries') ? { __status: 404, status: 0, message: 'Task not found.' } : undefined))

    assert.equal(textOf(screen.k.one('[role="alert"]')), 'Task not found.')
    assert.ok(button(screen, 'Start timer') === null, 'no buttons over a list that could not be read')
  })
})

describe('the task panel and its Time tab', () => {
  const task = (can: Record<string, boolean>, status = 'IN-PROGRESS') => ({
    id: '41', title: 'Check the stock', description: 'Count the shelves.', assignee: 'Ann Assignee', assignee_id: '2', owner: 'Dan Giver', owner_id: '5', department: 'Operations',
    status, status_label: null, priority: 'Medium', task_type: 'Medium', due_date: '2026-12-30', planned_start_date: '2026-12-25', recurrence_id: null, visibility: 'PUBLIC',
    created_at: '2026-12-20T08:00:00+00:00', updated_at: '2026-12-20T08:00:00+00:00', remarks: null, actual_hours: 0.5, can,
  })

  function panel(can: Record<string, boolean>, status = 'IN-PROGRESS') {
    const server = timerServer({ total_minutes: 30, entries: [entry({ minutes: 30 })] })
    const respond: Responder = (call) => {
      if (call.path.endsWith('/task-management/calendar/reminders/due')) return { status: 1, message: 'ok', data: { reminders: [] } }
      if (call.path.endsWith('/task-management/my-tasks/41')) return { status: 1, message: 'ok', data: task(can, status) }
      if (call.path.endsWith('/task-management/workspace/41') && call.method === 'GET') return { __status: 404, status: 0, message: 'Not found.' }
      if (call.path.endsWith('/task-management/workspace/41/subtasks')) return { status: 1, message: 'ok', data: { subtasks: [], done: 0, total: 0 } }
      if (call.path.endsWith('/task-management/workspace/41/activity')) return { status: 1, message: 'ok', data: { activity: [] } }
      if (call.path.endsWith('/task-management/workspace/41/reminder')) return { status: 1, message: 'ok', data: { reminder: null } }
      if (call.path.endsWith('/task-management/deadline-extensions')) return { status: 1, message: 'ok', data: { extensions: [] } }
      if (call.path.endsWith('/task-management/statuses')) return { status: 1, message: 'ok', data: { statuses: [], categories: [] } }
      if (call.path.endsWith('/task-management/priorities')) return { status: 1, message: 'ok', data: { priorities: [] } }
      return server.respond(call)
    }
    return { server, respond }
  }

  async function open(can: Record<string, boolean>, status = 'IN-PROGRESS') {
    const { respond } = panel(can, status)
    const screen = await screenKit({ pathname: '/module/task-management', respond })
    active = screen
    screen.k.w.localStorage.setItem('userData', JSON.stringify(SESSION))
    const { MyTaskDetailsDrawer } = await import('../../components/domain/task/my-task-details-drawer')
    await screen.mount(screen.k.h(MyTaskDetailsDrawer as never, { taskId: '41', open: true, onClose: () => {}, onUpdated: () => {} } as never), 200)

    return screen
  }

  const timeTab = (screen: Awaited<ReturnType<typeof open>>) => screen.k.all('[role="tab"]').find((tab) => textOf(tab) === 'Time')

  it('has a Time tab, and reads the entries only when it is opened', async () => {
    const screen = await open({ update_status: true, manage: true })

    const tab = timeTab(screen)
    assert.ok(tab, 'the panel has a Time tab')
    assert.equal(screen.to('/time-entries').length, 0, 'nothing is read until the tab is opened')

    await screen.k.click(tab)
    await screen.k.tick(80)

    assert.equal(screen.to('/time-entries').filter((call) => call.method === 'GET').length, 1)
    assert.equal(textOf(screen.k.one('[data-testid="time-total"]')), '30 min')
  })

  it('offers Start when the server says the viewer may update the status, and not otherwise', async () => {
    const assignee = await open({ update_status: true, manage: true })
    const tab = timeTab(assignee)
    assert.ok(tab)
    await assignee.k.click(tab)
    await assignee.k.tick(80)
    assert.ok(button(assignee, 'Start timer'), 'the assignee')
    await disposeAll()
    active?.restore()

    const colleague = await open({ update_status: false, manage: true })
    const other = timeTab(colleague)
    assert.ok(other)
    await colleague.k.click(other)
    await colleague.k.tick(80)
    assert.ok(button(colleague, 'Start timer') === null, 'somebody who only manages the task')
    assert.match(text(colleague), /Only the person this task is assigned to can track time on it\./)
  })

  it('does not offer Start on a completed task', async () => {
    const screen = await open({ update_status: true }, 'COMPLETED')
    const tab = timeTab(screen)
    assert.ok(tab)
    await screen.k.click(tab)
    await screen.k.tick(80)

    assert.ok(button(screen, 'Start timer') === null, 'nothing is shown')
    assert.match(text(screen), /This task is completed\. Reopen it to track more time\./)
  })

  it('re-reads the task after a press, so the hours the stop rolled into it show', async () => {
    const screen = await open({ update_status: true })
    const tab = timeTab(screen)
    assert.ok(tab)
    await screen.k.click(tab)
    await screen.k.tick(80)
    const before = screen.to('/task-management/my-tasks/41').filter((call) => call.method === 'GET').length

    const start = button(screen, 'Start timer')
    assert.ok(start)
    await screen.k.click(start)
    await screen.k.tick(120)

    assert.equal(screen.to('/task-management/my-tasks/41').filter((call) => call.method === 'GET').length, before + 1, 'the panel asked for the task again')
  })

  it('keeps the tab out of the properties list, which the panel mounts twice', () => {
    const properties = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'task-detail', 'properties-list.tsx'), 'utf8')
    const panelSource = readFileSync(join(process.cwd(), 'components', 'domain', 'task', 'task-detail', 'task-detail-panel.tsx'), 'utf8')

    assert.doesNotMatch(properties, /TimeTab|time-entries|startTaskTimer/, 'a running clock mounted twice would tick twice')
    assert.match(panelSource, /canTrack=\{Boolean\(can\?\.update_status\)\}/, 'Start follows the server\'s update_status')
    assert.equal((panelSource.match(/<TimeTab\b/g) ?? []).length, 1, 'one tab, mounted once')
  })
})
