import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import { addStep, chooseKind, chooseScope, defaultPreview, mountBuilder, startScratch, wordsOf, type Mounted } from './builder-kit'
import { CREATE_TASK, ENROL, NOTIFY, registryFixture, SYNTHETIC_CLOSE_LEADS as CLOSE_LEADS, SYNTHETIC_PICK_STRANGE as PICK_STRANGE, WAIT, withSynthetic } from './test-fixtures'

/**
 * The steps of "What should happen?": adding, moving and removing them, what each one asks, who it reaches, the buttons that put a detail of the run into a text, and the pickers.
 * The real builder in a fake browser; only the server is faked.
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

const steps = (m: Mounted) => m.lastPreview().definition.steps as Array<{ key: string; type: string; params: Record<string, unknown>; when: unknown[] }>

describe('"Who" offers only the words the scope allows', () => {
  it('walks from a personal workflow to the whole organisation, offering each scope its own words', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    const who = 'wfb-step-0-param-to'

    assert.deepEqual(wordsOf(m, who), ['Choose who…', 'Me', 'The person it is about'], 'a personal workflow: only itself')
    assert.ok(!wordsOf(m, who).includes('My team'), 'never "My team"')

    await chooseScope(m, 'team')
    assert.deepEqual(wordsOf(m, who), ['Choose who…', 'Me', 'My team', 'A specific person'], 'run by hand for a team: nobody in particular, so no "the person it is about"')

    await chooseScope(m, 'department')
    await chooseKind(m, 'schedule')
    assert.deepEqual(wordsOf(m, who), ['Choose who…', 'Me', 'Everyone in the department', 'A specific person'], 'on a schedule for a department: no "their manager"')

    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A new person joins')
    assert.deepEqual(wordsOf(m, who), ['Choose who…', 'Me', 'The person it is about', 'Their manager', 'Their department head', 'Everyone in the department', 'A specific person'], 'an event about a person: the whole ladder')

    await chooseScope(m, 'tenant')
    assert.deepEqual(wordsOf(m, who), ['Choose who…', 'Me', 'The person it is about', 'Their manager', 'Their department head', 'A specific person', 'Everyone with a role'])
  })

  it('offers a personal workflow only the everyday steps, and never offers "Me" a department to reach', async () => {
    const m = await startScratch(await open())
    await m.press('Add a step')
    const options = m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())
    assert.ok(options.some((o) => o.startsWith('Tell someone')))
    assert.ok(options.some((o) => o.startsWith('Give someone a task')))
    assert.ok(options.some((o) => o.startsWith('Wait')))
    assert.ok(!options.some((o) => o.startsWith('Put people on a course')), 'a step of another module is not for a personal workflow')
  })

  it('keeps a word that is already chosen and no longer fits, says so, and does not change it behind her back', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'team')
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    await m.fillId('wfb-step-0-param-to', 'team')
    await chooseScope(m, 'personal')
    assert.ok(wordsOf(m, 'wfb-step-0-param-to').includes('My team (not available here)'))
    assert.equal(steps(m)[0].params.to, 'team', 'it is still what she chose, and the server will say why it does not work')
  })
})

describe('adding steps by what the scope may do', () => {
  const registry = registryFixture({ actions: [NOTIFY, CREATE_TASK, WAIT, ENROL, CLOSE_LEADS] })

  it('hides a step that changes shared records unless the workflow is for a role or the whole organisation, and groups the rest by module', async () => {
    const m = await startScratch(await open({ registry }))
    await chooseScope(m, 'department')
    await m.press('Add a step')
    let text = m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())
    assert.ok(text.some((t) => t.startsWith('Put people on a course')), 'a step that acts on people is fine for a department')
    assert.ok(!text.some((t) => t.startsWith('Close stale leads')), 'one that changes shared records is not')
    assert.ok(m.k.all('[role="group"]').some((g) => g.getAttribute('aria-label') === 'Learning'))
    assert.equal(m.k.all('[role="group"]')[0].getAttribute('aria-label'), 'Everyday steps', 'the everyday steps come first')

    await m.press('Add a step')
    await chooseScope(m, 'tenant')
    await m.press('Add a step')
    text = m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())
    assert.ok(text.some((t) => t.startsWith('Close stale leads')), 'a whole-organisation workflow may')
  })

  it('adds a step with the usual answers filled in and the keyboard on it', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Give someone a task')
    assert.equal(m.valueOf('wfb-step-0-param-due_in_days'), '7')
    assert.equal(m.valueOf('wfb-step-0-param-priority'), 'Medium')
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-step-0')
    assert.ok(m.need('wfb-step-0').textContent?.includes('Step 1'))
    assert.ok(m.need('wfb-step-0').textContent?.includes('Give someone a task'))
  })

  it('says at the limit that it is the limit and offers no more', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ limits: { max_steps: 2, max_people_per_step: 500 } }) }))
    await addStep(m, 'Tell someone')
    assert.equal((m.button('Add a step') as HTMLButtonElement).disabled, false)
    await addStep(m, 'Tell someone')
    assert.equal((m.button('Add a step') as HTMLButtonElement).disabled, true)
    assert.ok(m.text().includes('You have reached the limit of 2 steps.'))
  })
})

describe('moving and removing steps', () => {
  it('moves a step up and down with buttons, with what was typed in it, and not off either end', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Tell someone')
    await addStep(m, 'Give someone a task')
    await m.fillId('wfb-step-1-param-title', 'Second one')
    assert.equal((m.button('Move step 1 up') as HTMLButtonElement).disabled, true)
    assert.equal((m.button('Move step 2 down') as HTMLButtonElement).disabled, true)

    await m.press('Move step 2 up')
    assert.deepEqual(steps(m).map((s) => s.type), ['create_task', 'notify'])
    assert.equal(m.valueOf('wfb-step-0-param-title'), 'Second one')
    assert.ok(m.need('wfb-step-0').textContent?.includes('Give someone a task'))

    await m.press('Move step 1 down')
    assert.deepEqual(steps(m).map((s) => s.type), ['notify', 'create_task'])
  })

  it('removes a step, renumbers the rest, and sends the keyboard to the button that adds one', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Tell someone')
    await addStep(m, 'Give someone a task')
    await m.press('Remove step 1')
    assert.deepEqual(steps(m).map((s) => s.type), ['create_task'])
    assert.ok(m.need('wfb-step-0').textContent?.includes('Step 1'))
    assert.ok(m.byId('wfb-step-1') === null)
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-add-step')
  })

  it('never gives two steps one name, even after steps are removed and added', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Tell someone')
    await addStep(m, 'Tell someone')
    await addStep(m, 'Tell someone')
    await m.press('Remove step 2')
    await addStep(m, 'Wait')
    const keys = steps(m).map((s) => s.key)
    assert.deepEqual(keys, ['s1', 's3', 's4'])
    assert.equal(new Set(keys).size, keys.length)
  })

  it('moves the sentences filed under a step together with the step, so one never points at a step it is not about', async () => {
    // The first answer says the SECOND step is missing its title; every later question stays unanswered, so what is shown is what was moved, not a new answer.
    let withTwo = 0
    const m = await startScratch(await open({
      preview: (call) => {
        const count = (call.body.definition.steps ?? []).length
        if (count < 2) return defaultPreview(call.body)
        withTwo += 1

        return withTwo === 1 ? { ...defaultPreview(call.body), problems: { 'steps.1.params.title': 'Title is needed.' } } : new Promise(() => undefined)
      },
    }))
    await addStep(m, 'Tell someone')
    await addStep(m, 'Give someone a task')
    assert.equal(m.need('wfb-step-1-param-title-problem').textContent, 'Title is needed.', 'the second step')
    await m.press('Move step 2 up')
    assert.equal(m.need('wfb-step-0-param-title-problem').textContent, 'Title is needed.', 'it moved with the step')
    assert.ok(m.byId('wfb-step-1-param-title-problem') === null)
  })

  it('moves a step with its own conditions, and takes them away when the step goes', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Tell someone')
    await m.press('Add a condition to this step')
    assert.equal(steps(m)[0].when.length, 1)
    await m.press('Remove step 1')
    assert.equal(steps(m).length, 0)
  })
})

describe('what a step asks, by the kind of thing', () => {
  it('draws a number with its range, a choice, longer text, and a required title marked', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Give someone a task')
    const due = m.need('wfb-step-0-param-due_in_days') as HTMLInputElement
    assert.equal(due.type, 'number')
    assert.equal(due.min, '0')
    assert.equal(due.max, '365')
    assert.ok(m.need('wfb-step-0').textContent?.includes('From 0 to 365.'))
    assert.deepEqual(wordsOf(m, 'wfb-step-0-param-priority'), ['Low', 'Medium', 'High'])
    assert.equal(m.need('wfb-step-0-param-description').tagName, 'TEXTAREA')
    const label = m.need('wfb-step-0').querySelector('label[for="wfb-step-0-param-title"]')
    assert.ok(label?.textContent?.includes('*'), 'a required detail is marked')
  })

  it('draws an address inside the product as a box that says what it takes, and sends it as typed', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Tell someone')
    const link = m.need('wfb-step-0-param-link') as HTMLInputElement
    assert.equal(link.placeholder, '/module/lms…')
    assert.ok(m.need('wfb-step-0').textContent?.includes('An address inside the product, such as /module/lms. Leave empty for none.'))
    await m.fillId('wfb-step-0-param-link', '/module/lms')
    assert.equal(steps(m)[0].params.link, '/module/lms')
  })

  it('sends a number as a number, and leaves out a detail that is empty', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Give someone a task')
    await m.fillId('wfb-step-0-param-title', 'Call')
    await m.fillId('wfb-step-0-param-due_in_days', '14')
    assert.deepEqual(steps(m)[0].params, { title: 'Call', due_in_days: 14, priority: 'Medium' })
  })

  it('draws a switch for a yes or no detail and sends true or false (the server has no such step yet: this is the SYNTHETIC one of the fixtures)', async () => {
    const m = await startScratch(await open({ registry: withSynthetic() }))
    await addStep(m, 'Flag it')
    const toggle = m.need('wfb-step-0-param-urgent') as HTMLInputElement
    assert.equal(toggle.getAttribute('role'), 'switch')
    assert.equal(toggle.checked, false)
    await m.press(toggle)
    assert.equal(steps(m)[0].params.urgent, true)
  })
})

describe('Wait', () => {
  it('is a number and a unit, with the 30 day limit counted in the unit chosen', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Wait')
    assert.equal(m.valueOf('wfb-step-0-param-unit'), 'hours')
    assert.equal((m.need('wfb-step-0-param-amount') as HTMLInputElement).max, '720')
    await m.fillId('wfb-step-0-param-unit', 'days')
    assert.equal((m.need('wfb-step-0-param-amount') as HTMLInputElement).max, '30')
    await m.fillId('wfb-step-0-param-amount', '31')
    assert.equal(m.need('wfb-step-0-param-amount-problem').textContent, 'A workflow can wait at most 30 days.')
    await m.fillId('wfb-step-0-param-amount', '2')
    assert.ok(m.byId('wfb-step-0-param-amount-problem') === null)
    assert.deepEqual(steps(m)[0].params, { amount: 2, unit: 'days' })
    assert.ok(m.need('wfb-step-0').textContent?.includes('Then it carries on with the next step. It can wait up to 30 days.'))
  })

  it('is offered even when the registry does not list it', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ actions: [NOTIFY] }) }))
    await addStep(m, 'Wait')
    assert.equal(steps(m)[0].type, 'wait')
  })
})

describe('the buttons that put a detail of the run into a text', () => {
  const chips = (m: Mounted, step = 0) => Array.from(m.need(`wfb-step-${step}`).querySelectorAll('[role="group"] button')).map((b) => b.textContent)

  it('offers the person, the owner and today for a personal workflow, and never shows how a detail is written', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    assert.deepEqual(chips(m), ['The person’s name', 'The owner’s name', 'Today’s date', 'The person’s name', 'The owner’s name', 'Today’s date'], 'one row under the title and one under the message')
    assert.ok(m.need('wfb-step-0').textContent?.includes('Insert:'))
  })

  it('puts the detail at the caret and leaves the caret after it', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    const title = m.need('wfb-step-0-param-title') as HTMLInputElement
    await m.fillId('wfb-step-0-param-title', 'Hello , welcome')
    title.setSelectionRange(6, 6)
    const group = m.need('wfb-step-0').querySelector('[role="group"][aria-label="Add a detail to Title"]') as HTMLElement
    await m.press(Array.from(group.querySelectorAll('button')).find((b) => b.textContent === 'The person’s name'))
    assert.equal(title.value, 'Hello {{subject_name}}, welcome')
  })

  it('offers the due time only on a schedule, and the person only when the run is about one', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'department')
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    assert.ok(!chips(m).includes('The person’s name'), 'a department workflow run by hand is about nobody in particular')
    assert.ok(!chips(m).includes('The time it was due'))
    await chooseKind(m, 'schedule')
    assert.ok(chips(m).includes('The time it was due'))
    assert.ok(!chips(m).includes('The person’s name'))
  })

  it('offers what the event carries, by name, for an event workflow', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A new person joins')
    await addStep(m, 'Tell someone')
    assert.deepEqual(chips(m).slice(0, 4), ['The person’s name', 'Their e-mail address', 'The owner’s name', 'Today’s date'], 'the one fact the server says this event carries is `email`')
  })

  it('offers no buttons for a number or a choice', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Give someone a task')
    assert.ok(m.need('wfb-step-0').querySelector('[role="group"][aria-label="Add a detail to Due in (days)"]') === null)
    assert.ok(m.need('wfb-step-0').querySelector('[role="group"][aria-label="Add a detail to Priority"]') === null)
  })
})

describe('"Who": a person, a role, and how many people it reaches', () => {
  async function aStep() {
    const m = await startScratch(await open())
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')

    return m
  }

  it('lists the organisation\'s people by name, narrows them as she types, and sends the person chosen', async () => {
    const m = await aStep()
    await m.fillId('wfb-step-0-param-to', 'user')
    assert.equal(steps(m)[0].params.to, 'user:')
    await m.press(m.need('wfb-step-0-param-to-person'))
    assert.deepEqual(m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim()), ['Asha Rao (E-101)', 'Dev Patel', 'Meera Shah (E-102)'])
    await m.search('meera')
    assert.deepEqual(m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim()), ['Meera Shah (E-102)'])
    await m.press(m.k.all('[role="option"]')[0])
    assert.equal(m.need('wfb-step-0-param-to-person').textContent, 'Meera Shah (E-102)')
    assert.equal(steps(m)[0].params.to, 'user:12')
  })

  it('asks for the people only once, and only when one is needed', async () => {
    const m = await aStep()
    assert.equal(m.counts.reference ?? 0, 0, 'a workflow for herself never asks for the organisation\'s people')
    await m.fillId('wfb-step-0-param-to', 'user')
    assert.equal(m.counts.reference, 1)
    await m.fillId('wfb-step-0-param-to', 'owner')
    await m.fillId('wfb-step-0-param-to', 'user')
    assert.equal(m.counts.reference, 1)
  })

  it('offers everyone with a role from the registry\'s roles, in words, and sends the role', async () => {
    const m = await aStep()
    await m.fillId('wfb-step-0-param-to', 'role')
    assert.equal(wordsOf(m, 'wfb-step-0-param-to-role')[0], 'Choose a role…')
    assert.ok(wordsOf(m, 'wfb-step-0-param-to-role').includes('HR manager'))
    assert.ok(wordsOf(m, 'wfb-step-0-param-to-role').includes('Department head'))
    await m.fillId('wfb-step-0-param-to-role', 'hr_manager')
    assert.equal(steps(m)[0].params.to, 'role:hr_manager')
  })

  it('forgets the person when another word is chosen', async () => {
    const m = await aStep()
    await m.fillId('wfb-step-0-param-to', 'user')
    await m.press(m.need('wfb-step-0-param-to-person'))
    await m.press(m.k.all('[role="option"]')[0])
    assert.equal(steps(m)[0].params.to, 'user:11')
    await m.fillId('wfb-step-0-param-to', 'owner')
    assert.equal(steps(m)[0].params.to, 'owner')
    assert.ok(m.byId('wfb-step-0-param-to-person') === null)
  })

  it('stops offering "a specific person" when the people could not be listed, and says so where it matters, and nothing else breaks', async () => {
    const m = await open({ reference: { __status: 500, message: 'The directory is down.' } })
    await startScratch(m)
    await chooseScope(m, 'department')
    assert.ok(m.text().includes('The list of departments could not be loaded.'))
    assert.ok(m.button('Try again'))
    assert.ok(m.byId('wfb-name'), 'the rest of the form is there')
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    assert.ok(!wordsOf(m, 'wfb-step-0-param-to').includes('A specific person'))
    assert.ok(wordsOf(m, 'wfb-step-0-param-to').includes('Me'))
  })

  it('says "Reaches 12 people" from the server\'s count, in the right place, and the server\'s own note when it cannot count', async () => {
    const m = await startScratch(await open({
      preview: (call) => ({
        ...defaultPreview(call.body),
        steps: [
          { key: 's1', type: 'notify', sentence: '', reaches: 12, note: null },
          { key: 's2', type: 'notify', sentence: '', reaches: 1, note: null },
          { key: 's3', type: 'create_task', sentence: '', reaches: null, note: 'Nobody reports to the owner of this workflow.' },
        ],
      }),
    }))
    await chooseScope(m, 'team')
    await chooseKind(m, 'manual')
    await addStep(m, 'Tell someone')
    await addStep(m, 'Tell someone')
    await addStep(m, 'Give someone a task')
    assert.ok(m.need('wfb-step-0').textContent?.includes('Reaches 12 people'))
    assert.ok(m.need('wfb-step-1').textContent?.includes('Reaches 1 person'))
    assert.ok(!m.need('wfb-step-1').textContent?.includes('Reaches 1 people'))
    assert.ok(m.need('wfb-step-2').textContent?.includes('Nobody reports to the owner of this workflow.'))
  })

  it('asks to pick a person under "Try it" for an event workflow, then asks the server about that person', async () => {
    const m = await startScratch(await open({
      preview: (call) => ({ ...defaultPreview(call.body), steps: [{ key: 's1', type: 'notify', sentence: '', reaches: null, note: 'This workflow is not about one particular person, so "the person it is about" has no meaning here.' }] }),
    }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A new person joins')
    await addStep(m, 'Tell someone')
    await m.fillId('wfb-step-0-param-to', 'subject')
    assert.ok(m.need('wfb-step-0').textContent?.includes('Choose a person under “Try it” to see who this reaches.'), 'not the server\'s sentence, which would be wrong here')
    await m.press('See who it reaches for one person')
    await m.press(m.need('wfb-sample-person'))
    await m.press(m.k.all('[role="option"]').find((o) => (o.textContent ?? '').startsWith('Meera')))
    assert.equal(m.lastPreview().sample_user_id, 12)
    await m.press('Clear the person')
    assert.equal('sample_user_id' in m.lastPreview(), false)
  })
})

describe('a record chosen from a list', () => {
  it('draws a course picker for a course, from the Learning catalogue, and sends the course\'s number', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, ENROL] }) }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Put people on a course')
    const trigger = m.need('wfb-step-0-param-course_id')
    assert.equal(trigger.tagName, 'BUTTON')
    assert.equal(trigger.textContent, 'Choose a course…')
    assert.ok(m.need('wfb-step-0').querySelector('input[type="number"][name="course_id"]') === null, 'not a bare number box')
    await m.press(trigger)
    assert.deepEqual(m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim()), ['Fire safety basics', 'Data protection', 'First aid'])
    await m.search('first')
    await m.until(() => m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim()).join('|') === 'First aid', 'the list to narrow to the course that was searched for')
    assert.deepEqual(m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim()), ['First aid'])
    await m.press(m.k.all('[role="option"]')[0])
    assert.equal(m.need('wfb-step-0-param-course_id').textContent, 'First aid')
    assert.equal(steps(m)[0].params.course_id, 36)
  })

  const enrolling = (courseId: number) => ({
    key: 't', title: 'T', for: 'x', about: 'y', scope_type: 'tenant' as const, module: 'lms', name: 'Enrol',
    definition: { trigger: { kind: 'manual' }, conditions: [], steps: [{ key: 'e', type: 'lms.enrol', when: [], params: { to: 'owner', course_id: courseId } }], settings: undefined } as never,
  })

  it('shows the name of a course chosen earlier even when it is not on the page of matches', async () => {
    // The first page holds one other course; course 35 is found by its number.
    const m = await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, ENROL] }), courses: [{ id: 99, display_name: 'Other' }], props: { template: enrolling(35) } })
    await m.until(() => m.byId('wfb-step-0-param-course_id')?.textContent === 'Data protection', 'the name of the course chosen earlier')
    assert.equal(m.need('wfb-step-0-param-course_id').textContent, 'Data protection')
    assert.equal(m.callsTo('GET', '/lms/courses/35').length, 1)
  })

  it('shows a course that cannot be found by its number, so it is never shown as nothing chosen', async () => {
    const m = await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, ENROL] }), courses: [{ id: 99, display_name: 'Other' }], props: { template: enrolling(777) } })
    await m.until(() => m.byId('wfb-step-0-param-course_id')?.textContent === 'Course 777', 'the course that cannot be found to be shown by its number')
    assert.equal(m.need('wfb-step-0-param-course_id').textContent, 'Course 777')
  })

  it('says to pick the course on its own screen, and offers to try again, when the catalogue cannot be read', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, ENROL] }), coursesFail: true }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Put people on a course')
    await m.press(m.need('wfb-step-0-param-course_id'))
    assert.ok(m.text().includes('Pick the course from the Learning screen: this list is not available here yet.'))
    assert.ok(m.k.all('[role="listbox"] button').some((b) => b.textContent === 'Try again'))
  })

  it('draws a plain note, and no number box, for a kind of record this screen has no list for', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, PICK_STRANGE] }) }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Do something with a thing')
    const box = m.need('wfb-step-0-param-thing_id')
    assert.ok(box.textContent?.includes('Pick the thing on the screen it belongs to: this list is not available here yet.'))
    assert.ok(m.need('wfb-step-0').querySelector('input[name="thing_id"]') === null)
    assert.equal(m.need('wfb-step-0').querySelectorAll('input[type="number"]').length, 0)
  })
})

describe('the steps are only what the registry lists', () => {
  it('shows a step that is no longer there by its name in words, and says the server\'s sentence about it', async () => {
    const m = await open({
      props: { template: { key: 't', title: 'T', for: 'x', about: 'y', scope_type: 'tenant', module: 'platform', name: 'Old', definition: { trigger: { kind: 'manual' }, conditions: [], steps: [{ key: 'a', type: 'gone.step', when: [], params: {} }], settings: undefined } as never } },
      preview: (call) => ({ ...defaultPreview(call.body), problems: { 'steps.0.type': 'That is not something this workflow can do.' } }),
    })
    assert.equal(m.need('wfb-step-0-type').textContent, 'Gone step')
    assert.equal(m.need('wfb-step-0-type-problem').textContent, 'That is not something this workflow can do.')
  })

  it('keeps a step that no longer fits in the list, says why, and does not let it be chosen again', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ actions: [NOTIFY, WAIT, ENROL] }) }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'manual')
    await addStep(m, 'Put people on a course')
    await chooseScope(m, 'personal')
    await m.press(m.need('wfb-step-0-type'))
    const option = m.k.all('[role="option"]').find((o) => (o.textContent ?? '').startsWith('Put people on a course'))!
    assert.equal(option.getAttribute('aria-disabled'), 'true')
    assert.ok(option.textContent?.includes('A personal workflow can only remind you or give you tasks.'))
    await m.press(option)
    assert.equal(steps(m)[0].type, 'lms.enrol', 'pressing it changes nothing')
  })
})
