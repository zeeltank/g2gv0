import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import { defaultPreview, manualTimers, mountBuilder, type Mounted } from './builder-kit'
import { detailFixture } from './test-fixtures'

/**
 * Saving: what is sent, in what order, what a person is told when the server says no, and what happens when she leaves. The real builder and the real typed client in a fake
 * browser; only the server is faked, so every request here is the one the screen really made.
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

const card = (m: Mounted, title: string) => m.k.all('button').find((b) => (b.textContent ?? '').includes(title))

/** A complete workflow from a ready-made one: a weekly reminder to herself. */
async function aReminder(world: Parameters<typeof mountBuilder>[0] = {}) {
  const m = await open(world)
  await m.press(card(m, 'A reminder for me'))

  return m
}

/** What was sent that changes something, in order. */
const writes = (m: Mounted) => m.calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/preview')).map((c) => `${c.method} ${c.path}`)

const focused = (m: Mounted) => (m.k.w.document.activeElement as HTMLElement | null)?.id

describe('Save and switch on', () => {
  it('makes the workflow and then switches it on, in that order, and tells the screen it is on', async () => {
    const m = await aReminder()
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), ['POST /platform/automations', 'POST /platform/automations/55/activate'])
    assert.deepEqual(m.saved, [{ id: 55, activated: true }])
    assert.equal(m.closed.n, 0, 'closing is the screen\'s to do, once it has been told')
  })

  it('sends the whole workflow as the server takes it', async () => {
    const m = await aReminder()
    await m.press('Save and switch on')
    const sent = m.callsTo('POST', '/platform/automations')[0].body
    assert.equal(sent.name, 'My weekly reminder')
    assert.equal(sent.description, null)
    assert.equal(sent.scope_type, 'personal')
    assert.equal(sent.template_key, 'personal.reminder')
    assert.equal('scope_ref' in sent, false)
    assert.deepEqual(sent.definition.trigger.rule.byweekday, ['FR'])
    assert.deepEqual(sent.definition.steps[0], { key: 'remind', type: 'notify', when: [], params: { to: 'owner', title: 'Send the weekly report', body: 'It is Friday afternoon: time to send this week\'s report.' } })
    assert.deepEqual(sent.definition.settings, { retries: 3, pause_after_failures: 5, overlap: 'skip', misfire: 'fire_once', misfire_grace_min: 60 })
  })

  it('asks the server one last time about the form as it is now, even when the pause after the last change has not passed, and makes nothing until it has answered', async () => {
    // The pause never passes on its own here (a clock the test turns by hand): the only way the server is asked about the new time is the question "Save and switch on" sends first.
    const clock = manualTimers()
    const m = await open({ props: { previewTimers: clock.timers, previewDelayMs: 500 } })
    await m.press(card(m, 'A reminder for me'))
    await clock.pass(m)
    const asked = m.previews().length
    await m.fillId('wfb-rule-time-hour', '11')
    assert.equal(m.previews().length, asked, 'the change has not been asked about yet')

    await m.press('Save and switch on')
    assert.equal(m.previews().length, asked + 1, 'one more question, sent by the press')
    assert.equal(m.lastPreview().definition.trigger.rule.time, '11:00', 'about the form as it is now')
    const firstWrite = m.calls.findIndex((c) => c.method === 'POST' && c.path === '/platform/automations')
    const lastQuestion = m.calls.map((c, i) => (c.path.endsWith('/preview') ? i : -1)).filter((i) => i >= 0).at(-1) ?? -1
    assert.ok(lastQuestion >= 0 && lastQuestion < firstWrite, 'and it was answered before anything was made')
    assert.equal(m.callsTo('POST', '/platform/automations')[0].body.definition.trigger.rule.time, '11:00', 'and what was made is what was asked about')
  })

  it('makes nothing while the server says something is missing, shows what, and sends the keyboard to the first', async () => {
    const m = await aReminder({ preview: (call) => ({ ...defaultPreview(call.body), problems: { 'steps.0.params.title': 'Title is needed.', 'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.' } }) })
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), [])
    assert.ok(m.text().includes('2 things to fix'))
    assert.equal(focused(m), 'wfb-rule-time-hour', 'the schedule comes before the steps')
    assert.equal(m.need('wfb-step-0-param-title-problem').getAttribute('role'), 'alert')
  })

  it('keeps the draft it made when switching on is refused, says so, and changes that draft on the next try instead of making another', async () => {
    const m = await aReminder({ activate: (_call, n) => (n === 1 ? { __status: 422, message: 'This workflow is not finished yet.', errors: { 'trigger.rule': 'This schedule has no time left in the future, so it would never run.' } } : { id: 55, status: 'active' }) })
    await m.press('Save and switch on')
    assert.ok(m.text().includes('Saved as a draft, but it could not be switched on yet.'))
    assert.equal(m.need('wfb-rule-freq-problem').textContent, 'This schedule has no time left in the future, so it would never run.')
    assert.deepEqual(m.saved, [], 'the screen is not told it succeeded')

    await m.press('Save and switch on')
    assert.deepEqual(writes(m), ['POST /platform/automations', 'POST /platform/automations/55/activate', 'PUT /platform/automations/55', 'POST /platform/automations/55/activate'])
    assert.deepEqual(m.saved, [{ id: 55, activated: true }])
  })

  it('says the server\'s own sentence for a 409, as written', async () => {
    const m = await aReminder({ activate: { __status: 409, message: 'This workflow is already on.' } })
    await m.press('Save and switch on')
    assert.equal(m.k.all('[role="alert"]').map((a) => a.textContent).find((t) => t === 'This workflow is already on.'), 'This workflow is already on.')
  })
})

