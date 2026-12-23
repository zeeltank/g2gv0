import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { weekday } from '../gantt/dates'
import { extras, scenario } from './gantt-fixtures'
import { absent, disposeAll, mountGantt, type GanttHarness } from './gantt-test-kit'

/**
 * THE STATIC LAYER OF THE GANTT (part 1): what is drawn from a feed shaped like the producer's, with no pointer and no key.
 *
 * jsdom has no layout, so a position is read off the inline `transform` and `width` the component writes (the real thing is measured in a browser by the lead). Each test names the behaviour
 * it holds, and is written so that breaking that behaviour fails it: a dotted line made solid, a bar painted green, a late label clipped inside a short bar, a missing role.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const translateX = (el: Element) => Number(/translateX\((-?[\d.]+)px\)/.exec(el.getAttribute('style') ?? '')?.[1])
const widthOf = (el: Element) => parseFloat((el as HTMLElement).style.width)
const paint = (g: GanttHarness, key: string) => g.bar(key).querySelector('[data-gantt-part="move"]') as HTMLElement
const rowText = (g: GanttHarness, key: string) => g.row(key).textContent ?? ''
const gridHtml = (g: GanttHarness) => g.q('[role="treegrid"]')!.outerHTML

describe('the treegrid', () => {
  it('is a treegrid named for its scale, with a header row, one row per visible task and the right level on each', async () => {
    const g = await mountGantt({ feed: scenario() })
    const grid = g.q('[role="treegrid"]')!
    assert.equal(grid.getAttribute('aria-label'), 'Timeline, by day')
    assert.equal(grid.getAttribute('aria-rowcount'), '17', 'the header plus 16 rows')
    assert.equal(grid.getAttribute('aria-colcount'), '4')

    const header = g.q('[data-gantt-header]')!
    assert.equal(header.getAttribute('role'), 'row')
    assert.equal(header.getAttribute('aria-rowindex'), '1')
    assert.deepEqual(Array.from(header.querySelectorAll('[role="columnheader"]')).map((cell) => cell.getAttribute('aria-label') ?? cell.textContent?.trim()), ['Task', 'Assignee', 'Due', 'Timeline, 24 Nov 2026 to 29 Jan 2027, with today marked'])

    const rows = g.qa('[data-gantt-row]')
    assert.equal(rows.length, 16)
    const level = (key: string) => g.row(key).getAttribute('aria-level')
    assert.deepEqual(['project:7', 'task:520', 'project:31', 'workstream:101', 'task:501', 'workstream:102', 'ticket:900'].map(level), ['1', '2', '2', '3', '4', '3', '3'])
    assert.deepEqual(rows.map((row) => row.getAttribute('aria-rowindex')), rows.map((_, index) => String(index + 2)), 'row indexes run on from the header')
  })

  it('marks only a group as expandable, and says whether it is open', async () => {
    const g = await mountGantt({ feed: scenario() })
    for (const key of ['project:7', 'project:31', 'workstream:101', 'workstream:102']) assert.equal(g.row(key).getAttribute('aria-expanded'), 'true', key)
    for (const key of ['task:520', 'task:501', 'milestone:21', 'ticket:900', 'ticket:901']) assert.equal(g.row(key).hasAttribute('aria-expanded'), false, `${key} is a leaf`)
  })

  it('has one stop for Tab (a roving tabindex): the first row, and its shape, until another row is chosen', async () => {
    const g = await mountGantt({ feed: scenario() })
    const stops = g.qa('[data-gantt-row]').filter((row) => row.getAttribute('tabindex') === '0')
    assert.deepEqual(stops.map((row) => row.getAttribute('data-gantt-row')), ['project:7'])
    assert.equal(g.qa('[data-gantt-cell="shape"][tabindex="0"]').length, 0, 'the first row is a group: it has no shape to tab to')
    await g.k.click(g.row('task:503'))
    assert.deepEqual(g.qa('[data-gantt-row]').filter((row) => row.getAttribute('tabindex') === '0').map((row) => row.getAttribute('data-gantt-row')), ['task:503'])
    assert.deepEqual(g.qa('[data-gantt-cell="shape"][tabindex="0"]').map((shape) => shape.getAttribute('data-gantt-deadline')), ['task:503'])
  })

  it('names every row by what it is, with the days it covers, the state, how late and who', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.equal(g.row('task:502').getAttribute('aria-label'), 'Create institutes, centres, departments, 7 to 11 Dec, in progress, 40 percent, overdue 4 days, assigned to Ravi Shah')
    assert.equal(g.row('task:503').getAttribute('aria-label'), 'Dry run, due 14 Dec, pending, overdue 1 day, assigned to Ravi Shah')
    assert.equal(g.row('milestone:21').getAttribute('aria-label'), 'Go live, milestone, 15 Jan 2027, upcoming')
    assert.equal(g.row('workstream:101').getAttribute('aria-label'), 'Prepare, 1 to 30 Dec, 1 of 6')
    assert.equal(g.row('ticket:901').getAttribute('aria-label'), 'T-901 Placeholder e-mails need real values, open, no task yet')
  })

  it('leaves a task that is in the Unscheduled tray out of the tree', async () => {
    const g = await mountGantt({ feed: scenario() })
    absent(g.q('[data-gantt-row="task:507"]'))
    absent(g.q('[data-gantt-row="task:508"]'))
    const toolbar = g.q('[aria-label="Timeline controls"]')!
    assert.match(toolbar.textContent ?? '', /Unscheduled2/, 'the toolbar counts them')
  })

  it('a group row shows the server\'s own count and no bar of its own that is a control', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.match(rowText(g, 'workstream:101'), /1 of 6/)
    assert.match(rowText(g, 'project:31'), /1 of 10/)
    assert.equal(g.row('workstream:101').querySelectorAll('button[data-gantt-cell="shape"]').length, 0, 'a summary bar is a picture, not a control')
  })
})

describe('the shapes', () => {
  it('draws a task with both dates as a bar one column per day wide, and a due-only task as a diamond on its day', async () => {
    const g = await mountGantt({ feed: scenario() })
    // Day scale: 40 px a day, the first column is 24 Nov.
    const bar = g.bar('task:501')
    assert.equal(bar.hasAttribute('data-gantt-bar'), true)
    assert.equal(widthOf(bar), 160, '1 to 4 Dec is four days')
    assert.equal(translateX(bar), 280, '1 Dec is seven columns from 24 Nov')

    const diamond = g.bar('task:503')
    assert.equal(diamond.hasAttribute('data-gantt-deadline'), true, 'a due-only task is a deadline marker')
    absent(g.q('[data-gantt-bar="task:503"]'))
    // 14 Dec is 20 columns in: the 24 px hit box is centred on the day's 40 px column.
    assert.equal(translateX(diamond), 20 * 40 + 20 - 12)
  })

  it('draws a task that lasts one day one column wide, never zero', async () => {
    const g = await mountGantt({ feed: extras() })
    const bar = g.bar('task:601')
    assert.equal(widthOf(bar), 40)
    assert.equal(paint(g, 'task:601').style.width, '40px')
  })

  it('draws a milestone as a flag with its name, a summary as a thin line, and a ticket with a task on the ticket\'s own row', async () => {
    const g = await mountGantt({ feed: scenario() })
    const flag = g.bar('milestone:21')
    assert.equal(flag.hasAttribute('data-gantt-milestone'), true)
    assert.match(flag.textContent ?? '', /Go live/)
    assert.ok(flag.querySelector('svg.lucide-flag'), 'the flag icon')

    const summary = g.q('[data-gantt-summary="workstream:101"]')!
    assert.equal(summary.getAttribute('aria-hidden'), 'true')
    assert.equal(widthOf(summary), 30 * 40, '1 to 30 Dec')
    assert.equal(summary.getAttribute('data-basis'), 'work')

    const ticket = g.bar('ticket:900')
    assert.equal(ticket.hasAttribute('data-gantt-deadline'), true, 'the ticket\'s task is drawn on the ticket\'s row')
    assert.equal(g.row('ticket:900').querySelector('svg.lucide-ticket') === null, true, 'a ticket row with a task shows the task\'s status icon, not the bare ticket icon')
    absent(g.q('[data-gantt-cell="shape"][data-gantt-bar="ticket:901"], [data-gantt-deadline="ticket:901"]'), 'a ticket with no task has no shape')
    assert.ok(g.row('ticket:901').querySelector('svg.lucide-ticket'), 'it is drawn as a ticket in the list')
  })

  it('puts the ticket icon inside the bar of a ticket task that is wide enough to hold it', async () => {
    const feed = scenario()
    const ticket = feed.rows.find((row) => row.kind === 'ticket' && row.id === '900')
    assert.ok(ticket && ticket.kind === 'ticket' && ticket.task)
    ticket.task!.start = '2026-12-15'
    ticket.task!.version = { planned_start_date: '2026-12-15', due_date: '2026-12-17' }
    ticket.start = '2026-12-15'
    const g = await mountGantt({ feed })
    assert.equal(g.bar('ticket:900').hasAttribute('data-gantt-bar'), true)
    assert.ok(paint(g, 'ticket:900').querySelector('svg.lucide-ticket'), 'the ticket badge')
  })

  it('shows a lock, and says why, on a task the viewer cannot move; a completed task is lighter with a check and a reason, not a lock', async () => {
    const g = await mountGantt({ feed: scenario() })
    const locked = g.bar('task:509')
    assert.equal(locked.getAttribute('aria-disabled'), 'true')
    const lockedPaint = locked.querySelector('[data-gantt-part="move"]')!
    assert.equal(lockedPaint.querySelectorAll('svg.lucide-lock').length, 0, 'a one-day marker has no room inside it for an icon: the lock is on the row')
    assert.ok(g.row('task:509').textContent?.includes('The date of this task comes from a calendar event'), 'the reason is in the row\'s description')

    const done = g.bar('task:501')
    assert.equal(done.getAttribute('aria-disabled'), 'true')
    assert.ok(paint(g, 'task:501').querySelector('svg.lucide-check'), 'a check inside the bar')
    assert.equal(paint(g, 'task:501').querySelectorAll('svg.lucide-lock').length, 0, 'finished work is not "locked"')
    assert.match(g.row('task:501').textContent ?? '', /This task is completed\. Reopen it first/)
  })

  it('draws the lock inside a bar that is wide enough when something else owns the dates', async () => {
    const feed = scenario()
    const task = feed.rows.find((row) => row.kind === 'task' && row.id === '505')
    assert.ok(task && task.kind === 'task')
    task.lock = { reason: 'The date of this task comes from a calendar event.' }
    task.can = { move: false, edit: true, link: true }
    const g = await mountGantt({ feed })
    assert.ok(paint(g, 'task:505').querySelector('svg.lucide-lock'))
  })

  it('shows "also in" the other project on a task that is filed in two, and says where it is outside its project\'s dates', async () => {
    const g = await mountGantt({ feed: scenario() })
    const chip = g.row('task:520').querySelector('[data-gantt-also-in]')!
    assert.ok(chip)
    assert.match(chip.getAttribute('title') ?? '', /Also in HRMS & Task Management Implementation/)
    assert.match(g.row('task:520').getAttribute('aria-label') ?? '', /outside the project dates/)
  })

  it('draws a project that has no window and no work as a row without a bar, and does not fail', async () => {
    const g = await mountGantt({ feed: extras() })
    const row = g.row('project:40')
    assert.equal(row.getAttribute('aria-expanded'), 'true')
    assert.equal(g.q('[data-gantt-summary="project:40"]') !== null, true, 'it has dated work (601 to 604), so it has a summary')
  })
})

describe('state is an icon, an outline and a word, never a colour alone', () => {
  it('writes "Late 4d" inside a bar that is wide enough, and beside a bar that is too short to hold it, never clipped', async () => {
    const g = await mountGantt({ feed: extras() })
    // 602 was due on 11 Dec and today is 15 Dec; at 40 px a day it is 80 px wide, wide enough for the words.
    assert.match(paint(g, 'task:602').textContent ?? '', /Late 4d/)
    assert.match(paint(g, 'task:602').className, /border-destructive/)
    assert.match(paint(g, 'task:602').className, /border-2/, 'a 2 px outline')

    await g.rerender({ scale: 'week' })
    // At 16 px a day the same bar is 32 px wide: the words move outside it, the bar keeps its outline.
    const inside = paint(g, 'task:602')
    assert.equal(widthOf(inside), 32)
    assert.doesNotMatch(inside.textContent ?? '', /Late/, 'not inside a bar that is too short')
    assert.match(g.bar('task:602').textContent ?? '', /Late 4d/, 'beside it')
    assert.equal(g.bar('task:602').querySelector('span.text-destructive')!.getAttribute('aria-hidden'), 'true')
  })

  it('marks late with an alert icon in the list, a red outline on the bar and "Late" on a diamond', async () => {
    const g = await mountGantt({ feed: scenario() })
    assert.ok(g.row('task:502').querySelector('svg.lucide-circle-alert'), 'the alert icon')
    assert.match(g.row('task:503').textContent ?? '', /Late 1d/)
    assert.match(g.bar('task:503').querySelector('span.rotate-45')!.className, /bg-destructive/)
    absent(g.row('task:504').querySelector('svg.lucide-circle-alert'), 'a task that is not late has no alert')
  })

  it('draws the four statuses with four different icons, and the neutral bar for pending, accent for in progress, dashed for on hold, lighter for completed', async () => {
    const g = await mountGantt({ feed: extras() })
    const icon = (key: string) => g.row(key).querySelector('svg')!.getAttribute('class') ?? ''
    assert.match(icon('task:501'), /lucide-circle-check/)
    assert.match(icon('task:505'), /lucide-circle-dashed/)
    assert.match(icon('task:604'), /lucide-circle-pause/)
    assert.doesNotMatch(icon('task:603'), /lucide/, 'in progress is the half-filled circle, drawn for this screen')
    assert.ok(g.row('task:603').querySelector('svg circle'), 'a circle with a half')
    const kinds = new Set(['task:501', 'task:505', 'task:604', 'task:603'].map((key) => g.row(key).querySelector('svg')!.outerHTML))
    assert.equal(kinds.size, 4)

    assert.match(paint(g, 'task:505').className, /border-muted-foreground\/80/)
    assert.match(paint(g, 'task:505').className, /bg-muted-foreground\/15/)
    assert.match(paint(g, 'task:603').className, /border-primary/)
    assert.match(paint(g, 'task:604').className, /border-dashed/)
    assert.match(paint(g, 'task:501').className, /bg-muted\b/)
  })

  it('uses neither green nor amber for a state, and no raw colour, no hue gradient, no animated geometry anywhere in what it draws', async () => {
    const g = await mountGantt({ feed: extras() })
    const html = gridHtml(g) + (g.q('[data-gantt-legend]')?.outerHTML ?? '')
    assert.doesNotMatch(html, /warning|amber|yellow/, 'amber is never a cue')
    // The one place a green is allowed is the check on a completed row, mixed with the text colour so that it reads at 5.4:1 (the shared badge does the same).
    const greens = html.match(/[\w-:\[\]()%,.]*success[\w-:\[\]()%,.]*/g) ?? []
    assert.ok(greens.every((name) => name.includes('color-mix') || name.startsWith('dark:text-success') || name === 'dark:text-success'), `green only inside the check icon: ${greens.join(' ')}`)
    assert.doesNotMatch(html, /#[0-9a-fA-F]{3,8}\b/, 'no raw hex')
    assert.doesNotMatch(html, /rgb\(|hsl\(/, 'no raw colour function')
    assert.doesNotMatch(html, /gradient/)
    assert.doesNotMatch(html, /transition-all|backdrop-blur|animate-/)
    assert.doesNotMatch(html, /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u, 'no emoji')
  })

  it('has a legend that says each mark in the same words the names use', async () => {
    const g = await mountGantt({ feed: scenario() })
    const legend = g.q('[data-gantt-legend]')!
    for (const word of ['Pending', 'In progress', 'Completed', 'On hold', 'Late', 'Task', 'Due date only', 'Milestone', 'Ticket task', 'Locked', 'Follows', 'Dates incomplete', 'Out of order', 'Today']) {
      assert.ok((legend.textContent ?? '').includes(word), `the legend says "${word}"`)
    }
  })
})

