import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { edgeRow, linearGraph, run, runStep, stepRow } from './fixtures'
import { mountWorld, says, type World } from './screen-kit'
import type { Run } from './types'

/**
 * A run in a fake browser, as different people see it: what the page says at the top, how each step reads in each state, which buttons each person is given, and what each
 * button asks and sends. The clock is fixed, and the vocabulary of CONTRACT section 1 is asserted on everything drawn.
 */

const NOW = new Date('2026-12-15T06:00:00Z')
const PEOPLE = { list: async () => [{ id: 41, name: 'Priya Shah', hint: 'HR' }, { id: 42, name: 'Meera Joshi', hint: null }] }

const HOLDER = 7
const STARTER = 5
const OUTSIDER = 99

async function openRun(data: Run, viewerId: number | null, over: Partial<World> = {}, props: Record<string, unknown> = {}) {
  const m = await mountWorld({ runDetails: { [data.id]: data }, ...over }, '', `/platform-services/add-process/runs/${data.id}`)
  const { ProcessRunView } = await import('../../components/domain/process')
  await m.k.render(m.router.wrap(m.k.h(ProcessRunView, { runId: data.id, viewerId, people: PEOPLE, now: NOW, ...props })))
  for (let i = 0; i < 4; i += 1) await m.k.tick(30)

  const step = (key: string) => m.k.one(`li[data-step="${key}"]`)!
  const names = (within: ParentNode) => m.buttons(within).map((b) => m.nameOf(b))
  const post = (suffix: string) => m.calls.filter((call) => call.method === 'POST' && call.path.endsWith(suffix))

  return { ...m, step, names, post }
}

describe('the top of a run', () => {
  afterEach(disposeAll)

  it('says who is being waited on and when it is due, and shows the rail with its sentence', async () => {
    const r = await openRun(run(), OUTSIDER)

    says(r.text(), 'Waiting on Ravi Nair, due 19 Dec')
    assert.equal(r.k.one('[role="img"]')!.getAttribute('aria-label'), 'Step 2 of 4: Set up laptop, in progress')
    says(r.text(), '1 of 4 steps done')
    assert.equal(r.k.one('h2')!.textContent, 'Asha Verma joins on 4 Jan', 'a run is named by what it is about')
    says(r.text(), 'Onboard a new joiner, version 2')
    says(r.text(), 'Started by Meera Joshi on 14 Dec')
    r.assertVocabulary()
  })

  it('says when a step is late, in the same sentence', async () => {
    const r = await openRun(run({ waiting_on: [{ node_key: 's2', title: 'Set up laptop', assignee_id: 7, assignee_name: 'Ravi Nair', due_at: '2026-12-12T06:00:00Z', task_id: 301 }] }), OUTSIDER)

    says(r.text(), 'Waiting on Ravi Nair, overdue by 3 days')
  })

  it('says a finished run is finished and a cancelled one is cancelled', async () => {
    const done = await openRun(run({ status: 'completed', completed_at: '2026-12-20T06:00:00Z', progress: { done: 4, total: 4 }, steps: run().steps.map((step) => ({ ...step, state: 'done' as const })) }), HOLDER)
    says(done.text(), 'Finished on 20 Dec')
    assert.equal(done.k.one('[role="img"]')!.getAttribute('aria-label'), 'All 4 steps done')
    await disposeAll()

    const gone = await openRun(run({ status: 'cancelled' }), HOLDER)
    says(gone.text(), 'Cancelled')
  })
})

describe('who a run is for', () => {
  afterEach(disposeAll)

  /** The line under the title of the run. */
  const metaLine = (r: Awaited<ReturnType<typeof openRun>>) => r.k.one('h2')!.nextElementSibling!.textContent
  const forHire = { name: 'E2E onboarding', subject_label: 'E2E hire', process_name: 'PB E2E Onboarding', process_version: 2, started_by_name: 'Meera Joshi', started_at: '2026-12-15T06:00:00Z' }

  it('is titled by what it is about, and says the name it was given by hand first in the line under it, then the process and its version, then who started it and when', async () => {
    const r = await openRun(run(forHire), OUTSIDER)

    assert.equal(r.k.one('h2')!.textContent, 'E2E hire')
    assert.equal(metaLine(r), 'E2E onboarding · PB E2E Onboarding, version 2 · Started by Meera Joshi on 15 Dec')
    r.assertVocabulary()
  })

  it('says it once, as the title, when the run has no name of its own: the line under it does not say it again', async () => {
    const r = await openRun(run({ ...forHire, name: null }), OUTSIDER)

    assert.equal(r.k.one('h2')!.textContent, 'E2E hire')
    assert.equal(metaLine(r), 'PB E2E Onboarding, version 2 · Started by Meera Joshi on 15 Dec')
  })

  it('is titled by its name when nobody was named, and says nothing about who it is for', async () => {
    const r = await openRun(run({ ...forHire, subject_label: null }), OUTSIDER)

    assert.equal(r.k.one('h2')!.textContent, 'E2E onboarding')
    assert.equal(metaLine(r), 'PB E2E Onboarding, version 2 · Started by Meera Joshi on 15 Dec')
    assert.equal(r.text().includes('For '), false)
  })
})

