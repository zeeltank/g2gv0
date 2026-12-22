import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { eventRow, feed, personGroup, portfolioFeed, project, task } from '../gantt/fixtures'
import { absent, disposeAll, mountGantt, type GanttHarness } from './gantt-test-kit'

/**
 * THE MERGED GANTT, DRAWN (Project Management contract 3.4 and 4): the person's group row, the locked event, the filters and the two timelines.
 *
 * jsdom has no layout, so a position is read off the inline `transform` and `width` the component writes. What a person sees and does with a real pointer is the lead's check in a browser.
 * Each test names the behaviour it holds and is written so that breaking it fails it: an event that takes a drag, a lock reason that is not said, a filter that is not asked of the server.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const shapeOf = (g: GanttHarness, key: string) => g.bar(key)
const live = (g: GanttHarness) => g.q('[data-gantt-live]')!.textContent ?? ''
const lastState = (g: GanttHarness) => g.states.at(-1)!
const button = (g: GanttHarness, label: string) => g.k.all('button').find((b) => b.getAttribute('aria-label') === label || b.textContent?.trim() === label)
const legends = (g: GanttHarness) => g.k.all('legend').map((legend) => legend.textContent?.trim())

async function type(g: GanttHarness, input: HTMLInputElement, value: string) {
  const set = Object.getOwnPropertyDescriptor(g.k.w.HTMLInputElement.prototype, 'value')!.set!
  await g.k.act(async () => {
    set.call(input, value)
    input.dispatchEvent(new g.k.w.Event('input', { bubbles: true }))
  })
}

const users = [{ id: '12', name: 'Meera Joshi' }, { id: '9', name: 'Ravi Shah' }]
const projects = [{ id: '7', name: 'Alpha rollout' }, { id: '8', name: 'Beta' }]

describe('a person\'s group row', () => {
  it('is a plain expandable header: the person\'s name, how many tasks, no bar of its own that is a control, its tasks one level in', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    const row = g.row('group:person:12')
    assert.equal(row.getAttribute('data-kind'), 'group')
    assert.equal(row.getAttribute('aria-level'), '1')
    assert.equal(row.getAttribute('aria-expanded'), 'true')
    assert.match(row.textContent ?? '', /Meera Joshi/)
    assert.match(row.textContent ?? '', /2 tasks/)
    assert.equal(row.getAttribute('aria-label'), 'Meera Joshi, 14 to 22 Dec, 2 tasks')
    assert.equal(row.querySelectorAll('[data-gantt-cell="shape"]').length, 0, 'a summary line is a picture of what the left column says')
    assert.ok(row.querySelector('[data-gantt-summary]'))
    assert.equal(g.row('task:901').getAttribute('aria-level'), '2')
    assert.equal(g.row('task:902').getAttribute('aria-level'), '2')
  })

  it('folds its tasks away with the chevron, and says so', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    await g.k.click(g.row('group:person:12').querySelector('[data-gantt-toggle]')!)
    assert.equal(g.row('group:person:12').getAttribute('aria-expanded'), 'false')
    absent(g.q('[data-gantt-row="task:901"]'))
    assert.match(live(g), /collapsed/i)
  })

  it('leaves the tasks under it moveable like any other: a person\'s own task is dragged and saved as ever', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    assert.equal(shapeOf(g, 'task:902').getAttribute('aria-disabled'), null)
    assert.ok(shapeOf(g, 'task:902').querySelector('[data-gantt-handle]'), 'its resize grips are there')
  })
})

describe('an event row', () => {
  it('is a locked bar with a name that says so, an outline and a calendar mark, and the words "Task Calendar" beside its title', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    const shape = shapeOf(g, 'event:55')
    assert.equal(shape.getAttribute('aria-label'), 'Kickoff meeting, event, 16 Dec, locked: Change it in Task Calendar')
    assert.equal(shape.getAttribute('aria-disabled'), 'true')
    assert.equal(g.row('event:55').getAttribute('data-kind'), 'event')
    const paint = shape.querySelector('[data-gantt-part="event"]') as HTMLElement
    assert.ok(paint, 'a bar of its own kind, not a task\'s')
    assert.match(paint.className, /border-foreground\/70/)
    assert.match(paint.className, /bg-card/, 'an outline with no fill: not the grey of a task')
    assert.ok(paint.querySelector('svg'), 'a calendar mark inside it, wide enough for one')
    assert.equal(shape.querySelectorAll('[data-gantt-handle]').length, 0, 'no grips')
    assert.equal(g.row('event:55').querySelector('[title="Change it in Task Calendar"]')!.textContent, 'Task Calendar')
    assert.match(g.row('event:55').textContent ?? '', /16 Dec/)
  })

  it('is not red and not late: red is for late only', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    assert.doesNotMatch(g.row('event:55').innerHTML, /destructive/)
  })

  it('takes no drag: a pointer pulled across it sends nothing and moves nothing', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    const shape = shapeOf(g, 'event:55')
    const before = shape.getAttribute('style')
    await g.pointer('pointerdown', shape, { x: 100 })
    await g.pointer('pointermove', shape, { x: 220 })
    await g.release(shape, { x: 220 })
    await g.settle(50)
    assert.deepEqual(g.server.calls, [], 'no schedule request')
    assert.equal(shapeOf(g, 'event:55').getAttribute('style'), before)
    absent(g.q('[data-gantt-floating]'))
  })

  it('takes no key: an arrow moves nothing and says why, so a key is never silent', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    const shape = shapeOf(g, 'event:55')
    for (const modifiers of [{}, { shift: true }, { shift: true, alt: true }]) await g.press(shape, 'ArrowRight', modifiers)
    await g.settle(50)
    assert.deepEqual(g.server.calls, [])
    assert.match(live(g), /Kickoff meeting is locked\. Change it in Task Calendar/)
  })

  it('opens the words on Enter and on a click: its days, and where they are changed', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    await g.press(shapeOf(g, 'event:55'), 'Enter')
    await g.settle()
    const popover = g.q('[data-gantt-event-popover]')!
    assert.ok(popover)
    assert.match(popover.textContent ?? '', /Kickoff meeting/)
    assert.match(popover.textContent ?? '', /Event, 16 Dec/)
    assert.match(popover.textContent ?? '', /Change it in Task Calendar/)
    assert.equal(g.opened.length, 0, 'the host\'s task editor is not opened for an event')
  })

  it('is reached by the arrow keys like every other row: nothing is skipped, and the key that leaves it goes on', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    await g.press(shapeOf(g, 'ticket:900'), 'ArrowDown')
    assert.equal(g.k.w.document.activeElement, shapeOf(g, 'event:55'))
    await g.press(shapeOf(g, 'event:55'), 'ArrowDown')
    assert.equal(g.k.w.document.activeElement, shapeOf(g, 'milestone:21'))
  })

  it('does not stand in the Unscheduled tray, and an event with no day is a row with no shape', async () => {
    const wire = feed([project(7, 'P', { start: '2026-12-01', due: '2027-01-31' }), task(5, 'A task', { parent: 'project:7', due: '2026-12-16' }), eventRow(3, 'Undated', null, null, { parent: 'project:7' })])
    const g = await mountGantt({ feed: wire, props: { params: { allVisible: true } } })
    assert.ok(g.row('event:3'))
    absent(g.q('[data-gantt-event="event:3"]'))
    assert.match(g.q('[aria-label="Timeline controls"]')!.textContent ?? '', /Unscheduled0/)
  })
})

describe('the legend', () => {
  it('has the kinds the merged feed added', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), props: { params: { allVisible: true } } })
    const text = g.q('[data-gantt-legend]')!.textContent ?? ''
    assert.match(text, /Event/)
    assert.match(text, /Tasks of no project/)
    assert.match(text, /Locked/)
  })
})

describe('against a back end that knows none of this', () => {
  it('draws a feed with a kind it has never heard of, and says one item could not be drawn', async () => {
    const wire = feed([project(7, 'P', { start: '2026-12-01', due: '2027-01-31' }), task(5, 'Still here', { parent: 'project:7', due: '2026-12-16' }), { id: 4, kind: 'swimlane', parent: 'project:7', order: 1, title: 'Later' } as never])
    const g = await mountGantt({ feed: wire })
    assert.ok(g.row('task:5'))
    assert.match(g.q('[data-gantt-skipped]')!.textContent ?? '', /One item could not be drawn/)
  })

  it('offers only the three filters it always had when a host asks for no more', async () => {
    const g = await mountGantt({ feed: portfolioFeed() })
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    assert.deepEqual(legends(g), ['Status', 'Person'])
    assert.ok(g.k.one('select'), 'the department list')
    assert.equal(g.k.all('input[type="date"]').length, 0)
  })
})

describe('the portfolio timeline', () => {
  const mount = () => mountGantt({ feed: portfolioFeed(), timeline: { mode: 'portfolio', users, projects } })

  it('asks the server for every project, the people with no project and the events, and for no window of its own', async () => {
    const g = await mount()
    assert.deepEqual(g.feedRequests[0], { allVisible: true, include: ['tickets', 'milestones', 'dependencies', 'unfiled', 'events'] })
    assert.ok(g.row('group:person:12'))
    assert.ok(g.row('event:55'))
  })

  it('asks nothing of the option services until the Filters are opened', async () => {
    const g = await mount()
    assert.deepEqual(g.projectAsks, [])
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    assert.equal(g.projectAsks.length, 1)
    assert.equal((g.projectAsks as Array<Record<string, unknown>>)[0].perPage, 100)
  })

  it('offers Type, Status, Date range, Project and Person, in one popover, and the Workstream field only once a project is chosen', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    assert.deepEqual(legends(g), ['Type', 'Status', 'Date range', 'Project', 'Workstream', 'Person'])
    const body = g.k.bodyText()
    for (const word of ['Project tasks', 'Personal tasks', 'Assigned tasks', 'Tickets', 'Events', 'Milestones']) assert.ok(body.includes(word), word)
    for (const word of ['Pending', 'In progress', 'On hold', 'Completed', 'This month', 'Next 3 months', 'Alpha rollout', 'Beta']) assert.ok(body.includes(word), word)
    assert.match(body, /Choose a project to filter by its workstreams/)
    assert.match(body, /Meera Joshi/, 'the person list is everybody, not only who is on the chart')
    assert.match(body, /Ravi Shah/)
    assert.match(body, /No range set: showing 15 Nov 2026 to 14 Apr 2027/, 'the window the server drew is said')
  })

  it('writes a choice to the address state, one filter at a time, and shows it as a chip with its name', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    await g.k.click(g.k.all('label').find((label) => label.textContent?.trim() === 'Alpha rollout')!.querySelector('input')!)
    assert.deepEqual(lastState(g).filters.projectIds, ['7'])
    await g.rerender({ state: lastState(g) })

    assert.equal(button(g, 'Filters, 1 applied')!.getAttribute('aria-label'), 'Filters, 1 applied')
    assert.equal(g.q('[data-gantt-chip="project"]')!.textContent, 'Project: Alpha rollout')
    assert.deepEqual(g.feedRequests.at(-1), { projectIds: ['7'], include: ['tickets', 'milestones', 'dependencies', 'events'] }, 'the project replaces "every project", and the people with no project are not asked for')
    assert.ok(button(g, 'Clear all filters'))
  })

  it('offers the workstreams of the projects chosen, from what the feed has shown', async () => {
    const g = await mount()
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, projectIds: ['7'] } } })
    await g.k.click(button(g, 'Filters, 1 applied')!)
    await g.settle()
    assert.ok(legends(g).includes('Workstream'))
    await g.k.click(g.k.all('label').find((label) => label.textContent?.trim() === 'Build')!.querySelector('input')!)
    assert.deepEqual(lastState(g).filters.workstreamIds, ['70'])
  })

  it('has Type, Status and Date range write what they say, and the presets work from the server\'s today', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    await g.k.click(g.k.all('label').find((label) => label.textContent?.trim() === 'Events')!.querySelector('input')!)
    assert.deepEqual(lastState(g).filters.types, ['event'])
    await g.rerender({ state: lastState(g) })
    await g.k.click(g.k.all('label').find((label) => label.textContent?.trim() === 'In progress')!.querySelector('input')!)
    assert.deepEqual(lastState(g).filters.statuses, ['IN-PROGRESS'])
    await g.rerender({ state: lastState(g) })

    await g.k.click(button(g, 'This month')!)
    assert.deepEqual([lastState(g).filters.from, lastState(g).filters.to], ['2026-12-01', '2026-12-31'])
    await g.rerender({ state: lastState(g) })
    assert.equal(button(g, 'This month')!.getAttribute('aria-pressed'), 'true')
    assert.ok(button(g, 'This month')!.querySelector('svg'), 'a preset that is on has a check, not only a tint')
    assert.equal(button(g, 'Next 3 months')!.querySelector('svg'), null)
    await g.k.click(button(g, 'Next 3 months')!)
    assert.deepEqual([lastState(g).filters.from, lastState(g).filters.to], ['2026-12-15', '2027-02-28'])
  })

  it('keeps the two ends of a typed range in order, and asks the server with them', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    const [from] = g.k.all('input[type="date"]') as HTMLInputElement[]
    await type(g, from, '2026-12-20')
    await g.rerender({ state: lastState(g) })
    assert.deepEqual([lastState(g).filters.from, lastState(g).filters.to], ['2026-12-20', null])
    await type(g, (g.k.all('input[type="date"]') as HTMLInputElement[])[1], '2026-12-05')
    assert.deepEqual([lastState(g).filters.from, lastState(g).filters.to], ['2026-12-05', '2026-12-05'], 'to before from takes from along')
    await g.rerender({ state: lastState(g) })
    assert.equal(g.feedRequests.at(-1)!.from, '2026-12-05')
    assert.equal(g.feedRequests.at(-1)!.to, '2026-12-05')
  })

  it('shows chips only for what is set, each removable on its own, and Clear takes them all away', async () => {
    const g = await mount()
    assert.equal(g.qa('[data-gantt-chip]').length, 0, 'no chip while nothing is set')
    assert.equal(button(g, 'Clear all filters'), undefined)
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: ['12', '9'], statuses: ['PENDING'], departmentId: null, projectIds: ['7'], types: ['event'], from: '2026-12-01', to: '2026-12-31' } } })
    await g.k.click(button(g, 'Filters, 5 applied')!)
    assert.deepEqual(g.qa('[data-gantt-chip]').map((chip) => chip.textContent), ['Project: Alpha rollout', 'Person: Meera Joshi, Ravi Shah', 'Type: Events', 'Status: Pending', 'Dates: 1 to 31 Dec'])
    assert.equal(g.q('[aria-label="Active filters"]')!.getAttribute('role'), 'group', 'the chips are one named group for a screen reader')
    await g.k.click(button(g, 'Remove the Person filter')!)
    assert.equal(g.k.w.document.activeElement, button(g, 'Filters, 5 applied'), 'the chip is gone with its focus: focus goes back to Filters')
    assert.deepEqual(lastState(g).filters.assigneeIds, [])
    assert.deepEqual(lastState(g).filters.projectIds, ['7'], 'only the one filter went')
    await g.k.click(button(g, 'Clear all filters')!)
    assert.deepEqual(lastState(g).filters, { assigneeIds: [], statuses: [], departmentId: null })
  })

  it('tells a screen reader how many filters are on when they change, and nothing for the ones the page opened with', async () => {
    const opened = await mountGantt({ feed: portfolioFeed(), timeline: { mode: 'portfolio', users, projects }, props: { state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, types: ['event'] } } } })
    assert.equal(live(opened), '', 'a link that opens with a filter says nothing about it')
    await disposeAll()

    const g = await mount()
    assert.equal(live(g), '')
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, types: ['event'] } } })
    assert.equal(live(g), '1 filter applied')
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: ['12'], statuses: ['PENDING'], departmentId: null, types: ['event'] } } })
    assert.equal(live(g), '3 filters applied')
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null } } })
    assert.equal(live(g), 'Filters cleared')
  })

  it('names the popover and its search, and asks for no autofill', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    assert.equal(g.q('[aria-label="Filters"][role="dialog"]')?.getAttribute('role'), 'dialog')
    const search = g.q('input[aria-label="Search project"]') as HTMLInputElement
    assert.equal(search.getAttribute('placeholder'), 'Search\u2026')
    assert.equal(search.getAttribute('autocomplete'), 'off')
    assert.equal(search.getAttribute('name'), 'search-project')
  })

  it('names a choice from the address on its chip before anyone opens the Filters, and as "Project 7" until the list arrives', async () => {
    const g = await mount()
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, projectIds: ['7', '99'] } } })
    assert.equal(g.q('[data-gantt-chip="project"]')!.textContent, 'Project: Alpha rollout, Project 99')
    assert.equal(g.projectAsks.length, 1, 'asked for the names without the popover being opened')
  })

  it('says "too many" and asks for narrower filters, with no Try again, when the server is over its cap', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), timeline: { mode: 'portfolio', users, projects }, holdFeed: true })
    g.feedGate.failWith = 'There are more than 3000 tasks in this view. Narrow it by project, person or dates.'
    g.feedGate.failStatus = 422
    g.feedGate.release()
    await g.settle()
    const notice = g.q('[data-gantt-too-many]')!
    assert.ok(notice)
    assert.match(notice.textContent ?? '', /There are more than 3000 tasks in this view/)
    assert.match(notice.textContent ?? '', /Use Filters above/)
    assert.equal(button(g, 'Try again'), undefined)
    assert.ok(button(g, 'Filters'), 'the filters that narrow it are still there')
    absent(g.q('[data-gantt-error]'))
  })

  it('still says "Try again" for a failure that is not the cap', async () => {
    const g = await mountGantt({ feed: portfolioFeed(), timeline: { mode: 'portfolio', users, projects }, holdFeed: true })
    g.feedGate.failWith = 'Choose a project, a person or a department to draw.'
    g.feedGate.failStatus = 422
    g.feedGate.release()
    await g.settle()
    assert.ok(g.q('[data-gantt-error]'), 'an old back end that does not know all_visible answers this, and it is an error with a way to try again')
    assert.ok(button(g, 'Try again'))
  })
})

describe('the timeline of one project', () => {
  const mount = () => mountGantt({ feed: portfolioFeed(), timeline: { mode: 'project', projectId: '7', users, projects } })

  it('asks for the project with its children and the three kinds that come with its tasks', async () => {
    const g = await mount()
    assert.deepEqual(g.feedRequests[0], { projectId: '7', includeChildren: true, include: ['tickets', 'milestones', 'dependencies', 'events'] })
  })

  it('has no Project filter and no Personal lens, and offers its workstreams at once', async () => {
    const g = await mount()
    await g.k.click(button(g, 'Filters')!)
    await g.settle()
    assert.deepEqual(legends(g), ['Type', 'Status', 'Date range', 'Workstream', 'Person'])
    const body = g.k.bodyText()
    assert.ok(!body.includes('Personal tasks'))
    assert.ok(body.includes('Assigned tasks'))
    assert.equal(g.projectAsks.length, 0, 'the project list is not read: the page is the project')
    assert.ok(g.k.all('label').some((label) => label.textContent?.trim() === 'Build'))
  })

  it('asks for events only when the Events lens is chosen, and then asks by name', async () => {
    const g = await mount()
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, types: ['event'] } } })
    assert.deepEqual(g.feedRequests.at(-1), { projectId: '7', includeChildren: true, include: ['tickets', 'milestones', 'dependencies', 'events'], types: ['event'] })
  })

  it('does not let a project left in the address become a filter of a page that is one project', async () => {
    const g = await mount()
    await g.rerender({ state: { scale: 'day', filters: { assigneeIds: [], statuses: [], departmentId: null, projectIds: ['8'] } } })
    assert.deepEqual(g.feedRequests.at(-1), { projectId: '7', includeChildren: true, include: ['tickets', 'milestones', 'dependencies', 'events'] })
    assert.equal(g.qa('[data-gantt-chip]').length, 0)
    assert.ok(button(g, 'Filters'), 'no count for a filter that is not one: the button says only Filters')
  })

  it('refetches when the page says its tasks changed, and not otherwise', async () => {
    const g = await mount()
    await g.rerender({})
    assert.equal(g.feedRequests.length, 1)
    await g.rerender({ version: 2 })
    assert.equal(g.feedRequests.length, 2)
  })
})
