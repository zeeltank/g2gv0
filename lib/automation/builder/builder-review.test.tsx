import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import type { AutomationPreview, DefinitionDoc, RegistryTemplate } from '@/lib/platform/automations'
import { addStep, chooseKind, chooseScope, defaultPreview, mountBuilder, startScratch, type Mounted } from './builder-kit'
import { detailFixture, templatesFixture, withSynthetic } from './test-fixtures'

/**
 * The review of 15 Dec 2026 (R3-01 to R3-16), one finding at a time, on the real builder and the real typed client in a fake browser; only the server is faked, with the shapes
 * the real server sends (the catalogue is the one captured from the engine, see test-fixtures.ts). A test name that begins "R3-nn" says which finding it is the proof of.
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

const card = (m: Mounted, title: string) => m.k.all('button').find((b) => (b.textContent ?? '').includes(title))
const focused = (m: Mounted) => (m.k.w.document.activeElement as HTMLElement | null)?.id
/** What was sent that makes or changes something, in order. */
const writes = (m: Mounted) => m.calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/preview')).map((c) => `${c.method} ${c.path}`)
const template = (key: string): RegistryTemplate => templatesFixture().find((t) => t.key === key)!

const NO_FUTURE = 'This schedule has no time left in the future, so it would never run.'

// ─── R3-01: a department or role workflow can be saved and tried once it exists ────────────────────────────────────────────────────────

describe('R3-01: changing a department or role workflow that already exists', () => {
  const department = (over: Parameters<typeof detailFixture>[0] = {}) => detailFixture({ scope_type: 'department', scope_label: 'Department: Finance', scope_ref: 3, ...over })

  it('asks the server what the workflow does with the department the server sent, and saves a change with one PUT (the real shape: `scope_ref` is there)', async () => {
    const m = await open({ props: { automationId: 7 }, detail: department() })
    assert.equal(m.lastPreview().scope_type, 'department')
    assert.equal(m.lastPreview().scope_ref, 3, 'the department is the one the server sent')
    await m.fillId('wfb-name', 'Weekly review, new')
    await m.press('Save changes')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7'])
    assert.deepEqual(m.saved, [{ id: 7, activated: true }])
  })

  it('saves a change to a workflow whose department the server no longer knows (`scope_ref` 0, the department was removed): the server ignores the scope on a change, so nothing stops it', async () => {
    const m = await open({ props: { automationId: 7 }, detail: department({ scope_label: 'Department: removed', scope_ref: 0 }) })
    await m.fillId('wfb-name', 'Renamed')
    await m.press('Save changes')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7'])
    assert.ok(m.byId('wfb-scope-ref-problem') === null, 'and it does not say "Choose the department." about a choice she cannot make here')
    assert.deepEqual(m.saved, [{ id: 7, activated: true }])
  })

  it('does not ask the server to try a workflow whose department is not known, and says why instead of leaving the box empty', async () => {
    const m = await open({ props: { automationId: 7 }, detail: department({ scope_label: 'Department: removed', scope_ref: 0 }) })
    await m.settle(60)
    assert.equal(m.previews().length, 0)
    assert.ok(m.need('wfb-sentence').textContent?.includes('The department or role of this workflow is not known here, so it cannot be tried.'))
  })

  it('finishes a department draft that was made earlier: saving and switching it on is one PUT then one activate', async () => {
    const m = await open({ props: { automationId: 7 }, detail: department({ status: 'draft', is_draft: true, problems: {} }) })
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7', 'POST /platform/automations/7/activate'])
    assert.deepEqual(m.saved, [{ id: 7, activated: true }])
  })

  it('does the same for a role workflow', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ scope_type: 'role', scope_label: 'Role: HR Manager', scope_ref: 9 }) })
    assert.equal(m.lastPreview().scope_ref, 9)
    await m.fillId('wfb-name', 'Renamed')
    await m.press('Save changes')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7'])
  })
})

// ─── R3-02: once made, who it is for cannot change ───────────────────────────────────────────────────────────────────────────────────