describe('whose turn it is', () => {
  afterEach(disposeAll)

  /** The pieces beside the title of a step: its title, then its chips. */
  const chipsOf = (r: Awaited<ReturnType<typeof openRun>>, key: string) => Array.from(r.step(key).querySelector('h3')!.parentElement!.children).map((child) => (child.textContent ?? '').trim())

  it('says "Waiting on you" to the person it is waiting on, and puts "Your turn" in place of the state of their step', async () => {
    const r = await openRun(run(), HOLDER)

    says(r.text(), 'Waiting on you, due 19 Dec')
    assert.equal(r.text().includes('Waiting on Ravi Nair'), false)
    assert.deepEqual(chipsOf(r, 's2'), ['Set up laptop', 'Your turn'], 'one chip for where the step stands, and for them it is their turn, not "Now" and "Your turn"')
    r.assertVocabulary()
  })

  it('names that person "You" on the step, and nobody else\'s step carries a chip', async () => {
    const r = await openRun(run(), HOLDER)

    says(r.step('s2').textContent!, 'You · Due 19 Dec')
    assert.equal(r.step('s2').textContent!.includes('Ravi Nair'), false, 'their own name is not shown to them')
    for (const key of ['s1', 's3', 's4']) assert.equal(r.step(key).textContent!.includes('Your turn'), false, key)
    says(r.step('s1').textContent!, 'Done 15 Dec by Asha Rao')
  })

  it('shows everybody else the names, as before, with no chip', async () => {
    for (const viewer of [STARTER, OUTSIDER, null]) {
      const r = await openRun(run(), viewer)

      says(r.text(), 'Waiting on Ravi Nair, due 19 Dec')
      says(r.step('s2').textContent!, 'Ravi Nair · Due 19 Dec')
      assert.equal(r.text().includes('Your turn') || r.text().includes('Waiting on you'), false, `viewer ${String(viewer)}`)
      await disposeAll()
    }
  })

  it('names the person and one other when it is waiting on two, and only the person\'s own step is theirs', async () => {
    const two = run({
      waiting_on: [
        { node_key: 's2', title: 'Set up laptop', assignee_id: 7, assignee_name: 'Ravi Nair', due_at: null, task_id: null },
        { node_key: 's3', title: 'Approve the seat', assignee_id: 8, assignee_name: 'Meera Joshi', due_at: null, task_id: null },
      ],
      steps: [
        runStep({ id: 12, node_key: 's2', title: 'Set up laptop', state: 'now', assignee_user_id: 7, assignee_name: 'Ravi Nair' }),
        runStep({ id: 13, node_key: 's3', title: 'Approve the seat', step_type: 'approval', state: 'now', assignee_user_id: 8, assignee_name: 'Meera Joshi' }),
      ],
    })
    const r = await openRun(two, HOLDER)

    says(r.text(), 'Waiting on you and Meera Joshi')
    assert.equal(chipsOf(r, 's2').includes('Your turn'), true, 'the person\'s own step has the chip')
    assert.equal(chipsOf(r, 's3').includes('Your turn'), false, 'the other person\'s does not')
    says(r.step('s3').textContent!, 'Meera Joshi')
  })

  it('says nothing of a turn once the run is over', async () => {
    const r = await openRun(run({ status: 'cancelled' }), HOLDER)

    assert.equal(r.text().includes('Your turn') || r.text().includes('Waiting on you'), false)
    says(r.text(), 'Cancelled')
  })
})

