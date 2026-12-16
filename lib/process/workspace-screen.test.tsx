import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { detail, edgeRow, linearGraph, run, stepRow } from './fixtures'
import { mountWorld, says, type World } from './screen-kit'
import type { ProcessDetail, VersionRow } from './types'

/**
 * The workspace in a fake browser: the step list as the one editor (add, reorder by button and by drag, who and when in a drawer, ways out of a decision), the problems list
 * that blocks Publish, what Publish shows, what a save sends, and what a stale save says. Each test names the behaviour it proves; the vocabulary is asserted throughout.
 */

const PEOPLE = {
  list: async () => [
    { id: 41, name: 'Priya Shah', hint: 'HR' },
    { id: 42, name: 'Ravi Nair', hint: null },
  ],
}
const DOCUMENTS = { list: async () => ({ sops: [{ id: 3, title: 'Leave procedure document' }], policies: [], rules: [] }) }

const TITLES = ['Collect documents', 'Set up a laptop', 'Welcome call']

const version = (over: Partial<VersionRow> = {}): VersionRow => ({
  version: 1, is_current: true, created_at: '2026-12-10T06:00:00Z', created_by_name: 'Priya Shah', name: 'Onboard a new joiner',
  steps: linearGraph(TITLES).steps, edges: linearGraph(TITLES).edges, changes: null, summary: null, ...over,
})

/** A version as the server writes it: `changes` is an object with its own sentence in `summary` and the lists the comparison found. */
const wireVersion = (over: Record<string, unknown> & { version: number }, summary: string) => ({
  is_current: false, created_at: '2026-12-10T06:00:00Z', created_by_name: 'Priya Shah', name: 'Onboard a new joiner', steps: linearGraph(TITLES).steps, edges: linearGraph(TITLES).edges,
  changes: { summary, steps_added: [], steps_removed: [], steps_changed: [], connections_added: [], connections_removed: [] }, ...over,
})

async function openWorkspace(over: Partial<World> = {}, process: Partial<ProcessDetail> = {}, props: Record<string, unknown> = {}) {
  const world: World = { details: { 7: detail({ id: 7, name: 'Onboard a new joiner', ...process }, TITLES) }, versions: { 7: [version()] }, ...over }
  const m = await mountWorld(world, '', '/platform-services/add-process/7')
  const { ProcessWorkspace } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessWorkspace, { processId: 7, scope: 'all', canManage: true, people: PEOPLE, documents: DOCUMENTS, ...props })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  const row = (key: string) => m.k.one(`li[data-step="${key}"]`)!
  const titles = () => m.k.all('ol[aria-label="Steps of this process"] > li').map((li) => li.querySelector('button')!.textContent)
  const edit = (number: number) => m.button(m.buttons().map((b) => m.nameOf(b)).find((name) => name.startsWith(`Edit step ${number}:`) || name.startsWith(`Open step ${number}:`)) ?? '')
  const calls = (method: string, suffix: string) => m.calls.filter((call) => call.method === method && call.path.endsWith(suffix))
  const drawer = () => m.dialog()
  const publishButton = () => m.buttons().find((b) => (b.textContent ?? '').trim() === 'Publish')!

  return { ...m, log: m.calls, row, titles, edit, calls, drawer, publishButton, world }
}

describe('the steps', () => {
  afterEach(disposeAll)

  it('are a numbered list between a Start and an End, and each row says who and when in words', async () => {
    const w = await openWorkspace()

    assert.deepEqual(w.titles(), TITLES)
    says(w.text(), 'Starts here')
    says(w.text(), 'Ends here')
    says(w.row('s1').textContent!, 'Anyone who is an HR manager')
    says(w.row('s1').textContent!, 'Due 3 days after it starts')
    assert.equal(w.row('s2').querySelector('span.tabular-nums')!.textContent, '2', 'the number')
    assert.equal(w.edit(2)!.getAttribute('aria-label'), 'Edit step 2: Set up a laptop')
    assert.equal(w.k.one('[role="tablist"]')!.getAttribute('aria-label'), 'Process sections')
    assert.deepEqual(w.k.all('[role="tab"]').map((tab) => tab.textContent), ['Steps', 'Map', 'Runs', 'History'])
    w.assertVocabulary()
  })

  it('"Nobody yet" is a visible state of a step, never an empty cell', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's2' ? { ...row, assignee_type: null, assignee_value: null } : row)) })

    says(w.row('s2').textContent!, 'Nobody yet')
    assert.equal(w.row('s1').textContent!.includes('Nobody yet'), false)
  })

  it('a long title takes at most two lines (never one clipped line: it is the one thing a person must read) and carries all of itself', async () => {
    const long = 'Collect every document that a new joiner has to bring on the first day, including the ones from the previous employer'
    const w = await openWorkspace({}, { steps: linearGraph([long, 'Two']).steps })
    const button = w.row('s1').querySelector('button')!

    assert.equal(button.getAttribute('title'), long)
    assert.ok(button.className.includes('line-clamp-2') && !button.className.includes('truncate'), 'expected: button.className.includes("line-clamp-2") && !button.className.incl...')
  })

  it('60 steps are all there, and the rows past 50 are told not to be laid out until they are near', async () => {
    const sixty = Array.from({ length: 60 }, (_value, index) => `Step title ${index + 1}`)
    const w = await openWorkspace({}, { steps: linearGraph(sixty).steps, edges: linearGraph(sixty).edges })

    assert.equal(w.titles().length, 60)
    assert.ok(w.row('s60').className.includes('content-visibility'), 'expected: w.row("s60").className.includes("content-visibility")')
  })
})

describe('adding a step', () => {
  afterEach(disposeAll)

  it('offers the seven kinds, each with a line that says what it is for', async () => {
    const w = await openWorkspace()
    const names = await w.openMenu('Add a step')

    assert.deepEqual(names, ['Task', 'Approval', 'Decision', 'Milestone', 'Wait', 'Notify', 'Reference'])
    says(w.text(), 'Someone signs it off')
    says(w.text(), 'Someone is told in the app')
    assert.equal(w.text().includes('Someone says yes or no'), false, 'an approval is signed off, it is not a question with two answers')
  })

  it('puts the new step at the end, opens it to be filled in, and the process is unsaved', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Approval'))

    assert.deepEqual(w.titles(), [...TITLES, 'New approval'])
    assert.ok(w.drawer(), 'the step opens so a person can name it')
    says(w.drawer()!.textContent!, 'Step 4')
    says(w.text(), 'Unsaved changes')
    says(w.row('s3').textContent!, 'Welcome call')
  })

  it('a step added after a step goes right after it, and the steps below are renumbered', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step after step 1')
    await w.press(w.menuItem('Milestone'))

    assert.deepEqual(w.titles(), ['Collect documents', 'New milestone', 'Set up a laptop', 'Welcome call'])
    says(w.row('s2').textContent!, 'Set up a laptop')
    assert.equal(w.row('s2').querySelector('span.tabular-nums')!.textContent, '3')
  })

  it('a Wait asks for a length of time and not for a person', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Wait'))

    assert.ok(w.input('Wait for'), 'a length of time')
    assert.ok(w.input('Who does this step') === null, 'and no person')
    says(w.row(w.k.all('li[data-step]').pop()!.getAttribute('data-step')!).textContent!, 'Waits 1 day')
  })
})