describe('R3-02: after the first save, who a workflow is for is no longer a choice', () => {
  it('turns the choice of who it is for, and of the department, into words once a draft has been saved, and says it cannot be changed', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await startScratch(m)
    await chooseScope(m, 'department')
    await m.pick('wfb-scope-ref', 'Finance')
    await m.fillId('wfb-name', 'Finance review')
    assert.ok(m.byId('wfb-scope'), 'before the first save it is a choice')
    assert.ok(m.byId('wfb-scope-ref'), 'and so is the department')

    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.ok(m.byId('wfb-scope') === null, 'after it, who it is for is not a choice')
    assert.ok(m.byId('wfb-scope-ref') === null, 'and neither is the department')
    const who = m.need('wfb-who').textContent ?? ''
    assert.ok(who.includes('One department'), 'it says who it is for')
    assert.ok(who.includes('Finance'), 'and which department')
    assert.ok(who.includes('Who a workflow is for cannot be changed once it is made.'), 'and why there is no choice')
  })

  it('does not send the scope again with the second save', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await startScratch(m)
    await chooseScope(m, 'department')
    await m.pick('wfb-scope-ref', 'Finance')
    await m.fillId('wfb-name', 'Finance review')
    await m.press('Save as draft')
    await m.fillId('wfb-name', 'Finance review, again')
    await m.press('Save as draft')
    assert.deepEqual(Object.keys(m.callsTo('PUT', '/platform/automations/9')[0].body).sort(), ['definition', 'description', 'name'])
  })

  it('keeps the choice open before anything is saved, and when the host did not fix it', async () => {
    const m = await open()
    await startScratch(m)
    await chooseScope(m, 'tenant')
    await chooseScope(m, 'role')
    assert.ok(m.byId('wfb-scope'))
  })
})

// ─── R3-03: the preview says when a schedule would never run ────────────────────────────────────────────────────────────────────────

describe('R3-03: a schedule with no time left in the future', () => {
  const neverRuns = (call: { body: Parameters<typeof defaultPreview>[0] }): AutomationPreview => ({ ...defaultPreview(call.body), problems: { 'trigger.rule': NO_FUTURE }, next_runs: [] })

  async function aOnceOnlyReminder() {
    const m = await open({ preview: neverRuns })
    await m.press(card(m, 'A reminder for me'))
    await m.fillId('wfb-name', 'Once only')
    await m.fillId('wfb-rule-freq', 'once')

    return m
  }

  it('shows the server\'s sentence in "Try it", and under the schedule where it is about', async () => {
    const m = await aOnceOnlyReminder()
    const panel = m.need('wfb-try').textContent ?? ''
    assert.ok(panel.includes('1 thing is still to do'), 'it is counted')
    assert.ok(panel.includes(NO_FUTURE), 'in the server\'s words')
    assert.ok(!panel.includes('Nothing is missing'), 'and "ready to be switched on" is not said')
    assert.equal(m.need('wfb-rule-freq-problem').textContent, NO_FUTURE, 'and it is under the schedule too')
  })

  it('says it where the times would be, instead of a hint that points at nothing in particular', async () => {
    const m = await aOnceOnlyReminder()
    assert.ok(m.need('wfb-next-runs').textContent?.includes(NO_FUTURE))
    assert.equal(m.need('wfb-next-runs').querySelectorAll('li').length, 0)
  })

  it('holds "Save and switch on" without making anything, and says what is wrong', async () => {
    const m = await aOnceOnlyReminder()
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), [], 'nothing was made')
    assert.ok(m.text().includes('1 thing to fix'))
    assert.equal(m.need('wfb-rule-freq-problem').getAttribute('role'), 'alert')
    assert.equal(focused(m), 'wfb-rule-freq', 'the keyboard is on the schedule')
  })

  it('still lets the person save a draft, which the server accepts', async () => {
    const m = await aOnceOnlyReminder()
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.deepEqual(m.saved, [{ id: 55, activated: false }], 'the create of the server finds nothing missing in it (only switching on needs a time to come), so the screen is told it is saved')
  })
})

// ─── R3-04: a draft is stopped only by what the server refuses in a draft ──────────────────────────────────────────────────────────

