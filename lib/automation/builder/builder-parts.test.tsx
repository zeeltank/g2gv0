import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import { addStep, chooseKind, chooseScope, defaultPreview, held, mountBuilder, startScratch, wordsOf, type Mounted } from './builder-kit'
import { draftFromTemplate, draftToDefinition, localProblems } from './draft'
import { registryFixture, templatesFixture, withSynthetic } from './test-fixtures'

/**
 * The other parts of the form: who it is for, how it starts (the events), the conditions, the options, the check at the bottom, and the things that must hold across the whole
 * form (the words used, a name for every box, a target a finger can hit). The real builder in a fake browser; only the server is faked.
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

const conditions = (m: Mounted) => m.lastPreview().definition.conditions as Array<{ field: string; op: string; value?: unknown }>
const optionTexts = (m: Mounted) => m.k.all('[role="option"]').map((o) => (o.textContent ?? '').trim())

/** A whole-organisation workflow that starts on an event, ready for conditions. */
async function onAnEvent(event = 'A new person joins', world: Parameters<typeof mountBuilder>[0] = {}) {
  const m = await startScratch(await open(world))
  await chooseScope(m, 'tenant')
  await chooseKind(m, 'event')
  await m.pick('wfb-event', event)

  return m
}

describe('who it is for', () => {
  it('offers the scopes the server lists, narrowest first, and says under the choice what it can reach', async () => {
    const m = await startScratch(await open())
    assert.deepEqual(wordsOf(m, 'wfb-scope'), ['Just me', 'My team', 'One department', 'People with one role', 'The whole organisation'])
    assert.ok(m.need('wfb-who').textContent?.includes('It can remind you and give you tasks. It reaches only you.'))
    await chooseScope(m, 'department')
    assert.ok(m.need('wfb-who').textContent?.includes('It can reach the people in the department you choose, and its head.'))
    await chooseScope(m, 'tenant')
    assert.ok(m.need('wfb-who').textContent?.includes('It can reach anyone in the organisation and change shared records.'))
  })

  it('offers only what the host allows', async () => {
    const m = await startScratch(await open({ props: { allowedScopes: ['tenant', 'personal'] } }))
    assert.deepEqual(wordsOf(m, 'wfb-scope'), ['Just me', 'The whole organisation'])
  })

  it('never offers a scope the server does not list', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ scopes: [{ key: 'personal', targets: ['owner', 'subject'] }, { key: 'tenant', targets: ['owner'] }] }) }))
    assert.deepEqual(wordsOf(m, 'wfb-scope'), ['Just me', 'The whole organisation'])
  })

  it('picks a department from the organisation\'s own list, and sends it with the question', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'department')
    assert.ok(m.text().includes('Which department?'))
    await m.press(m.need('wfb-scope-ref'))
    assert.deepEqual(optionTexts(m), ['Admissions', 'Finance'])
    await m.press(m.k.all('[role="option"]').find((o) => (o.textContent ?? '').startsWith('Finance')))
    assert.equal(m.need('wfb-scope-ref').textContent, 'Finance')
    assert.equal(m.lastPreview().scope_ref, 3)
    assert.equal(m.lastPreview().scope_type, 'department')
  })

  it('forgets the department when the scope becomes a role, and offers the organisation\'s roles', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'department')
    await m.pick('wfb-scope-ref', 'Finance')
    await chooseScope(m, 'role')
    assert.ok(m.text().includes('Which role?'))
    assert.equal(m.need('wfb-scope-ref').textContent, 'Choose a role…')
    await m.press(m.need('wfb-scope-ref'))
    assert.deepEqual(optionTexts(m), ['Employee', 'HR Manager'])
  })

  it('shows a team as the people who report to her, with nothing to choose', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'team')
    assert.ok(m.byId('wfb-scope-ref') === null)
    assert.ok(m.need('wfb-who').textContent?.includes('It can reach you and the people who report to you.'))
  })

  it('says which department or role is missing, next to the picker, before anything is sent', async () => {
    const m = await open()
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A weekly review for my department')))
    assert.equal(m.need('wfb-scope-ref-problem').textContent, 'Choose the department.')
    await m.press('Save and switch on')
    assert.equal(m.callsTo('POST', '/platform/automations').length, 0)
    assert.equal(m.need('wfb-scope-ref').getAttribute('aria-invalid'), 'true')
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-scope-ref')
  })

  it('tries the list again when the departments could not be read', async () => {
    const m = await open({ reference: (_call, n) => (n === 1 ? { __status: 500, message: 'Down.' } : { status: 1, data: {} }) })
    await startScratch(m)
    await chooseScope(m, 'department')
    assert.ok(m.text().includes('The list of departments could not be loaded.'))
    await m.press('Try again')
    assert.ok(!m.text().includes('could not be loaded'))
    assert.equal(m.counts.reference, 2)
  })
})