describe('reordering', () => {
  afterEach(disposeAll)

  it('by the arrow buttons: down by one, up by one, and the ends cannot go further', async () => {
    const w = await openWorkspace()

    assert.equal(w.button('Move step 1 up')!.hasAttribute('disabled'), true)
    assert.equal(w.button('Move step 3 down')!.hasAttribute('disabled'), true)
    await w.press(w.button('Move step 1 down'))
    assert.deepEqual(w.titles(), ['Set up a laptop', 'Collect documents', 'Welcome call'])
    assert.ok(w.text().includes('Moved “Collect documents” to step 2 of 3'), 'said for a screen reader')

    await w.press(w.button('Move step 3 up'))
    assert.deepEqual(w.titles(), ['Set up a laptop', 'Welcome call', 'Collect documents'])
    says(w.text(), 'Unsaved changes')
  })

  it('by dragging a row onto another, which is the same move for people who prefer it', async () => {
    const w = await openWorkspace()
    await w.drag(w.row('s1'), w.row('s3'))

    assert.deepEqual(w.titles(), ['Set up a laptop', 'Welcome call', 'Collect documents'])
  })

  it('dropping a row on itself moves nothing and costs nothing', async () => {
    const w = await openWorkspace()
    await w.drag(w.row('s2'), w.row('s2'))

    assert.deepEqual(w.titles(), TITLES)
    assert.equal(w.text().includes('Unsaved changes'), false)
  })

  it('moving a step and moving it back is not a change', async () => {
    const w = await openWorkspace()
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Move step 2 up'))

    assert.deepEqual(w.titles(), TITLES)
    assert.equal(w.text().includes('Unsaved changes'), false)
  })

  it('what is saved after a move has the steps in their new order and the way out of each joined to the next', async () => {
    const w = await openWorkspace()
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))

    const body = w.calls('PUT', '/graph')[0].body as { steps: Array<{ node_key: string; order: number }>; edges: Array<{ source_node_key: string; target_node_key: string }> }
    assert.deepEqual(body.steps.map((step) => step.node_key), ['start', 's2', 's1', 's3', 'end'])
    assert.deepEqual(body.edges.map((edge) => `${edge.source_node_key}>${edge.target_node_key}`).sort(), ['s1>s3', 's2>s1', 's3>end', 'start>s2'])
  })
})

describe('one step, in its drawer', () => {
  afterEach(disposeAll)

  it('puts the focus back on the step when its drawer is closed, so the keyboard does not start again from the top of the page', async () => {
    const w = await openWorkspace()
    const row = w.edit(2)!
    row.focus()
    await w.press(row)
    await w.k.tick(30)
    assert.ok(w.drawer() !== null, 'the drawer is open')
    await w.press(w.button('Save step'))
    await w.k.tick(30)
    await w.k.tick(30)

    assert.ok(w.drawer() === null, 'the drawer is closed')
    assert.ok(document.activeElement === w.edit(2), `the focus is on "${document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.tagName}", not on the step that was open`)
  })

  it('who and when are set there and read back in the row, in words', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.setValue(w.input('Who does this step')!, 'specific_user')
    await w.k.tick(30)
    await w.choose('Person', 'Priya Shah')
    await w.setValue(w.input('Due after the step starts')!, '5')
    await w.setValue(w.input('Unit of time')!, 'hours')

    says(w.row('s1').textContent!, 'Priya Shah')
    says(w.row('s1').textContent!, 'Due 5 hours after it starts')
    assert.ok(w.drawer()!.textContent!.includes('Due 5 hours after it starts'), 'and the drawer says it too')
  })

  it('a role is chosen from the product\'s roles and said as a person says it', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Who does this step')!, 'role')
    await w.setValue(w.input('Role')!, 'auditor')

    says(w.row('s2').textContent!, 'Anyone who is an auditor')
  })

  it('the head of the department is not offered to a process that does not belong to a department', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    const kinds = Array.from(w.input('Who does this step')!.querySelectorAll('option')).map((option) => option.textContent)

    assert.deepEqual(kinds, ['Nobody yet', 'A named person', 'Anyone with a role', 'The person who starts the process', 'Whoever did the step before', 'The manager of the person it is about'])
  })

  it('the head of the department is offered inside a department', async () => {
    const w = await openWorkspace({}, { scope_type: 'department', department_id: 12 })
    await w.press(w.edit(1))

    assert.ok(Array.from(w.input('Who does this step')!.querySelectorAll('option')).some((option) => option.textContent === 'The head of the department'), 'expected: Array.from(w.input("Who does this step")!.querySelectorAll("option"...')
  })

  it('a step can ask for a note when it is done, and the title and instructions are plain text', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.setValue(w.input('Title')!, 'Collect the <b>signed</b> contract')
    await w.setValue(w.input('Instructions')!, 'Check the <script>alert(1)</script> signature')
    await w.press(w.k.all('label').find((l) => (l.textContent ?? '').includes('Ask for a short note'))!.querySelector('input'))
    await w.press(w.button('Save'))

    const sent = (w.calls('PUT', '/graph')[0].body as { steps: Array<{ node_key: string; title: string; description: string; config: { evidence?: { kind: string } } }> }).steps.find((step) => step.node_key === 's1')!
    assert.deepEqual([sent.title, sent.description, sent.config.evidence], ['Collect the <b>signed</b> contract', 'Check the <script>alert(1)</script> signature', { kind: 'note' }])
    assert.ok(w.k.one('b') === null, 'the markup is text, not markup')
    assert.ok(w.k.one('script') === null, 'expected: w.k.one("script") === null')
  })

  it('removing a step asks first, and joins the steps around it', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.press(w.button('Remove this step'))
    assert.deepEqual(w.titles(), TITLES, 'nothing is removed until it is confirmed')
    await w.press(w.button('Remove step'))

    assert.deepEqual(w.titles(), ['Collect documents', 'Welcome call'])
    await w.press(w.button('Save'))
    const body = w.calls('PUT', '/graph')[0].body as { edges: Array<{ source_node_key: string; target_node_key: string }> }
    assert.ok(body.edges.some((edge) => edge.source_node_key === 's1' && edge.target_node_key === 's3'), 'expected: body.edges.some((edge) => edge.source_node_key === "s1" && edge.tar...')
  })

  it('a decision lists its ways out, each with a name and a step it goes to', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step after step 1')
    await w.press(w.menuItem('Decision'))

    assert.equal(w.input('Name of way out 1')!.getAttribute('value'), 'Yes')
    assert.equal(w.input('Name of way out 2')!.getAttribute('value'), 'No')
    await w.setValue(w.input('Way out 2 goes to')!, 'end')
    await w.setValue(w.input('Name of way out 2')!, 'Not yet')

    const decision = w.k.all('li[data-step]').map((li) => li.getAttribute('data-step')!).find((key) => !['s1', 's2', 's3'].includes(key))!
    says(w.row(decision).textContent!, 'Yes: step 3, Not yet: the end')
  })

  it('a person who may not edit sees the same drawer with every field switched off', async () => {
    const w = await openWorkspace({}, {}, { canManage: false })
    await w.press(w.edit(1))

    assert.equal(w.input('Title')!.closest('fieldset')!.hasAttribute('disabled'), true)
    assert.ok(w.button('Remove this step') === null, 'expected: w.button("Remove this step") === null')
  })
})

