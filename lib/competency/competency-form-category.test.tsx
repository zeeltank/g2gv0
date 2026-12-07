import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CompetencyLibraryItem, CompetencyLibraryPayload } from '../../services/competency/library'

/**
 * The Competency form's Category field (FO2, 5 Dec 2026; decisions DEC5 = A and DEC16 = A): the field reads the taxonomy tree and the choice is saved through the taxonomy's OWN endpoint, after
 * the competency's own save - never inside it (so filing a competency cannot re-open its approval).
 *
 * What the form hands to the screen with the payload is the category ONLY when it changed: nothing for an untouched field, the category id when one was chosen, null when "No category yet"
 * was chosen for a competency that had one. Pinned with the real shapes: tenant 1's competency whose old category is "migrated" and has no new one, and a competency filed under Technical › General.
 * A form that is not given the taxonomy (an older back end, or a database the update has not reached) shows no Category field at all and behaves exactly as before - one argument to onSubmit.
 */

afterEach(disposeAll)

const OPTIONS = [
  { label: 'Technical › General', value: '11' },
  { label: 'Technical › Software', value: '12' },
]

const record = (over: Partial<CompetencyLibraryItem> = {}): CompetencyLibraryItem => ({
  id: 5,
  name: 'Stakeholder Management',
  description: 'Builds relationships.',
  category: 'Leadership Framework',
  sub_category: null,
  competency_type: 'migrated',
  proficiency_level: 'High',
  department: null,
  department_id: null,
  status: 'Active',
  approve_status: null,
  owner: null,
  created_at: null,
  updated_at: null,
  framework_id: 3,
  ...over,
})

type Sent = { args: unknown[] }

async function mount(initial: CompetencyLibraryItem | null, taxonomy?: { options: { label: string; value: string }[]; currentCategoryId: number | null } | null) {
  const k = await kit()
  const { CompetencyForm } = await import('../../components/domain/competency/competency-form')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const sent: Sent[] = []
  const props: Record<string, unknown> = {
    initial,
    saving: false,
    frameworks: [{ id: 3, name: 'Leadership Framework' }],
    itemOptionsByType: {},
    departments: [],
    onSubmit: async (...args: unknown[]) => { sent.push({ args }); return { ok: true, message: 'saved' } },
    onCancel: () => {},
    onSaved: () => {},
  }
  if (taxonomy !== undefined) props.taxonomy = taxonomy
  await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, k.h(CompetencyForm, props as never))))
  await k.tick(10)

  const trigger = () => k.one('button[role="combobox"][aria-label="Category"]') as HTMLButtonElement | null
  const choose = async (label: string) => {
    const t = trigger()
    assert.ok(t, 'the Category field exists')
    await k.click(t)
    await k.tick(10)
    const option = k.all('[role="option"]').find((o) => (o.textContent ?? '').trim() === label)
    assert.ok(option, `the option "${label}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(10)
  }
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button)
    await k.tick(10)
  }
  const save = () => press(initial ? 'Save Changes' : 'Create')
  const typeName = async (text: string) => {
    const el = k.one('input[aria-label="Competency name"]') as HTMLInputElement
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(5)
  }
  return { k, sent, trigger, choose, save, typeName }
}

describe('a new competency', () => {
  it('shows the Category field, starting at "No category yet", and sends nothing about it when none was chosen', async () => {
    const { k, sent, trigger, typeName, save } = await mount(null, { options: OPTIONS, currentCategoryId: null })

    assert.ok(trigger(), 'the Category field is there')
    assert.match(trigger()!.textContent ?? '', /No category yet/)

    await typeName('Negotiation')
    await save()

    assert.equal(sent.length, 1)
    assert.equal(sent[0].args.length, 1, 'nothing about the category rides along')
    assert.ok(k.bodyText().length > 0)
  })

  it('hands the chosen category to the screen next to the payload, and never inside it', async () => {
    const { sent, choose, typeName, save } = await mount(null, { options: OPTIONS, currentCategoryId: null })

    await typeName('Negotiation')
    await choose('Technical › Software')
    await save()

    assert.equal(sent.length, 1)
    const [payload, extras] = sent[0].args as [CompetencyLibraryPayload, { categoryId?: number | null }]
    assert.deepEqual(extras, { categoryId: 12 })
    for (const key of ['category_id', 'taxonomy_id', 'category', 'competency_type']) assert.equal(key in payload, false, `no "${key}" in the competency's own payload`)
  })
})

describe('editing a competency that is filed under a category', () => {
  const filed = () => mount(record({ competency_type: 'technical' }), { options: OPTIONS, currentCategoryId: 11 })

  it('shows where it is filed and, left alone, says nothing about it on save', async () => {
    const { trigger, sent, save } = await filed()

    assert.match(trigger()!.textContent ?? '', /Technical › General/)
    await save()

    assert.equal(sent.length, 1)
    assert.equal(sent[0].args.length, 1, 'an untouched Category is never sent: a save cannot change it by accident')
  })

  it('sends the new category when another one is chosen, and null when "No category yet" is chosen', async () => {
    const first = await filed()
    await first.choose('Technical › Software')
    await first.save()
    assert.deepEqual(first.sent[0].args[1], { categoryId: 12 })

    await disposeAll()
    const second = await filed()
    await second.choose('No category yet')
    await second.save()
    assert.deepEqual(second.sent[0].args[1], { categoryId: null }, 'taking it out of its category is a deliberate choice, and is said')
  })

  it('says nothing when the same category is chosen again', async () => {
    const { choose, save, sent } = await filed()
    await choose('Technical › General')
    await save()
    assert.equal(sent[0].args.length, 1)
  })
})

describe('a competency that has only its old category', () => {
  it('names the old category beside the field and says what choosing a category does', async () => {
    const { k, trigger } = await mount(record({ competency_type: 'migrated' }), { options: OPTIONS, currentCategoryId: null })

    assert.match(trigger()!.textContent ?? '', /No category yet/)
    assert.match(k.bodyText(), /Its old category is "migrated"\. Choose a category to replace it; the old name is kept in the record\./)
  })

  it('still sends the old category text as before: the form never rewrites it', async () => {
    const { sent, save } = await mount(record({ competency_type: 'migrated' }), { options: OPTIONS, currentCategoryId: null })
    await save()
    const payload = sent[0].args[0] as CompetencyLibraryPayload
    assert.equal(payload.competency_type, 'migrated')
  })
})

describe('where the server has no taxonomy', () => {
  it('shows no Category field and calls onSubmit with the payload alone, exactly as before', async () => {
    for (const taxonomy of [undefined, null] as const) {
      await disposeAll()
      const { k, trigger, sent, save } = await mount(record({ competency_type: 'technical' }), taxonomy)
      assert.equal(trigger(), null, 'no field')
      assert.doesNotMatch(k.bodyText(), /No category yet/)
      await save()
      assert.equal(sent.length, 1)
      assert.equal(sent[0].args.length, 1)
      assert.equal((sent[0].args[0] as CompetencyLibraryPayload).competency_type, 'technical')
    }
  })
})