describe('R3-04: "Save as draft" saves a draft with things still to do', () => {
  /** What the server does for a draft with something missing: it saves it and reports what is left. */
  const left = (problems: Record<string, string>) => ({ create: { id: 9, problems } })

  it('saves a Wait with no amount, says one thing is still to do, and does not switch it on', async () => {
    const m = await open(left({ 'steps.0.params.amount': 'Enter how long to wait, as a whole number of 1 or more.' }))
    await startScratch(m)
    await chooseKind(m, 'manual')
    await m.fillId('wfb-name', 'Wait for it')
    await addStep(m, 'Wait')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.deepEqual(m.callsTo('POST', '/platform/automations')[0].body.definition.steps, [{ key: 's1', type: 'wait', when: [], params: { unit: 'hours' } }])
    assert.ok(m.text().includes('Saved as a draft. 1 thing is still to do before it can be switched on.'))
    assert.deepEqual(m.saved, [], 'the screen is not told it is finished')
  })

  it('refuses the same workflow when it is to be switched on, before anything is made', async () => {
    const m = await open()
    await startScratch(m)
    await chooseKind(m, 'manual')
    await m.fillId('wfb-name', 'Wait for it')
    await addStep(m, 'Wait')
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), [])
    assert.equal(m.need('wfb-step-0-param-amount-problem').textContent, 'Enter how long to wait, as a whole number of 1 or more.')
  })

  it('saves a draft whose end was chosen and left empty, and counts what the server cannot see as still to do', async () => {
    const m = await open(left({}))
    await startScratch(m)
    await m.fillId('wfb-name', 'Reminder')
    await chooseKind(m, 'schedule')
    await m.fillId('wfb-rule-end', 'count')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.ok(m.text().includes('Saved as a draft. 1 thing is still to do before it can be switched on.'), 'the server found nothing wrong, the form did')
  })

  it('saves a draft that catches up and skips', async () => {
    const m = await open(left({ 'settings.overlap': 'To catch up on missed runs, let runs overlap or wait behind the last one. "Skip" would drop all but the first.' }))
    await startScratch(m)
    await m.fillId('wfb-name', 'Catch up')
    await chooseKind(m, 'schedule')
    await m.press('More options')
    await m.fillId('wfb-set-misfire', 'catch_up')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.ok(m.text().includes('Saved as a draft. 1 thing is still to do'), 'counted once, though the server and the form both said it')
  })

  it('saves a draft with a yearly day the month does not have (30 February)', async () => {
    const m = await open(left({}))
    await startScratch(m)
    await m.fillId('wfb-name', 'Leap')
    await chooseKind(m, 'schedule')
    await m.fillId('wfb-rule-freq', 'yearly')
    await m.fillId('wfb-rule-year-month', '2')
    await m.fillId('wfb-rule-year-day', '30')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
  })

  it('still asks for a name first, in the server\'s words, before anything is sent', async () => {
    const m = await open()
    await startScratch(m)
    await chooseKind(m, 'manual')
    await addStep(m, 'Wait')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), [])
    assert.equal(m.need('wfb-name-problem').textContent, 'Give the workflow a name of up to 160 characters.')
    assert.equal(focused(m), 'wfb-name', 'the first thing to fix, in the order the form is read')
  })

  it('still asks for the department before it makes a department workflow, which the server refuses even as a draft', async () => {
    const m = await open()
    await m.press(card(m, 'A weekly review for my department'))
    await m.press('Save as draft')
    assert.deepEqual(writes(m), [])
    assert.equal(m.need('wfb-scope-ref-problem').textContent, 'Choose the department.')
    assert.equal(focused(m), 'wfb-scope-ref')
  })

  it('stops a change to a live workflow for anything the server would refuse, since a live workflow is published whole', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture() })
    await m.fillId('wfb-rule-end', 'count')
    await m.press('Save changes')
    assert.deepEqual(writes(m), [], 'a live workflow is published whole, so an unfinished end stops it')
    assert.ok(m.need('wfb-rule-count-problem'))
  })
})

// ─── R3-05: a person who may not change a workflow is not asked to try it ──────────────────────────────────────────────────────────────