describe('what stands in the way of publishing', () => {
  afterEach(disposeAll)

  const nobody = { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's2' ? { ...row, assignee_type: null, assignee_value: null } : row)) }

  it('is a list that says which step and has a link to it, and Publish does nothing until it is empty', async () => {
    const w = await openWorkspace({}, nobody)

    says(w.text(), '1 thing to fix before you can publish')
    says(w.text(), '“Set up a laptop”: nobody to do it')
    says(w.k.one('section[aria-labelledby="process-problems-title"]')!.textContent!, 'Go to step 2')
    assert.equal(w.publishButton().getAttribute('aria-disabled'), 'true')
    await w.press(w.publishButton())

    assert.ok(w.drawer() === null, 'no publish dialog')
    assert.equal(w.calls('POST', '/publish').length, 0, 'and no request')
    assert.equal(w.k.w.document.activeElement?.id, 'process-problems', 'the list of problems is where the person is taken')
  })

  it('"Go to step 2" opens that step', async () => {
    const w = await openWorkspace({}, nobody)
    await w.press(w.button('Go to step 2'))

    says(w.drawer()!.textContent!, 'Step 2')
    assert.equal(w.drawer()!.textContent!.includes('“Set up a laptop”: nobody to do it'), false, 'the drawer does not say the mistake a second time: the list above the steps does')
    assert.ok(w.drawer()!.querySelector('[role="alert"], [role="status"]') === null, 'and has no notice of its own about it')
    says(w.drawer()!.textContent!, 'A step with nobody to do it blocks publishing')
  })

  it('is recomputed after every edit: choosing someone clears it, and the row stops saying "Nobody yet"', async () => {
    const w = await openWorkspace({}, nobody)
    await w.press(w.edit(2))
    await w.setValue(w.input('Who does this step')!, 'run_starter')

    assert.equal(w.text().includes('thing to fix'), false)
    assert.equal(w.row('s2').textContent!.includes('Nobody yet'), false)
    assert.equal(w.publishButton().hasAttribute('aria-disabled'), false)
  })

  it('a step with an empty title, and a step nothing leads to, are named too', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step after step 1')
    await w.press(w.menuItem('Decision'))
    await w.press(w.button('Close'))
    await w.openMenu('Add a step after step 2')
    await w.press(w.menuItem('Task'))
    await w.setValue(w.input('Title')!, '')

    says(w.text(), 'needs a title')
    says(w.text(), 'Nothing leads to Step 3')
  })

  it('adds the server\'s own problems when it has some the screen cannot see, and says the screen\'s once', async () => {
    const w = await openWorkspace({}, { validation: [{ code: 'inactive_assignee', node_key: 's1', message: 'Asha Rao is no longer active.' }] })

    says(w.text(), '1 thing to fix before you can publish')
    says(w.text(), 'Asha Rao is no longer active.')
  })
})

describe('publishing', () => {
  afterEach(disposeAll)

  it('shows what changed since the last version, saves first, then publishes and says which version it is', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Title')!, 'Order a laptop')
    await w.press(w.button('Close'))
    await w.press(w.publishButton())

    const dialog = w.drawer()!
    says(dialog.textContent!, 'Publish this process')
    says(dialog.textContent!, 'Since version 1: 1 step changed')
    says(dialog.textContent!, 'Step 2: “Order a laptop” changed: title “Set up a laptop” → “Order a laptop”')
    assert.equal(w.calls('POST', '/publish').length, 0, 'nothing happens until it is confirmed')

    await w.press(w.buttons(dialog).find((b) => (b.textContent ?? '').trim() === 'Publish'))
    await w.k.tick(30)

    const sequence = w.log.filter((call) => call.method !== 'GET').map((call) => `${call.method} ${call.path.replace('/process-builder', '')}`)
    assert.deepEqual(sequence, ['PUT /processes/7/graph', 'POST /processes/7/publish'], 'saved first, then published')
    assert.equal(w.calls('PUT', '/graph')[0].body!.etag, 'etag-1')
    assert.equal(w.calls('POST', '/publish').length, 1)
    says(w.text(), 'Published as version 2.')
    assert.equal(w.calls('GET', '/processes/7').length, 2, 'the process is read again after publishing')
  })

  it('says the first publish is the first version', async () => {
    const w = await openWorkspace({ versions: { 7: [] } })
    await w.press(w.publishButton())

    says(w.drawer()!.textContent!, 'This will be the first version.')
  })

  it('says so when nothing has changed since the last version, and still lets the person publish', async () => {
    const w = await openWorkspace()
    await w.press(w.publishButton())

    says(w.drawer()!.textContent!, 'Since version 1: No changes')
  })

  it('a refusal from the server is said inside the dialog and nothing is claimed', async () => {
    const w = await openWorkspace({ answers: { 'POST /processes/7/publish': { __status: 422, message: 'Step 2 has nobody to do it.' } } })
    await w.press(w.publishButton())
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Publish'))

    says(w.drawer()!.textContent!, 'Step 2 has nobody to do it.')
    assert.equal(w.text().includes('Published as version'), false)
  })

  it('if saving fails nothing is published', async () => {
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': { __status: 500, message: 'The database is down.' } } })
    await w.press(w.button('Move step 1 down'))
    await w.press(w.publishButton())
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Publish'))

    assert.equal(w.calls('POST', '/publish').length, 0)
    says(w.drawer()!.textContent!, 'nothing was published')
    assert.ok(w.text().includes('The database is down.'), 'the reason is at the top of the page')
  })

  it('a person without the right to publish is not shown the button', async () => {
    const w = await openWorkspace({}, { can: { edit: true, delete: false, start: false, publish: false } })

    assert.equal(w.k.all('button').some((b) => (b.textContent ?? '').trim() === 'Publish'), false)
  })
})

describe('saving', () => {
  afterEach(disposeAll)

  it('sends the steps and edges with the etag it was opened with, and the next save sends the new one', async () => {
    const w = await openWorkspace()
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))

    const sent = w.calls('PUT', '/graph')
    assert.deepEqual(sent.map((call) => call.body!.etag), ['etag-1', 'etag-2'])
    assert.ok(Array.isArray(sent[0].body!.steps) && Array.isArray(sent[0].body!.edges), 'expected: Array.isArray(sent[0].body!.steps) && Array.isArray(sent[0].body!.e...')
    assert.equal(w.text().includes('Unsaved changes'), false)
  })

  it('has nothing to save when nothing changed', async () => {
    const w = await openWorkspace()

    assert.equal(w.button('Save')!.hasAttribute('disabled'), true)
  })

  it('keeps edits made while a save was running as unsaved', async () => {
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': () => held } })
    await w.press(w.button('Move step 1 down'))
    await w.k.click(w.button('Save')!)
    await w.press(w.button('Move step 3 up'))
    release({ etag: 'etag-2', validation: [] })
    await w.k.tick(30)

    assert.ok(w.text().includes('Unsaved changes'), 'the second move was made after what was sent')
  })

  it('somebody else saving first is a 409: the sentence, a way to read it again, no overwriting, and what was typed is kept until it is read again', async () => {
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': { __status: 409, message: 'Somebody saved this process after you opened it.' } } })
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))

    says(w.text(), 'Somebody saved this process after you opened it.')
    says(w.text(), 'Your changes here have not been saved.')
    assert.deepEqual(w.titles(), ['Set up a laptop', 'Collect documents', 'Welcome call'], 'the person\'s copy is kept')
    assert.equal(w.button('Save')!.hasAttribute('disabled'), true, 'nothing can be saved over it')
    assert.equal(w.publishButton().hasAttribute('disabled'), true)

    await w.press(w.button('Reload this process'))
    assert.deepEqual(w.titles(), TITLES, 'reading it again starts from what the server holds')
    assert.equal(w.text().includes('Somebody saved'), false)
    assert.equal(w.calls('GET', '/processes/7').length, 2)
  })

  it('another refusal is said once, at the top, and the work stays on screen', async () => {
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': { __status: 422, message: 'A step title is too long.' } } })
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))

    says(w.text(), 'A step title is too long.')
    says(w.text(), 'Unsaved changes')
    assert.equal(w.button('Save')!.hasAttribute('disabled'), false, 'it can be tried again')
  })

  it('the details (the name, the group) are saved on their own with the same etag, and the header shows the new name', async () => {
    const w = await openWorkspace()
    await w.openMenu('More actions')
    await w.press(w.menuItem('Edit the details'))
    await w.setValue(w.input('Name')!, 'Welcome a new joiner')
    await w.press(w.button('Save details'))

    const call = w.calls('PUT', '/processes/7')[0]
    assert.deepEqual([call.body!.name, call.body!.etag], ['Welcome a new joiner', 'etag-1'])
    assert.equal(w.k.one('h2')!.textContent, 'Welcome a new joiner')
  })
})

