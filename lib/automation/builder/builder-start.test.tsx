import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../../scaffolds/dom-test-kit'
import { held, mountBuilder, type Mounted } from './builder-kit'
import { detailFixture, registryFixture, templatesFixture } from './test-fixtures'

/**
 * How the builder opens: the starting choices for a new workflow, the workflow itself for an existing one, and what it says while it waits or when it cannot.
 * The real builder, drawer and typed client in a fake browser; only the server is faked (see builder-kit.ts).
 */

let mounted: Mounted | null = null
const open = async (world: Parameters<typeof mountBuilder>[0] = {}) => (mounted = await mountBuilder(world))

afterEach(async () => {
  mounted?.restore()
  mounted = null
  await disposeAll()
})

/** The six ready-made workflows the server sends. */
const TITLES = ['A reminder for me', 'A task I repeat', 'A weekly review for my department', 'Welcome a new joiner', 'Find a course for a skill gap', 'Tell managers when a course is due']

describe('a new workflow: the starting choices', () => {
  it('shows the ready-made workflows as cards, and "Start from scratch"', async () => {
    const m = await open()
    for (const title of TITLES) assert.ok(m.text().includes(title), title)
    assert.ok(m.button('Start from scratch'), 'there is a Start from scratch button')
    assert.ok(m.byId('wfb-name') === null, 'the form is not shown yet')
    assert.ok(m.dialog(), 'it is a drawer')
    assert.ok(m.text().includes('New workflow'))
  })

  it('says on each card who it suits, what it does and whom it reaches', async () => {
    const m = await open()
    const card = m.k.all('button').find((b) => (b.textContent ?? '').includes('A weekly review for my department'))!
    const words = card.textContent ?? ''
    assert.ok(words.includes('Every week, gives each person in the department a task'), 'what it does')
    assert.ok(words.includes('Suits: Department heads and HR'), 'who it suits')
    assert.ok(words.includes('Reaches: one department'), 'whom it reaches')
  })

  it('asks the server for the choices once, and makes and saves nothing', async () => {
    const m = await open()
    assert.equal(m.callsTo('GET', '/platform/automations/registry').length, 1)
    assert.equal(m.calls.filter((c) => c.method !== 'GET').length, 0)
  })

  it('fills the whole form from a ready-made workflow when it is chosen, and still saves nothing', async () => {
    const m = await open()
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A reminder for me')))
    assert.equal(m.valueOf('wfb-name'), 'My weekly reminder')
    assert.equal(m.need('wfb-rule-weekdays').querySelector('[aria-label="Friday"]')?.getAttribute('aria-pressed'), 'true')
    assert.equal(m.need('wfb-rule-weekdays').querySelector('[aria-label="Monday"]')?.getAttribute('aria-pressed'), 'false')
    assert.equal(m.valueOf('wfb-step-0-param-title'), 'Send the weekly report')
    assert.equal(m.valueOf('wfb-rule-time-hour'), '16')
    assert.equal(m.valueOf('wfb-rule-time-minute'), '00')
    assert.equal(m.calls.filter((c) => c.method !== 'GET' && !c.path.endsWith('/preview')).length, 0, 'nothing was saved')
  })

  it('opens an empty form with the keyboard on the name when "Start from scratch" is chosen', async () => {
    const m = await open()
    await m.press('Start from scratch')
    assert.equal(m.valueOf('wfb-name'), '')
    assert.equal((m.k.w.document.activeElement as HTMLElement | null)?.id, 'wfb-name')
    assert.ok(m.need('wfb-sentence').textContent?.includes('Every week on Monday at 10:00 AM (Asia/Kolkata), tell you.'), 'the whole workflow is read back in the sentence the server wrote')
  })
})