describe('the steps, in order', () => {
  afterEach(disposeAll)

  it('say what state each is in, who has it, and when; the current one is marked as the current step', async () => {
    const r = await openRun(run(), OUTSIDER)
    const items = r.k.all('ol[aria-label="Steps of this run"] > li')

    assert.equal(items.length, 4)
    assert.deepEqual(items.map((li) => li.getAttribute('aria-current')), [null, 'step', null, null])
    assert.deepEqual(items.map((li) => li.querySelector('h3')!.textContent), ['Collect documents', 'Set up laptop', 'Approve the seat', 'Welcome call'])
    says(items[0].textContent!, 'Done')
    says(items[0].textContent!, 'Done 15 Dec by Asha Rao')
    says(items[1].textContent!, 'Now')
    says(items[1].textContent!, 'Ravi Nair · Due 19 Dec')
    says(items[2].textContent!, 'Next')
    says(items[2].textContent!, 'Approval')
    says(items[3].textContent!, 'Upcoming')
  })

  it('a step nobody holds yet says "Nobody yet", and a step still to come says it will be decided when it starts', async () => {
    const r = await openRun(run({ steps: [runStep({ node_key: 's1', title: 'Review', state: 'now' }), runStep({ node_key: 's2', title: 'Sign off', state: 'upcoming' })] }), OUTSIDER)

    says(r.step('s1').textContent!, 'Nobody yet')
    says(r.step('s2').textContent!, 'Decided when it starts')
  })

  it('shows what was decided and any note, for a step that is done', async () => {
    const r = await openRun(run({ steps: [runStep({ node_key: 's1', title: 'Decide', state: 'done', outcome: 'Approved', notes: 'Budget confirmed.', assignee_name: 'Asha Rao' })] }), OUTSIDER)

    says(r.step('s1').textContent!, 'Outcome: Approved')
    says(r.step('s1').textContent!, 'Note: Budget confirmed.')
  })

  it('says in words that a step needs a new person or needs attention, and the rail says it too', async () => {
    const r = await openRun(run({ steps: [runStep({ node_key: 's2', title: 'Set up laptop', state: 'now', assignee_name: 'Ravi Nair', attention: 'needs_person' }), runStep({ node_key: 's3', title: 'Approve', state: 'upcoming' })] }), STARTER)

    says(r.step('s2').textContent!, 'Needs a new person')
    assert.equal(r.k.one('[role="img"]')!.getAttribute('aria-label'), 'Step 1 of 2: Set up laptop, needs a new person')
    await disposeAll()

    const other = await openRun(run({ steps: [runStep({ node_key: 's2', title: 'Set up laptop', state: 'now', assignee_name: 'Ravi Nair', attention: 'needs_attention' })] }), STARTER)
    says(other.step('s2').textContent!, 'Needs attention')
  })

  it('folds the activity away until it is asked for', async () => {
    const r = await openRun(run({ events: [{ at: '2026-12-14T06:00:00Z', by: 'Meera Joshi', text: 'Started the run' }, { at: '2026-12-15T06:00:00Z', by: 'Asha Rao', text: 'Completed Collect documents' }] }), HOLDER)
    const details = r.k.one('details')!

    says(details.querySelector('summary')!.textContent!, 'Activity (2)')
    assert.equal(details.hasAttribute('open'), false)
    says(details.textContent!, 'Asha Rao: Completed Collect documents')
  })

  it('shows no activity section when there is none', async () => {
    const r = await openRun(run(), HOLDER)

    assert.ok(r.k.one('details') === null, 'expected: r.k.one("details") === null')
  })
})