describe('what a person may not do', () => {
  afterEach(disposeAll)

  it('a person who may not manage processes sees the steps and nothing that changes them', async () => {
    const w = await openWorkspace({}, {}, { canManage: false })

    assert.deepEqual(w.titles(), TITLES)
    for (const name of ['Add a step', 'Save', 'Publish', 'Move step 1 down', 'More actions']) assert.equal(w.k.all('button').some((b) => w.nameOf(b) === name), false, name)
  })

  it('an archived process is shown and cannot be changed or started', async () => {
    const w = await openWorkspace({}, { status: 'archived' })

    says(w.text(), 'This process is archived. It can be read, but not changed or started.')
    assert.equal(w.k.all('button').some((b) => w.nameOf(b) === 'Add a step' || w.nameOf(b) === 'Start a run'), false)
  })

  it('a process that cannot be loaded says so with a retry, and one the person has no right to says that instead', async () => {
    const failing = await openWorkspace({ answers: { 'GET /processes/7': { __status: 500, message: 'The server fell over.' } } })
    says(failing.text(), 'The process could not be loaded')
    assert.ok(failing.button('Retry'), 'expected: failing.button("Retry")')
    await disposeAll()

    const refused = await openWorkspace({ answers: { 'GET /processes/7': { __status: 403, message: 'No.' } } })
    says(refused.text(), 'You do not have access to this process')
    assert.ok(refused.button('Retry') === null, 'expected: refused.button("Retry") === null')
    assert.equal(refused.k.one('a[href="/module/task-management/my-tasks"]')?.textContent, 'Go to My tasks', 'the one place they can always go')
    assert.ok(refused.k.one('h1, h2, h3') === null, 'and it is a notice, not an empty room with a heading')
  })
})

describe('the other tabs', () => {
  afterEach(disposeAll)

  it('History lists the versions newest first with what changed in each, and restoring one asks first', async () => {
    const changed = linearGraph(['Collect documents', 'Order a laptop', 'Welcome call'])
    const w = await openWorkspace({ versions: { 7: [version({ version: 2, steps: changed.steps, edges: changed.edges }), version({ version: 1, is_current: false })] } })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'History'))

    const items = w.k.all('ol > li').filter((li) => li.querySelector('h3'))
    assert.deepEqual(items.map((li) => li.querySelector('h3')!.textContent), ['Version 2', 'Version 1'])
    says(items[0].textContent!, 'Current')
    says(items[0].textContent!, '1 step changed')
    says(items[1].textContent!, 'The first version')
    says(items[0].textContent!, 'Step 2: “Order a laptop” changed: title “Set up a laptop” → “Order a laptop”')

    await w.press(w.button('Restore version 1'))
    assert.equal(w.calls('POST', '/restore').length, 0, 'asked first')
    says(w.dialog()!.textContent!, 'Restore version 1?')
    await w.press(w.button('Restore version', w.dialog()!))

    assert.deepEqual(w.calls('POST', '/restore').map((call) => call.path), ['/process-builder/processes/7/versions/1/restore'])
    says(w.text(), 'Version restored as the working copy.')
  })

  it('Runs lists the runs in progress with their rail, and each opens on its own page', async () => {
    const w = await openWorkspace({ runs: [{ id: 90, process_id: 7, process_name: 'Onboard', name: null, subject_label: 'Asha Verma joins', status: 'running', progress: { done: 1, total: 4 }, started_by_name: 'Meera Joshi', started_at: '2026-12-14T06:00:00Z', completed_at: null, waiting_on: [{ node_key: 's2', title: 'Set up laptop', assignee_id: 7, assignee_name: 'Ravi Nair', due_at: null, task_id: 3 }], steps: run().steps }] }, { status: 'active', current_version: 1 })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'Runs'))

    assert.equal(w.calls('GET', '/runs')[0].query.get('process_id'), '7')
    const link = w.k.all('a').find((a) => a.textContent === 'Asha Verma joins')!
    assert.equal(link.getAttribute('href'), '/platform-services/add-process/runs/90')
    assert.equal(link.closest('tr')!.querySelector('[role="img"]')!.getAttribute('aria-label'), 'Step 2 of 4: Set up laptop, in progress')
  })

  it('Start a run asks what it is about, starts it with a key that makes a repeat safe, and opens it', async () => {
    let first = true
    const w = await openWorkspace({ answers: { 'POST /processes/7/runs': () => { if (first) { first = false; return { __status: 500, message: 'Try again in a moment.' } } return { id: 901 } } } }, { status: 'active', current_version: 1 })
    await w.press(w.button('Start a run'))
    await w.setValue(w.input('What or who is it about?')!, 'Asha Verma joins on 4 January')
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Start'))
    says(w.drawer()!.textContent!, 'Try again in a moment.')
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Start'))

    const starts = w.calls('POST', '/runs')
    assert.equal(starts.length, 2)
    assert.equal(starts[0].body!.idempotency_key, starts[1].body!.idempotency_key, 'a second try is the same start')
    assert.ok(typeof starts[0].body!.idempotency_key === 'string' && (starts[0].body!.idempotency_key as string).length > 8, 'expected: typeof starts[0].body!.idempotency_key === "string" && (starts[0].b...')
    assert.equal(starts[1].body!.subject_label, 'Asha Verma joins on 4 January')
    assert.deepEqual(w.router.written, ['/platform-services/add-process/runs/901'])
  })

  it('a process that has not been published cannot be started', async () => {
    const w = await openWorkspace()

    assert.equal(w.k.all('button').some((b) => w.nameOf(b) === 'Start a run'), false)
  })

  it('Delete asks first; a process with runs is archived, and says so', async () => {
    const w = await openWorkspace({ answers: { 'DELETE /processes/7': { archived: true } } })
    await w.openMenu('More actions')
    await w.press(w.menuItem('Delete the process'))
    assert.equal(w.calls('DELETE', '/processes/7').length, 0)
    await w.press(w.button('Delete process'))

    assert.equal(w.calls('DELETE', '/processes/7').length, 1)
    says(w.text(), 'It has runs, so it was archived instead of deleted.')
  })

  it('inside another screen (a department\'s own page), deleting a process hands control back to that screen and navigates nowhere', async () => {
    let back = 0
    const w = await openWorkspace({ answers: { 'DELETE /processes/7': { archived: false } } }, { scope_type: 'department', department_id: 12 }, { scope: 'department', departmentId: 12, onBack: () => { back += 1 } })
    await w.openMenu('More actions')
    await w.press(w.menuItem('Delete the process'))
    await w.press(w.button('Delete process'))

    assert.equal(w.calls('DELETE', '/processes/7').length, 1)
    assert.equal(back, 1, 'the department tab shows its list again')
    assert.deepEqual(w.router.written, [], 'the browser address did not change')
  })

  it('inside another screen, a copy is opened there too, and without it the copy opens on its own page', async () => {
    const opened: number[] = []
    const inside = await openWorkspace({}, { scope_type: 'department', department_id: 12 }, { scope: 'department', departmentId: 12, onOpenProcess: (id: number) => { opened.push(id) } })
    await inside.openMenu('More actions')
    await inside.press(inside.menuItem('Make a copy'))

    assert.deepEqual(opened, [502])
    assert.deepEqual(inside.router.written, [])
    disposeAll()

    const alone = await openWorkspace()
    await alone.openMenu('More actions')
    await alone.press(alone.menuItem('Make a copy'))
    assert.deepEqual(alone.router.written, ['/platform-services/add-process/502'])
  })
})

