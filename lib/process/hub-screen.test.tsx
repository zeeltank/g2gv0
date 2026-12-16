import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { catalog as catalogFixture, summary } from './fixtures'
import { mountWorld, says, type World } from './screen-kit'

/**
 * The hub in a fake browser, with a fake server that filters and pages like the real one: what a first-time person sees, what the table says, what each choice asks of the
 * server, and what happens when the server says no. The vocabulary of CONTRACT section 1 is asserted on everything that is drawn.
 */

async function mountHub(world: World, props: Record<string, unknown> = {}, search = '') {
  const m = await mountWorld(world, search)
  const { ProcessHub } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true, importDelayMs: 0, ...props })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  const listCalls = () => m.calls.filter((call) => call.method === 'GET' && call.path === '/process-builder/processes')

  return { ...m, listCalls }
}

describe('the keyboard', () => {
  afterEach(disposeAll)

  it('puts the focus back on the button that opened the New process sheet when the sheet is closed', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, name: 'Existing' })] })
    const open = m.button('New process')!
    open.focus()
    await m.press(open)
    await m.k.tick(30)
    assert.ok(m.dialog() !== null, 'the sheet is open')
    await m.press(m.button('Cancel'))
    await m.k.tick(30)
    await m.k.tick(30)

    assert.ok(m.dialog() === null, 'the sheet is closed')
    assert.ok(document.activeElement === open, `the focus is on "${document.activeElement?.textContent ?? document.activeElement?.tagName}", not on the button that opened the sheet`)
  })
})

const many = (count: number) => Array.from({ length: count }, (_value, index) => summary({ id: index + 1, name: `Process ${String(index + 1).padStart(2, '0')}` }))

describe('the hub the first time', () => {
  afterEach(disposeAll)

  it('offers one button and three templates that fit the module in view, and does not say again what the page header says', async () => {
    const m = await mountHub({ processes: [] }, { scope: 'module', moduleKey: 'hrms' })

    says(m.text(), 'No processes yet')
    assert.equal(m.text().includes('A process is a list of steps'), false, 'the page header says what a process is: the empty state does not say it a second time')
    assert.equal(m.k.all('button').filter((b) => m.nameOf(b) === 'New process').length, 1, 'one primary button, not two')
    assert.deepEqual(m.k.all('section li p.truncate').map((p) => p.textContent), ['New joiner onboarding', 'Exit interview', 'Yearly review'], 'the three that fit HRMS, and not the one for Task management')
    assert.ok(m.k.all('button').some((b) => m.nameOf(b) === 'Use this template: New joiner onboarding'), 'expected: m.k.all("button").some((b) => m.nameOf(b) === "Use this template: N...')
    assert.ok(m.k.one('[role="tablist"]') === null, 'nothing else: no tabs, no table, no filters')
    assert.ok(m.k.one('table') === null, 'expected: m.k.one("table") === null')
    m.assertVocabulary()
  })

  it('asked the server for the module\'s processes as the tab wrote the module', async () => {
    const m = await mountHub({ processes: [] }, { scope: 'module', moduleKey: 'hrms' })

    assert.equal(m.listCalls()[0].query.get('scope'), 'module')
    assert.equal(m.listCalls()[0].query.get('module'), 'hrms')
  })

  it('a person the SERVER says may not add a process in any place is shown no New process button, with or without processes (the page itself cannot know)', async () => {
    const none = { view: true, add: false, edit: false, delete: false }
    const base = catalogFixture()
    // the payload as the server writes it (organization {..., can}, department_can, each module's can), not as the reader hands it on
    const viewOnly = { ...base, organization: { label: 'Whole organisation', process_count: 1, can: none }, department_can: none, modules: base.modules.map((module) => ({ ...module, can: none })) }
    const empty = await mountHub({ processes: [], catalog: viewOnly })
    assert.ok(empty.button('New process') === null, 'expected: empty.button("New process") === null')
    disposeAll()

    const listed = await mountHub({ processes: many(3), catalog: viewOnly })
    assert.ok(listed.button('New process') === null, 'expected: listed.button("New process") === null')
    assert.equal(listed.k.all('table tbody tr').length, 3, 'the list is still there to read')
    disposeAll()

    const mayAdd = await mountHub({ processes: many(3) })
    assert.ok(mayAdd.button('New process') !== null, 'expected: mayAdd.button("New process") !== null')
  })

  it('a person who may not make processes is told so, and is shown no button and no starters', async () => {
    const m = await mountHub({ processes: [] }, { canManage: false })

    says(m.text(), 'Ask someone who manages processes to make the first one.')
    assert.ok(m.button('New process') === null, 'expected: m.button("New process") === null')
    assert.equal(m.k.all('section li').length, 0)
  })
})

