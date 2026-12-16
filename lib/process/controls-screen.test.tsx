import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { detail, linearGraph, summary } from './fixtures'
import { mountWorld, says, type World } from './screen-kit'
import type { ProcessDetail } from './types'

/**
 * The controls the other screen tests do not reach, one test each, so that no button or select in the Process builder is a control that does nothing: the kind of a step, where
 * it goes next, ways out and steps that start together, a copy of a process, the run filters, and the long list of problems.
 */

const PEOPLE = { list: async () => [{ id: 41, name: 'Priya Shah', hint: 'HR' }] }
const DOCUMENTS = { list: async () => ({ sops: [], policies: [], rules: [] }) }
const TITLES = ['Collect documents', 'Set up a laptop', 'Welcome call']

async function openWorkspace(over: Partial<World> = {}, process: Partial<ProcessDetail> = {}, people = PEOPLE, props: Record<string, unknown> = {}) {
  const m = await mountWorld({ details: { 7: detail({ id: 7, name: 'Onboard a new joiner', ...process }, TITLES) }, ...over }, '', '/platform-services/add-process/7')
  const { ProcessWorkspace } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessWorkspace, { processId: 7, scope: 'all', canManage: true, people, documents: DOCUMENTS, ...props })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  const row = (key: string) => m.k.one(`li[data-step="${key}"]`)!
  const edit = (number: number) => m.button(m.buttons().map((b) => m.nameOf(b)).find((name) => name.startsWith(`Edit step ${number}:`)) ?? '')
  const graphSent = () => m.calls.filter((call) => call.method === 'PUT' && call.path.endsWith('/graph')).map((call) => call.body as { steps: Array<{ node_key: string; step_type: string }>; edges: Array<{ source_node_key: string; target_node_key: string; label: string | null }> })
  const ways = () => graphSent().at(-1)!.edges.map((edge) => `${edge.source_node_key}>${edge.target_node_key}${edge.label ? `(${edge.label})` : ''}`).sort()

  return { ...m, row, edit, graphSent, ways }
}

describe('the kind of a step', () => {
  afterEach(disposeAll)

  it('can be changed in the drawer, and the row says what it now is', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Kind of step')!, 'approval')

    says(w.row('s2').textContent!, 'Approval')
    assert.equal(w.row('s1').textContent!.includes('Approval'), false)
  })

  it('a task made into a decision gets two named ways out, and a decision made into a task keeps one', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(2))
    await w.setValue(w.input('Kind of step')!, 'decision')
    assert.equal(w.input('Name of way out 1')!.getAttribute('value'), 'Yes')
    assert.equal(w.input('Name of way out 2')!.getAttribute('value'), 'No')

    await w.setValue(w.input('Kind of step')!, 'task')
    assert.ok(w.input('Name of way out 1') === null, 'expected: w.input("Name of way out 1") === null')
    assert.ok(w.input('After this step'), 'it goes back to one way out')
  })

  it('a Wait made out of a task asks for a length of time at once', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.setValue(w.input('Kind of step')!, 'wait_delay')

    assert.ok(w.input('Wait for'), 'expected: w.input("Wait for")')
    assert.ok(w.row('s1').textContent!.includes('Waits 3 days'), 'it keeps the length the task had')
  })
})

