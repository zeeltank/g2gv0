import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { PlatformApiError } from './client'
import { settle, textOf, typeInto } from './dom-helpers'
import { createFakeFieldsClient, EMPLOYEE } from './fake-client'
import type { ResolvedField } from './types'

/**
 * The section a form drops in: nothing when there is nothing, the right fields in the right place, the whole map handed back on every change, and the two ways
 * to get its fields (given by a host that already loaded them, or loaded here).
 */

const resolved = (over: Partial<ResolvedField> & Pick<ResolvedField, 'id' | 'label' | 'type'>): ResolvedField => ({
  key: `f${over.id}`,
  required: false,
  editable: true,
  masked: false,
  help_text: null,
  section: 'personal',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
  ...over,
})

const FIELDS: ResolvedField[] = [
  resolved({ id: 11, label: 'Emergency contact number', type: 'phone', section: 'personal' }),
  resolved({ id: 12, label: 'Blood group', type: 'dropdown', required: true, section: 'personal', options: [{ value: 'a', label: 'A positive' }, { value: 'b', label: 'B positive' }] }),
  resolved({ id: 13, label: 'Languages spoken', type: 'pickmany', section: 'extra', options: [{ value: 'en', label: 'English' }, { value: 'hi', label: 'Hindi' }] }),
]

interface Mounted {
  k: Awaited<ReturnType<typeof kit>>
  root: HTMLElement
  changes: Array<Record<number, string | null>>
  loaded: ResolvedField[][]
  render: (props: Record<string, unknown>) => Promise<void>
}

async function mount(props: Record<string, unknown> = {}, initialValues: Record<number, string | null> = {}): Promise<Mounted> {
  const k = await kit()
  const { CustomFieldsSection } = await import('../../components/domain/fields/custom-fields-section')
  const changes: Array<Record<number, string | null>> = []
  const loaded: ResolvedField[][] = []

  function Parent({ extra }: { extra: Record<string, unknown> }) {
    const [values, setValues] = k.React.useState<Record<number, string | null>>(initialValues)
    return k.h(CustomFieldsSection, {
      entity: EMPLOYEE,
      surface: 'create',
      values,
      // Built again on every render, as a host's are: they must not cause a refetch.
      onChange: (next: Record<number, string | null>) => {
        changes.push(next)
        setValues(next)
      },
      onFieldsLoaded: (fields: ResolvedField[]) => loaded.push(fields),
      ...extra,
    })
  }

  const render = (next: Record<string, unknown>) => k.render(k.h('div', { 'data-test-root': true }, k.h(Parent, { extra: next })))
  await render(props)
  await settle(k)

  return { k, root: k.one('[data-test-root]') as HTMLElement, changes, loaded, render }
}

describe('CustomFieldsSection with fields given by the host', () => {
  afterEach(disposeAll)

  it('renders nothing at all when there are none: no heading over an empty panel', async () => {
    const { root } = await mount({ fields: [] })
    assert.equal(root.innerHTML, '')
  })

  it('shows its heading and every field, in order, each tied to its own label', async () => {
    const { root } = await mount({ fields: FIELDS })
    assert.equal(textOf(root.querySelector('h3')), 'Additional details')
    assert.equal(root.querySelector('section')?.getAttribute('aria-labelledby'), root.querySelector('h3')?.id)
    assert.deepEqual(Array.from(root.querySelectorAll('label')).map((label) => textOf(label).replace(/\*$/, '')).slice(0, 2), ['Emergency contact number', 'Blood group'])
    assert.equal(root.querySelectorAll('input[type="tel"], select, input[type="checkbox"]').length, 4)
  })

  it('can have another heading, or none', async () => {
    const named = await mount({ fields: FIELDS, title: 'Extra information' })
    assert.equal(textOf(named.root.querySelector('h3')), 'Extra information')
    await disposeAll()
    const bare = await mount({ fields: FIELDS, title: null })
    assert.equal(bare.root.querySelector('h3'), null)
    assert.equal(bare.root.querySelector('section')?.hasAttribute('aria-labelledby'), false)
  })

  it('shows only the fields of one section of the form when asked, and nothing when that section has none', async () => {
    const personal = await mount({ fields: FIELDS, sectionKey: 'personal' })
    assert.deepEqual(Array.from(personal.root.querySelectorAll('label')).map((label) => textOf(label).replace(/\*$/, '')), ['Emergency contact number', 'Blood group'])
    await disposeAll()
    const extra = await mount({ fields: FIELDS, sectionKey: 'extra' })
    assert.match(textOf(extra.root), /^Additional details Languages spoken English Hindi$/)
    assert.equal(extra.root.querySelector('input[type="tel"]'), null)
    await disposeAll()
    const none = await mount({ fields: FIELDS, sectionKey: 'employment' })
    assert.equal(none.root.innerHTML, '')
  })

  it('hands the WHOLE map back on every change, so one useState in the host is enough', async () => {
    const { k, root, changes } = await mount({ fields: FIELDS }, { 12: 'b' })
    await typeInto(k, root.querySelector('input[type="tel"]') as Element, '+91 98765 43210')
    assert.deepEqual(changes, [{ 12: 'b', 11: '+91 98765 43210' }])
    const phone = root.querySelector('input[type="tel"]') as HTMLInputElement
    assert.equal(phone.value, '+91 98765 43210', 'the typed value came back down')
    assert.equal((root.querySelector('select') as HTMLSelectElement).value, 'b', 'what was already there stays')
  })

  it('shows the host’s messages next to the field they belong to', async () => {
    const { root } = await mount({ fields: FIELDS, errors: { 12: 'This field is required.' } })
    const select = root.querySelector('select') as HTMLSelectElement
    assert.equal(select.getAttribute('aria-invalid'), 'true')
    assert.equal(textOf(root.querySelector(`[id="${select.getAttribute('aria-describedby')}"]`)), 'This field is required.')
    assert.equal(root.querySelector('input[type="tel"]')?.hasAttribute('aria-invalid'), false)
  })

  it('shows answers as text, with no controls, when read-only', async () => {
    const { root } = await mount({ fields: FIELDS, readOnly: true }, { 11: '+91 98765 43210', 12: 'a' })
    assert.equal(root.querySelectorAll('input, select, textarea').length, 0)
    assert.match(textOf(root), /Emergency contact number \+91 98765 43210/)
    assert.match(textOf(root), /Blood group A positive/)
    assert.match(textOf(root), /Languages spoken Not set/)
  })

  it('does not fetch anything, because the host already did', async () => {
    const client = createFakeFieldsClient()
    await mount({ fields: FIELDS, client })
    assert.equal(client.calls.length, 0)
  })

  it('has no accessibility violations, with errors on', async () => {
    const { root } = await mount({ fields: FIELDS, errors: { 11: 'Enter a phone number such as +91 98765 43210.', 12: 'This field is required.' } })
    assert.deepEqual(await axeViolations(root), [])
  })
})

