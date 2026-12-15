import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { axeViolations } from '../agent/a11y'
import { settle, textOf, typeInto } from './dom-helpers'
import type { ResolvedField } from './types'

/**
 * The row of custom-field filters under a list's own filters: what each kind of field becomes, that a typed box waits for a pause before it asks and never sends
 * what the server would refuse, and that a reset starts every box empty.
 */

const field = (over: Partial<ResolvedField> & Pick<ResolvedField, 'id' | 'label' | 'type'>): ResolvedField => ({
  key: over.label.toLowerCase().replace(/[^a-z0-9]+/g, '_'),
  required: false,
  editable: false,
  masked: false,
  help_text: null,
  section: 'personal',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: '',
  ...over,
})

const blood = field({ id: 12, label: 'Blood group', type: 'dropdown', options: [{ value: 'a', label: 'A positive' }, { value: 'o', label: 'O positive' }] })
const badge = field({ id: 11, label: 'Employee Identification', type: 'text' })
const years = field({ id: 13, label: 'Years abroad', type: 'number' })
const expiry = field({ id: 14, label: 'Passport expiry', type: 'date' })
const vehicle = field({ id: 15, label: 'Has a vehicle', type: 'yesno' })

async function mount(fields: ResolvedField[], values: Record<string, string> = {}, resetKey = 0) {
  const k = await kit()
  const { CustomFieldFilters, TYPING_PAUSE_MS } = await import('../../components/domain/fields/custom-field-filters')
  const changes: Array<[number, string]> = []
  let cleared = 0

  const show = (next: { values?: Record<string, string>; resetKey?: number; fields?: ResolvedField[] } = {}) =>
    k.act(async () => {
      k.root.render(
        k.h(CustomFieldFilters, {
          fields: next.fields ?? fields,
          values: next.values ?? values,
          resetKey: next.resetKey ?? resetKey,
          onChange: (id: number, value: string) => changes.push([id, value]),
          onClear: () => {
            cleared += 1
          },
        }) as never,
      )
    })
  await show()

  const box = (label: string) => k.all('label').find((candidate) => candidate.textContent?.trim() === label) ?? null
  const control = (label: string) => {
    const id = box(label)?.getAttribute('for')
    return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
  }

  // The house list takes its choice on the pointer going DOWN (so focus never leaves the form), which is what a person's press sends first.
  const choosePointer = (option: HTMLElement) => k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })

  return { k, show, changes, cleared: () => cleared, box, control, choosePointer, pause: () => k.tick(TYPING_PAUSE_MS + 60) }
}