describe('where a step goes next', () => {
  afterEach(disposeAll)

  it('"After this step" starts as the next one in the list, names which, and can be sent to another step', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    const select = w.input('After this step')!

    assert.equal(select.value, '__auto__')
    const options = Array.from(select.querySelectorAll('option')).map((option) => option.textContent)
    assert.ok(options.includes('The next step in the list (Step 2: “Set up a laptop”)'), `the way on is named with the step in curly quotes: ${options.join(' | ')}`)

    await w.setValue(select, 's3')
    says(w.row('s1').textContent!, 'Then goes to step 3')
    await w.press(w.button('Save step'))
    assert.deepEqual(w.ways(), ['s1>s3', 's2>s3', 's3>end', 'start>s1'])
  })

  it('and can be sent back to the next one in the list, which says nothing in the row', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.setValue(w.input('After this step')!, 's3')
    await w.setValue(w.input('After this step')!, '__auto__')

    assert.equal(w.row('s1').textContent!.includes('Then goes to'), false)
    assert.equal(w.text().includes('Unsaved changes'), false, 'back where it was is not a change')
  })

  it('can be sent straight to the end', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.setValue(w.input('After this step')!, 'end')

    says(w.row('s1').textContent!, 'Then goes to the end')
  })

  it('an approval can be given ways out, which are named, added and taken away one at a time', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Approval'))
    await w.press(w.button('Name the ways out'))

    assert.equal(w.input('Name of way out 1')!.getAttribute('value'), 'Approved')
    assert.equal(w.input('Name of way out 2')!.getAttribute('value'), 'Rejected')
    assert.equal(w.button('Remove way out 1')!.hasAttribute('disabled'), false, 'an approval may go back to one way out')

    await w.press(w.button('Add a way out'))
    assert.ok(w.input('Name of way out 3'), 'expected: w.input("Name of way out 3")')
    await w.press(w.button('Remove way out 3'))
    assert.ok(w.input('Name of way out 3') === null, 'expected: w.input("Name of way out 3") === null')
  })

  it('a decision cannot be left with fewer than two ways out', async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Decision'))

    assert.equal(w.button('Remove way out 1')!.hasAttribute('disabled'), true)
    assert.equal(w.button('Remove way out 2')!.hasAttribute('disabled'), true)
    await w.press(w.button('Add a way out'))
    assert.equal(w.button('Remove way out 3')!.hasAttribute('disabled'), false)
  })

  it('a step can start another at the same time, which is listed and can be stopped', async () => {
    const w = await openWorkspace()
    await w.press(w.edit(1))
    await w.press(w.button('Also start another step at the same time'))

    says(w.dialog()!.textContent!, 'Starts together')
    assert.ok(w.input('Step 2 that starts together'), 'expected: w.input("Step 2 that starts together")')
    assert.ok(w.row('s1').textContent!.includes('Starts step 2 and step 3 together') || w.row('s1').textContent!.includes('Starts step 2 and the end together') || w.row('s1').textContent!.includes('together'), 'expected: w.row("s1").textContent!.includes("Starts step 2 and step 3 togethe...')
    await w.press(w.button('Stop starting step 2 together'))

    assert.equal(w.dialog()!.textContent!.includes('Starts together'), false)
  })
})

describe('the people a step can be given to', () => {
  afterEach(disposeAll)

  it('says so when the list of people could not be loaded, instead of showing an empty list', async () => {
    const w = await openWorkspace({}, {}, { list: async () => { throw new Error('The directory is down.') } })
    await w.press(w.edit(1))
    await w.setValue(w.input('Who does this step')!, 'specific_user')
    await w.k.tick(30)

    says(w.dialog()!.textContent!, 'The directory is down.')
  })

  it('keeps the name of a person who has left the list, so the field never looks empty', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's1' ? { ...row, assignee_type: 'specific_user' as const, assignee_value: '999', assignee_label: 'Asha Rao' } : row)) })
    await w.press(w.edit(1))
    await w.k.tick(30)

    assert.equal(w.k.all('[role="combobox"]').find((el) => el.getAttribute('aria-label') === 'Person')!.textContent!.trim(), 'Asha Rao')
  })
})

describe('a copy of a process', () => {
  afterEach(disposeAll)

  it('"Make a copy" makes one and opens it', async () => {
    const w = await openWorkspace()
    await w.openMenu('More actions')
    await w.press(w.menuItem('Make a copy'))

    assert.deepEqual(w.calls.filter((call) => call.method === 'POST').map((call) => call.path), ['/process-builder/processes/7/duplicate'])
    assert.deepEqual(w.router.written, ['/platform-services/add-process/502'])
  })

  it('a refusal to copy is said at the top and nobody is taken anywhere', async () => {
    const w = await openWorkspace({ answers: { 'POST /processes/7/duplicate': { __status: 403, message: 'You may not add processes here.' } } })
    await w.openMenu('More actions')
    await w.press(w.menuItem('Make a copy'))

    says(w.text(), 'You may not add processes here.')
    assert.deepEqual(w.router.written, [])
  })

  it('"A copy of another process" in the New process sheet lists the processes, and makes the new one from the one chosen', async () => {
    const m = await mountWorld({ processes: [summary({ id: 31, name: 'Exit interview' }), summary({ id: 32, name: 'Leave approval' })] })
    const { ProcessHub } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessHub, { scope: 'all', canManage: true })))
    for (let i = 0; i < 4; i += 1) await m.k.tick(30)
    await m.press(m.button('New process'))
    await m.setValue(m.input('Name')!, 'Exit interview for contractors')
    await m.press(m.k.all('label').find((l) => (l.textContent ?? '').trim() === 'A copy of another process')!.querySelector('input'))
    await m.k.tick(30)
    await m.choose('Process to copy', 'Leave approval')
    await m.press(m.button('Create and edit steps'))

    const made = m.calls.find((call) => call.method === 'POST' && call.path === '/process-builder/processes')!
    assert.deepEqual(made.body!.from, { kind: 'process', id: 32 })
  })
})