describe('how it starts', () => {
  it('has three ways, with a line each, and starts with none chosen', async () => {
    const m = await startScratch(await open())
    const radios = m.k.all('input[name="trigger-kind"]')
    assert.equal(radios.length, 3)
    assert.equal(radios.filter((r) => (r as HTMLInputElement).checked).length, 0)
    const words = m.need('wfb-kind').textContent ?? ''
    for (const phrase of ['I press Run', 'It starts only when you press Run on the list.', 'Something happens', 'It starts by itself each time something happens.', 'On a schedule', 'It starts by itself at the times you choose.']) {
      assert.ok(words.includes(phrase), phrase)
    }
  })

  it('sends what was chosen: by hand, an event, a schedule', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'manual')
    assert.deepEqual(m.lastPreview().definition.trigger, { kind: 'manual' })
    await chooseKind(m, 'event')
    assert.equal(m.lastPreview().definition.trigger.kind, 'event')
    await chooseKind(m, 'schedule')
    assert.equal(m.lastPreview().definition.trigger.kind, 'schedule')
  })

  it('lists the events by module with what each is, and an event that is not about a person is shown but cannot be chosen for a department', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'department')
    await chooseKind(m, 'event')
    await m.press(m.need('wfb-event'))
    const groups = m.k.all('[role="group"]').map((g) => g.getAttribute('aria-label'))
    assert.deepEqual(groups, ['Capability', 'Learning', 'People and HR'])
    const gap = m.k.all('[role="option"]').find((o) => (o.textContent ?? '').startsWith('A skill gap has no course to close it'))!
    assert.ok(gap.textContent?.includes('People are missing a skill and no course is linked to it yet.'), 'what it is')
    assert.equal(gap.getAttribute('aria-disabled'), 'true')
    assert.ok(gap.textContent?.includes('This is not about one particular person, so it needs a workflow for a role or the whole organisation.'), 'and why not')
    const hired = m.k.all('[role="option"]').find((o) => (o.textContent ?? '').startsWith('A new person joins'))!
    assert.equal(hired.getAttribute('aria-disabled'), null)
    await m.press(gap)
    assert.equal(m.need('wfb-event').textContent, 'Choose what happens…', 'pressing it chooses nothing')
  })

  it('can be chosen for a role or the whole organisation, and says it runs once each time it happens', async () => {
    const m = await startScratch(await open())
    await chooseScope(m, 'role')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A skill gap has no course to close it')
    assert.equal(m.need('wfb-event').textContent, 'A skill gap has no course to close it')
    assert.ok(m.text().includes('It is not about one person: it runs once each time it happens.'), 'it says what kind of event it is')
    // A role workflow is only asked about once its role is chosen, so the request is read for the whole organisation.
    await chooseScope(m, 'tenant')
    assert.deepEqual(m.lastPreview().definition.trigger, { kind: 'event', event: 'capability.course_gap_flagged', subject: 'any' })
  })

  it('says an event about a person runs once for each person it happens to', async () => {
    const m = await onAnEvent('A new person joins')
    assert.ok(m.text().includes('Someone was added to the organisation as a new employee.'))
    assert.ok(m.text().includes('It runs once for each person it happens to.'))
    assert.equal(m.lastPreview().definition.trigger.event, 'employee.hired')
  })

  it('leaves the event it was given when the scope no longer fits it, and lets the server say why', async () => {
    const refused: Record<string, string> = { 'trigger.event': 'This event is not about one particular person, so a personal, team or department workflow cannot start from it. Use a role or whole-organisation workflow.' }
    const m = await open({ preview: (call) => ({ ...defaultPreview(call.body), problems: call.body.scope_type === 'personal' ? refused : {} }) })
    await startScratch(m)
    await chooseScope(m, 'tenant')
    await chooseKind(m, 'event')
    await m.pick('wfb-event', 'A skill gap has no course to close it')
    await chooseScope(m, 'personal')
    assert.equal(m.need('wfb-event').textContent, 'A skill gap has no course to close it')
    assert.ok(m.need('wfb-event-problem').textContent?.includes('This event is not about one particular person'))
  })

  it('does not offer "Something happens" when the server has no events to offer', async () => {
    const m = await startScratch(await open({ registry: registryFixture({ triggers: [] }) }))
    assert.equal((m.k.one('input[name="trigger-kind"][value="event"]') as HTMLInputElement).disabled, true)
    assert.ok(m.text().includes('No events are available to start a workflow yet.'))
  })
})