describe('a person who may only read is told so once, quietly', () => {
  afterEach(disposeAll)

  const none = { view: true, add: false, edit: false, delete: false }
  /** The catalogue as the server writes it (`organization {..., can}`, `department_can`, each module's `can`) when the person may not add a process in any place. */
  const viewOnlyCatalog = () => {
    const base = catalogFixture()

    return { ...base, organization: { label: 'Whole organisation', process_count: 1, can: none }, department_can: none, modules: base.modules.map((module) => ({ ...module, can: none })) }
  }

  it('shows a muted "View only" where the New process button would be, and no button', async () => {
    const m = await mountHub({ processes: many(3), catalog: viewOnlyCatalog() })
    const badges = m.k.all('div').filter((el) => el.children.length === 0 && (el.textContent ?? '').trim() === 'View only')

    assert.equal(badges.length, 1, 'once')
    assert.ok(m.button('New process') === null, 'no New process button')
    assert.ok(badges[0].parentElement!.contains(m.input('Search processes')), 'in the toolbar, with the search and the filters')
    assert.ok(badges[0].className.split(/\s+/).includes('bg-muted'), 'muted, not an alert')
    assert.equal(m.k.all('table tbody tr').length, 3, 'the list is still there to read')
    m.assertVocabulary()
  })

  it('says nothing to a person who may add, and shows them the button', async () => {
    const m = await mountHub({ processes: many(3) })

    assert.equal(m.text().includes('View only'), false)
    assert.ok(m.button('New process') !== null, 'the New process button is there')
  })

  it('says it too when the page itself says they may not manage processes, since there is no button then either', async () => {
    const m = await mountHub({ processes: many(3) }, { canManage: false })

    assert.ok(m.button('New process') === null, 'no New process button')
    assert.equal(m.text().split('View only').length - 1, 1)
  })

  it('says nothing until the catalogue has answered, and then says it', async () => {
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const m = await mountWorld({ processes: many(3), answers: { 'GET /catalog': () => held } })
    const { ProcessHub } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true, importDelayMs: 0 })))
    for (let i = 0; i < 3; i += 1) await m.k.tick(30)

    assert.equal(m.text().includes('View only'), false, 'nothing is known yet')
    release(viewOnlyCatalog())
    for (let i = 0; i < 3; i += 1) await m.k.tick(30)

    says(m.text(), 'View only')
    assert.ok(m.button('New process') === null, 'no New process button')
  })
})

describe('the table', () => {
  afterEach(disposeAll)

  it('is one table: name, where, group, steps, running, status, updated; a row says what it is in words', async () => {
    const m = await mountHub({ processes: [summary({ id: 7, name: 'Onboard a new joiner', status: 'active', step_count: 5, running_runs: 2, current_version: 3 }), summary({ id: 8, name: 'Exit interview', scope_type: 'department', department_name: 'Finance', submodule_label: null, module_label: null, module_key: null, group_key: null, group_label: null, step_count: 1, running_runs: 0 })] })

    assert.deepEqual(m.k.all('th').map((th) => th.textContent), ['Name', 'Where', 'Group', 'Steps', 'Running', 'Status', 'Updated'])
    const [first, second] = m.k.all('tbody tr')
    says(first.textContent!, 'Onboard a new joiner')
    says(first.textContent!, 'HRMS › Recruitment')
    says(first.textContent!, 'Onboarding')
    says(first.textContent!, 'Published')
    const cells = (row: Element) => Array.from(row.querySelectorAll('td')).map((cell) => (cell.textContent ?? '').trim())
    assert.equal(cells(first)[3], '5 steps', 'how big it is, said in words')
    assert.ok(first.querySelector('[role="img"]') === null, 'and no row of grey ticks, which says nothing the number does not')
    says(second.textContent!, 'Department: Finance')
    says(second.textContent!, 'No group')
    assert.equal(cells(second)[3], '1 step')
    assert.equal(m.k.all('a').find((a) => a.textContent === 'Onboard a new joiner')!.getAttribute('href'), '/platform-services/add-process/7')
    m.assertVocabulary()
  })

  it('carries the module a tab is pinned to in the link to a process, so the way back is the same tab', async () => {
    const m = await mountHub({ processes: [summary({ id: 7 })] }, { scope: 'module', moduleKey: 'hrms' })

    assert.equal(m.k.all('tbody a')[0].getAttribute('href'), '/platform-services/add-process/7?module=hrms')
  })

  it('lets a very long name take two lines and still carries all of it', async () => {
    const long = 'Onboarding for a new joiner who is also a contractor and a visiting lecturer '.repeat(3).trim()
    const m = await mountHub({ processes: [summary({ id: 7, name: long })] })
    const link = m.k.all('tbody a')[0]

    assert.equal(link.getAttribute('title'), long)
    assert.deepEqual(['line-clamp-2', 'break-words'].filter((name) => link.classList.contains(name)), ['line-clamp-2', 'break-words'], 'two lines, and a long word breaks')
    assert.equal(link.classList.contains('truncate'), false, 'never one clipped line: on a phone it is the only place the whole name is')
  })

  it('names a template as one', async () => {
    const m = await mountHub({ processes: [summary({ is_template: true })] })

    says(m.k.all('tbody tr')[0].textContent!, 'Template')
  })
})