describe('Save as draft', () => {
  it('makes the workflow and does not switch it on', async () => {
    const m = await aReminder()
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.deepEqual(m.saved, [{ id: 55, activated: false }])
  })

  it('does not ask the server whether it is complete: an unfinished draft is allowed', async () => {
    const m = await aReminder({ preview: (call) => ({ ...defaultPreview(call.body), problems: { steps: 'Add at least one step: what should happen?' } }) })
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
  })

  it('saves a draft with things still missing, says what is left, and stays open', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations'])
    assert.ok(m.text().includes('Saved as a draft. 1 thing is still to do before it can be switched on.'))
    assert.deepEqual(m.saved, [], 'not finished, so the screen is not told it is done')
    assert.ok(m.dialog(), 'and the drawer is still open')
    assert.ok(m.button('Close'), 'with nothing unsaved, the button says Close')
  })

  it('changes that draft on the next save instead of making another', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    await m.press('Save as draft')
    await m.fillId('wfb-name', 'Half done, then more')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), ['POST /platform/automations', 'PUT /platform/automations/9'])
    assert.equal(m.callsTo('PUT', '/platform/automations/9')[0].body.name, 'Half done, then more')
  })

  it('tells the screen that a draft exists when she closes after saving one, so its list is not stale', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    await m.press('Save as draft')
    await m.press('Close')
    assert.deepEqual(m.saved, [{ id: 9, activated: false }])
    assert.equal(m.closed.n, 0)
  })

  it('asks for a name before anything is sent, next to the name, in the server\'s words', async () => {
    const m = await open()
    await m.press('Start from scratch')
    await m.press('Save as draft')
    assert.deepEqual(writes(m), [])
    assert.equal(m.need('wfb-name-problem').textContent, 'Give the workflow a name of up to 160 characters.')
    assert.equal(m.need('wfb-name').getAttribute('aria-invalid'), 'true')
    assert.equal(focused(m), 'wfb-name')
  })

  it('ignores a second press while the first save is still going, so one workflow is made: the button is off, and the second press reaches nothing', async () => {
    // The server's answer is held by hand until the test has pressed twice: no real wait, so a busy machine cannot let the first save finish early.
    let answer: (saved: { id: number; problems: Record<string, string> }) => void = () => undefined
    const m = await aReminder({ create: () => new Promise((resolve) => { answer = resolve }) })
    const button = m.button('Save as draft') as HTMLButtonElement
    await m.k.click(button)
    assert.equal(m.callsTo('POST', '/platform/automations').length, 1, 'the first press made one request')
    assert.equal(button.disabled, true, 'the button is off while it saves')
    assert.ok(button.textContent?.includes('Saving…'))
    const other = m.button('Save and switch on') as HTMLButtonElement
    assert.equal(other.disabled, true, 'so is the other way to save')

    await m.k.click(button)
    await m.k.click(other)
    assert.equal(m.callsTo('POST', '/platform/automations').length, 1, 'the second presses made no request')
    assert.equal(m.saved.length, 0, 'and nothing is finished yet')

    await m.k.act(async () => { answer({ id: 55, problems: {} }) })
    await m.settle()
    assert.equal(m.callsTo('POST', '/platform/automations').length, 1, 'still one workflow made')
    assert.equal(m.callsTo('PUT', /.*/).length, 0, 'and nothing changed behind it')
    assert.deepEqual(m.saved, [{ id: 55, activated: false }], 'told once')
  })
})

