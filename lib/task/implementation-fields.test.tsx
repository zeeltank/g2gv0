import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import { axeViolations } from '../agent/a11y'
import type { ImplementationState } from '../../components/domain/task/project-form-model'
import { options } from './project-links-fixtures'

/**
 * The "Customer implementation" part of the project form: a switch, and, when it is on, the Customer and "Part of" pickers. The real component with the state and the choices handed in, the way the
 * form hands them: what matters is what it draws for each state of the choices (loading, ready, not available), and what it tells the form when the person acts.
 */

afterEach(async () => { await disposeAll() })

const OFF: ImplementationState = { on: false, customerId: '', customerName: '', parentId: '', parentName: '' }
const ON: ImplementationState = { on: true, customerId: '', customerName: '', parentId: '', parentName: '' }

type Phase = 'idle' | 'loading' | 'ready' | 'unavailable' | 'error'

async function draw(state: ImplementationState, over: { phase?: Phase; canSwitch?: boolean; start?: string; due?: string; selfId?: string; error?: string } = {}) {
  const k = await kit()
  const changes: ImplementationState[] = []
  const retried: number[] = []
  const { ImplementationFields } = await import('../../components/domain/task/implementation-fields')
  await k.render(k.h(ImplementationFields, {
    state,
    onChange: (next: ImplementationState) => { changes.push(next) },
    canSwitch: over.canSwitch ?? true,
    phase: over.phase ?? 'ready',
    options: over.phase === 'loading' || over.phase === 'unavailable' ? null : options(),
    error: over.error ?? '',
    onRetry: () => { retried.push(1) },
    search: async () => ({ customers: [], capped: false }),
    start: over.start ?? '',
    due: over.due ?? '',
    selfId: over.selfId,
  }))
  await k.tick(30)
  return { k, changes, retried, text: () => k.w.document.body.textContent ?? '' }
}

describe('the switch', () => {
  it('is drawn for a new project, named, off, with a line that says what a customer implementation is, and asks for nothing more while it is off', async () => {
    const m = await draw(OFF)
    const toggle = m.k.one('input[role="switch"]') as HTMLInputElement
    assert.ok(toggle)
    assert.equal(toggle.checked, false)
    says(m.text(), 'Customer implementation')
    says(m.text(), 'The set-up work for one customer.')
    absent(m.k.one('[role="combobox"]'), 'no customer picker while it is off')
    assert.equal(m.k.all('label').filter((label) => label.textContent?.includes('Customer *')).length, 0)
  })

  it('has a label that is the switch\'s name, so pressing the words flips it', async () => {
    const m = await draw(OFF)
    const toggle = m.k.one('input[role="switch"]') as HTMLInputElement
    const label = m.k.all('label').find((candidate) => candidate.getAttribute('for') === toggle.id)
    assert.ok(label, 'a label for the switch')
    says(label!.textContent ?? '', 'Customer implementation')
  })

  it('tells the form when it is turned on, keeping what was already chosen', async () => {
    const m = await draw({ ...OFF, parentId: '7', parentName: 'G2G' })
    await m.k.click(m.k.one('input[role="switch"]')!)
    await m.k.tick(20)
    assert.deepEqual(m.changes.map((change) => change.on), [true])
    assert.equal(m.changes[0].parentId, '7')
  })

  it('is not drawn when a project is being edited (its kind never changes), and a customer implementation then shows its two fields under its name', async () => {
    const m = await draw({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '7', parentName: 'G2G' }, { canSwitch: false })
    absent(m.k.one('input[role="switch"]'), 'no switch')
    says(m.text(), 'Customer implementation')
    says(m.text(), 'Organisation A')
    says(m.text(), 'G2G')
  })
})

describe('the choices', () => {
  it('says the customers are loading while they are', async () => {
    const m = await draw(ON, { phase: 'loading' })
    assert.ok(m.k.all('[role="status"]').some((el) => (el.textContent ?? '').includes('Loading the customers')))
    absent(m.k.one('[role="combobox"]'), 'no picker until there is something to pick from')
  })

  it('draws the Customer picker, marked required, and the "Part of" choice, once they are there', async () => {
    const m = await draw(ON)
    const label = m.k.all('label').find((candidate) => candidate.textContent === 'Customer *')
    assert.ok(label, 'the customer is marked required')
    const picker = m.k.one('[role="combobox"]')!
    assert.equal(label!.getAttribute('for'), picker.id, 'the label names the picker')
    says(picker.textContent ?? '', 'Choose an organisation')
    says(m.text(), 'Part of (main project)')
    says(m.text(), 'Not part of a main project')
  })

  it('names the customer and the main project that were chosen, even when the choices do not list the main project any more', async () => {
    const m = await draw({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '99', parentName: 'An archived project' })
    says(m.k.one('[role="combobox"]')!.textContent ?? '', 'Organisation A')
    says(m.text(), 'An archived project')
  })

  it('says it is not available, and offers no switch that works, when the server does not have the choices', async () => {
    const m = await draw(OFF, { phase: 'unavailable' })
    says(m.text(), 'Customer implementations are not available yet. A project can still be created without one.')
    assert.equal((m.k.one('input[role="switch"]') as HTMLInputElement).disabled, true)
    absent(m.k.one('[role="combobox"]'), 'no picker')
  })

  it('says what went wrong in the server\'s words and offers Try again', async () => {
    const m = await draw(ON, { phase: 'error', error: 'The customers could not be loaded.' })
    assert.ok(m.k.all('[role="alert"]').some((el) => (el.textContent ?? '').includes('The customers could not be loaded.')))
    const again = m.k.all('button').find((button) => button.textContent === 'Try again')!
    await m.k.click(again)
    assert.equal(m.retried.length, 1)
  })

  it('says, softly, when the main project\'s window is over and this project runs past it', async () => {
    const m = await draw({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '7', parentName: 'G2G' }, { start: '2026-12-01', due: '2027-03-31' })
    says(m.text(), 'G2G ended on 5 Sep 2026. This project may run past it.')
  })

  it('says nothing about the main project\'s window when this project ends inside it', async () => {
    const m = await draw({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '9', parentName: 'K-12' }, { start: '2026-12-01', due: '2027-03-31' })
    assert.ok(!/may run past it/.test(m.text()))
  })

  it('never offers the project being edited as its own main project', async () => {
    const m = await draw({ on: true, customerId: '14', customerName: 'Organisation A', parentId: '', parentName: '' }, { selfId: '7' })
    const opener = m.k.all('button').find((button) => (button.textContent ?? '').includes('Not part of a main project'))
    assert.ok(opener, 'the choice is there')
    await m.k.click(opener!)
    await m.k.tick(30)
    const choices = Array.from(m.k.w.document.querySelectorAll('[role="option"]')).map((option) => (option as Element).textContent ?? '')
    assert.ok(choices.some((choice) => choice.includes('K-12')), 'another main project is offered')
    assert.ok(!choices.some((choice) => choice.trim() === 'G2G'), 'the project itself is not')
  })

  it('stands in no accessibility rule that markup alone can decide', async () => {
    const m = await draw(ON)
    assert.deepEqual(await axeViolations(m.k.w.document.body), [])
  })
})