describe('which buttons each person is given', () => {
  afterEach(disposeAll)

  it('whoever holds the current step may complete it and open its task, and nothing else', async () => {
    const r = await openRun(run(), HOLDER)

    assert.deepEqual(r.names(r.step('s2')), ['Open my tasks, for step 2: Set up laptop', 'Complete step 2: Set up laptop'])
    assert.ok(r.button('Cancel the run') === null, 'expected: r.button("Cancel the run") === null')
    for (const key of ['s1', 's3', 's4']) assert.deepEqual(r.names(r.step(key)), [], `${key} has no button`)
  })

  it('whoever started the run may skip the step, give it to someone else and cancel the run, but not complete it for the holder', async () => {
    const r = await openRun(run(), STARTER)

    assert.deepEqual(r.names(r.step('s2')), ['Give step 2 to someone else: Set up laptop', 'Skip step 2: Set up laptop'], 'and no link to a task list that is not theirs')
    assert.ok(r.button('Cancel the run'), 'expected: r.button("Cancel the run")')
  })

  it('somebody else is given no button at all: nothing on the page that they cannot use', async () => {
    const r = await openRun(run(), OUTSIDER)

    assert.deepEqual(r.names(r.step('s2')), [])
    assert.ok(r.button('Cancel the run') === null, 'expected: r.button("Cancel the run") === null')
  })

  it('a step nobody holds is offered to be taken, and taking it asks the server and reads the run again', async () => {
    const open = run({ steps: [runStep({ node_key: 's2', title: 'Review the offer', state: 'now' })], waiting_on: [] })
    const r = await openRun(open, OUTSIDER)
    await r.press(r.button('Take step 1: Review the offer'))

    assert.equal(r.post('/steps/s2/claim').length, 1)
    says(r.text(), 'You took “Review the offer”.')
    assert.equal(r.calls.filter((call) => call.method === 'GET' && call.path === '/process-builder/runs/90').length, 2)
  })

  it('a finished run gives nobody a button, not even a link to a task that is closed', async () => {
    const r = await openRun(run({ status: 'completed' }), STARTER)

    assert.ok(r.button('Cancel the run') === null, 'expected: r.button("Cancel the run") === null')
    assert.deepEqual(r.names(r.step('s2')), [])
    await disposeAll()

    const holder = await openRun(run({ status: 'completed' }), HOLDER)
    assert.deepEqual(holder.names(holder.step('s2')), [], 'the person who held the step is given nothing either')
  })

  it('what the server says about a person wins: no Complete for a holder it says may not, a Skip for one it says may', async () => {
    const told = run({ steps: run().steps.map((step) => (step.node_key === 's2' ? { ...step, can: { complete: false, skip: true } } : step)) })
    const r = await openRun(told, HOLDER)

    assert.deepEqual(r.names(r.step('s2')), ['Open my tasks, for step 2: Set up laptop', 'Skip step 2: Set up laptop'])
  })

  it('an administrator the server marks may complete a step for its holder, and is asked why', async () => {
    const r = await openRun(run({ can: { override: true } }), OUTSIDER)

    assert.ok(r.button('Complete for them step 2: Set up laptop'), 'expected: r.button("Complete for them step 2: Set up laptop")')
    await r.press(r.button('Complete for them step 2: Set up laptop'))
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), true, 'a reason is needed')
    await r.setValue(r.input('Why are you completing it for them?')!, 'Ravi is on leave and the laptop is needed today.')
    await r.press(r.button('Complete step'))

    assert.deepEqual(r.post('/steps/s2/complete')[0].body, { override_reason: 'Ravi is on leave and the laptop is needed today.' })
  })

  it('"Open my tasks" goes to the person\'s own tasks, and says so', async () => {
    const r = await openRun(run(), HOLDER)
    const link = r.k.all('a').find((a) => a.getAttribute('aria-label') === 'Open my tasks, for step 2: Set up laptop')

    assert.ok(link !== undefined, 'the link is there')
    assert.equal(link!.getAttribute('href'), '/module/task-management/my-tasks')
    assert.equal((link!.textContent ?? '').trim(), 'Open my tasks')
  })
})

describe('completing a step', () => {
  afterEach(disposeAll)

  it('asks for nothing but a note, sends it, says it is done, and reads the run again', async () => {
    const r = await openRun(run(), HOLDER)
    await r.press(r.button('Complete step 2: Set up laptop'))

    assert.equal(r.dialog()!.querySelector('h2')!.textContent, 'Complete this step')
    says(r.dialog()!.textContent!, '“Set up laptop”')
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), false, 'a plain step needs nothing')
    await r.setValue(r.input('Note')!, 'Imaged and handed over.')
    await r.press(r.button('Complete step'))

    assert.deepEqual(r.post('/steps/s2/complete')[0].body, { notes: 'Imaged and handed over.' })
    says(r.text(), 'Completed “Set up laptop”.')
    assert.ok(r.dialog() === null, 'the dialog closes once the server has agreed')
    assert.equal(r.calls.filter((call) => call.method === 'GET' && call.path === '/process-builder/runs/90').length, 2)
  })

  const decisionRun = () => {
    const graph = linearGraph(['Check', 'Decide', 'Close'])
    graph.steps[2] = stepRow({ node_key: 's2', step_type: 'decision', title: 'Decide', order: 2 })
    graph.edges = [edgeRow('start', 's1'), edgeRow('s1', 's2'), edgeRow('s2', 's3', 'Approved'), edgeRow('s2', 'end', 'Rejected'), edgeRow('s3', 'end')]

    return run({ definition: graph, steps: [runStep({ node_key: 's1', title: 'Check', state: 'done' }), runStep({ node_key: 's2', title: 'Decide', step_type: 'decision', state: 'now', assignee_user_id: HOLDER, assignee_name: 'Ravi Nair' }), runStep({ node_key: 's3', title: 'Close', state: 'upcoming' })] })
  }

  it('a decision cannot be completed without choosing a way out, and sends the one chosen', async () => {
    const r = await openRun(decisionRun(), HOLDER)
    await r.press(r.button('Complete step 2: Decide'))

    assert.deepEqual(r.k.all('input[name="outcome"]').map((input) => input.getAttribute('value')), ['Approved', 'Rejected'])
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), true)
    await r.press(r.k.all('label').find((l) => l.textContent === 'Rejected')!.querySelector('input'))
    await r.press(r.button('Complete step'))

    assert.deepEqual(r.post('/steps/s2/complete')[0].body, { outcome: 'Rejected' })
  })

  it('a step that asks for a note cannot be completed without one', async () => {
    const graph = linearGraph(['Collect'])
    graph.steps[1] = stepRow({ node_key: 's1', order: 1, config: { evidence: { kind: 'note' } } })
    const r = await openRun(run({ definition: graph, steps: [runStep({ node_key: 's1', title: 'Collect', state: 'now', assignee_user_id: HOLDER, assignee_name: 'Ravi Nair' })] }), HOLDER)
    await r.press(r.button('Complete step 1: Collect'))

    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), true)
    await r.setValue(r.input('Note')!, 'Signed copy filed.')
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), false)
  })

  it('a refusal is said inside the dialog, which stays open with what was typed', async () => {
    const r = await openRun(run(), HOLDER, { answers: { 'POST /runs/90/steps/s2/complete': { __status: 422, message: 'Choose the outcome in the process.' } } })
    await r.press(r.button('Complete step 2: Set up laptop'))
    await r.setValue(r.input('Note')!, 'Done.')
    await r.press(r.button('Complete step'))

    says(r.dialog()!.textContent!, 'Choose the outcome in the process.')
    assert.equal(r.input('Note')!.value, 'Done.')
    assert.equal(r.text().includes('Completed “Set up laptop”.'), false)
  })
})