describe('a reference step and the places the workspace is mounted', () => {
  afterEach(disposeAll)

  it('a Reference step points at a guide, a policy or a rule chosen from the department\'s documents, in words a first-time person understands', async () => {
    const w = await openWorkspace({}, { scope_type: 'department', department_id: 12 })
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Reference'))
    await w.k.tick(30)

    assert.deepEqual(w.k.all('input[name="reference-kind"]').map((input) => input.getAttribute('value')), ['sop_reference', 'policy_reference', 'rule_reference'])
    says(w.drawer()!.textContent!, 'A written guide')
    await w.choose('Document', 'Leave procedure document')
    await w.press(w.button('Save step'))

    const key = w.k.all('li[data-step]').map((li) => li.getAttribute('data-step')!).find((candidate) => !['s1', 's2', 's3'].includes(candidate))!
    const sent = (w.calls('PUT', '/graph')[0].body as { steps: Array<{ node_key: string; step_type: string; linked_sop_id: number | null }> }).steps.find((step) => step.node_key === key)!
    assert.deepEqual([sent.step_type, sent.linked_sop_id], ['sop_reference', 3])
    w.assertVocabulary()
  })

  it('outside a department a Reference step says what to read in its title, since there is no department to choose a document from', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Reference'))

    says(w.drawer()!.textContent!, 'Documents are chosen from a department.')
    assert.equal(w.k.all('[role="combobox"]').some((el) => el.getAttribute('aria-label') === 'Document'), false)
  })

  it('inside a department\'s own tab there is no link back to a page of every process', async () => {
    const w = await openWorkspace({}, { scope_type: 'department', department_id: 12 }, { scope: 'department', departmentId: 12 })

    assert.equal(w.k.all('a').some((a) => (a.textContent ?? '').trim() === 'All processes'), false)
    assert.deepEqual(w.titles(), TITLES)
  })

  it('a department\'s tab does not open another department\'s process', async () => {
    const w = await openWorkspace({}, { scope_type: 'department', department_id: 14 }, { scope: 'department', departmentId: 12 })

    says(w.text(), 'This process does not belong to this department')
    assert.equal(w.titles().length, 0)
  })

  it('a module tab carries its module in the way back, so "All processes" returns to the same tab', async () => {
    const w = await openWorkspace({}, {}, { scope: 'module', moduleKey: 'hrms' })

    assert.equal(w.k.all('a').find((a) => (a.textContent ?? '').trim() === 'All processes')!.getAttribute('href'), '/platform-services/add-process?module=hrms')
  })

  it('the tab is kept where the page says, and a tab the page does not know opens Steps', async () => {
    let said = ''
    const w = await openWorkspace({}, {}, { tab: 'history', onTabChange: (tab: string) => { said = tab } })
    assert.equal(w.k.all('[role="tab"]').find((tab) => tab.getAttribute('aria-selected') === 'true')!.textContent, 'History')
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'Steps'))
    assert.equal(said, 'steps')
    await disposeAll()

    const odd = await openWorkspace({}, {}, { tab: 'nonsense', onTabChange: () => undefined })
    assert.equal(odd.k.all('[role="tab"]').find((tab) => tab.getAttribute('aria-selected') === 'true')!.textContent, 'Steps')
  })
})

/* ── first-time polish: what a person who has never seen the screen needs said ─────────────────────────────────────────────────────────────────────────────────────────── */

type Opened = Awaited<ReturnType<typeof openWorkspace>>

/** The words in the line under the name of the process, one per piece. The dot that comes before a piece is inside the piece, so it is taken off here; the line a screen reader hears is left out. */
const lineParts = (w: Opened) => Array.from(w.k.one('h2')!.nextElementSibling!.children).map((child) => (child.textContent ?? '').trim().replace(/^·\s*/, '')).filter((text) => text !== '')

describe('Publish is loud only when there is something to publish', () => {
  afterEach(disposeAll)

  // The two looks the button's variants give: the filled one is `bg-primary`, the outline one has an input-coloured border.
  const classes = (el: Element) => el.className.split(/\s+/)
  const filled = (el: Element) => classes(el).includes('bg-primary')
  const outlined = (el: Element) => classes(el).includes('border-input') && !classes(el).includes('bg-primary')
  const published = { status: 'active' as const, current_version: 2, unpublished_changes: false }
  const without = (field: string, over: Partial<ProcessDetail>) => {
    const wire: Record<string, unknown> = { ...detail({ id: 7, name: 'Onboard a new joiner', ...over }, TITLES) }
    delete wire[field]

    return wire
  }

  it('a published process with nothing to publish has a quiet Publish button, which is still there to be found', async () => {
    const w = await openWorkspace({}, published)

    assert.equal(outlined(w.publishButton()), true)
    assert.equal(filled(w.publishButton()), false)
  })

  it('a draft has the loud one, even when the server says there is nothing unpublished', async () => {
    const w = await openWorkspace({}, { ...published, status: 'draft', current_version: 0 })

    assert.equal(filled(w.publishButton()), true)
  })

  it('so does a published process the server says has changes waiting', async () => {
    const w = await openWorkspace({}, { ...published, unpublished_changes: true })

    assert.equal(filled(w.publishButton()), true)
  })

  it('an older server that does not say is read as "there is something to publish"', async () => {
    const w = await openWorkspace({ answers: { 'GET /processes/7': () => without('unpublished_changes', published) } })

    assert.equal(filled(w.publishButton()), true)
  })

  it('edits that are not saved yet make Save the loud one and leave Publish quiet, and putting them back makes both quiet again', async () => {
    const w = await openWorkspace({}, published)
    await w.press(w.button('Move step 1 down'))
    assert.equal(filled(w.button('Save')!), true, 'what the person just did is saved first')
    assert.equal(outlined(w.publishButton()), true, 'and Publish waits for it: one filled button, not two')

    await w.press(w.button('Move step 2 up'))
    assert.equal(outlined(w.button('Save')!), true)
    assert.equal(outlined(w.publishButton()), true)
  })

  it('a save made since the page was read keeps it loud, though nothing is unsaved any more', async () => {
    const w = await openWorkspace({}, published)
    await w.press(w.button('Move step 1 down'))
    await w.press(w.button('Save'))

    assert.equal(w.text().includes('Unsaved changes'), false, 'it was saved')
    assert.equal(filled(w.publishButton()), true, 'but not published')
  })

  it('so does a rename saved from the details, which is a save too', async () => {
    const w = await openWorkspace({}, published)
    await w.openMenu('More actions')
    await w.press(w.menuItem('Edit the details'))
    await w.setValue(w.input('Name')!, 'Welcome a new joiner')
    await w.press(w.button('Save details'))

    assert.equal(w.k.one('h2')!.textContent, 'Welcome a new joiner', 'it was saved')
    assert.equal(filled(w.publishButton()), true, 'but not published')
  })

  it('once the change is published, and the process is read again, it is quiet', async () => {
    const w = await openWorkspace({}, published)
    await w.press(w.button('Move step 1 down'))
    await w.press(w.publishButton())
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Publish'))
    await w.k.tick(30)

    says(w.text(), 'Published as version 2.')
    assert.equal(outlined(w.publishButton()), true)
  })
})

describe('the line under the name of a process', () => {
  afterEach(disposeAll)

  it('reads as words: the status, the version, where it belongs and the group', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 2, module_label: 'HRIT Management', submodule_label: 'Attendance Management', group_label: 'PB E2E Quarterly close' })

    assert.deepEqual(lineParts(w), ['Published', 'Version 2', 'In HRIT Management › Attendance Management', 'Group: PB E2E Quarterly close'])
    w.assertVocabulary()
  })

  it('says it in that order, and says nothing twice', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 2, module_label: 'HRIT Management', submodule_label: 'Attendance Management', group_label: 'PB E2E Quarterly close' })
    const text = w.k.one('h2')!.nextElementSibling!.textContent!

    assert.ok(text.indexOf('Version 2') < text.indexOf('In HRIT Management') && text.indexOf('In HRIT Management') < text.indexOf('Group:'), `the version, then where, then the group: ${text}`)
    for (const once of ['Version', 'HRIT Management', 'Attendance Management', 'PB E2E Quarterly close']) assert.equal(text.split(once).length - 1, 1, once)
  })

  it('says the whole organisation, or the department by name, and has no group or version to say when it has none', async () => {
    const whole = await openWorkspace({}, { scope_type: 'organization', module_key: null, module_label: null, submodule_key: null, submodule_label: null, group_key: null, group_label: null })
    assert.deepEqual(lineParts(whole), ['Draft', 'In the whole organisation'])
    await disposeAll()

    const department = await openWorkspace({}, { scope_type: 'department', department_id: 12, department_name: 'People operations', module_key: null, module_label: null, submodule_label: null, group_label: 'Onboarding' })
    assert.deepEqual(lineParts(department), ['Draft', 'In the department People operations', 'Group: Onboarding'])
  })
})