describe('R3-05: a person who can only look at a workflow', () => {
  const lookOnly = () => detailFixture({ can: { edit: false, run: false, pause: false, archive: false }, sentence: 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.' })

  it('sends no "Try it" request at all, however long she looks', async () => {
    const m = await open({ props: { automationId: 7 }, detail: lookOnly() })
    await m.settle(100)
    assert.equal(m.previews().length, 0)
    assert.deepEqual(m.calls.filter((c) => c.method !== 'GET'), [])
  })

  it('reads her the sentence and the next times the server already gave with the workflow, and shows no 403', async () => {
    const m = await open({ props: { automationId: 7 }, detail: lookOnly() })
    assert.equal(m.need('wfb-sentence').textContent, 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.')
    assert.deepEqual(Array.from(m.need('wfb-next-runs').querySelectorAll('li')).map((li) => li.textContent), ['Mon 21 Dec 2026, 10:00 AM (Asia/Kolkata)'])
    assert.ok(m.byId('wfb-try') === null, 'there is nothing for her to check')
    assert.ok(!m.text().includes('403'))
    assert.ok(m.text().includes('You can look at this workflow, but you are not allowed to change it.'))
  })
})

// ─── R3-08: Escape in a list ───────────────────────────────────────────────────────────────────────────────────────────────────────

describe('R3-08: Escape closes a list and gives the keyboard back to its button', () => {
  it('closes the list of events and puts the keyboard back on the button that opened it', async () => {
    const m = await open()
    await startScratch(m)
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.press(m.need('wfb-event'))
    assert.equal(m.need('wfb-event').getAttribute('aria-expanded'), 'true')
    assert.equal(m.k.one('input[role="combobox"]') !== null, true)
    await m.k.press('Escape', m.k.one('input[role="combobox"]') as HTMLElement)
    await m.settle()
    assert.equal(m.byId('wfb-event')?.getAttribute('aria-expanded'), 'false', 'the list is closed')
    assert.ok(m.k.one('input[role="combobox"]') === null)
    assert.equal(focused(m), 'wfb-event', 'and the keyboard is on the button, not lost on the page')
    assert.ok(m.dialog(), 'the drawer around it stays open')
  })

  it('does the same for the list of steps to add', async () => {
    const m = await open()
    await startScratch(m)
    await m.press('Add a step')
    assert.ok(m.k.one('input[role="combobox"]'))
    await m.k.press('Escape', m.k.one('input[role="combobox"]') as HTMLElement)
    await m.settle()
    assert.ok(m.k.one('input[role="combobox"]') === null)
    assert.equal(focused(m), 'wfb-add-step')
  })

  it('still sends the keyboard to the button after a choice is made', async () => {
    const m = await open()
    await startScratch(m)
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A new person joins')
    assert.equal(focused(m), 'wfb-event')
  })
})

// ─── R3-09: closing the page with unsaved work ──────────────────────────────────────────────────────────────────────────────────────

describe('R3-09: closing the page with unsaved work', () => {
  /** What Safari and older browsers read: a string `returnValue`, which an ordinary Event does not have as one. */
  const closing = (m: Mounted) => {
    const event = new m.k.w.Event('beforeunload', { cancelable: true })
    Object.defineProperty(event, 'returnValue', { value: undefined, writable: true, configurable: true })

    return event as Event & { returnValue: unknown }
  }

  it('asks for the confirmation both ways a browser may want it: cancelled, and with an empty `returnValue`', async () => {
    const m = await open()
    await startScratch(m)
    await m.fillId('wfb-name', 'Half done')
    const event = closing(m)
    m.k.w.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
    assert.equal(event.returnValue, '')
  })

  it('leaves it alone when nothing is unsaved', async () => {
    const m = await open()
    const event = closing(m)
    m.k.w.dispatchEvent(event)
    assert.equal(event.defaultPrevented, false)
    assert.equal(event.returnValue, undefined)
  })
})

// ─── R3-11: what the event sentence says ───────────────────────────────────────────────────────────────────────────────────────────

describe('R3-11: the sentence under an event is true for the scope of the workflow', () => {
  const said = async (scope: 'personal' | 'team' | 'department' | 'role' | 'tenant', event: string) => {
    const m = await startScratch(await open())
    await chooseScope(m, scope)
    await chooseKind(m, 'event')
    await m.pick('wfb-event', event)

    return m.need('wfb-when').textContent ?? ''
  }

  const FOR_A_PERSON: Array<['personal' | 'team' | 'department' | 'role' | 'tenant', string]> = [
    ['tenant', 'It runs once for each person it happens to.'],
    ['personal', 'It runs only when it happens to you.'],
    ['team', 'It runs only for people who report to you, once for each one it happens to.'],
    ['department', 'It runs only for people in the department, once for each one it happens to.'],
    ['role', 'It runs only for people with the role, once for each one it happens to.'],
  ]

  for (const [scope, sentence] of FOR_A_PERSON) {
    it(`says, for a ${scope} workflow, what the engine really does when a person joins`, async () => {
      const text = await said(scope, 'A new person joins')
      assert.ok(text.includes(sentence), sentence)
      // "once for each person it happens to" is the sentence of the whole organisation alone: every other scope is narrower than that.
      if (scope !== 'tenant') assert.ok(!text.includes('It runs once for each person it happens to.'), 'the sentence that is only true of everyone is not said')
    })
  }

  it('still says an event that is not about one person runs once each time it happens', async () => {
    assert.ok((await said('tenant', 'A skill gap has no course to close it')).includes('It is not about one person: it runs once each time it happens.'))
  })
})

// ─── R3-13: yes or no, left unchosen ───────────────────────────────────────────────────────────────────────────────────────────────

describe('R3-13: a yes/no condition left unchosen is not "no"', () => {
  async function aYesNoCondition() {
    // The real catalogue has no yes/no fact yet: the fixtures' SYNTHETIC event carries one (test-fixtures.ts).
    const m = await startScratch(await open({ registry: withSynthetic() }))
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A check is finished')
    await m.fillId('wfb-name', 'Checked')
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'passed')

    return m
  }

  it('sends it empty, never as false', async () => {
    const m = await aYesNoCondition()
    assert.deepEqual(m.lastPreview().definition.conditions, [{ field: 'passed', op: '=', value: '' }])
  })

  it('says to choose yes or no beside the box, and holds "Save and switch on" for it', async () => {
    const m = await aYesNoCondition()
    assert.equal(m.need('wfb-cond-0-value-problem').textContent, 'Choose yes or no.')
    await addStep(m, 'Tell someone')
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), [], 'nothing was made')
    assert.equal(focused(m), 'wfb-cond-0-value', 'the keyboard is on the box that needs an answer')
  })

  it('sends No as false once it is chosen, and the sentence goes', async () => {
    const m = await aYesNoCondition()
    await m.fillId('wfb-cond-0-value', 'false')
    assert.deepEqual(m.lastPreview().definition.conditions, [{ field: 'passed', op: '=', value: false }])
    assert.ok(m.byId('wfb-cond-0-value-problem') === null)
  })

  it('lets a draft with it be saved', async () => {
    const m = await aYesNoCondition()
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
  })
})