describe('searching, filtering and paging are the server\'s job', () => {
  afterEach(disposeAll)

  it('a search asks the server for it, from page 1, after typing pauses', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, name: 'Onboarding' }), summary({ id: 2, name: 'Offboarding' }), summary({ id: 3, name: 'Yearly review' })] })
    await m.setValue(m.input('Search processes')!, 'boarding')
    await m.k.tick(400)
    await m.k.tick(30)

    assert.equal(m.listCalls().at(-1)!.query.get('q'), 'boarding')
    assert.deepEqual(m.k.all('tbody tr').map((row) => row.querySelector('a')!.textContent), ['Onboarding', 'Offboarding'])
  })

  it('choosing a place in the column asks for exactly that place', async () => {
    const m = await mountHub({ processes: [summary({ id: 1 }), summary({ id: 2, submodule_key: 'hrit-solutions/leave', submodule_label: 'Leave', name: 'Leave approval' })] })
    const nav = m.k.one('nav[aria-label="Where"]')!
    await m.press(m.buttons(nav).find((b) => (b.textContent ?? '').startsWith('HRMS') && !b.getAttribute('aria-label')))
    await m.press(m.buttons(nav).find((b) => (b.textContent ?? '').startsWith('Leave')))

    const last = m.listCalls().at(-1)!
    assert.deepEqual([last.query.get('scope'), last.query.get('module'), last.query.get('submodule')], ['module', 'hrit-solutions', 'hrit-solutions/leave'])
    assert.deepEqual(m.k.all('tbody tr').map((row) => row.querySelector('a')!.textContent), ['Leave approval'])
    assert.equal(nav.querySelector('[aria-current="true"]')!.textContent!.startsWith('Leave'), true, 'the current place is marked')
  })

  it('a status chip narrows to published processes', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, status: 'active', name: 'Live one' }), summary({ id: 2, status: 'draft', name: 'Draft one' })] })
    await m.press(m.k.all('label').find((label) => label.textContent === 'Published')!.querySelector('input'))

    assert.equal(m.listCalls().at(-1)!.query.get('status'), 'active')
    assert.deepEqual(m.k.all('tbody tr').map((row) => row.querySelector('a')!.textContent), ['Live one'])
  })

  it('a group is chosen from a searchable list and asked for by its key', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, group_key: 'u_vendor_checks', group_label: 'Vendor checks', name: 'Vendor audit' }), summary({ id: 2, name: 'Other' })] })
    await m.choose('Filter by group', 'Vendor checks')

    assert.equal(m.listCalls().at(-1)!.query.get('group'), 'u_vendor_checks')
    assert.deepEqual(m.k.all('tbody tr').map((row) => row.querySelector('a')!.textContent), ['Vendor audit'])
  })

  it('pages: 25 to a page, the next page is asked for, and the range is said', async () => {
    const m = await mountHub({ processes: many(30) })

    assert.equal(m.k.all('tbody tr').length, 25)
    says(m.text(), '1 to 25 of 30')
    assert.equal(m.button('Previous')!.hasAttribute('disabled'), true)
    await m.press(m.button('Next'))

    assert.equal(m.listCalls().at(-1)!.query.get('page'), '2')
    assert.equal(m.k.all('tbody tr').length, 5)
    says(m.text(), '26 to 30 of 30')
    assert.equal(m.button('Next')!.hasAttribute('disabled'), true)
  })

  it('when nothing matches it says so and offers to clear the filters', async () => {
    const m = await mountHub({ processes: [summary({ id: 1 })] })
    await m.press(m.k.all('label').find((label) => label.textContent === 'Archived')!.querySelector('input'))

    says(m.text(), 'No process matches')
    await m.press(m.button('Clear the filters'))
    assert.equal(m.k.all('tbody tr').length, 1)
  })
})