describe('the Runs tab filters', () => {
  afterEach(disposeAll)

  it('asks for the runs in progress, then finished ones, then all of them', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 1 })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'Runs'))
    const asked = () => w.calls.filter((call) => call.method === 'GET' && call.path === '/process-builder/runs').map((call) => call.query.get('status'))

    assert.deepEqual(asked(), ['running'])
    await w.press(w.k.all('label').find((l) => (l.textContent ?? '').trim() === 'Finished')!.querySelector('input'))
    await w.press(w.k.all('label').find((l) => (l.textContent ?? '').trim() === 'All')!.querySelector('input'))
    assert.deepEqual(asked(), ['running', 'completed', null])
  })

  it('says nothing is running, and points at the one Start a run button, which is the page’s own', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 1 })
    await w.press(w.k.all('[role="tab"]').find((tab) => tab.textContent === 'Runs'))

    says(w.text(), 'Nothing is running')
    says(w.text(), 'Use “Start a run” above to give each step to its person in turn.')
    const starts = w.buttons().filter((b) => w.nameOf(b) === 'Start a run')
    assert.equal(starts.length, 1, 'one Start a run on the screen: a second one a hand’s width below it would be the same button twice')
    assert.ok(!w.k.all('[role="tabpanel"]').some((panel) => panel.contains(starts[0])), 'and it is above the tabs, in the page’s header, not inside the Runs tab')
  })
})

describe('a long list of problems', () => {
  afterEach(disposeAll)

  it('shows the first five, says how many there are, and shows them all when asked', async () => {
    const eight = Array.from({ length: 8 }, (_value, index) => `Step title ${index + 1}`)
    const graph = linearGraph(eight)
    // Each step is given to the head of a department, which this process does not belong to: eight different sentences, none folded into another.
    const w = await openWorkspace({}, { steps: graph.steps.map((row) => (row.step_type === 'task' ? { ...row, assignee_type: 'department_head' as const, assignee_value: null } : row)), edges: graph.edges })

    says(w.text(), '8 things to fix before you can publish')
    assert.equal(w.k.all('section[aria-labelledby="process-problems-title"] li').length, 5)
    await w.press(w.button('Show all 8'))
    assert.equal(w.k.all('section[aria-labelledby="process-problems-title"] li').length, 8)
    await w.press(w.button('Show fewer'))
    assert.equal(w.k.all('section[aria-labelledby="process-problems-title"] li').length, 5)
  })
})

describe('what a step holds that this editor does not offer', () => {
  afterEach(disposeAll)

  it('a way of naming a person that is no longer offered is shown as it is and is not cleared by a save', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's1' ? { ...row, assignee_type: 'dynamic_field' as const, assignee_value: 'requester.manager_id' } : row)) })

    says(w.row('s1').textContent!, 'A person named when it starts')
    await w.press(w.edit(1))
    assert.equal(w.input('Who does this step')!.value, 'dynamic_field')
    const kinds = Array.from(w.input('Who does this step')!.querySelectorAll('option')).map((option) => option.textContent)
    assert.ok(kinds.includes('A person named when it starts'), `the way it is held is still on the list: ${kinds.join(' | ')}`)
    await w.setValue(w.input('Title')!, 'Collect the documents')
    await w.press(w.button('Save step'))

    const sent = (w.graphSent()[0].steps as unknown as Array<{ node_key: string; assignee_type: string | null; assignee_value: string | null }>).find((step) => step.node_key === 's1')!
    assert.deepEqual([sent.assignee_type, sent.assignee_value], ['dynamic_field', 'requester.manager_id'])
  })

  it('a kind of step this editor does not offer is shown as a plain step and is not turned into a task by a save', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's2' ? { ...row, step_type: 'script_hook' as never } : row)) })

    says(w.row('s2').textContent!, 'Set up a laptop')
    await w.press(w.edit(2))
    assert.equal(w.input('Kind of step')!.value, 'script_hook')
    await w.setValue(w.input('Title')!, 'Set up a new laptop')
    await w.press(w.button('Save step'))

    assert.equal(w.graphSent()[0].steps.find((step) => step.node_key === 's2')!.step_type, 'script_hook')
  })
})