describe('only if', () => {
  it('is folded away behind "Add a condition" until she uses it', async () => {
    const m = await onAnEvent()
    assert.ok(m.byId('wfb-cond-0-field') === null)
    assert.ok(m.text().includes('Without a condition it starts every time.'))
    await m.press('Add a condition')
    assert.ok(m.byId('wfb-cond-0-field'))
    assert.ok(m.text().includes('All of them have to be true.'))
    assert.ok(m.need('wfb-conditions').className.includes('focus-visible:ring-2'), 'the workflow conditions focus target needs a visible focus ring')
  })

  it('names what an event carries in words (the facts the server sends), with the way to compare in words, and a box that matches the kind of fact', async () => {
    const m = await onAnEvent('A course is due soon')
    await m.press('Add a condition')
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-field'), ['The course', 'Due on', 'Days left', 'Today’s date', 'The time it runs'])
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-op'), ['is', 'is not', 'contains', 'is one of', 'is none of', 'is empty', 'is not empty'], 'the ways to compare a piece of text')
    assert.equal((m.need('wfb-cond-0-value') as HTMLInputElement).type, 'text')
    await m.fillId('wfb-cond-0-value', 'Fire safety')
    assert.deepEqual(conditions(m), [{ field: 'course_name', op: '=', value: 'Fire safety' }])
  })

  it('offers a fixed set of values as a list to choose from, and ticks several for "is one of" (the server has no such fact yet: this one is SYNTHETIC)', async () => {
    const m = await onAnEvent('A check is finished', { registry: withSynthetic() })
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'result')
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-op'), ['is', 'is not', 'is one of', 'is none of', 'is empty', 'is not empty'])
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-value'), ['Choose one…', 'Clear', 'Review'])
    await m.fillId('wfb-cond-0-value', 'review')
    assert.deepEqual(conditions(m), [{ field: 'result', op: '=', value: 'review' }])
    await m.fillId('wfb-cond-0-op', 'in')
    const boxes = m.k.all('input[type="checkbox"]').filter((b) => b.getAttribute('name')?.includes('choice'))
    assert.deepEqual(boxes.map((b) => (b as HTMLInputElement).value), ['clear', 'review'])
    assert.deepEqual(conditions(m), [{ field: 'result', op: 'in', value: ['review'] }], 'the value that was chosen is carried into the list, already ticked')
    await m.press(boxes[0])
    assert.deepEqual(conditions(m), [{ field: 'result', op: 'in', value: ['clear', 'review'] }], 'ticked in the order the choices are offered')
  })

  it('asks for no value after "is empty", and sends none', async () => {
    const m = await onAnEvent('A new person joins')
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'email')
    await m.fillId('wfb-cond-0-op', 'is_empty')
    assert.ok(m.need('wfb-cond-0-op').closest('li')?.textContent?.includes('No value needed.'))
    assert.deepEqual(conditions(m), [{ field: 'email', op: 'is_empty' }])
  })

  it('gives a number a number box and sends a number, and words the ways to compare it', async () => {
    const m = await onAnEvent('A certification is about to expire')
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'days_remaining')
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-op'), ['is', 'is not', 'is more than', 'is at least', 'is less than', 'is at most', 'is empty', 'is not empty'])
    await m.fillId('wfb-cond-0-op', '>')
    assert.equal((m.need('wfb-cond-0-value') as HTMLInputElement).type, 'number')
    await m.fillId('wfb-cond-0-value', '30')
    assert.deepEqual(conditions(m), [{ field: 'days_remaining', op: '>', value: 30 }])
  })

  it('says "after" and "before" for a date, with a date box', async () => {
    const m = await onAnEvent('A new person joins')
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'today')
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-op').slice(0, 6), ['is', 'is not', 'is after', 'is on or after', 'is before', 'is on or before'])
    assert.equal((m.need('wfb-cond-0-value') as HTMLInputElement).type, 'date')
  })

  it('gives a yes or no fact a yes or no choice (the server has no such fact yet: this one is SYNTHETIC)', async () => {
    const m = await onAnEvent('A check is finished', { registry: withSynthetic() })
    await m.press('Add a condition')
    await m.fillId('wfb-cond-0-field', 'passed')
    assert.deepEqual(wordsOf(m, 'wfb-cond-0-value'), ['Choose yes or no…', 'Yes', 'No'])
    await m.fillId('wfb-cond-0-value', 'true')
    assert.deepEqual(conditions(m), [{ field: 'passed', op: '=', value: true }])
  })

  it('takes a condition away, and keeps the others', async () => {
    const m = await onAnEvent('A new person joins')
    await m.press('Add a condition')
    await m.press('Add a condition')
    await m.fillId('wfb-cond-1-field', 'now')
    await m.press('Remove condition 1')
    assert.deepEqual(conditions(m).map((c) => c.field), ['now'])
  })

  it('puts what the server says about a value next to that value', async () => {
    const m = await onAnEvent('A new person joins', { preview: (call) => ({ ...defaultPreview(call.body), problems: { 'conditions.0.value': 'Enter the value to compare with.' } }) })
    await m.press('Add a condition')
    await m.settle()
    assert.equal(m.need('wfb-cond-0-value-problem').textContent, 'Enter the value to compare with.')
  })

  it('puts a condition on one step alone, behind a button, and sends it with that step', async () => {
    const m = await onAnEvent('A new person joins')
    await addStep(m, 'Tell someone')
    assert.ok(m.byId('wfb-step-0-when') === null)
    await m.press('Add a condition to this step')
    assert.ok(m.byId('wfb-step-0-when'))
    assert.ok(m.need('wfb-step-0-when').textContent?.includes('Only run this step if'))
    assert.ok(m.need('wfb-step-0-when').className.includes('focus-visible:ring-2'), 'the step condition focus target needs a visible focus ring')
    await m.fillId('wfb-step-0-when-0-field', 'today')
    await m.fillId('wfb-step-0-when-0-value', '2027-01-01')
    assert.deepEqual((m.lastPreview().definition.steps[0].when as unknown[]), [{ field: 'today', op: '=', value: '2027-01-01' }])
  })
})

