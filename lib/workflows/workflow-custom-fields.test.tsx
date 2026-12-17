import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { fieldsClient } from '../fields/client'
import type { ResolvedField } from '../fields/types'
import { workflow } from './fixtures'
import { mountTab } from './screen-kit'

const OWNER_CATEGORY: ResolvedField = {
  id: 91, key: 'owner_category', label: 'Owner category', type: 'dropdown', required: true, editable: true, masked: false,
  help_text: null, section: 'details', options: [{ value: 'follow_up', label: 'Follow-up' }, { value: 'review', label: 'Needs review' }],
  number_min: null, number_max: null, preset: null, reason: 'Yours: made by this organisation.',
}

const originalResolve = fieldsClient.resolveFields

afterEach(async () => {
  fieldsClient.resolveFields = originalResolve
  await disposeAll()
})

const nativeValue = (k: Awaited<ReturnType<typeof mountTab>>['k'], proto: 'HTMLInputElement' | 'HTMLSelectElement' | 'HTMLTextAreaElement') =>
  Object.getOwnPropertyDescriptor((k.w as unknown as Record<string, { prototype: object }>)[proto].prototype, 'value')!.set!

async function fill(k: Awaited<ReturnType<typeof mountTab>>['k'], element: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement, value: string) {
  const proto = element.tagName === 'SELECT' ? 'HTMLSelectElement' : element.tagName === 'TEXTAREA' ? 'HTMLTextAreaElement' : 'HTMLInputElement'
  await k.act(async () => {
    nativeValue(k, proto).call(element, value)
    element.dispatchEvent(new k.w.Event(element.tagName === 'SELECT' ? 'change' : 'input', { bubbles: true }))
  })
  await k.tick(10)
}

const labelled = (k: Awaited<ReturnType<typeof mountTab>>['k'], text: string): HTMLElement => {
  const label = k.all('label').find((item) => (item.textContent ?? '').replace(/\*$/, '').trim() === text)
  assert.ok(label, `there is a field labelled "${text}"`)
  const element = k.w.document.getElementById(label!.getAttribute('for')!)
  assert.ok(element, `"${text}" has a control`)
  return element!
}

describe('workflow custom fields', () => {
  it('renders the existing dropdown control and sends its answer with a new workflow', async () => {
    fieldsClient.resolveFields = async () => ({ entity: 'gtm_workflows', surface: 'create', can_manage: false, fields: [OWNER_CATEGORY] })
    const { k, press, calls } = await mountTab('automations', { items: [], recipes: [] })
    await press('Start from scratch')

    await k.tick(40)
    const customSelect = k.all('select').find((element) => Array.from((element as HTMLSelectElement).options).some((option) => option.textContent === 'Needs review')) as HTMLSelectElement | undefined
    assert.ok(customSelect, 'the workflow form renders the project dropdown control')
    await fill(k, customSelect!, 'review')

    const name = k.all('input').find((input) => input.getAttribute('name') === 'name') as HTMLInputElement
    await fill(k, name, 'Welcome new leads')
    await k.click(labelled(k, 'What starts it'))
    await k.tick(10)
    await k.click(k.all('[role="option"]').find((option) => (option.textContent ?? '').trim().startsWith('CRM lead created'))!)
    await k.tick(10)
    await press('Add a step')
    await k.click(labelled(k, 'What it does'))
    await k.tick(10)
    await k.click(k.all('[role="option"]').find((option) => (option.textContent ?? '').includes('Add a note to the lead'))!)
    await k.tick(10)
    const note = k.all('textarea').find((textarea) => textarea.getAttribute('name') === 'text') as HTMLTextAreaElement
    await fill(k, note, 'Hello')
    await press('Save as draft')

    assert.equal(calls.create.length, 1)
    assert.deepEqual(calls.create[0].custom_fields, { '91': 'review' })
  })

  it('sends a changed custom answer with an existing workflow update', async () => {
    fieldsClient.resolveFields = async () => ({ entity: 'gtm_workflows', surface: 'edit', can_manage: false, fields: [OWNER_CATEGORY] })
    const current = workflow({ id: 7, name: 'Welcome new leads', status: 'draft', trigger_event: 'crm.lead.created', conditions: [], actions: [{ type: 'add_lead_note', params: { text: 'Hello' } }] })
    const mounted = await mountTab('automations', { items: [current], recipes: [] })
    const trigger = mounted.k.all('button').find((button) => button.getAttribute('aria-label') === 'More actions for Welcome new leads')!
    await mounted.k.act(async () => { trigger.dispatchEvent(new mounted.k.w.KeyboardEvent('keydown', { key: 'Enter', bubbles: true })) })
    await mounted.k.tick(20)
    await mounted.k.click(mounted.k.all('[role="menuitem"]').find((item) => item.textContent === 'Edit')!)
    await mounted.k.tick(40)

    const customSelect = mounted.k.all('select').find((element) => Array.from((element as HTMLSelectElement).options).some((option) => option.textContent === 'Needs review')) as HTMLSelectElement | undefined
    assert.ok(customSelect, 'the edit drawer renders the project dropdown control')
    await fill(mounted.k, customSelect!, 'review')
    await mounted.press('Save changes')

    assert.equal(mounted.calls.update.length, 1)
    assert.deepEqual(mounted.calls.update[0].body.custom_fields, { '91': 'review' })
  })
})