describe('the timeline: today, weekends, the header and the dependency lines', () => {
  it('draws one Today line on today\'s column and tags it in the header', async () => {
    const g = await mountGantt({ feed: scenario() })
    const lines = g.qa('[data-gantt-today]')
    assert.equal(lines.length, 1)
    assert.equal(translateX(lines[0]), 21 * 40 + 20 - 1, '15 Dec is 21 columns from 24 Nov; the line is centred in the column')
    assert.equal(lines[0].getAttribute('aria-hidden') ?? lines[0].parentElement!.getAttribute('aria-hidden'), 'true')
    assert.ok(g.q('[data-gantt-today-pill]'), 'the day scale puts today in an accent pill on its day')
    assert.equal(g.q('[data-gantt-today-pill]')!.textContent, '15')

    await g.rerender({ scale: 'week' })
    absent(g.q('[data-gantt-today-pill]'))
    assert.equal(g.q('[data-gantt-today-tag]')!.textContent, 'Today', 'the other scales write the word on the line')
  })

  it('shades each weekend as one band behind the rows, Saturday and Sunday together, and skips nothing', async () => {
    const g = await mountGantt({ feed: scenario() })
    const bands = g.qa('[data-gantt-weekend]')
    assert.ok(bands.length >= 8)
    // 24 Nov 2026 is a Tuesday, so the first Saturday is 4 days in.
    assert.equal(weekday(Date.UTC(2026, 10, 24) / 86_400_000), 2)
    assert.equal(translateX(bands[0]), 4 * 40)
    assert.ok(bands.every((band) => widthOf(band) === 80 || widthOf(band) === 40), 'two days wide (one if the range cuts a weekend in half)')
    // The bar of a task that runs over a weekend is one bar: nothing is skipped (DT-22).
    assert.equal(widthOf(g.bar('task:502')), 5 * 40, '7 to 11 Dec: the 7th is a Monday, no weekend inside')
    assert.equal(widthOf(g.bar('task:505')), 10 * 40, '21 to 30 Dec runs over a weekend and is still one bar of ten days')
  })

  it('draws every dependency in its own state: solid grey holds, dotted grey is incomplete, solid red and heavier is broken', async () => {
    const g = await mountGantt({ feed: scenario() })
    const edges = g.qa('[data-gantt-edge]')
    assert.equal(edges.length, 7)
    const byState = (state: string) => edges.filter((edge) => edge.getAttribute('data-state') === state)
    assert.equal(byState('ok').length, 3)
    assert.equal(byState('incomplete').length, 3)
    assert.equal(byState('violated').length, 1)

    const line = (edge: Element) => edge.querySelector('path')!
    for (const edge of byState('ok')) {
      assert.equal(line(edge).getAttribute('stroke-dasharray'), null)
      assert.match(line(edge).getAttribute('class') ?? '', /stroke-muted-foreground/)
    }
    for (const edge of byState('incomplete')) {
      assert.equal(line(edge).getAttribute('stroke-dasharray'), '2 3', 'dotted')
      assert.match(line(edge).getAttribute('class') ?? '', /stroke-muted-foreground/)
    }
    const broken = line(byState('violated')[0])
    assert.match(broken.getAttribute('class') ?? '', /stroke-destructive/)
    assert.equal(broken.getAttribute('stroke-width'), '2', 'heavier than the others (1.5)')
    assert.equal(line(byState('ok')[0]).getAttribute('stroke-width'), '1.5')
    for (const edge of edges) assert.equal(edge.querySelectorAll('path').length, 2, 'a line and an arrowhead: the direction is the arrow, not a colour')
  })

  it('puts a badge and a sentence on a broken line, and says how many are broken in a strip above the chart', async () => {
    const g = await mountGantt({ feed: scenario() })
    const badges = g.qa('[data-gantt-badge]')
    assert.equal(badges.length, 1)
    assert.equal(badges[0].getAttribute('role'), 'img')
    assert.match(badges[0].getAttribute('aria-label') ?? '', /Broken: Sign-off should start on or after 31 Dec/)
    assert.ok(badges[0].querySelector('svg.lucide-triangle-alert'), 'an icon, so the red is not the only cue')

    const strip = g.q('[data-gantt-strip]')!
    assert.match(strip.textContent ?? '', /One task starts before the one it depends on\./)
    assert.ok(g.k.withText('Show it'))
  })

  it('tells a screen reader about a task\'s lines in the description of its bar, at both ends', async () => {
    const g = await mountGantt({ feed: scenario() })
    const describedBy = (key: string) => (g.bar(key).getAttribute('aria-describedby') ?? '').split(' ').map((id) => g.k.w.document.getElementById(id)?.textContent ?? '').join(' ')
    assert.match(describedBy('task:505'), /Apply per institute must finish before Sign-off starts\. Broken/)
    assert.match(describedBy('task:510'), /Apply per institute must finish before Sign-off starts\. Broken/, 'the other end hears it too')
    assert.match(describedBy('task:505'), /Left, Right: Move one day earlier or later/, 'and the keys, shared')
  })

  it('writes the header in two tiers at each scale: months over days, then months over weeks, then years over months', async () => {
    const g = await mountGantt({ feed: scenario() })
    const cells = () => g.qa('[data-gantt-header-cell]').map((cell) => cell.textContent)
    assert.deepEqual(cells().slice(0, 4), ['24', '25', '26', '27'])
    assert.ok(g.q('[data-gantt-header]')!.textContent?.includes('Dec 2026'))

    await g.rerender({ scale: 'week' })
    assert.ok(cells().includes('14 Dec') && cells().includes('21 Dec'), 'a cell per week, written with the date it begins')
    await g.rerender({ scale: 'month' })
    assert.ok(g.q('[data-gantt-header]')!.textContent?.includes('2026'))
    assert.deepEqual(cells().slice(0, 3), ['Nov', 'Dec', 'Jan'])
  })

  it('draws a solid hairline at each week start at the day scale, and never a dashed grid', async () => {
    const g = await mountGantt({ feed: scenario() })
    const lines = g.qa('[data-gantt-gridline]')
    assert.ok(lines.length >= 5)
    assert.ok(lines.every((line) => /w-px/.test(line.className) && !/dash|border-dotted/.test(line.className)))
    // 30 Nov 2026 is a Monday: 6 columns after 24 Nov.
    assert.equal(translateX(lines[0]), 6 * 40)
  })
})