describe('more options', () => {
  it('is folded away until she opens it, and then shows only the two that apply to a workflow started by hand', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'manual')
    assert.ok(m.byId('wfb-set-retries') === null)
    assert.equal(m.need('wfb-options-title').querySelector('button')?.getAttribute('aria-expanded'), 'false')
    await m.press('More options')
    assert.equal(m.need('wfb-options-title').querySelector('button')?.getAttribute('aria-expanded'), 'true')
    assert.ok(m.byId('wfb-set-retries'))
    assert.ok(m.byId('wfb-set-pause_after_failures'))
    assert.ok(m.byId('wfb-set-overlap') === null, 'there is no last run still going to wait for')
    assert.ok(m.byId('wfb-set-misfire') === null, 'and no clock to miss a run')
    assert.deepEqual(wordsOf(m, 'wfb-set-retries'), ['Do not try again', 'Try again once', 'Try again up to 2 times', 'Try again up to 3 times'])
    assert.equal(m.valueOf('wfb-set-retries'), '3')
    assert.equal(m.valueOf('wfb-set-pause_after_failures'), '5')
    assert.ok(m.text().includes('After 5 failed runs in a row it pauses itself and tells its owner.'))
  })

  it('has, for a schedule, what to do about a last run still going and a run the clock missed, each in words', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'schedule')
    await m.press('More options')
    assert.deepEqual(wordsOf(m, 'wfb-set-overlap'), ['Skip the new run', 'Start it when the last one is done', 'Run both at the same time'])
    assert.deepEqual(wordsOf(m, 'wfb-set-misfire'), ['Run it once, if it is not too late', 'Skip it', 'Run every one that was missed'])
    assert.equal(m.valueOf('wfb-set-misfire_grace_min'), '60')
    assert.ok(m.text().includes('A run up to 1 hour late still starts.'))
    await m.fillId('wfb-set-misfire_grace_min', '90')
    assert.ok(m.text().includes('A run up to 1 hour 30 minutes late still starts.'))
    assert.equal(m.lastPreview().definition.settings.misfire_grace_min, 90)
  })

  it('says at once that catching up cannot be combined with skipping the new run, in the server\'s words', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'schedule')
    await m.press('More options')
    await m.fillId('wfb-set-misfire', 'catch_up')
    assert.equal(m.need('wfb-set-overlap-problem').textContent, 'To catch up on missed runs, let runs overlap or wait behind the last one. "Skip" would drop all but the first.')
    assert.ok(m.byId('wfb-set-misfire_grace_min') === null, 'the grace period only belongs to "run it once"')
    await m.fillId('wfb-set-overlap', 'queue_one')
    assert.ok(m.byId('wfb-set-overlap-problem') === null)
  })

  it('opens itself and sends the keyboard there when what is wrong is inside it', async () => {
    const m = await startScratch(await open())
    await m.fillId('wfb-name', 'Catch up')
    await chooseKind(m, 'schedule')
    await m.press('More options')
    await m.fillId('wfb-set-misfire', 'catch_up')
    await m.press('More options')
    assert.ok(m.byId('wfb-set-overlap') === null, 'folded again')
    await m.press('Save and switch on')
    assert.equal(m.callsTo('POST', '/platform/automations').length, 0)
    await m.settle(80)
    assert.ok(m.byId('wfb-set-overlap'), 'it opened')
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-set-overlap')
  })

  it('sends the schedule settings only for a schedule', async () => {
    const m = await startScratch(await open())
    await chooseKind(m, 'schedule')
    assert.deepEqual(m.lastPreview().definition.settings, { retries: 3, pause_after_failures: 5, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60 })
    await chooseKind(m, 'event')
    assert.deepEqual(m.lastPreview().definition.settings, { retries: 3, pause_after_failures: 5 })
  })
})