describe('when something goes wrong', () => {
  afterEach(disposeAll)

  it('a list that could not be loaded says so and Retry asks again', async () => {
    let fail = true
    const m = await mountHub({ processes: [summary({ id: 1, name: 'Back again' })], answers: { 'GET /processes': () => (fail ? { __status: 500, message: 'The server fell over.' } : { rows: [summary({ id: 1, name: 'Back again' })], total: 1, page: 1, per_page: 25, has_more: false }) } })

    says(m.text(), 'The processes could not be loaded')
    says(m.text(), 'The server fell over.')
    fail = false
    await m.press(m.button('Retry'))
    assert.deepEqual(m.k.all('tbody tr').map((row) => row.querySelector('a')!.textContent), ['Back again'])
  })

  it('a person with no right is told so in a plain notice with the way to My tasks, and with no Retry that could not help', async () => {
    const m = await mountHub({ answers: { 'GET /processes': { __status: 403, message: 'No.' }, 'GET /catalog': { __status: 403, message: 'No.' } } })

    says(m.text(), 'You do not have access to the Process builder')
    assert.ok(m.button('Retry') === null, 'no Retry: asking again would get the same answer')
    says(m.k.one('[role="status"]')?.textContent ?? '', 'You do not have access to the Process builder')
    assert.equal(m.k.one('a[href="/module/task-management/my-tasks"]')?.textContent, 'Go to My tasks', 'the one place they can always go')
    assert.ok(m.k.one('h1, h2, h3') === null, 'no heading: a person who may not look is not shown an empty room')
    assert.ok(m.k.one('[class*="border-dashed"]') === null, 'and no dashed box that says there is nothing here')
    m.assertVocabulary()
  })

  it('shows a skeleton while it loads, not an empty table, and the table when the answer lands', async () => {
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const m = await mountWorld({ processes: [summary()], answers: { 'GET /processes': () => held } })
    const { ProcessHub } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true })))
    await m.k.tick(30)

    assert.ok(m.k.one('[aria-label="Loading processes"]'), 'the loading state is drawn while the answer is held back')
    assert.ok(m.k.one('table') === null, 'expected: m.k.one("table") === null')

    release({ rows: [summary()], total: 1, page: 1, per_page: 25, has_more: false })
    await m.k.tick(30)
    await m.k.tick(30)

    assert.ok(m.k.one('[aria-label="Loading processes"]') === null, 'expected: m.k.one("[aria-label="Loading processes"]") === null')
    assert.equal(m.k.all('tbody tr').length, 1)
  })
})

describe('steps waiting for my role', () => {
  afterEach(disposeAll)

  const waiting = { run_id: 90, node_key: 's2', step_title: 'Review the offer', process_name: 'Hiring', run_name: null, subject_label: 'Asha Verma', role_label: 'HR manager', due_at: null }

  it('is drawn only when there is something, and Take this step takes it', async () => {
    const empty = await mountHub({ processes: [summary()], queue: [] })
    assert.equal(empty.text().includes('Waiting for my role'), false)
    await disposeAll()

    const m = await mountHub({ processes: [summary()], queue: [waiting] })
    says(m.text(), 'Waiting for my role')
    says(m.text(), 'Review the offer')
    says(m.text(), 'Hiring · Asha Verma · For HR manager')
    await m.press(m.button('Take this step: Review the offer'))

    const claim = m.calls.find((call) => call.method === 'POST')!
    assert.equal(claim.path, '/process-builder/runs/90/steps/s2/claim')
    says(m.text(), 'You took “Review the offer”.')
    assert.equal(m.calls.filter((call) => call.path === '/process-builder/queue').length, 2, 'the queue is read again')
  })

  it('says what was taken for a few seconds and then lets go of it, so it does not sit above the list for ever', async () => {
    const { NOTICE_MS } = await import('../../components/domain/process/use-notice')
    const m = await mountHub({ processes: [summary()], queue: [waiting] })
    await m.press(m.button('Take this step: Review the offer'))

    says(m.text(), 'You took “Review the offer”.')
    await m.k.tick(NOTICE_MS + 400)
    assert.equal(m.text().includes('You took'), false, 'about six seconds later it has cleared itself')
  })

  it('a failed take says why and keeps the step on the list', async () => {
    const m = await mountHub({ processes: [summary()], queue: [waiting], answers: { 'POST /runs/90/steps/s2/claim': { __status: 422, message: 'Somebody else took it.' } } })
    await m.press(m.button('Take this step: Review the offer'))

    says(m.text(), 'Somebody else took it.')
    says(m.text(), 'Review the offer')
  })

  it('is not asked for in a department\'s own list', async () => {
    const m = await mountHub({ processes: [summary({ scope_type: 'department', department_id: 12 })] }, { scope: 'department', departmentId: 12 })

    assert.equal(m.calls.some((call) => call.path === '/process-builder/queue'), false)
    assert.equal(m.listCalls()[0].query.get('department'), '12')
  })
})