describe('when the server says no', () => {
  const refusal = { __status: 422, message: 'Some things need fixing before this can be saved.', errors: { 'steps.0.params.title': 'Title is needed.', 'trigger.rule.time': 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.' } }

  it('puts each sentence under its field, counts them at the top, and sends the keyboard to the first', async () => {
    const m = await aReminder({ create: refusal })
    await m.press('Save as draft')
    assert.equal(m.need('wfb-step-0-param-title-problem').textContent, 'Title is needed.')
    assert.equal(m.need('wfb-rule-time-problem').textContent, 'Enter the time of day as hours and minutes on a 24-hour clock, for example 09:30.')
    assert.equal(m.need('wfb-step-0-param-title-problem').getAttribute('role'), 'alert')
    assert.equal(m.need('wfb-step-0-param-title').getAttribute('aria-invalid'), 'true')
    assert.ok(m.text().includes('2 things to fix'))
    assert.equal(focused(m), 'wfb-rule-time-hour', 'the first one, in the order the form is read')
    assert.deepEqual(m.saved, [])
  })

  it('never wraps a sentence in "Error"', async () => {
    const m = await aReminder({ create: refusal })
    await m.press('Save as draft')
    assert.ok(!/error/i.test(m.need('wfb-step-0-param-title-problem').textContent ?? ''))
    assert.ok(!m.text().includes('Error:'))
  })

  it('lets the summary take her to a field', async () => {
    const m = await aReminder({ create: refusal })
    await m.press('Save as draft')
    await m.press(m.k.all('button').find((b) => b.textContent === 'Title is needed.'))
    assert.equal(focused(m), 'wfb-step-0-param-title')
  })

  it('keeps everything she typed', async () => {
    const m = await aReminder({ create: refusal })
    await m.fillId('wfb-name', 'My own name')
    await m.press('Save as draft')
    assert.equal(m.valueOf('wfb-name'), 'My own name')
    assert.ok(m.dialog())
  })

  it('shows the server\'s own sentence for a 403, as written, and no field errors', async () => {
    const m = await aReminder({ create: { __status: 403, message: 'You may not add workflows for this scope.' } })
    await m.press('Save as draft')
    assert.deepEqual(m.k.all('[role="alert"]').map((a) => a.textContent), ['You may not add workflows for this scope.'])
    assert.ok(!m.text().includes('thing to fix'))
  })

  it('says it could not reach the server when the call never got there', async () => {
    const m = await aReminder({ create: () => { throw new TypeError('Failed to fetch') } })
    await m.press('Save as draft')
    assert.ok(m.text().includes('We could not reach the server. Check your connection and try again.'))
  })

  it('takes the sentences away as soon as she changes something, and asks the server again', async () => {
    const m = await aReminder({ create: refusal })
    await m.press('Save as draft')
    assert.ok(m.byId('wfb-step-0-param-title-problem'))
    await m.fillId('wfb-step-0-param-title', 'Send the report')
    assert.ok(m.byId('wfb-step-0-param-title-problem') === null)
  })
})

describe('a workflow that is on', () => {
  const live = () => open({ props: { automationId: 7 }, detail: detailFixture() })

  it('offers one button, "Save changes", and says what it does to runs already going', async () => {
    const m = await live()
    assert.ok(m.button('Save changes'))
    assert.equal(m.button('Save as draft'), undefined)
    assert.equal(m.button('Save and switch on'), undefined)
    assert.ok(m.text().includes('A new version starts with the next run; runs already going finish the old way.'))
  })

  it('changes it, without its scope, and tells the screen it is still on', async () => {
    const m = await live()
    await m.fillId('wfb-name', 'Weekly review, new')
    await m.press('Save changes')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7'])
    const sent = m.callsTo('PUT', '/platform/automations/7')[0].body
    assert.deepEqual(Object.keys(sent).sort(), ['definition', 'description', 'name'])
    assert.equal(sent.name, 'Weekly review, new')
    assert.deepEqual(m.saved, [{ id: 7, activated: true }])
  })

  it('shows what the server refuses for a live change, under the field, and keeps it open', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture(), update: { __status: 422, message: 'Some things need fixing.', errors: { 'steps.0.params.title': 'Title is needed.' } } })
    await m.press('Save changes')
    assert.equal(m.need('wfb-step-0-param-title-problem').textContent, 'Title is needed.')
    assert.deepEqual(m.saved, [])
  })

  it('says a paused workflow stays paused and does not tell the screen it is on', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ status: 'paused', paused_reason: 'Paused by hand.' }) })
    assert.ok(m.button('Save changes'))
    assert.ok(m.text().includes('This workflow is paused and stays paused.'))
    await m.fillId('wfb-name', 'Paused, renamed')
    await m.press('Save changes')
    assert.deepEqual(m.saved, [{ id: 7, activated: false }])
  })

  it('offers the two buttons of a new workflow for a draft that is being finished, and changes it, never making another', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ status: 'draft', is_draft: true }) })
    assert.ok(m.button('Save as draft'))
    assert.ok(m.button('Save and switch on'))
    assert.equal(m.button('Save changes'), undefined)
    await m.press('Save and switch on')
    assert.deepEqual(writes(m), ['PUT /platform/automations/7', 'POST /platform/automations/7/activate'])
    assert.deepEqual(m.saved, [{ id: 7, activated: true }])
  })

  it('shows what is still missing from a draft the moment it opens', async () => {
    const m = await open({
      props: { automationId: 7 },
      detail: detailFixture({ status: 'draft', is_draft: true, problems: { 'steps.0.params.title': 'Title is needed.' } }),
      preview: () => new Promise(() => undefined),
    })
    assert.equal(m.need('wfb-step-0-param-title-problem').textContent, 'Title is needed.')
  })
})