describe('CustomFieldsSection that loads its own fields', () => {
  afterEach(disposeAll)

  it('says it is loading, then shows the fields and tells the host which they are', async () => {
    const client = createFakeFieldsClient()
    const release = client.hold('resolveFields')
    const { k, root, loaded } = await mount({ client }, {})
    assert.equal(root.querySelector('[role="status"]')?.textContent, 'Loading custom fields')
    assert.equal(root.querySelector('h3'), null)

    release()
    await settle(k)
    assert.equal(root.querySelector('[role="status"]'), null)
    assert.equal(textOf(root.querySelector('h3')), 'Additional details')
    assert.deepEqual(loaded[0].map((field) => field.id), [11, 12, 13, 14, 22])
    assert.deepEqual(client.callsTo('resolveFields')[0].args, [EMPLOYEE, 'create', null])
  })

  it('starts the host’s values from what is saved for a record that exists, so saving without touching a field writes back what it had', async () => {
    const client = createFakeFieldsClient({ answers: { [EMPLOYEE]: { 5: { 11: '+91 98765 43210', 12: 'b_positive' } } } })
    client.maskField(14)
    const { changes } = await mount({ client, surface: 'edit', recordId: 5 })

    assert.deepEqual(client.callsTo('resolveFields')[0].args, [EMPLOYEE, 'edit', 5])
    assert.deepEqual(changes[0], { 11: '+91 98765 43210', 12: 'b_positive', 13: null, 22: null }, 'a field hidden from this person is not in it, so it cannot be written back as nothing')
  })

  it('shows nothing when the organisation has no fields on this screen', async () => {
    const client = createFakeFieldsClient({ rows: [] })
    const { root } = await mount({ client })
    assert.equal(root.innerHTML, '')
  })

  it('shows a strip, not a replacement for the form, when the fields cannot be loaded', async () => {
    const client = createFakeFieldsClient()
    client.failNext('resolveFields', new PlatformApiError('The server is down.', 500))
    const { root } = await mount({ client })
    const strip = root.querySelector('[role="alert"]') as HTMLElement
    assert.equal(textOf(strip), 'The server is down. The rest of this record can still be saved.')
    assert.equal(root.querySelector('input'), null)
  })

  it('fetches once however often the host builds its callbacks again, and again only when the record changes', async () => {
    const client = createFakeFieldsClient()
    const { k, render } = await mount({ client })
    await render({ client })
    await render({ client })
    await settle(k)
    assert.equal(client.callsTo('resolveFields').length, 1)

    await render({ client, surface: 'edit', recordId: 9 })
    await settle(k)
    assert.equal(client.callsTo('resolveFields').length, 2)
  })

  it('shows loading again, and none of the old fields, while another record loads', async () => {
    const client = createFakeFieldsClient()
    const { k, root, render } = await mount({ client })
    assert.ok(root.querySelector('h3'))

    const release = client.hold('resolveFields')
    await render({ client, surface: 'edit', recordId: 9 })
    assert.equal(root.querySelector('h3'), null)
    assert.equal(root.querySelector('[role="status"]')?.textContent, 'Loading custom fields')
    release()
    await settle(k)
    assert.ok(root.querySelector('h3'))
  })

  it('has no accessibility violations once loaded', async () => {
    const { root } = await mount({ client: createFakeFieldsClient() })
    assert.deepEqual(await axeViolations(root), [])
  })
})