describe('skipping, giving a step to someone else, and cancelling a run', () => {
  afterEach(disposeAll)

  it('skip sends the reason it was given and says so', async () => {
    const r = await openRun(run(), STARTER)
    await r.press(r.button('Skip step 2: Set up laptop'))
    await r.setValue(r.input('Reason')!, 'Not needed for a contractor.')
    await r.press(r.button('Skip step'))

    assert.deepEqual(r.post('/steps/s2/skip')[0].body, { reason: 'Not needed for a contractor.' })
    says(r.text(), 'Skipped “Set up laptop”.')
  })

  it('giving a step to someone else needs a person, and sends who and why', async () => {
    const r = await openRun(run(), STARTER)
    await r.press(r.button('Give step 2 to someone else: Set up laptop'))

    assert.equal(r.button('Give the step')!.hasAttribute('disabled'), true)
    await r.choose('Person', 'Priya Shah')
    await r.setValue(r.input('Reason')!, 'Ravi is on leave.')
    await r.press(r.button('Give the step'))

    assert.deepEqual(r.post('/steps/s2/reassign')[0].body, { user_id: 41, reason: 'Ravi is on leave.' })
    says(r.text(), '“Set up laptop” now belongs to Priya Shah.')
  })

  it('cancelling a run says what it does, asks, and sends the reason', async () => {
    const r = await openRun(run(), STARTER)
    await r.press(r.button('Cancel the run'))

    says(r.dialog()!.textContent!, 'Its open steps and their tasks are closed')
    assert.equal(r.post('/cancel').length, 0, 'nothing is cancelled until it is confirmed')
    await r.setValue(r.input('Reason')!, 'Hire withdrew.')
    await r.press(r.button('Cancel the run', r.dialog()!))

    assert.deepEqual(r.post('/cancel')[0].body, { reason: 'Hire withdrew.' })
    says(r.text(), 'The run was cancelled.')
  })

  it('a dialog can be backed out of without anything being sent', async () => {
    const r = await openRun(run(), STARTER)
    await r.press(r.button('Skip step 2: Set up laptop'))
    await r.press(r.button('Cancel', r.dialog()!))

    assert.ok(r.dialog() === null, 'expected: r.dialog() === null')
    assert.equal(r.calls.filter((call) => call.method === 'POST').length, 0)
  })
})

describe('when the run cannot be shown', () => {
  afterEach(disposeAll)

  it('says so with a retry when it could not be loaded, and without one when the person has no right', async () => {
    const failing = await openRun(run(), HOLDER, { answers: { 'GET /runs/90': { __status: 500, message: 'The server fell over.' } } })
    says(failing.text(), 'The run could not be loaded')
    assert.ok(failing.button('Retry'), 'expected: failing.button("Retry")')
    await disposeAll()

    const refused = await openRun(run(), HOLDER, { answers: { 'GET /runs/90': { __status: 403, message: 'No.' } } })
    says(refused.text(), 'You do not have access to this run')
    assert.ok(refused.button('Retry') === null, 'expected: refused.button("Retry") === null')
    assert.equal(refused.k.one('a[href="/module/task-management/my-tasks"]')?.textContent, 'Go to My tasks', 'the one place they can always go')
    assert.ok(refused.k.one('h1, h2, h3') === null, 'and it is a notice, not an empty room with a heading')
  })

  it('shows a skeleton while it loads', async () => {
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const m = await mountWorld({ answers: { 'GET /runs/90': () => held } })
    const { ProcessRunView } = await import('../../components/domain/process')
    await m.k.render(m.router.wrap(m.k.h(ProcessRunView, { runId: 90, viewerId: HOLDER, now: NOW })))
    await m.k.tick(30)

    assert.ok(m.k.one('[aria-label="Loading the run"]'), 'expected: m.k.one("[aria-label="Loading the run"]")')
    release(run())
    await m.k.tick(30)
    await m.k.tick(30)
    assert.ok(m.k.one('[aria-label="Loading the run"]') === null, 'expected: m.k.one("[aria-label="Loading the run"]") === null')
  })
})

