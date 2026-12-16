import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import { item, mockList, options } from './fixtures'
import { helpers, LOOK_ONLY, ok, projectsServer, refusal, screenKit, type World } from './screen-kit'

/**
 * Support → Support Projects, the list: the real screen, scaffolds, service client and sidebar hook, in a fake browser, with a fake server behind `fetch` that filters and pages like the real one.
 * What a person sees, what the screen asks the server, what it writes into the address, and what it says when something is empty, slow, refused or not allowed.
 */

const opened: Array<Awaited<ReturnType<typeof screenKit>>> = []

async function open(world: World, kitOptions: Parameters<typeof screenKit>[0] = {}) {
  const screen = await screenKit({ respond: projectsServer(world), ...kitOptions })
  opened.push(screen)
  const { SupportProjectsListView } = await import('../../components/domain/support-projects/support-projects-list-view')
  await screen.mount(screen.k.h(SupportProjectsListView, null))
  return { ...screen, ...helpers(screen.k) }
}

afterEach(async () => {
  await disposeAll()
  for (const screen of opened.splice(0)) screen.restore()
})

const listCalls = (m: Awaited<ReturnType<typeof open>>) => m.to('GET', '/support-projects')
const lastList = (m: Awaited<ReturnType<typeof open>>) => listCalls(m)[listCalls(m).length - 1]