describe('a person who may only read is told so once, quietly', () => {
  afterEach(disposeAll)

  it('beside the status, when the page says they may not manage processes', async () => {
    const w = await openWorkspace({}, {}, { canManage: false })

    assert.deepEqual(lineParts(w).slice(0, 2), ['Draft', 'View only'])
    assert.equal(w.text().split('View only').length - 1, 1, 'once, and not in a paragraph')
  })

  it('and when the server says they may not edit this process', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 1, can: { edit: false, delete: false, start: true, publish: false } })

    assert.deepEqual(lineParts(w).slice(0, 3), ['Published', 'View only', 'Version 1'])
  })

  it('not to a person who may change it', async () => {
    const w = await openWorkspace()

    assert.equal(w.text().includes('View only'), false)
  })

  it('not on an archived process, which has its own notice', async () => {
    const w = await openWorkspace({}, { status: 'archived' })

    assert.equal(w.text().includes('View only'), false)
    says(w.text(), 'This process is archived.')
    assert.deepEqual(lineParts(w).slice(0, 1), ['Archived'])
  })
})

describe('History says what changed in words', () => {
  afterEach(disposeAll)

  const openHistory = (w: Opened) => w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'History'))
  const rows = (w: Opened) => w.k.all('ol > li').filter((li) => li.querySelector('h3'))
  /** Start, one step per key (titled after it), End, joined in a line. */
  const graphOf = (keys: string[]) => {
    const bookend = (key: string, type: 'start' | 'end', order: number) => stepRow({ node_key: key, step_type: type, title: key, assignee_type: null, assignee_value: null, sla_value: null, sla_unit: null, order })
    const steps = [bookend('start', 'start', 0), ...keys.map((key, index) => stepRow({ node_key: key, title: `Title ${key}`, order: index + 1 })), bookend('end', 'end', keys.length + 1)]

    return { steps, edges: steps.slice(0, -1).map((step, index) => edgeRow(step.node_key, steps[index + 1].node_key, null, index)) }
  }

  it('shows the server\'s own sentence, as it wrote it, when it sent one', async () => {
    const changed = linearGraph(['Collect documents', 'Order a laptop', 'Welcome call'])
    const w = await openWorkspace({ answers: { 'GET /processes/7/versions': () => [wireVersion({ version: 2, is_current: true, steps: changed.steps, edges: changed.edges }, '3 steps changed.'), wireVersion({ version: 1 }, 'First version.')] } })
    await openHistory(w)
    const [newest, first] = rows(w)

    says(newest.textContent!, '3 steps changed.')
    assert.equal(newest.textContent!.includes('1 step changed'), false, 'the screen\'s own count is not put beside the server\'s')
    says(first.textContent!, 'First version.')
    says(newest.textContent!, 'Step 2: “Order a laptop” changed: title “Set up a laptop” → “Order a laptop”')
  })

  it('counts and names the changes itself when the server sent no sentence', async () => {
    const before = linearGraph(['A', 'B', 'C'])
    const after = linearGraph(['X', 'Y', 'Z'])
    const w = await openWorkspace({ versions: { 7: [version({ version: 2, steps: after.steps, edges: after.edges }), version({ version: 1, is_current: false, steps: before.steps, edges: before.edges })] } })
    await openHistory(w)

    says(rows(w)[0].textContent!, '3 steps changed')
    assert.equal(rows(w)[0].textContent!.includes('3 changed'), false, 'not the bare count that says nothing')
  })

  it('says what was added and what was removed in the same words', async () => {
    const before = graphOf(['s1', 's2', 's3', 's4'])
    const after = graphOf(['s1', 's4', 's5'])
    const w = await openWorkspace({ versions: { 7: [version({ version: 2, steps: after.steps, edges: after.edges }), version({ version: 1, is_current: false, steps: before.steps, edges: before.edges })] } })
    await openHistory(w)

    says(rows(w)[0].textContent!, '1 step added and 2 removed')
  })

  it('a list of sentences from the server is shown as it was sent, and counted', async () => {
    const w = await openWorkspace({ versions: { 7: [version({ version: 2, changes: ['Added Step 4', 'Removed Step 2'] }), version({ version: 1, is_current: false })] } })
    await openHistory(w)
    const [newest] = rows(w)

    says(newest.textContent!, '2 changes')
    says(newest.textContent!, 'Removed Step 2')
  })

  it('keeps the "What changed" disclosure closed until it is asked for', async () => {
    const changed = linearGraph(['Collect documents', 'Order a laptop', 'Welcome call'])
    const w = await openWorkspace({ versions: { 7: [version({ version: 2, steps: changed.steps, edges: changed.edges }), version({ version: 1, is_current: false })] } })
    await openHistory(w)
    const details = rows(w)[0].querySelector('details')!

    assert.equal(details.hasAttribute('open'), false)
    assert.equal(details.querySelector('summary')!.textContent, 'What changed')
  })
})

describe('restoring an earlier version says what it does', () => {
  afterEach(disposeAll)

  const open = async (over: Partial<World> = {}) => {
    const w = await openWorkspace({ versions: { 7: [version({ version: 2 }), version({ version: 1, is_current: false })] }, ...over })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'History'))

    return w
  }

  it('the button says Restore this version, only on a version that is not the current one, and never says "go back"', async () => {
    const w = await open()
    const buttons = w.buttons().filter((button) => (button.textContent ?? '').trim() === 'Restore this version')

    assert.equal(buttons.length, 1)
    assert.equal(buttons[0].getAttribute('aria-label'), 'Restore version 1', 'and its name says which version')
    assert.equal(w.text().includes('Go back'), false)
    w.assertVocabulary()
  })

  it('the question says in one sentence what comes back, that nothing is published, and that runs already going are not affected', async () => {
    const w = await open()
    await w.press(w.button('Restore version 1'))
    const said = w.dialog()!.textContent!

    says(said, 'Restore version 1?')
    says(said, 'The steps of version 1 come back as the working copy, nothing is published, and runs already going are not affected.')
    assert.equal(w.calls('POST', '/restore').length, 0, 'nothing is restored until it is confirmed')
    assert.deepEqual(w.buttons(w.dialog()!).map((button) => (button.textContent ?? '').trim()), ['Cancel', 'Restore version'])
  })

  it('says Restoring… while the server is at it, and says so afterwards in the page', async () => {
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const w = await open({ answers: { 'POST /processes/7/versions/1/restore': () => held } })
    await w.press(w.button('Restore version 1'))
    await w.press(w.button('Restore version', w.dialog()!))

    assert.equal(w.button('Restore version 1')!.textContent!.trim(), 'Restoring…')
    assert.equal(w.button('Restore version 1')!.hasAttribute('disabled'), true)
    release({})
    await w.k.tick(30)
    await w.k.tick(30)

    says(w.text(), 'Version restored as the working copy.')
  })
})

/* ── the design fixes: what a person sees and can do on a step, in the header, and in the list of problems ───────────────────────────────────────────────────────────────── */

const isFilled = (el: Element) => el.classList.contains('bg-primary')
const isOutlined = (el: Element) => el.classList.contains('border-input') && !el.classList.contains('bg-primary')
const PUBLISHED = { status: 'active' as const, current_version: 2, unpublished_changes: false }