describe('a step on a phone', () => {
  afterEach(disposeAll)

  const SIZE = ['h-8', 'w-full', 'sm:w-auto']

  it('lets the title wrap whole instead of cutting it, and gives its column a width of its own beside the buttons', async () => {
    const long = 'Prepare the equipment request for the new joiner, including the laptop, the monitor and the access card'
    const r = await openRun(run({ steps: run().steps.map((step) => (step.node_key === 's2' ? { ...step, title: long } : step)) }), HOLDER)
    const title = r.step('s2').querySelector('h3')!

    assert.equal(title.textContent, long, 'the whole title is there')
    assert.equal(title.classList.contains('truncate'), false, 'never cut to one line')
    assert.equal(title.classList.contains('break-words'), true, 'and a long word breaks')
    assert.equal(title.parentElement!.parentElement!.classList.contains('basis-56'), true, 'its column has a width of its own, so the buttons go under it on a narrow screen')
  })

  it('gives Complete the size of the buttons around it, the width of the screen on a phone and of its words from sm up', async () => {
    const r = await openRun(run(), HOLDER)
    const complete = r.button('Complete step 2: Set up laptop')!

    assert.deepEqual(SIZE.filter((name) => complete.classList.contains(name)), SIZE)
    assert.equal(complete.classList.contains('h-7'), false, 'not the small size, which is 28 px high')
  })

  it('gives Take this step the same size and width', async () => {
    const open = run({ steps: [runStep({ node_key: 's2', title: 'Review the offer', state: 'now' })], waiting_on: [] })
    const r = await openRun(open, OUTSIDER)
    const take = r.button('Take step 1: Review the offer')!

    assert.deepEqual(SIZE.filter((name) => take.classList.contains(name)), SIZE)
    assert.equal(take.classList.contains('h-7'), false)
  })

  it('lets the title of the page take two lines, with all of it carried, when the page does not show it', async () => {
    const r = await openRun(run(), OUTSIDER)
    const title = r.k.one('h2')!

    assert.equal(title.getAttribute('title'), run().subject_label, 'all of the title is carried')
    assert.deepEqual(['line-clamp-2', 'break-words'].filter((name) => title.classList.contains(name)), ['line-clamp-2', 'break-words'])
  })
})

describe('what is said beside the title of a step', () => {
  afterEach(disposeAll)

  const beside = (r: Awaited<ReturnType<typeof openRun>>, key: string) => Array.from(r.step(key).querySelector('h3')!.parentElement!.children)

  it('is one quiet "Your turn" for the person it is waiting on, in the look of "Next" and not the blue of the button that does it', async () => {
    const r = await openRun(run(), HOLDER)
    const turn = beside(r, 's2')[1]
    const next = beside(r, 's3')[1]
    const quiet = ['border-border', 'bg-background', 'text-foreground']

    assert.equal(turn.textContent, 'Your turn')
    assert.deepEqual(quiet.filter((name) => turn.classList.contains(name)), quiet, 'quiet')
    assert.deepEqual(quiet.filter((name) => next.classList.contains(name)), quiet, 'the look that "Next" has')
    assert.equal(turn.classList.contains('bg-primary'), false, 'not filled')
    assert.equal(r.button('Complete step 2: Set up laptop')!.classList.contains('bg-primary'), true, 'the one filled thing on the card is the button that does it')
  })

  it('is "Now" for everybody else, who are not the person it is waiting on', async () => {
    const r = await openRun(run(), OUTSIDER)

    assert.deepEqual(beside(r, 's2').map((el) => el.textContent), ['Set up laptop', 'Now'])
  })

  it('is no chip at all for a step still to come, and the word stays in the page for a screen reader', async () => {
    const r = await openRun(run(), OUTSIDER)
    const word = beside(r, 's4')[1]

    assert.equal(word.textContent, 'Upcoming', 'the word is in the page')
    assert.equal(word.classList.contains('sr-only'), true, 'but only for a screen reader: a grey chip on every step to come says nothing a person acts on')
    assert.equal(word.classList.contains('rounded-full'), false, 'not drawn as a badge')
  })

  it('does not say the kind of a step as a chip, but quietly in the line under its title', async () => {
    const r = await openRun(run(), OUTSIDER)
    const chips = beside(r, 's3')

    assert.deepEqual(chips.map((el) => el.textContent), ['Approve the seat', 'Next'], 'no Approval chip, which made three pills on one title')
    const line = chips[0].parentElement!.nextElementSibling!
    assert.equal(line.tagName, 'P')
    says(line.textContent!, 'Approval')
  })

  it('makes "Complete for them" an outline button: done for somebody else, it is not the loudest thing on the page', async () => {
    const r = await openRun(run({ can: { override: true } }), OUTSIDER)
    const them = r.button('Complete for them step 2: Set up laptop')!

    assert.equal(them.classList.contains('border-input'), true, 'outlined')
    assert.equal(r.k.all('button').filter((button) => button.classList.contains('bg-primary')).length, 0, 'nothing on the page is filled')
  })
})