describe('CustomFieldFilters', () => {
  afterEach(disposeAll)

  it('draws nothing when there is nothing to filter by', async () => {
    const { k } = await mount([])
    assert.equal(k.all('[role="group"]').length, 0)
    assert.equal(textOf(k.one('div')), '')
  })

  it('gives each field a visible label tied to its own control, under one named group', async () => {
    const { k, box, control } = await mount([badge, blood, years, expiry, vehicle])

    assert.equal(k.all('[role="group"][aria-label="Custom field filters"]').length, 1)

    for (const label of ['Employee Identification', 'Blood group', 'Years abroad', 'Passport expiry', 'Has a vehicle']) {
      assert.ok(box(label), `${label} has a label`)
      assert.ok(control(label), `${label}'s label points at a control`)
    }
    assert.equal(control('Employee Identification')?.tagName, 'INPUT')
    assert.equal(control('Passport expiry')?.getAttribute('type'), 'date')
    assert.equal(control('Years abroad')?.getAttribute('inputmode'), 'decimal')
  })

  it('asks once, after a pause, for what was typed in a text box (not once for every letter)', async () => {
    const { k, changes, control, pause } = await mount([badge])
    const input = control('Employee Identification') as HTMLInputElement

    await typeInto(k, input, 'E')
    await typeInto(k, input, 'EM')
    await typeInto(k, input, ' EMP-004 ')
    assert.deepEqual(changes, [], 'nothing asked while the typing is going on')

    await pause()
    assert.deepEqual(changes, [[11, 'EMP-004']], 'one request, with what was typed, trimmed')
  })

  it('asks for an emptied box too, so the list can come back', async () => {
    const { k, changes, control, pause } = await mount([badge], { 11: 'EMP' })
    const input = control('Employee Identification') as HTMLInputElement

    assert.equal(input.value, 'EMP')
    await typeInto(k, input, '')
    await pause()
    assert.deepEqual(changes, [[11, '']])
  })

  it('never sends a number box something that is not a number, and says so', async () => {
    const { k, changes, control, pause } = await mount([years])
    const input = control('Years abroad') as HTMLInputElement

    await typeInto(k, input, 'five')
    await pause()
    assert.deepEqual(changes, [], 'the server would refuse it, so it is not sent')
    assert.ok(textOf(k.one('[role="group"]')).includes('Enter a number'))
    assert.equal(input.getAttribute('aria-invalid'), 'true')

    await typeInto(k, input, '12.5')
    await pause()
    assert.deepEqual(changes, [[13, '12.5']])
    assert.ok(!textOf(k.one('[role="group"]')).includes('Enter a number'))
  })

  it('waits while a number is half typed, and accepts a negative one', async () => {
    const { k, changes, control, pause } = await mount([years])
    const input = control('Years abroad') as HTMLInputElement

    await typeInto(k, input, '-')
    await pause()
    assert.deepEqual(changes, [])
    await typeInto(k, input, '-3')
    await pause()
    assert.deepEqual(changes, [[13, '-3']])
  })

  it('asks at once for a date, which needs no typing', async () => {
    const { k, changes, control } = await mount([expiry])

    await typeInto(k, control('Passport expiry') as HTMLInputElement, '2026-04-01')
    assert.deepEqual(changes, [[14, '2026-04-01']])
  })

  it('offers a pick-one its choices after "All", and asks with the stored value of the one chosen', async () => {
    const { k, changes, control, choosePointer } = await mount([blood])
    const trigger_of = (label: string) => control(label)?.querySelector('button') as HTMLElement
    const trigger = trigger_of('Blood group')

    await k.click(trigger)
    assert.deepEqual(k.all('[role="option"]').map((option) => option.textContent?.trim()), ['All', 'A positive', 'O positive'])

    await choosePointer(k.all('[role="option"]').find((option) => option.textContent?.trim() === 'O positive') as HTMLElement)
    assert.deepEqual(changes, [[12, 'o']])
  })

  it('offers a yes / no as Yes and No', async () => {
    const { k, changes, control, choosePointer } = await mount([vehicle])

    await k.click(control('Has a vehicle')?.querySelector('button') as HTMLElement)
    assert.deepEqual(k.all('[role="option"]').map((option) => option.textContent?.trim()), ['All', 'Yes', 'No'])
    await choosePointer(k.all('[role="option"]').find((option) => option.textContent?.trim() === 'No') as HTMLElement)
    assert.deepEqual(changes, [[15, 'no']])
  })

  it('offers to clear only when something is being filtered, and says how many', async () => {
    const none = await mount([badge, blood])
    assert.equal(none.k.withText('Clear this filter'), null)
    await disposeAll()

    const one = await mount([badge, blood], { 12: 'a' })
    assert.ok(one.k.withText('Clear this filter'))
    await one.k.click(one.k.withText('Clear this filter') as HTMLElement)
    assert.equal(one.cleared(), 1)
    await disposeAll()

    const two = await mount([badge, blood], { 12: 'a', 11: 'EMP' })
    assert.ok(two.k.withText('Clear these 2 filters'))
  })

  it('starts the typed boxes empty again when the screen resets', async () => {
    const { k, show, control } = await mount([badge], { 11: 'EMP' })
    const input = control('Employee Identification') as HTMLInputElement
    await typeInto(k, input, 'EMP-0044')

    await show({ values: {}, resetKey: 1 })
    await settle(k)
    assert.equal((control('Employee Identification') as HTMLInputElement).value, '')
  })

  it('is a form control a person can reach and name, by the rules a fake page can decide', async () => {
    const { k } = await mount([badge, blood, years, expiry, vehicle])

    assert.deepEqual(await axeViolations(k.one('[role="group"]') as HTMLElement), [])
  })
})