describe('the toolbar and the places', () => {
  afterEach(disposeAll)

  it('puts the search, the filters and the New process button above the places, across the whole width, and the table beside the places', async () => {
    const m = await mountHub({ processes: [summary({ id: 1 })] })
    const nav = m.k.one('nav[aria-label="Where"]')!
    const grid = nav.parentElement!

    for (const control of [m.input('Search processes')!, m.button('New process')!]) {
      assert.ok(!grid.contains(control), 'the control is not inside the grid that holds the places and the table')
      assert.ok((control.compareDocumentPosition(nav) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0, 'and it comes before the places')
    }
    assert.ok(grid.contains(m.k.one('table')!), 'the table is next to the places')
  })

  it('puts New process first where the toolbar wraps (a phone), and last, at the right, on a wide screen', async () => {
    const m = await mountHub({ processes: [summary({ id: 1 })] })
    const create = m.button('New process')!

    assert.deepEqual(['order-first', 'sm:order-none', 'sm:ml-auto', 'w-full', 'sm:w-auto'].filter((name) => create.classList.contains(name)), ['order-first', 'sm:order-none', 'sm:ml-auto', 'w-full', 'sm:w-auto'])
  })
})

describe('the Where column', () => {
  afterEach(disposeAll)

  const headings = (m: Awaited<ReturnType<typeof mountHub>>) => m.k.all('th').map((th) => th.textContent)

  it('is left out of a department’s own list, where every row would say the same place', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, scope_type: 'department', department_id: 12, department_name: 'People operations' })] }, { scope: 'department', departmentId: 12 })

    assert.deepEqual(headings(m), ['Name', 'Group', 'Steps', 'Running', 'Status', 'Updated'])
    assert.equal(m.k.all('tbody tr')[0].textContent!.includes('People operations'), false, 'and the row does not say it under the name either')
  })

  it('is left out of a module tab that has no parts to tell apart, and kept on one that has', async () => {
    const plain = await mountHub({ processes: [summary({ id: 1, module_key: 'task-management', module_label: 'Task management', submodule_key: null, submodule_label: null })] }, { scope: 'module', moduleKey: 'task' })
    assert.deepEqual(headings(plain), ['Name', 'Group', 'Steps', 'Running', 'Status', 'Updated'], 'Task management has no parts')
    await disposeAll()

    const parts = await mountHub({ processes: [summary({ id: 1 })] }, { scope: 'module', moduleKey: 'hrms' })
    assert.deepEqual(headings(parts), ['Name', 'Where', 'Group', 'Steps', 'Running', 'Status', 'Updated'], 'HRMS has Recruitment and Leave')
  })
})

describe('a row of the table', () => {
  afterEach(disposeAll)

  const cellOf = (row: Element, index: number) => (row.querySelectorAll('td')[index].textContent ?? '').trim()

  it('says how big the process is in words, with no row of ticks, and says so when it has no steps at all', async () => {
    const m = await mountHub({ processes: [summary({ id: 1, name: 'Four steps', step_count: 4 }), summary({ id: 2, name: 'Empty one', step_count: 0 })] })
    const [four, none] = m.k.all('tbody tr')

    assert.equal(cellOf(four, 3), '4 steps')
    assert.equal(cellOf(none, 3), 'No steps yet')
    assert.equal(m.k.all('tbody [role="img"]').length, 0, 'no picture of steps in any row')
  })

  it('opens the process from anywhere on the row, not only from its name', async () => {
    const m = await mountHub({ processes: [summary({ id: 7 })] })
    await m.press(m.k.all('tbody tr')[0].querySelectorAll('td')[5])

    assert.deepEqual(m.router.written, ['/platform-services/add-process/7'], 'a click on the status opens it')
  })

  it('says where it belongs, its group and its size under the name, whole and one to a line, where the columns do not fit', async () => {
    const m = await mountHub({ processes: [summary({ id: 7, step_count: 3 })] })
    const lines = Array.from(m.k.one('tbody tr td')!.querySelectorAll('.md\\:hidden p'))

    assert.deepEqual(lines.map((line) => line.textContent), ['HRMS › Recruitment', 'Onboarding', '3 steps'])
    assert.equal(lines.some((line) => line.classList.contains('truncate')), false, 'a place cut to three letters says nothing')
  })
})