describe('a step saved from its drawer', () => {
  afterEach(disposeAll)

  it('is saved by "Save step", which is the page\'s own save: one request with the whole working copy and its etag, and then the drawer closes', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Title')!, 'Order a laptop')

    assert.ok(w.button('Done') === null, 'the button is not called Done: closing does not save')
    await w.press(w.button('Save step'))

    const puts = w.calls('PUT', '/graph')
    const sent = puts[0].body as { etag: string; steps: Array<{ node_key: string; title: string }> }
    assert.equal(puts.length, 1)
    assert.equal(sent.etag, 'etag-1')
    assert.equal(sent.steps.find((step) => step.node_key === 's2')!.title, 'Order a laptop')
    assert.ok(w.drawer() === null, 'the drawer closed')
    assert.equal(w.text().includes('Unsaved changes'), false, 'and nothing is left unsaved')
  })

  it('only closes when nothing was changed, because there is nothing to save', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.press(w.button('Save step'))

    assert.ok(w.drawer() === null, 'the drawer closed')
    assert.equal(w.calls('PUT', '/graph').length, 0, 'and no request was made')
  })

  it('stays open and says why, in the drawer where the person is looking, when the save is refused', async () => {
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': { __status: 422, message: 'A step title is too long.' } } })
    await w.press(w.edit(2))
    await w.setValue(w.input('Title')!, 'Order a laptop')
    await w.press(w.button('Save step'))

    assert.ok(w.drawer() !== null, 'the drawer is still open')
    says(w.drawer()!.textContent!, 'A step title is too long.')
    assert.equal(w.input('Title')!.getAttribute('value'), 'Order a laptop', 'with what was typed')
    assert.equal(w.button('Save step')!.hasAttribute('disabled'), false, 'and it can be tried again')
  })

  it('says in the drawer when somebody else saved first, and keeps what was typed', async () => {
    const w = await openWorkspace({ answers: { 'PUT /processes/7/graph': { __status: 409, message: 'Somebody saved this process after you opened it.' } } })
    await w.press(w.edit(2))
    await w.setValue(w.input('Title')!, 'Order a laptop')
    await w.press(w.button('Save step'))

    says(w.drawer()!.textContent!, 'Somebody saved this process after you opened it.')
    says(w.drawer()!.textContent!, 'Your changes here have not been saved.')
    assert.equal(w.input('Title')!.getAttribute('value'), 'Order a laptop')
  })

  it('is not lost by closing the drawer with its X: the change stays in the working copy, marked as not saved', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Title')!, 'Order a laptop')
    await w.press(w.button('Close'))

    assert.ok(w.drawer() === null, 'the drawer closed')
    assert.deepEqual(w.titles(), ['Collect documents', 'Order a laptop', 'Welcome call'])
    says(w.text(), 'Unsaved changes')
    assert.equal(w.calls('PUT', '/graph').length, 0, 'and nothing was sent')
  })
})

describe('the header has one filled button: the one the person most likely comes for', () => {
  afterEach(disposeAll)

  /** Which of the three buttons that do something are filled. */
  const filledOf = (w: Opened) => ['Save', 'Publish', 'Start a run'].filter((name) => {
    const found = w.buttons().find((button) => w.nameOf(button) === name)

    return found !== undefined && isFilled(found)
  })

  it('is Save while there are edits that are not saved', async () => {
    const w = await openWorkspace({}, PUBLISHED)
    await w.press(w.button('Move step 1 down'))

    assert.deepEqual(filledOf(w), ['Save'])
    assert.equal(isOutlined(w.publishButton()), true, 'Publish waits for it')
    assert.equal(isOutlined(w.button('Start a run')!), true)
  })

  it('is Publish for a draft, and for a published process the server says has changes waiting', async () => {
    const draft = await openWorkspace()
    assert.deepEqual(filledOf(draft), ['Publish'])
    await disposeAll()

    const waiting = await openWorkspace({}, { ...PUBLISHED, unpublished_changes: true })
    assert.deepEqual(filledOf(waiting), ['Publish'])
  })

  it('is Start a run for a published process that is saved and has nothing to publish, with Publish switched off', async () => {
    const w = await openWorkspace({}, PUBLISHED)

    assert.deepEqual(filledOf(w), ['Start a run'])
    assert.equal(w.publishButton().hasAttribute('disabled'), true, 'there is nothing to publish')
    assert.equal(w.button('Save')!.hasAttribute('disabled'), true, 'and nothing to save')
  })

  it('is none at all when the person may not start the process and there is nothing to save or publish: nothing is loud for the sake of it', async () => {
    const w = await openWorkspace({}, { ...PUBLISHED, can: { edit: true, delete: false, start: false, publish: true } })

    assert.deepEqual(filledOf(w), [])
    assert.ok(w.button('Start a run') === null, 'and there is no Start a run to be loud')
  })
})

describe('the mark that says there is work that is not saved', () => {
  afterEach(disposeAll)

  it('is a badge beside the status, which is said only while there is something unsaved', async () => {
    const w = await openWorkspace()
    assert.deepEqual(lineParts(w).slice(0, 2), ['Draft', 'In HRMS › Recruitment'], 'nothing is marked while nothing is changed')

    await w.press(w.button('Move step 1 down'))
    assert.deepEqual(lineParts(w).slice(0, 2), ['Draft', 'Unsaved changes'], 'the badge comes straight after the status')
    const badge = w.k.one('h2')!.nextElementSibling!.children[1]
    assert.equal(badge.classList.contains('rounded-full'), true, 'a badge, not 12 px of grey words')
    assert.equal(badge.getAttribute('aria-hidden'), 'true', 'the screen reader hears the status line instead, which says it once')

    await w.press(w.button('Save'))
    assert.equal(w.text().includes('Unsaved changes'), false, 'and it is gone once saved')
  })

  it('asks the browser to ask before the page is closed or reloaded, only while there is something unsaved', async () => {
    const w = await openWorkspace()
    const closing = () => {
      const event = new w.k.w.Event('beforeunload', { cancelable: true })
      w.k.w.dispatchEvent(event)

      return event.defaultPrevented
    }

    assert.equal(closing(), false, 'nothing is changed: the browser is not asked')
    await w.press(w.button('Move step 1 down'))
    assert.equal(closing(), true, 'there is work to lose')
    await w.press(w.button('Save'))
    assert.equal(closing(), false, 'saved: not asked any more')
  })
})

describe('a step card', () => {
  afterEach(disposeAll)

  it('opens as a whole: its title is the one button, stretched over the card, and the buttons that move the step sit above it', async () => {
    const w = await openWorkspace()
    const card = w.row('s2')
    const open = w.edit(2)!
    const movers = w.button('Move step 2 up')!.parentElement!

    assert.equal(card.classList.contains('relative'), true, 'the card is what the stretched button is measured against')
    assert.deepEqual(['after:absolute', 'after:inset-0'].filter((name) => open.classList.contains(name)), ['after:absolute', 'after:inset-0'])
    assert.deepEqual(['relative', 'z-10'].filter((name) => movers.classList.contains(name)), ['relative', 'z-10'], 'the arrows and the add button stay on top, so they still work')
    assert.equal(card.classList.contains('hover:bg-muted/40'), true, 'and the card shows it can be pressed when the pointer is over it')
  })

  it('has "Nobody yet" as a chip under that button, not a control of its own, so pressing it opens the same drawer', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's2' ? { ...row, assignee_type: null, assignee_value: null } : row)) })
    const card = w.row('s2')
    const chip = Array.from(card.querySelectorAll('*')).find((el) => el.children.length === 0 && el.textContent === 'Nobody yet')!

    assert.ok(chip !== undefined, 'the chip is there')
    assert.ok(chip.closest('button') === null, 'it is not a button inside the button')
    for (let el: Element | null = chip; el !== null && el !== card; el = el.parentElement) {
      assert.equal(el.classList.contains('relative') || el.classList.contains('absolute') || Array.from(el.classList).some((name) => name.startsWith('z-')), false, 'nothing lifts it above the stretched title')
    }
    assert.deepEqual(w.buttons(card).map((button) => w.nameOf(button)), ['Edit step 2: Set up a laptop', 'Move step 2 up', 'Move step 2 down', 'Add a step after step 2'])
  })

  it('has icon buttons of the ordinary size, not the 28 px one', async () => {
    const w = await openWorkspace()

    for (const name of ['Move step 2 up', 'Move step 2 down', 'Add a step after step 2']) {
      const button = w.button(name)!
      assert.deepEqual(['size-8', 'size-7'].filter((size) => button.classList.contains(size)), ['size-8'], name)
    }
  })

  it('says the kind of a step in the line under its title, not beside the title, and has a height of its own', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's2' ? { ...row, step_type: 'approval' as const } : row)) })
    const title = w.edit(2)!
    const meta = title.nextElementSibling!

    assert.ok(title.previousElementSibling === null, 'nothing beside the title')
    assert.equal(meta.firstElementChild!.textContent, 'Approval')
    assert.equal(w.row('s2').classList.contains('min-h-16'), true, 'a card is never shorter than the tallest of the usual ones')
  })

  it('puts the dot between two facts inside the fact it comes before, so a line that wraps never ends on one', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 2, module_label: 'HRIT Management', submodule_label: 'Attendance Management', group_label: 'Quarterly close' })
    const meta = w.edit(1)!.nextElementSibling!
    const header = Array.from(w.k.one('h2')!.nextElementSibling!.children).map((child) => (child.textContent ?? '').trim()).filter((text) => text !== '')

    assert.deepEqual(Array.from(meta.children).map((child) => child.textContent), ['Anyone who is an HR manager', '· Due 3 days after it starts'])
    assert.deepEqual(header, ['Published', 'Version 2', '· In HRIT Management › Attendance Management', '· Group: Quarterly close'])
    assert.equal(header.some((piece) => piece.endsWith('·')), false, 'no piece ends on a dot')
  })
})