describe('the title of the page around a run', () => {
  afterEach(disposeAll)

  const titled = async (data: Run, viewer: number | null) => {
    const said: string[] = []
    const r = await openRun(data, viewer, {}, { onTitle: (title: string) => said.push(title) })

    return { r, said }
  }

  it('is reported to the page: what the run is about when it was told, else the run\'s name, else its process', async () => {
    const about = await titled(run(), OUTSIDER)
    assert.deepEqual(about.said, [run().subject_label])
    await disposeAll()

    const named = await titled(run({ subject_label: null, name: 'E2E onboarding' }), OUTSIDER)
    assert.deepEqual(named.said, ['E2E onboarding'])
    await disposeAll()

    const plain = await titled(run({ subject_label: null, name: null }), OUTSIDER)
    assert.deepEqual(plain.said, ['Onboard a new joiner'])
  })

  it('is then not drawn again: no heading of the view\'s own, and no way back, since the page around it has both', async () => {
    const { r } = await titled(run(), OUTSIDER)

    assert.ok(r.k.one('h1, h2') === null, 'no heading')
    assert.deepEqual(r.k.all('a').filter((link) => /^(All processes|My tasks|Back)/.test(link.textContent ?? '')).map((link) => link.textContent), [], 'no back link')
    says(r.text(), 'Onboard a new joiner, version 2')
  })
})

describe('the link to a person\'s own tasks', () => {
  afterEach(disposeAll)

  const links = (r: Awaited<ReturnType<typeof openRun>>) => r.k.all('a').filter((a) => (a.textContent ?? '').trim() === 'Open my tasks')

  it('is on the step the person looking is holding, and on no other step, and not for anybody else', async () => {
    const holder = await openRun(run(), HOLDER)
    assert.equal(links(holder).length, 1)
    assert.ok(holder.step('s2').contains(links(holder)[0]), 'on their own current step')
    await disposeAll()

    for (const viewer of [STARTER, OUTSIDER, null]) {
      const other = await openRun(run(), viewer)
      assert.equal(links(other).length, 0, `viewer ${String(viewer)}: a list that is not theirs`)
      await disposeAll()
    }

    const did = await openRun(run(), 6)
    assert.equal(links(did).length, 0, 'the person who did a step that is done is not offered a task that is closed')
  })

  it('is a plain link in the same tab, with an arrow and not the glyph that promises another window', async () => {
    const r = await openRun(run(), HOLDER)
    const link = links(r)[0]

    assert.equal(link.tagName, 'A')
    assert.equal(link.getAttribute('target'), null, 'the same tab')
    assert.ok(link.querySelector('svg.lucide-arrow-right') !== null, 'an arrow')
    assert.ok(link.querySelector('svg.lucide-external-link') === null, 'not the external-link glyph')
  })
})