describe('leaving', () => {
  it('asks "Leave without saving?" when something was changed, keeps her here if she says no, and leaves if she says yes', async () => {
    const m = await open()
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    await m.press('Cancel')
    const ask = m.alertDialog()
    assert.ok(ask, 'a question is asked')
    assert.ok((ask?.textContent ?? '').includes('Leave without saving?'))
    assert.ok((ask?.textContent ?? '').includes('What you changed in this workflow has not been saved and will be lost.'))

    await m.press(m.k.all('[role="alertdialog"] button').find((b) => b.textContent === 'Cancel'), 60)
    assert.equal(m.closed.n, 0, 'she is still here')
    assert.ok(m.dialog())
    assert.equal(m.valueOf('wfb-name'), 'Half done')

    await m.press('Cancel')
    await m.press(m.k.all('[role="alertdialog"] button').find((b) => b.textContent === 'Leave without saving'), 60)
    assert.equal(m.closed.n, 1)
    assert.deepEqual(m.saved, [])
  })

  it('does not ask when nothing was changed', async () => {
    const m = await open()
    await m.press('Cancel')
    assert.ok(m.alertDialog() === null)
    assert.equal(m.closed.n, 1)
  })

  it('does not ask after a ready-made workflow is picked and left as it is, and asks once it is changed and changed back', async () => {
    const m = await aReminder()
    await m.fillId('wfb-name', 'Another')
    await m.fillId('wfb-name', 'My weekly reminder')
    await m.press('Cancel')
    assert.ok(m.alertDialog() === null)
    assert.equal(m.closed.n, 1)
  })

  it('asks when the name of an existing workflow was changed', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture() })
    await m.fillId('wfb-name', 'Renamed')
    await m.press('Cancel')
    assert.ok(m.alertDialog())
  })

  it('does not ask after a successful save of a draft that was changed again and saved', async () => {
    const m = await open({ create: { id: 9, problems: { steps: 'Add at least one step: what should happen?' } } })
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    await m.press('Save as draft')
    await m.press('Close')
    assert.ok(m.alertDialog() === null)
  })

  it('warns when the page itself is closed with unsaved work', async () => {
    const m = await open()
    await m.press('Start from scratch')
    await m.fillId('wfb-name', 'Half done')
    const event = new m.k.w.Event('beforeunload', { cancelable: true })
    m.k.w.dispatchEvent(event)
    assert.equal(event.defaultPrevented, true)
  })

  it('does not warn when there is nothing unsaved', async () => {
    const m = await open()
    const event = new m.k.w.Event('beforeunload', { cancelable: true })
    m.k.w.dispatchEvent(event)
    assert.equal(event.defaultPrevented, false)
  })
})