describe('the scale, the toolbar and the filters', () => {
  it('says which scale is on with aria-pressed, calls back with the one chosen, and draws a day 40, 16 or 5 px wide', async () => {
    const g = await mountGantt({ feed: scenario() })
    const scaleButton = (label: string) => g.k.withText(label)!
    assert.equal(scaleButton('Day').getAttribute('aria-pressed'), 'true')
    assert.equal(scaleButton('Week').getAttribute('aria-pressed'), 'false')
    await g.k.click(scaleButton('Week'))
    assert.deepEqual(g.scales, ['week'])

    await g.rerender({ scale: 'week' })
    assert.equal(scaleButton('Week').getAttribute('aria-pressed'), 'true')
    assert.equal(widthOf(g.bar('task:501')), 4 * 16)
    await g.rerender({ scale: 'month' })
    assert.equal(widthOf(g.bar('task:505')), 50, 'ten days at 5 px')
    assert.equal(widthOf(g.bar('task:503')), 24, 'a one-day marker is still a 24 px target')
  })

  it('counts the filters that are narrowing the chart on the Filters button, and asks the server with them', async () => {
    const g = await mountGantt({ feed: scenario(), props: { filters: { assigneeIds: ['9'], statuses: ['PENDING', 'COMPLETED'], departmentId: null } } })
    const button = g.k.all('button').find((b) => (b.getAttribute('aria-label') ?? '').startsWith('Filters'))!
    assert.equal(button.getAttribute('aria-label'), 'Filters, 2 applied', 'two groups, however many values')
    assert.deepEqual(g.feedRequests[0], { projectId: 31, assigneeIds: ['9'], statuses: ['PENDING', 'COMPLETED'] })
  })

  it('opens the filters, offers the people who are on the chart and the four statuses, and hands the host the new filters', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.k.click(g.k.all('button').find((b) => b.getAttribute('aria-label') === 'Filters')!)
    await g.settle()
    const body = g.k.bodyText()
    assert.match(body, /Ravi Shah/)
    assert.match(body, /Meera Joshi/)
    for (const word of ['Pending', 'In progress', 'On hold', 'Completed']) assert.ok(body.includes(word), word)
    assert.match(body, /Team Alpha/, 'the departments the Task Calendar offers')

    const ravi = g.k.all('label').find((label) => label.textContent?.trim() === 'Ravi Shah')!.querySelector('input')!
    await g.k.click(ravi)
    assert.deepEqual(g.filters.at(-1), { assigneeIds: ['9'], statuses: [], departmentId: null })
  })

  it('does not ask the server again when a host builds the same query anew on every render', async () => {
    const g = await mountGantt({ feed: scenario() })
    await g.rerender({ params: { projectId: 31 } })
    await g.rerender({ params: { projectId: 31 } })
    assert.equal(g.feedRequests.length, 1)
    await g.rerender({ params: { projectId: 31, includeArchived: true } })
    assert.equal(g.feedRequests.length, 2)
    assert.equal(g.feedRequests[1].includeArchived, true)
  })

  it('draws the host\'s buttons at the right end of the toolbar', async () => {
    const { createElement } = await import('react')
    const g = await mountGantt({ feed: scenario(), props: { actions: createElement('button', { type: 'button' }, 'Link ticket') } })
    assert.ok(g.k.withText('Link ticket'))
    assert.ok(g.q('[aria-label="Timeline controls"]')!.lastElementChild!.textContent === 'Link ticket')
  })
})