describe('the list: what a person sees', () => {
  it('shows each project with its organisation under the name, then its main project, manager, progress, due date, late count and open tickets', async () => {
    const m = await open({ projects: mockList() })
    assert.deepEqual(m.k.all('thead th').map((th) => th.textContent), ['Project', 'Main project', 'Manager', 'Progress', 'Due', 'Late', 'Open tickets'])
    assert.equal(m.rows().length, 5)

    const first = m.rows()[0]
    const cells = Array.from(first.querySelectorAll('td')).map((td) => (td.textContent ?? '').replace(/\s+/g, ' ').trim())
    assert.ok(cells[0].startsWith('G2G – HRMS and Task Management Implementation'), 'the name')
    assert.ok(cells[0].endsWith('Organisation A'), 'the organisation under it, in the same cell')
    assert.equal(cells[1], 'G2G')
    assert.equal(cells[2].replace(/^PS\s*/, ''), 'Priya Shah')
    assert.equal(cells[3], '2 of 11')
    assert.equal(cells[4], '31 Mar 2027')
    assert.equal(cells[5], '1 late', 'a late count says "late" to a screen reader')
    assert.equal(cells[6], '2')

    const last = Array.from(m.rows()[4].querySelectorAll('td')).map((td) => (td.textContent ?? '').replace(/\s+/g, ' ').trim())
    assert.ok(last[0].startsWith('Payroll set-up') && last[0].endsWith('Organisation E'))
    assert.equal(last[1], 'None', 'a project with no main project says so')
    assert.equal(last[3], '0 of 6')
    assert.equal(last[5], '0')
  })

  it('draws the project\'s name as a real link to its own page, so a new tab and a keyboard both work', async () => {
    const m = await open({ projects: mockList() })
    const links = m.k.all('tbody a[href]')
    assert.deepEqual(links.map((a) => a.getAttribute('href')), ['21', '22', '23', '24', '25'].map((id) => `/module/crm/support/projects/${id}`))
    assert.equal(links[0].textContent, 'G2G – HRMS and Task Management Implementation')
  })

  it('shows late as a red alert with the number, and a plain zero when nothing is late: never colour alone', async () => {
    const m = await open({ projects: mockList() })
    const lateCell = (index: number) => m.rows()[index].querySelectorAll('td')[5]
    assert.ok(lateCell(0).querySelector('svg'), 'an icon beside the number')
    assert.ok(/destructive/.test(lateCell(0).querySelector('span')!.className), 'the red ink')
    assert.ok(!lateCell(1).querySelector('svg'), 'no icon for zero')
    assert.equal(lateCell(1).textContent, '0')
  })

  it('draws the progress track only for a project that has tasks, and not as a number someone must read off a colour', async () => {
    const m = await open({ projects: [item({ id: '30', progress: { percent: 0, done: 0, total: 0 }, counts: { tasks: 0, overdue: 0, tickets_open: 0 } }), item({ id: '31' })] })
    const progress = (index: number) => m.rows()[index].querySelectorAll('td')[3]
    assert.equal(progress(0).textContent!.trim(), 'No tasks yet')
    assert.ok(!progress(0).querySelector('[aria-hidden="true"].rounded-full'), 'nothing to fill')
    const track = progress(1).querySelector('span[aria-hidden="true"]') as HTMLElement
    assert.ok(track, 'the track is there for a project with tasks')
    assert.equal((track.firstElementChild as HTMLElement).style.width, '18%')
  })

  it('says one thing in each language of the product: no id, no technical word, no snake_case on the screen', async () => {
    const m = await open({ projects: mockList() })
    const text = m.text()
    for (const banned of ['null', 'undefined', 'NaN', 'uuid', 'endpoint', 'payload', 'JSON', 'slug', 'enum', 'N/A', 'crm_', 'project_kind']) {
      assert.ok(!new RegExp(`\\b${banned}`, 'i').test(text), banned)
    }
    assert.ok(!/\b[a-z]+_[a-z]+\b/.test(text), 'no snake_case name')
    assert.ok(!/#\d+/.test(text), 'no raw id')
  })
})

describe('the list: what it asks the server, and the address', () => {
  it('asks for the first page of everything when the address says nothing', async () => {
    const m = await open({ projects: mockList() })
    assert.equal(listCalls(m).length, 1)
    const q = lastList(m).query
    assert.equal(q.get('page'), '1')
    assert.equal(q.get('per_page'), '20')
    for (const name of ['search', 'status', 'customer', 'parent', 'department']) assert.equal(q.get(name), null, name)
  })

  it('opens the view the address describes: the search, the four filters, and the boxes show them', async () => {
    const world: World = { projects: [item({ id: '21' })] }
    const m = await open(world, { search: 'q=hrms&organisation=14&main=7&department=7&status=in-progress' })
    const q = lastList(m).query
    assert.equal(q.get('search'), 'hrms')
    assert.equal(q.get('customer'), '14')
    assert.equal(q.get('parent'), '7')
    assert.equal(q.get('department'), '7')
    assert.equal(q.get('status'), 'IN PROGRESS', 'the server\'s own spelling, not the address\'s')
    assert.equal(m.select('Organisation')!.value, '14')
    assert.equal(m.select('Main project')!.value, '7')
    assert.equal(m.select('Department')!.value, '7')
    assert.equal(m.select('Status')!.value, 'in-progress')
    assert.equal((m.k.one('input[aria-label="Search Support Projects"]') as HTMLInputElement).value, 'hrms')
    assert.equal(m.rows().length, 1)
  })

  it('writes a filter into the address and asks again, on the first page, and shows the narrowed list', async () => {
    const m = await open({ projects: mockList() })
    await m.setValue(m.select('Status')!, 'completed')
    await m.k.tick(60)
    assert.equal(m.router.lastSearch(), 'status=completed')
    assert.equal(lastList(m).query.get('status'), 'COMPLETED')
    assert.equal(lastList(m).query.get('page'), '1')

    await m.setValue(m.select('Status')!, 'in-progress')
    await m.setValue(m.select('Organisation')!, '15')
    await m.k.tick(60)
    assert.equal(m.router.lastSearch(), 'organisation=15&status=in-progress')
    assert.equal(lastList(m).query.get('customer'), '15')
    assert.equal(m.rows().length, 1)
    says(m.rows()[0].textContent, 'G2G – Task Management rollout')
  })

  it('writes the search into the address once typing pauses, and asks once, not once per key', async () => {
    const m = await open({ projects: mockList() })
    const box = m.k.one('input[aria-label="Search Support Projects"]')!
    await m.setValue(box, 'p')
    await m.setValue(box, 'pay')
    await m.setValue(box, 'payroll')
    assert.equal(listCalls(m).length, 1, 'nothing is sent while typing')
    await m.k.tick(400)
    assert.equal(listCalls(m).length, 2, 'one request after the pause')
    assert.equal(lastList(m).query.get('search'), 'payroll')
    assert.equal(m.router.lastSearch(), 'q=payroll')
    assert.equal(m.rows().length, 1)
    says(m.rows()[0].textContent, 'Payroll set-up')
  })

  it('offers "Clear filters", with how many are on, and clears the address and the boxes', async () => {
    const m = await open({ projects: mockList() }, { search: 'organisation=14&status=in-progress' })
    const clear = m.button('Clear filters (2)')
    assert.ok(clear, 'the button says how many filters are on')
    await m.press(clear, 60)
    assert.equal(m.router.lastSearch(), '')
    assert.equal(m.select('Organisation')!.value, '')
    assert.equal(m.select('Status')!.value, '')
    assert.equal(m.button('Clear filters (2)'), null)
    assert.equal(m.rows().length, 5)
  })

  it('names an organisation the address chose even when the server\'s first fifty do not list it, and never shows its number', async () => {
    const outside = [item({ id: '40', customer: { id: '99', name: 'Organisation Z' } })]
    const m = await open({ projects: outside }, { search: 'organisation=99' })
    const box = m.select('Organisation')!
    assert.equal(box.value, '99')
    assert.equal(box.options[box.selectedIndex].textContent, 'Organisation Z')
    assert.ok(!m.text().includes('#99'))
  })

  it('hides the Department filter for a company with no departments', async () => {
    const flat = await open({ projects: mockList(), options: options({ departments: [] }) })
    assert.equal(flat.select('Department'), null)
    assert.ok(flat.select('Organisation') && flat.select('Main project') && flat.select('Status'))
  })

  it('pages: says how many there are, which page this is, and Next and Previous write the page into the address', async () => {
    const many = Array.from({ length: 45 }, (_, i) => item({ id: String(100 + i), name: `Project ${i + 1}` }))
    const m = await open({ projects: many })
    says(m.text(), '45 Support Projects')
    says(m.text(), 'Page 1 of 3')
    assert.equal(m.rows().length, 20)
    assert.ok(m.button('Previous')!.hasAttribute('disabled'), 'nothing before page 1')

    await m.press(m.button('Next'), 60)
    assert.equal(m.router.lastSearch(), 'page=2')
    assert.equal(lastList(m).query.get('page'), '2')
    says(m.text(), 'Page 2 of 3')
    await m.press(m.button('Next'), 60)
    says(m.text(), 'Page 3 of 3')
    assert.equal(m.rows().length, 5)
    assert.ok(m.button('Next')!.hasAttribute('disabled'), 'nothing after the last page')
  })

  it('draws no pager for a list that fits on one page, and says "1 Support Project" in the singular', async () => {
    const m = await open({ projects: [item({ id: '21' })] })
    says(m.text(), '1 Support Project')
    assert.ok(!/Page 1 of/.test(m.text()))
    assert.equal(m.button('Next'), null)
  })
})

describe('the list: empty, slow, refused, and not allowed', () => {
  it('teaches the next step when there is nothing yet, with the one button that does it', async () => {
    const m = await open({ projects: [] })
    says(m.text(), 'No Support Projects yet')
    says(m.text(), 'Create one for a customer to plan its tasks, link its tickets and see its timeline in one place.')
    assert.equal(m.buttons('New Support Project').length, 2, 'the header button and the one in the empty state')
    assert.equal(m.k.all('table').length, 0, 'no empty table')
  })

  it('says it differently, and offers no button, to a person who may only look', async () => {
    const m = await open({ projects: [] }, { projects: LOOK_ONLY })
    says(m.text(), 'No Support Projects yet')
    says(m.text(), 'Support Projects you can see will appear here once someone with access has created one.')
    assert.equal(m.buttons('New Support Project').length, 1, 'only the (disabled) header button')
    assert.ok(m.button('New Support Project')!.hasAttribute('disabled'))
  })

  it('says a filter matched nothing, and offers to clear it, when the list is empty because of the filters', async () => {
    const m = await open({ projects: mockList() }, { search: 'q=zzzz' })
    says(m.text(), 'No Support Project matches')
    assert.ok(!m.text().includes('No Support Projects yet'), 'not the same words as an empty list')
    await m.press(m.button('Clear filters'), 60)
    assert.equal(m.router.lastSearch(), '')
    assert.equal(m.rows().length, 5)
  })

  it('shows a skeleton of the table while the first answer is on its way, and the rows when it comes', async () => {
    let release: () => void = () => undefined
    const m = await open({
      projects: mockList(),
      answers: { 'GET /support-projects': () => new Promise((resolve) => { release = () => resolve(ok({ projects: mockList(), pagination: { current_page: 1, last_page: 1, per_page: 20, total: 5 } })) }) },
    })
    assert.equal(m.k.all('.animate-pulse').length > 5, true, 'skeleton blocks')
    says(m.k.one('[role="status"]')!.textContent, 'Loading Support Projects')
    assert.equal(m.k.one('[aria-busy="true"]') !== null, true)
    assert.ok(m.k.all('thead th').length === 7, 'the header is already there, so nothing jumps when the rows arrive')
    await m.k.act(async () => { release() })
    await m.k.tick(40)
    assert.equal(m.k.all('.animate-pulse').length, 0)
    assert.equal(m.rows().length, 5)
    absent(m.k.one('[aria-busy="true"]'), 'not busy any more')
  })

  it('keeps the rows on screen, dimmed, while a changed filter is on its way, instead of blanking the table', async () => {
    let release: () => void = () => undefined
    let calls = 0
    const m = await open({
      projects: mockList(),
      answers: {
        'GET /support-projects': () => {
          calls += 1
          if (calls === 1) return ok({ projects: mockList(), pagination: { current_page: 1, last_page: 1, per_page: 20, total: 5 } })
          return new Promise((resolve) => { release = () => resolve(ok({ projects: [item({ id: '23' })], pagination: { current_page: 1, last_page: 1, per_page: 20, total: 1 } })) })
        },
      },
    })
    await m.setValue(m.select('Status')!, 'at-risk')
    await m.k.tick(30)
    const frame = m.k.one('[aria-busy="true"]')!
    assert.ok(frame, 'busy')
    assert.match(frame.className, /\bopacity-60\b/, 'dimmed')
    assert.equal(m.rows().length, 5, 'the previous rows are still there')
    assert.equal(m.k.all('.animate-pulse').length, 0, 'no skeleton once there are rows')
    await m.k.act(async () => { release() })
    await m.k.tick(40)
    assert.equal(m.rows().length, 1)
    absent(m.k.one('[aria-busy="true"]'), 'settled')
  })

  it('says what went wrong in the server\'s own words, tells the person what to do, and Retry asks again', async () => {
    let calls = 0
    const m = await open({
      projects: mockList(),
      answers: { 'GET /support-projects': () => { calls += 1; return calls === 1 ? refusal(403, 'You do not have the right to see Support Projects.') : ok({ projects: mockList(), pagination: { current_page: 1, last_page: 1, per_page: 20, total: 5 } }) } },
    })
    says(m.text(), 'This could not be loaded')
    says(m.text(), 'You do not have the right to see Support Projects.')
    assert.equal(m.rows().length, 0)
    await m.press(m.button('Retry'), 60)
    assert.equal(calls, 2)
    assert.equal(m.rows().length, 5)
    assert.ok(!m.text().includes('This could not be loaded'))
  })

  it('says to check the connection when the server cannot be reached, and never "Failed to fetch"', async () => {
    const m = await open({ projects: mockList(), answers: { 'GET /support-projects': () => { throw new TypeError('Failed to fetch') } } })
    says(m.text(), 'We could not reach the server. Check your connection, then try again.')
    assert.ok(!/Failed to fetch/.test(m.text()))
    assert.ok(m.button('Retry'))
  })

  it('does not show a status code for a refusal that had no words of its own', async () => {
    const m = await open({ projects: mockList(), answers: { 'GET /support-projects': () => ({ __status: 500, status: 0 }) } })
    says(m.text(), 'The Support Projects could not be loaded.')
    assert.ok(!/API Error|500/.test(m.text()))
  })

  it('draws the create button disabled, with the reason beside it, for a person who may only look, and does nothing when it is pressed', async () => {
    const m = await open({ projects: mockList() }, { projects: LOOK_ONLY })
    const add = m.button('New Support Project')!
    assert.ok(add.hasAttribute('disabled'))
    assert.match(add.getAttribute('title') ?? '', /You can look at Support Projects but not create one/)
    const reason = m.k.w.document.getElementById(add.getAttribute('aria-describedby')!)!
    says(reason.textContent, 'Ask an administrator for the right to add.')
    await m.press(add)
    absent(m.k.one('[role="dialog"]'), 'no panel opened')
  })

  it('draws it enabled for a person who may add, and opens the panel with a press', async () => {
    const m = await open({ projects: mockList() })
    const add = m.button('New Support Project')!
    assert.ok(!add.hasAttribute('disabled'))
    assert.equal(add.getAttribute('title'), null)
    await m.press(add, 80)
    const panel = m.k.one('[role="dialog"]')!
    assert.ok(panel, 'the side panel')
    says(panel.textContent, 'New Support Project')
  })

  it('treats a person with no row for Support Projects as not allowed to add', async () => {
    const m = await open({ projects: mockList() }, { projects: null })
    assert.ok(m.button('New Support Project')!.hasAttribute('disabled'))
  })
})

describe('the list: moving around, and the states a keyboard and a pointer see', () => {
  it('opens the project\'s page for a click anywhere on its row, but leaves the name\'s own link alone', async () => {
    const m = await open({ projects: mockList() })
    const cell = m.rows()[1].querySelectorAll('td')[2]
    await m.press(cell, 20)
    assert.equal(m.router.written[m.router.written.length - 1], '/module/crm/support/projects/22')
    const before = m.router.written.length
    // jsdom cannot navigate; a real browser would, so the click's default is cancelled once Next's own link handler has seen it.
    m.k.w.document.addEventListener('click', (event: Event) => event.preventDefault(), { once: true })
    await m.k.act(async () => { m.rows()[2].querySelector('a')!.dispatchEvent(new m.k.w.MouseEvent('click', { bubbles: true, cancelable: true })) })
    assert.ok(m.router.written.length <= before + 1, 'one navigation for the link, not two')
  })

  it('has a visible focus state, a hover state and a pointer on everything a person can press', async () => {
    const m = await open({ projects: mockList() })
    assert.match(m.k.one('tbody a')!.className, /focus-visible:ring/)
    assert.match(m.rows()[0].className, /hover:bg-muted/)
    assert.match(m.rows()[0].className, /cursor-pointer/)
    assert.match(m.button('New Support Project')!.className, /focus-visible:ring/)
    assert.match(m.select('Status')!.className, /focus-visible:ring/)
    assert.match(m.k.one('input[aria-label="Search Support Projects"]')!.className, /focus-visible:ring/)
  })

  it('names every control for a screen reader: each filter, the search box, the table, and the pager buttons', async () => {
    const m = await open({ projects: Array.from({ length: 45 }, (_, i) => item({ id: String(100 + i) })) })
    for (const label of ['Organisation', 'Main project', 'Department', 'Status']) assert.ok(m.select(label), label)
    assert.ok(m.k.one('input[aria-label="Search Support Projects"]'))
    assert.ok(m.k.one('table[aria-label="Support Projects"]'))
    assert.ok(m.button('Next') && m.button('Previous'))
  })

  it('stands in no accessibility rule that markup alone can decide: names, roles, labels, table structure', async () => {
    const m = await open({ projects: mockList() })
    assert.deepEqual(await axeViolations(m.k.w.document.body), [])
  })

  it('keeps the list scrollable sideways on a narrow screen instead of squeezing the columns', async () => {
    const m = await open({ projects: mockList() })
    assert.match(m.k.one('table')!.parentElement!.parentElement!.className, /overflow-x-auto/)
    assert.match(m.k.one('table')!.className, /min-w-\[56rem\]/)
  })
})