// ─── R3-14: the range stays when there is help text ───────────────────────────────────────────────────────────────────────────────────

describe('R3-14: the range under a number', () => {
  it('shows the range of the server\'s own numbers (they carry no help text)', async () => {
    const m = await startScratch(await open())
    await addStep(m, 'Give someone a task')
    assert.equal(m.need('wfb-step-0-param-due_in_days-hint').textContent, 'From 0 to 365.')
  })

  it('shows the help text and the range together when the server sends both', async () => {
    const m = await startScratch(await open({ registry: withSynthetic() }))
    await addStep(m, 'Flag it')
    assert.equal(m.need('wfb-step-0-param-days-hint').textContent, 'How long it may wait before someone looks. From 1 to 30.')
  })
})

// ─── R3-15: problems with somewhere to land ────────────────────────────────────────────────────────────────────────────────────────

describe('R3-15: a problem always has a control to land on', () => {
  it('never sends a grace period nobody can see: a mistake typed into the box and then hidden goes as the usual 60', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'schedule')
    await m.press('More options')
    await m.fillId('wfb-set-misfire_grace_min', '5000')
    assert.equal(m.lastPreview().definition.settings.misfire_grace_min, 5000, 'while the box is there, the server\'s sentence lands beside it')
    await m.fillId('wfb-set-misfire', 'skip')
    assert.ok(m.byId('wfb-set-misfire_grace_min') === null, 'the box is gone')
    assert.equal(m.lastPreview().definition.settings.misfire_grace_min, 60, 'so the mistake in it is not sent')
  })

  it('shows a detail the step does not take, says so, and lets her remove it, so the server\'s sentence has a control', async () => {
    const real = template('personal.reminder')
    const stale: RegistryTemplate = {
      ...real,
      definition: { ...real.definition, steps: [{ ...real.definition.steps[0], params: { ...real.definition.steps[0].params, old_field: 'x' } }] } as unknown as DefinitionDoc,
    }
    const refusal = { 'steps.0.params.old_field': 'This step does not take "old_field".' }
    const m = await open({ props: { template: stale }, preview: (call) => ({ ...defaultPreview(call.body), problems: refusal }) })
    await m.settle(60)
    const kept = m.need('wfb-step-0-param-old_field')
    assert.ok(kept.textContent?.includes('Old field'), 'it is named in words')
    assert.equal(m.need('wfb-step-0-param-old_field-problem').textContent, 'This step does not take "old_field".', 'the server\'s sentence is under it')

    await m.press(m.need('wfb-try').querySelector('li button') as HTMLElement)
    assert.equal(focused(m), 'wfb-step-0-param-old_field', 'pressing the sentence in "Try it" lands on it')

    await m.press(m.button('Remove Old field from step 1'))
    assert.ok(m.byId('wfb-step-0-param-old_field') === null)
    assert.equal('old_field' in m.lastPreview().definition.steps[0].params, false, 'and it is not sent any more')
  })

  it('opens the folded options and lands on their heading when what is wrong has no box of its own on the page', async () => {
    const m = await startScratch(await open({ preview: (call) => ({ ...defaultPreview(call.body), problems: { 'settings.misfire_grace_min': 'The grace period must be a whole number of minutes from 0 to 1440.' } }) }))
    await m.fillId('wfb-name', 'Grace')
    await chooseKind(m, 'schedule')
    await m.press('More options')
    await m.fillId('wfb-set-misfire', 'skip')
    await m.press('More options')
    await m.press('Save and switch on')
    await m.settle(80)
    assert.ok(m.byId('wfb-set-retries'), 'the options opened')
    assert.equal(focused(m), 'wfb-options-toggle', 'and the keyboard is on their heading, since the box the sentence is about is not drawn')
  })
})