describe('leaving a process with changes that are not saved', () => {
  afterEach(disposeAll)

  const PUBLISHED = { status: 'active' as const, current_version: 1, unpublished_changes: false }
  type Opened = Awaited<ReturnType<typeof openWorkspace>>

  /** A published process with one move that is not saved. */
  const changed = async () => {
    const w = await openWorkspace({}, PUBLISHED)
    await w.press(w.button('Move step 1 down'))

    return w
  }
  const asked = (w: Opened) => w.dialog()?.textContent ?? ''
  const back = (w: Opened) => w.k.all('a').find((a) => (a.textContent ?? '').trim() === 'All processes')!

  it('asks before Start a run, says what is lost, and opens the run only when the person says so', async () => {
    const w = await changed()
    await w.press(w.button('Start a run'))

    says(asked(w), 'Start a run without your changes?')
    says(asked(w), 'A run uses the published steps, which do not have them, and they are lost when the run opens.')
    assert.ok(w.input('What or who is it about?') === null, 'the run has not been offered yet')
    await w.press(w.button('Cancel', w.dialog()!))
    assert.ok(w.dialog() === null, 'the question closed')
    assert.ok(w.input('What or who is it about?') === null, 'and nothing else opened')
    assert.equal(w.k.all('button').some((b) => w.nameOf(b) === 'Save' && !b.hasAttribute('disabled')), true, 'the changes are still there to be saved')

    await w.press(w.button('Start a run'))
    await w.press(w.button('Start the run'))
    assert.ok(w.input('What or who is it about?') !== null, 'now the run is offered')
  })

  it('does not ask before Start a run when nothing is changed', async () => {
    const w = await openWorkspace({}, PUBLISHED)
    await w.press(w.button('Start a run'))

    assert.ok(w.input('What or who is it about?') !== null, 'the run is offered at once')
    assert.equal(asked(w).includes('without your changes'), false)
  })

  it('asks before Make a copy, which is made from the saved process, and makes it only when the person says so', async () => {
    const w = await changed()
    await w.openMenu('More actions')
    await w.press(w.menuItem('Make a copy'))

    says(asked(w), 'Make a copy without your changes?')
    await w.press(w.button('Cancel', w.dialog()!))
    assert.equal(w.calls.filter((call) => call.method === 'POST').length, 0, 'nothing was made')
    assert.deepEqual(w.router.written, [])

    await w.openMenu('More actions')
    await w.press(w.menuItem('Make a copy'))
    await w.press(w.button('Make the copy'))
    assert.deepEqual(w.calls.filter((call) => call.method === 'POST').map((call) => call.path), ['/process-builder/processes/7/duplicate'])
    assert.deepEqual(w.router.written, ['/platform-services/add-process/502'])
  })

  it('says in the question about deleting that the changes go with it, and says nothing of them when there are none', async () => {
    const w = await changed()
    await w.openMenu('More actions')
    await w.press(w.menuItem('Delete the process'))
    says(asked(w), 'You have changes to the steps that are not saved, and they go with it.')
    await w.press(w.button('Cancel', w.dialog()!))
    await disposeAll()

    const clean = await openWorkspace({}, PUBLISHED)
    await clean.openMenu('More actions')
    await clean.press(clean.menuItem('Delete the process'))
    says(asked(clean), 'Delete this process?')
    assert.equal(asked(clean).includes('not saved'), false)
  })

  it('asks before the way back leaves the page, and goes only when the person says so', async () => {
    const w = await changed()
    await w.press(back(w))

    says(asked(w), 'Leave without saving?')
    assert.deepEqual(w.router.written, [], 'the page has not been left')
    await w.press(w.button('Cancel', w.dialog()!))
    assert.deepEqual(w.router.written, [], 'and still has not, after the person said no')

    await w.press(back(w))
    await w.press(w.button('Leave'))
    assert.deepEqual(w.router.written, ['/platform-services/add-process'])
  })

  it('does not ask before the way back when nothing is changed', async () => {
    const w = await openWorkspace({}, PUBLISHED)
    await w.press(back(w))

    assert.ok(w.dialog() === null, 'no question')
  })
})