describe('the check at the bottom', () => {
  const problems = { 'steps.0.params.title': 'Title is needed.', 'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.' }

  it('lists what is still to do, in the order the form is read, as sentences that take her to the box', async () => {
    const m = await open({ preview: (call) => ({ ...defaultPreview(call.body), problems }) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    const panel = m.need('wfb-try')
    assert.ok(panel.textContent?.includes('2 things are still to do'))
    const buttons = Array.from(panel.querySelectorAll('li button')).map((b) => b.textContent)
    assert.deepEqual(buttons, [problems['trigger.rule.time'], problems['steps.0.params.title']])
    await m.press(Array.from(panel.querySelectorAll('li button'))[1] as HTMLElement)
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-step-0-param-title')
  })

  it('says nothing is missing when nothing is', async () => {
    const m = await open()
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    assert.ok(m.need('wfb-try').textContent?.includes('Nothing is missing. It is ready to be switched on.'))
  })

  it('says the whole workflow as the server wrote it, at the top, and dims it while a newer answer is on its way', async () => {
    // The first question (when the form opens) is answered at once; the second (the time is changed; the NAME is never sent) is answered a quarter of a second later.
    const newer = held<ReturnType<typeof defaultPreview>>()
    const m = await open({ preview: (call, n) => (n < 2 ? defaultPreview(call.body) : newer.promise) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    assert.equal(m.need('wfb-sentence').textContent, 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.')
    await m.fillId('wfb-rule-time-hour', '11')
    assert.equal(m.need('wfb-sentence').textContent, 'Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.', 'the old sentence stays while the new one is on its way')
    assert.ok(m.need('wfb-sentence').querySelector('p')?.className.includes('opacity-60'), 'and it is dimmed')
    await m.k.act(async () => { newer.release({ ...defaultPreview({}), sentence: 'A newer sentence.' }) })
    await m.until(() => m.need('wfb-sentence').textContent === 'A newer sentence.', 'the newer sentence to replace the old one')
    assert.ok(!m.need('wfb-sentence').querySelector('p')?.className.includes('opacity-60'), 'and it is no longer dimmed')
  })

  it('says it could not check, once, with a way to ask again, and never stops her', async () => {
    const m = await open({ preview: (_call, n) => (n === 1 ? { __status: 500, message: 'Busy.' } : defaultPreview(_call.body)) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    const said = m.text().split('We could not check this just now.').length - 1
    assert.equal(said, 1, 'the sentence is on the screen once')
    await m.press('Check again')
    assert.ok(!m.text().includes('We could not check this just now.'))
  })
})

describe('across the whole form', () => {
  /** A form with every kind of part on it: an event, conditions, steps of several kinds, options, and a person. */
  async function aFullForm() {
    const m = await onAnEvent('A new person joins')
    await m.press('Add a condition')
    await addStep(m, 'Tell someone')
    await addStep(m, 'Give someone a task')
    await addStep(m, 'Wait')
    await m.fillId('wfb-step-0-param-to', 'user')
    await m.press('More options')

    return m
  }

  it('uses none of the words the screen must not use, shows no key, and never says "Error:"', async () => {
    const m = await aFullForm()
    const text = m.text().replace(/\{\{today\}\}/g, '')
    for (const word of ['cron', 'UTC', 'tick', 'dedupe', 'idempotent', 'lease', 'claim', 'payload', 'webhook', 'endpoint', 'JSON', 'slug', 'enum', 'scope', 'trigger', 'N/A']) {
      assert.doesNotMatch(text, new RegExp(`\\b${word}\\b`, 'i'), word)
    }
    assert.doesNotMatch(text, /[a-z]+_[a-z]+/, 'a key such as subject_name shows')
    assert.ok(!text.includes('Error:'))
  })

  it('has a name for every box, button and list that a screen reader can read', async () => {
    const m = await aFullForm()
    const unnamed = m.k.all('input, select, textarea, button').filter((el) => {
      if ((el as HTMLInputElement).type === 'hidden') return false
      const labelled = ((el as HTMLInputElement).labels?.length ?? 0) > 0
      const named = (el.getAttribute('aria-label') ?? '').trim() !== '' || (el.getAttribute('aria-labelledby') ?? '').trim() !== ''
      const hasText = el.tagName === 'BUTTON' && (el.textContent ?? '').trim() !== ''

      return !(labelled || named || hasText)
    })
    assert.deepEqual(unnamed.map((el) => `${el.tagName} ${el.id || el.getAttribute('name') || el.className.slice(0, 40)}`), [])
  })

  it('gives every box, list and button the classes that make it 40 pixels tall on a phone and 16 pixels in size (the classes are read: jsdom has no layout, so a height is not measured)', async () => {
    const m = await aFullForm()
    const tooSmall = m.k.all('input, select, textarea, button').filter((el) => {
      const type = (el as HTMLInputElement).type
      // The drawer's own Close button (shared `Sheet`) was the one known exception (a 16 px box, WS-081); it is now a 40 px box (`size-10`) like every other control.
      const wrapped = el.closest('label')?.className.includes('min-h-10') ?? false
      // A longer-text box is already 80 pixels tall: the shared Textarea sets `min-h-[80px]`.
      const tallBox = el.tagName === 'TEXTAREA' && el.className.includes('min-h-[80px]')
      const target = el.className.includes('min-h-10') || el.className.split(/\s+/).includes('size-10') || wrapped || tallBox

      return !target && type !== 'hidden'
    })
    assert.deepEqual(tooSmall.map((el) => `${el.tagName} ${el.id || el.getAttribute('aria-label') || (el.textContent ?? '').slice(0, 30)}`), [])
    const small = m.k.all('input[type="text"], input[type="number"], input[type="date"], select, textarea').filter((el) => !el.className.includes('text-base'))
    assert.deepEqual(small.map((el) => el.id || el.getAttribute('name')), [], 'a box under 16 pixels makes a phone zoom the page')
  })

  it('marks a box as invalid only once a save has been tried, and ties its sentence to it', async () => {
    const m = await open({ preview: (call) => ({ ...defaultPreview(call.body), problems: { 'steps.0.params.title': 'Title is needed.' } }) })
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    const title = m.need('wfb-step-0-param-title')
    assert.equal(title.getAttribute('aria-invalid'), null)
    assert.ok((title.getAttribute('aria-describedby') ?? '').includes('wfb-step-0-param-title-problem'))
    await m.press('Save as draft')
    await m.press('Save and switch on')
    assert.equal(title.getAttribute('aria-invalid'), 'true')
  })

  it('shows each of the server\'s six ready-made workflows as a form that sends back what the template says, step for step', async () => {
    const registry = registryFixture()
    for (const template of templatesFixture()) {
      const m = await open({ props: { template, defaults: undefined } })
      assert.equal(m.valueOf('wfb-name'), template.name, template.key)
      assert.equal(m.need('wfb-steps').querySelectorAll('li[id^="wfb-step-"]').length, template.definition.steps.length, `${template.key}: every step is on the form`)
      mounted?.restore()
      await disposeAll()

      // What the form would send for it is what the template says (the server fills in what a template leaves out: the settings, and the rule fields its frequency does not use).
      const draft = draftFromTemplate(template, { registry, today: '2026-12-15' })
      const sent = draftToDefinition(draft, registry)
      assert.deepEqual(sent.steps, template.definition.steps, `${template.key}: the steps`)
      assert.equal(sent.trigger?.kind, template.definition.trigger.kind, `${template.key}: how it starts`)
      assert.equal(sent.trigger?.event, template.definition.trigger.event, `${template.key}: the event`)
      for (const [field, value] of Object.entries(template.definition.trigger.rule ?? {})) {
        assert.deepEqual((sent.trigger?.rule as unknown as Record<string, unknown>)[field], value, `${template.key}: the schedule's ${field}`)
      }
      // and nothing is wrong with it that the form can see, but the department or role a template cannot know
      const wanted = template.scope_type === 'department' ? ['scope_ref'] : []
      assert.deepEqual(Object.keys(localProblems(draft, { registry })), wanted, template.key)
    }
  })
})