describe('what is wrong with a process, said once', () => {
  afterEach(disposeAll)

  const lines = (w: Opened) => w.k.all('section[aria-labelledby="process-problems-title"] li')
  const nobodyIn = (titles: string[]) => ({ steps: linearGraph(titles).steps.map((row) => (row.step_type === 'task' ? { ...row, assignee_type: null, assignee_value: null } : row)), edges: linearGraph(titles).edges })

  it('is one line for steps with the same mistake, with a count, and its link opens the first of them, so the list can be worked from the top', async () => {
    const w = await openWorkspace({}, nobodyIn(['A', 'B', 'C', 'D', 'E', 'F']))

    assert.equal(lines(w).length, 1, 'six steps, one line')
    says(lines(w)[0].textContent!, '6 steps: nobody to do them')
    says(w.text(), '6 things to fix before you can publish')
    await w.press(w.button('Go to step 1'))
    assert.equal(w.input('Title')!.getAttribute('value'), 'A', 'it opens the first')
    await w.setValue(w.input('Who does this step')!, 'run_starter')
    await w.press(w.button('Close'))

    says(lines(w)[0].textContent!, '5 steps: nobody to do them')
    assert.ok(w.button('Go to step 2') !== null, 'and the link has moved on to the next one')
  })

  it('puts "Nobody yet" on the card as a chip and nothing more: no "Needs fixing" line, no amber border', async () => {
    const w = await openWorkspace({}, nobodyIn(TITLES))
    const card = w.row('s2')

    says(card.textContent!, 'Nobody yet')
    assert.equal(card.textContent!.includes('Needs fixing'), false, 'the list above the steps says what is wrong once')
    assert.deepEqual(Array.from(card.classList).filter((name) => name.includes('warning')), [], 'the card is not tinted or bordered amber')
  })

  it('cuts a long title between two words, inside curly quotes, and names the step by it', async () => {
    const long = 'Collect every document that a new joiner has to bring on the first day, including the ones from the previous employer'
    const w = await openWorkspace({}, { steps: linearGraph([long, 'Two']).steps.map((row) => (row.node_key === 's1' ? { ...row, assignee_type: null, assignee_value: null } : row)) })
    const line = lines(w)[0].querySelector('span')!.textContent!
    const found = /^“(.+)…”: nobody to do it$/.exec(line)

    assert.ok(found !== null, `a quoted title cut with an ellipsis, then what is wrong: ${line}`)
    assert.ok(long.startsWith(found![1]), 'what is quoted is the start of the title')
    assert.equal(long.charAt(found![1].length), ' ', 'and the cut falls between two words, not inside one')
  })
})

describe('where a process starts and where it ends', () => {
  afterEach(disposeAll)

  const boxOf = (w: Opened, start: string) => w.k.all('div').find((el) => (el.textContent ?? '').startsWith(start) && el.children.length <= 1 && el.classList.contains('rounded-lg'))!

  it('says what the process says about them when it says anything, in a box with a solid border, not an empty drop zone', async () => {
    const graph = linearGraph(TITLES)
    const steps = graph.steps.map((row) => (row.node_key === 'start' ? { ...row, title: 'An offer is accepted' } : row.node_key === 'end' ? { ...row, title: 'The joiner has a laptop, a desk and a signed contract' } : row))
    const w = await openWorkspace({}, { steps })

    says(w.text(), 'Starts here: An offer is accepted')
    says(w.text(), 'Ends here: The joiner has a laptop, a desk and a signed contract')
    for (const box of [boxOf(w, 'Starts here'), boxOf(w, 'Ends here')]) {
      assert.equal(box.classList.contains('border-dashed'), false, 'solid')
      assert.equal(box.classList.contains('border'), true, 'a hairline')
    }
  })

  it('says only "Starts here" and "Ends here" when it has nothing more to say', async () => {
    const w = await openWorkspace()

    assert.equal(boxOf(w, 'Starts here').textContent, 'Starts here')
    assert.equal(boxOf(w, 'Ends here').textContent, 'Ends here')
  })
})

describe('the sentence about what was just done', () => {
  afterEach(disposeAll)

  const rename = async (w: Opened, name: string) => {
    await w.openMenu('More actions')
    await w.press(w.menuItem('Edit the details'))
    await w.setValue(w.input('Name')!, name)
    await w.press(w.button('Save details'))
  }

  it('waits until the process has been read again, so it never says "Published as version 2." above a chip that still says Draft', async () => {
    let reads = 0
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const before = detail({ id: 7, name: 'Onboard a new joiner' }, TITLES)
    const after = { ...detail({ id: 7, name: 'Onboard a new joiner', status: 'active', current_version: 2, unpublished_changes: false }, TITLES), etag: 'etag-2' }
    const w = await openWorkspace({ answers: { 'GET /processes/7': () => { reads += 1; return reads === 1 ? before : held } } })
    await w.press(w.publishButton())
    await w.press(w.buttons(w.drawer()!).find((b) => (b.textContent ?? '').trim() === 'Publish'))
    await w.k.tick(30)

    assert.equal(w.text().includes('Published as version 2.'), false, 'the process is being read again: nothing is said yet')
    assert.equal(lineParts(w)[0], 'Draft', 'and the status still says what the page knows')
    release(after)
    await w.k.tick(30)
    await w.k.tick(30)
    says(w.text(), 'Published as version 2.')
    assert.equal(lineParts(w)[0], 'Published', 'the status and the sentence arrive together')
  })

  it('clears itself after a few seconds, and at the next edit', async () => {
    const w = await openWorkspace({}, {}, { noticeMs: 1000 })

    await rename(w, 'Welcome a new joiner')
    says(w.text(), 'Details saved.')
    await w.k.tick(1300)
    assert.equal(w.text().includes('Details saved.'), false, 'gone after its time')

    await rename(w, 'Welcome a joiner')
    says(w.text(), 'Details saved.')
    await w.press(w.button('Move step 1 down'))
    assert.equal(w.text().includes('Details saved.'), false, 'gone as soon as the person does something else')
  })
})

describe('the Runs tab, and a name that is too long for one line', () => {
  afterEach(disposeAll)

  it('lets the name of a run take two lines and carries all of it', async () => {
    const long = 'Onboarding for a new joiner who is also a contractor and a visiting lecturer, started from the Dubai office'
    const w = await openWorkspace({ runs: [{ id: 90, process_id: 7, process_name: 'Onboard', name: null, subject_label: long, status: 'running', progress: { done: 1, total: 4 }, started_by_name: 'Meera Joshi', started_at: '2026-12-14T06:00:00Z', completed_at: null, waiting_on: [], steps: run().steps }] }, { status: 'active', current_version: 1 })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'Runs'))
    const link = w.k.all('a').find((a) => a.getAttribute('href') === '/platform-services/add-process/runs/90')!

    assert.equal(link.getAttribute('title'), long)
    assert.deepEqual(['line-clamp-2', 'break-words'].filter((name) => link.classList.contains(name)), ['line-clamp-2', 'break-words'])
    assert.equal(link.classList.contains('truncate'), false)
  })
})