describe('a Notify step and a step given to a role', () => {
  afterEach(disposeAll)

  const addNotify = async () => {
    const w = await openWorkspace()
    await w.openMenu('Add a step')
    await w.press(w.menuItem('Notify'))

    return w
  }
  const kindsOf = (w: Awaited<ReturnType<typeof openWorkspace>>, label: string) => Array.from(w.input(label)!.querySelectorAll('option')).map((option) => option.textContent)

  it('is told to a named person or a way of finding one, and never to "Anyone with a role", which has no single person to tell', async () => {
    const w = await addNotify()

    assert.deepEqual(kindsOf(w, 'Who is told'), ['Nobody yet', 'A named person', 'The person who starts the process', 'Whoever did the step before', 'The manager of the person it is about'])
    says(w.dialog()!.textContent!, 'A step with nobody to tell blocks publishing')
    assert.ok(w.input('Who does this step') === null, 'and it is not asked who does it')
  })

  it('is a problem while nobody is named, in the words the server uses for it, and stops being one when somebody is', async () => {
    const w = await addNotify()

    says(w.text(), '“Notify”: nobody to tell')
    await w.setValue(w.input('Who is told')!, 'run_starter')
    assert.equal(w.text().includes('nobody to tell'), false)
  })

  it('says under "Anyone with a role" that nobody is told by themselves, and says it for that kind only', async () => {
    const SAID = 'Nobody is told by themselves. People who can open the Process builder see this step waiting and take it. To tell one person, name them.'
    const w = await openWorkspace()
    await w.press(w.edit(1))

    says(w.dialog()!.textContent!, SAID)
    for (const kind of ['run_starter', 'previous_doer', 'specific_user', '']) {
      await w.setValue(w.input('Who does this step')!, kind)
      assert.equal(w.dialog()!.textContent!.includes('Nobody is told by themselves'), false, `not said for "${kind || 'nobody yet'}"`)
    }
    await w.setValue(w.input('Who does this step')!, 'role')
    says(w.dialog()!.textContent!, SAID)
  })
})

describe('the title of the page around a process', () => {
  afterEach(disposeAll)

  it('is the process’s own name, reported to the page and again when it is renamed, and then not drawn again by the screen', async () => {
    const said: string[] = []
    const w = await openWorkspace({}, {}, PEOPLE, { onTitle: (name: string) => said.push(name), hideBack: true })

    assert.deepEqual(said, ['Onboard a new joiner'])
    assert.ok(w.k.one('h2') === null, 'no heading of its own')
    assert.equal(w.k.all('a').some((a) => (a.textContent ?? '').trim() === 'All processes'), false, 'and no way back, since the page around it has one')
    await w.openMenu('More actions')
    await w.press(w.menuItem('Edit the details'))
    await w.setValue(w.input('Name')!, 'Welcome a new joiner')
    await w.press(w.button('Save details'))

    assert.deepEqual(said, ['Onboard a new joiner', 'Welcome a new joiner'])
  })

  it('is drawn by the screen itself, with a way back, when nothing around it shows it', async () => {
    const w = await openWorkspace()

    assert.equal(w.k.one('h2')!.textContent, 'Onboard a new joiner')
    assert.equal(w.k.one('h2')!.getAttribute('title'), 'Onboard a new joiner')
    assert.deepEqual(['line-clamp-2', 'break-words'].filter((name) => w.k.one('h2')!.classList.contains(name)), ['line-clamp-2', 'break-words'], 'two lines at most, all of it carried')
    assert.equal(w.k.all('a').filter((a) => (a.textContent ?? '').trim() === 'All processes').length, 1, 'one way back')
  })
})

describe('who starts a process, and starting one', () => {
  afterEach(disposeAll)

  it('names the person who starts the process in one way, in the step list and in the drawer', async () => {
    const w = await openWorkspace({}, { steps: linearGraph(TITLES).steps.map((row) => (row.node_key === 's1' ? { ...row, assignee_type: 'run_starter' as const, assignee_value: null } : row)) })
    says(w.row('s1').textContent!, 'The person who starts the process')
    await w.press(w.edit(1))

    const options = Array.from(w.input('Who does this step')!.querySelectorAll('option')).map((option) => option.textContent)
    assert.ok(options.includes('The person who starts the process'), `the drawer offers it in the same words: ${options.join(' | ')}`)
    assert.equal(w.text().includes('The person who started it'), false, 'and not in a third way')
    assert.equal(w.text().includes('Whoever starts the process'), false)
  })

  it('asks only what or who the run is about, and names the run after its process', async () => {
    const w = await openWorkspace({}, { status: 'active', current_version: 1, unpublished_changes: false })
    await w.press(w.button('Start a run'))

    assert.deepEqual(w.k.all('[role="dialog"] label').map((label) => (label.textContent ?? '').trim()), ['What or who is it about?'], 'one question')
    await w.setValue(w.input('What or who is it about?')!, 'A joiner who starts on 4 January')
    await w.press(w.buttons(w.dialog()!).find((b) => (b.textContent ?? '').trim() === 'Start'))

    const started = w.calls.find((call) => call.method === 'POST' && call.path === '/process-builder/processes/7/runs')!
    assert.equal(started.body!.name, 'Onboard a new joiner', 'the run is named after its process')
    assert.equal(started.body!.subject_label, 'A joiner who starts on 4 January')
  })
})