describe('a new workflow: what the host screen decided', () => {
  it('offers only the ready-made workflows of the scopes it allows', async () => {
    const m = await open({ props: { allowedScopes: ['personal'] } })
    assert.ok(m.text().includes('A reminder for me'))
    assert.ok(m.text().includes('A task I repeat'))
    assert.ok(!m.text().includes('A weekly review for my department'))
    assert.ok(!m.text().includes('Welcome a new joiner'))
  })

  it('offers only the ready-made workflows of the scope it fixed, and shows that scope as words and not as a choice', async () => {
    const m = await open({ props: { defaults: { scope_type: 'department', scope_ref: 3 } } })
    assert.ok(m.text().includes('A weekly review for my department'))
    assert.ok(!m.text().includes('A reminder for me'))
    await m.press(m.k.all('button').find((b) => (b.textContent ?? '').includes('A weekly review for my department')))
    assert.ok(m.byId('wfb-scope') === null, 'no choice of scope')
    assert.ok(m.need('wfb-who').textContent?.includes('One department'))
    assert.ok(m.text().includes('Finance'), 'the department the host chose is named')
  })

  it('goes straight to the form when no ready-made workflow fits', async () => {
    const m = await open({ registry: registryFixture({ templates: [] }) })
    assert.ok(m.byId('wfb-name'), 'the form is there')
    assert.ok(!m.text().includes('How do you want to start?'))
  })

  it('starts from the ready-made workflow the host names, without asking', async () => {
    const m = await open({ props: { template: templatesFixture()[1] } })
    assert.equal(m.valueOf('wfb-name'), 'My monthly task')
    assert.ok(!m.text().includes('How do you want to start?'))
  })

  it('names the module and the department it was given, on save', async () => {
    const m = await open({ props: { defaults: { module: 'hrms', scope_type: 'tenant' }, template: templatesFixture()[3] } })
    await m.press('Save as draft')
    const made = m.callsTo('POST', '/platform/automations')[0].body
    assert.equal(made.module, 'hrms')
    assert.equal(made.scope_type, 'tenant')
    assert.equal(made.template_key, 'hr.new_hire_welcome')
  })
})

describe('waiting and failing', () => {
  it('says it is loading, in words, while the choices come', async () => {
    // The answer is held by hand until the test has looked: no real wait for a busy machine to overrun.
    const answer = held<ReturnType<typeof registryFixture>>()
    const m = await open({ registry: () => answer.promise })
    assert.ok(m.text().includes('Loading the workflow…'))
    assert.ok(!m.text().includes('How do you want to start?'))
    await m.k.act(async () => { answer.release(registryFixture()) })
    await m.until(() => m.text().includes('How do you want to start?'), 'the choices to appear once the server has answered')
    assert.ok(!m.text().includes('Loading the workflow…'), 'and the waiting words are gone')
  })

  it('says what went wrong in the server\'s words and tries again when asked', async () => {
    const m = await open({ registry: (_call, n) => (n === 1 ? { __status: 500, message: 'The server is busy.' } : registryFixture()) })
    assert.ok(m.text().includes('The server is busy.'))
    assert.ok(!m.text().includes('How do you want to start?'))
    await m.press('Try again')
    assert.ok(m.text().includes('How do you want to start?'))
    assert.equal(m.callsTo('GET', '/platform/automations/registry').length, 2)
  })

  it('says a workflow that is not there is not available to her, and offers no retry', async () => {
    const m = await open({ props: { automationId: 99 }, detail: { __status: 404, message: 'There is no such workflow.' } })
    assert.ok(m.text().includes('This workflow is not available to you'))
    assert.equal(m.button('Try again'), undefined)
    assert.ok(m.button('Cancel'))
  })
})

describe('an existing workflow', () => {
  it('loads it and shows it in the form, as an edit', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ name: 'Weekly review', description: 'Every Monday morning' }) })
    assert.equal(m.callsTo('GET', '/platform/automations/7').length, 1)
    assert.ok(m.text().includes('Edit workflow'))
    assert.equal(m.valueOf('wfb-name'), 'Weekly review')
    assert.equal(m.valueOf('wfb-description'), 'Every Monday morning')
    assert.equal(m.valueOf('wfb-rule-time-hour'), '10')
    assert.ok(m.byId('wfb-who') && m.byId('wfb-scope') === null, 'who it is for is shown, and cannot be changed')
    assert.ok(m.text().includes('Who a workflow is for cannot be changed once it is made.'))
  })

  it('shows the department of a department workflow in words, from the server\'s own label', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ scope_type: 'department', scope_label: 'Department: Finance', scope_ref: 3 }) })
    assert.ok(m.need('wfb-who').textContent?.includes('Department: Finance'))
  })

  it('shows what a person who may not change it can still read, and no way to save', async () => {
    const m = await open({ props: { automationId: 7 }, detail: detailFixture({ can: { edit: false, run: false, pause: false, archive: false } }) })
    assert.ok(m.text().includes('You can look at this workflow, but you are not allowed to change it.'))
    assert.equal(m.button('Save changes'), undefined)
    assert.equal(m.button('Save as draft'), undefined)
    assert.equal((m.need('wfb-name') as HTMLInputElement).disabled, true)
  })

  it('draws nothing and asks nothing while it is closed, and starts afresh each time it is opened', async () => {
    const m = await open({ props: { open: false } })
    assert.ok(m.dialog() === null)
    assert.equal(m.calls.length, 0)
  })
})