// ─── R3-16: a 401 in words ─────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('R3-16: a sign-in that has run out', () => {
  const SAID = 'Your sign-in has run out. Sign in again; what you typed is kept.'
  const unauthenticated = { __status: 401, message: 'Unauthenticated.' }

  it('says it in plain words when a save is refused, keeps what was typed, and never shows the server\'s own word', async () => {
    const m = await open({ create: unauthenticated })
    await m.press(card(m, 'A reminder for me'))
    await m.fillId('wfb-name', 'My own name')
    await m.press('Save as draft')
    assert.deepEqual(m.k.all('[role="alert"]').map((a) => a.textContent), [SAID])
    assert.ok(!m.text().includes('Unauthenticated'))
    assert.equal(m.valueOf('wfb-name'), 'My own name')
  })

  it('says it when switching on is refused after the draft was made', async () => {
    const m = await open({ activate: unauthenticated })
    await m.press(card(m, 'A reminder for me'))
    await m.press('Save and switch on')
    assert.ok(m.k.all('[role="alert"]').some((a) => a.textContent === SAID))
    assert.ok(m.text().includes('Saved as a draft, but it could not be switched on yet.'))
    assert.ok(!m.text().includes('Unauthenticated'))
  })

  it('says it in "Try it" when the question is refused, and not "Unauthenticated."', async () => {
    const m = await open({ preview: unauthenticated })
    await m.press(card(m, 'A reminder for me'))
    assert.ok(m.need('wfb-try').textContent?.includes(SAID))
    assert.ok(!m.text().includes('Unauthenticated'))
  })

  it('says it when the workflow cannot be loaded, without promising anything was typed', async () => {
    const m = await open({ props: { automationId: 7 }, detail: unauthenticated })
    assert.ok(m.text().includes('Your sign-in has run out. Sign in again, then open this workflow again.'))
    assert.ok(!m.text().includes('Unauthenticated'))
  })

  it('still shows the server\'s own sentence for any other refusal', async () => {
    const m = await open({ create: { __status: 403, message: 'You may not add workflows for this scope.' } })
    await m.press(card(m, 'A reminder for me'))
    await m.press('Save as draft')
    assert.deepEqual(m.k.all('[role="alert"]').map((a) => a.textContent), ['You may not add workflows for this scope.'])
  })
})

// ─── found in a real browser on 15 Dec 2026 (axe-core), not by reading ──────────────────────────────────────────────

describe('the step picker, as a real accessibility scanner reads it', () => {
  it('is a button that opens a list, and says nothing a button may not say: `aria-required` is not allowed on it (axe: aria-allowed-attr, critical); the star in the label says it is needed', async () => {
    const m = await open()
    await m.press(card(m, 'A reminder for me'))
    const picker = m.need('wfb-step-0-type')
    assert.equal(picker.tagName, 'BUTTON')
    assert.equal(picker.getAttribute('aria-haspopup'), 'listbox')
    assert.ok(!picker.hasAttribute('aria-required'), 'aria-required is not an attribute of a button')
    assert.ok(m.k.all('label').some((l) => l.getAttribute('for') === 'wfb-step-0-type' && (l.textContent ?? '').includes('What it does')), 'the label is still tied to it')
  })
})