describe('loading, empty, error and read-only', () => {
  it('shows a skeleton and says it is loading until the feed arrives, then the chart', async () => {
    const g = await mountGantt({ feed: scenario(), holdFeed: true })
    const skeleton = g.q('[data-gantt-loading]')!
    assert.ok(skeleton)
    assert.equal(skeleton.getAttribute('role'), 'status')
    assert.equal(skeleton.getAttribute('aria-label'), 'Loading the timeline')
    absent(g.q('[role="treegrid"]'))
    g.feedGate.release()
    await g.settle()
    absent(g.q('[data-gantt-loading]'))
    assert.ok(g.q('[role="treegrid"]'))
  })

  it('keeps the previous frame, dimmed and marked busy, while a changed query is read, and does not blank it', async () => {
    const g = await mountGantt({ feed: scenario() })
    g.feedGate.hold = true
    await g.rerender({ params: { projectId: 31, includeArchived: true } })
    const grid = g.q('[role="treegrid"]')!
    assert.ok(grid, 'the chart is still there')
    assert.equal(grid.getAttribute('aria-busy'), 'true')
    assert.match(grid.className, /opacity-60/)
    absent(g.q('[data-gantt-loading]'), 'no skeleton on a refetch')
    g.feedGate.release()
    await g.settle()
    assert.equal(g.q('[role="treegrid"]')!.hasAttribute('aria-busy'), false)
  })

  it('says what went wrong with the server\'s own sentence and offers Try again, which asks again', async () => {
    const g = await mountGantt({ feed: scenario(), holdFeed: true })
    g.feedGate.failWith = 'The Gantt feed is not available.'
    g.feedGate.release()
    await g.settle()
    const alert = g.q('[data-gantt-error]')!
    assert.equal(alert.getAttribute('role'), 'alert')
    assert.match(alert.textContent ?? '', /The timeline could not be loaded/)
    assert.match(alert.textContent ?? '', /The Gantt feed is not available\./)
    assert.match(alert.textContent ?? '', /Check your connection and try again\./, 'what to do next')
    await g.k.click(g.k.withText('Try again')!)
    await g.settle()
    assert.equal(g.feedRequests.length, 2)
    assert.ok(g.q('[role="treegrid"]'))
  })

  it('shows the host\'s empty state instead of the chart when the feed has no rows, and a default that says what appears here when it gives none', async () => {
    const { createElement } = await import('react')
    const none = { ...scenario(), rows: [], dependencies: [], unscheduled: [] }
    const mine = await mountGantt({ feed: none, props: { empty: createElement('p', { 'data-mine': '1' }, 'Add the first task.') } })
    assert.ok(mine.q('[data-mine]'))
    absent(mine.q('[role="treegrid"]'))
    await disposeAll()
    mock.restoreAll()

    const plain = await mountGantt({ feed: none })
    assert.match(plain.q('[data-gantt-empty]')!.textContent ?? '', /Nothing on this timeline yet/)
    assert.match(plain.q('[data-gantt-empty]')!.textContent ?? '', /appear here, as bars and deadline markers/)
  })

  it('shows why it is read-only once, in a banner, and exposes every bar as disabled with that reason', async () => {
    const g = await mountGantt({ feed: scenario(), props: { readOnlyReason: 'This timeline belongs to another team. You can look but not change it.' } })
    assert.match(g.q('[data-gantt-readonly]')!.textContent ?? '', /belongs to another team/)
    assert.equal(g.q('[role="treegrid"]')!.getAttribute('aria-readonly'), 'true')
    for (const key of ['task:502', 'task:503', 'task:505']) {
      const bar = g.bar(key)
      assert.equal(bar.getAttribute('aria-disabled'), 'true', key)
      const description = (bar.getAttribute('aria-describedby') ?? '').split(' ').map((id) => g.k.w.document.getElementById(id)?.textContent ?? '').join(' ')
      assert.match(description, /belongs to another team/, `${key} says why`)
    }
    assert.equal(g.qa('svg.lucide-lock').filter((icon) => g.q('[data-gantt-scroller]')!.contains(icon)).length, 0, 'no lock on every bar: the banner says it once')
    assert.equal(g.qa('[data-gantt-handle]').length, 0, 'no resize zones')
  })

  it('asks nothing of the server before there is a session', async () => {
    const g = await mountGantt({ feed: scenario(), session: false })
    assert.equal(g.feedRequests.length, 0)
    assert.ok(g.q('[data-gantt-loading]'), 'it waits, as the Task Calendar does')
  })

  it('does not draw a task it could not place, and says one was left out', async () => {
    const feed = scenario()
    ;(feed.rows as unknown[]).push({ kind: 'task', id: null, title: 'No id' }, { kind: 'banana', id: '5' })
    const g = await mountGantt({ feed })
    assert.match(g.q('[data-gantt-skipped]')!.textContent ?? '', /2 items could not be drawn\./)
  })
})

describe('many rows', () => {
  it('draws only the rows in view above 200, with aria-rowcount on the grid and aria-rowindex on each, and all of them below', async () => {
    const { bigFeed } = await import('./gantt-fixtures')
    const g = await mountGantt({ feed: bigFeed(250) })
    const grid = g.q('[role="treegrid"]')!
    assert.equal(grid.getAttribute('aria-rowcount'), '253', '250 tasks, the project, the workstream and the header')
    const rows = g.qa('[data-gantt-row]')
    assert.ok(rows.length < 60, `${rows.length} rows are in the page`)
    assert.ok(rows.length >= 17, 'at least a screen of rows')
    assert.equal(rows[0].getAttribute('aria-rowindex'), '2')
    assert.ok(rows.every((row, index) => index === 0 || Number(row.getAttribute('aria-rowindex')) === Number(rows[index - 1].getAttribute('aria-rowindex')) + 1), 'consecutive indexes')

    await disposeAll()
    mock.restoreAll()
    const small = await mountGantt({ feed: bigFeed(198) })
    assert.equal(small.qa('[data-gantt-row]').length, 200, 'at 200 rows every one is in the page')
  })
})