describe('the questions a run asks', () => {
  afterEach(disposeAll)

  /** What the open dialog says: its title, the lines under it, and its buttons. */
  const asked = async (r: Awaited<ReturnType<typeof openRun>>, opener: string) => {
    await r.press(r.button(opener))
    const dialog = r.dialog()!

    return {
      dialog,
      title: dialog.querySelector('h2')!.textContent,
      lines: Array.from(dialog.querySelectorAll('p span.block')).map((line) => line.textContent),
      buttons: r.buttons(dialog).map((button) => (button.textContent ?? '').trim()).filter((name) => name !== 'Close'),
    }
  }

  it('are named for the act, with the step in curly quotes on the first line under the title, so the title never runs into a verb', async () => {
    const holder = await openRun(run(), HOLDER)
    const complete = await asked(holder, 'Complete step 2: Set up laptop')
    assert.equal(complete.title, 'Complete this step')
    assert.deepEqual(complete.lines, ['“Set up laptop”', 'The next step starts as soon as this one is done.'])
    assert.deepEqual(complete.buttons, ['Cancel', 'Complete step'])
    await disposeAll()

    const starter = await openRun(run(), STARTER)
    const skip = await asked(starter, 'Skip step 2: Set up laptop')
    assert.equal(skip.title, 'Skip this step')
    assert.equal(skip.lines[0], '“Set up laptop”')
    assert.deepEqual(skip.buttons, ['Cancel', 'Skip step'])
    await starter.press(starter.button('Cancel', skip.dialog))

    const give = await asked(starter, 'Give step 2 to someone else: Set up laptop')
    assert.equal(give.title, 'Give this step to someone else')
    assert.equal(give.lines[0], '“Set up laptop”')
  })

  it('says "Keep the run" for the safe way out of cancelling a run, so it is not "Cancel" beside "Cancel the run"', async () => {
    const r = await openRun(run(), STARTER)
    const cancel = await asked(r, 'Cancel the run')

    assert.equal(cancel.title, 'Cancel this run')
    assert.deepEqual(cancel.buttons, ['Keep the run', 'Cancel the run'])
    await r.press(r.button('Keep the run'))
    assert.ok(r.dialog() === null, 'it closes')
    assert.equal(r.post('/cancel').length, 0, 'and nothing was cancelled')
  })

  it('asks for the reason first when a step is done for somebody else, since it is the one thing the server insists on, and for the note after it', async () => {
    const r = await openRun(run({ can: { override: true } }), OUTSIDER)
    const done = await asked(r, 'Complete for them step 2: Set up laptop')
    const labels = Array.from(done.dialog.querySelectorAll('label')).map((label) => (label.textContent ?? '').replace(/\*$/, ''))

    assert.deepEqual(labels, ['Why are you completing it for them?', 'Note'])
    says(done.lines[1] ?? '', 'You are completing it for them, and the reason is kept with it.')
  })
})

describe('a note a step asks for that the page did not know about', () => {
  afterEach(disposeAll)

  const SENTENCE = 'This step asks for a note when it is done. Say what you did.'

  it('is said by the server under the note field, once, and the note is needed from then on', async () => {
    const r = await openRun(run(), HOLDER, { answers: { 'POST /runs/90/steps/s2/complete': { __status: 422, message: SENTENCE } } })
    await r.press(r.button('Complete step 2: Set up laptop'))
    await r.press(r.button('Complete step'))
    const note = r.input('Note')!
    const described = (note.getAttribute('aria-describedby') ?? '').split(' ').map((id) => r.k.w.document.getElementById(id)?.textContent ?? '').join(' ')

    says(described, SENTENCE)
    assert.equal(note.getAttribute('aria-invalid'), 'true', 'the field is marked')
    assert.equal(r.k.all('[role="alert"]').some((alert) => (alert.textContent ?? '').includes(SENTENCE)), false, 'and the sentence is not said a second time in a box of its own')
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), true, 'a note is needed now')
    await r.setValue(note, 'Imaged and handed over.')
    assert.equal(r.button('Complete step')!.hasAttribute('disabled'), false)
  })
})

describe('the sentence about what was just done', () => {
  afterEach(disposeAll)

  it('clears itself after a few seconds, and at once when the person does something else', async () => {
    const r = await openRun(run(), STARTER, {}, { noticeMs: 1000 })
    const skip = async () => {
      await r.press(r.button('Skip step 2: Set up laptop'))
      await r.press(r.button('Skip step'))
    }

    await skip()
    says(r.text(), 'Skipped “Set up laptop”.')
    await r.k.tick(1300)
    assert.equal(r.text().includes('Skipped “Set up laptop”.'), false, 'gone after its time')

    await skip()
    says(r.text(), 'Skipped “Set up laptop”.')
    await r.press(r.button('Cancel the run'))
    assert.equal(r.text().includes('Skipped “Set up laptop”.'), false, 'gone at once when the next question is asked')
  })

  it('waits until the run has been read again, so the sentence and the steps change together', async () => {
    let reads = 0
    let release: (value: unknown) => void = () => undefined
    const held = new Promise((resolve) => { release = resolve })
    const r = await openRun(run(), STARTER, { answers: { 'GET /runs/90': () => { reads += 1; return reads === 1 ? run() : held } } })
    await r.press(r.button('Skip step 2: Set up laptop'))
    await r.press(r.button('Skip step'))

    assert.equal(r.text().includes('Skipped “Set up laptop”.'), false, 'the run is being read again: nothing is said yet')
    release(run())
    await r.k.tick(30)
    await r.k.tick(30)
    says(r.text(), 'Skipped “Set up laptop”.')
  })
})
