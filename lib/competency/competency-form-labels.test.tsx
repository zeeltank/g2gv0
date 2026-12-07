import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * THE COMPETENCY FORM'S LABELS AND WORDS (UI-2, 7 Dec 2026; owner decision 2 and audit UX2 change 7).
 *
 * The audit found nine `<label>` elements with no `htmlFor`, and a description box with no name at all (a screen reader said "edit text"). Now each text label is tied to its box, so
 * `getByLabelText` finds it, and the dialog's own words are in sentence case (Create competency, Competency name, Save changes).
 */

afterEach(disposeAll)

async function mount(initial: null | Record<string, unknown>) {
  const k = await kit()
  const { CompetencyForm } = await import('../../components/domain/competency/competency-form')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, k.h(CompetencyForm, {
    initial, saving: false, frameworks: [{ id: 3, name: 'Leadership Framework' }], itemOptionsByType: {}, departments: ['Operations'],
    onSubmit: async () => ({ ok: true, message: 'saved' }), onCancel: () => {}, onSaved: () => {},
  } as never))))
  await k.tick(10)
  return k
}

/** The box a label points at, the way a browser resolves it (the label's `for` to an element id). */
const boxOf = (k: Awaited<ReturnType<typeof kit>>, labelText: string) => {
  const label = k.all('label').find((l) => (l.textContent ?? '').replace(/\s*\*\s*$/, '').trim() === labelText)
  assert.ok(label, `a label "${labelText}"`)
  const target = label.getAttribute('for')
  assert.ok(target, `the label "${labelText}" has a for`)
  const box = k.w.document.getElementById(target)
  assert.ok(box, `the label "${labelText}" points at a box that exists`)
  return box
}

describe('a new competency', () => {
  it('names its boxes: the name, the description and the scale note are found by their label', async () => {
    const k = await mount(null)
    assert.equal(boxOf(k, 'Competency name').tagName, 'INPUT')
    assert.equal(boxOf(k, 'Description').tagName, 'TEXTAREA', 'the description box has a name now')
    assert.equal(boxOf(k, 'Proficiency scale note').tagName, 'INPUT')
  })

  it('says its words in sentence case', async () => {
    const k = await mount(null)
    assert.match(k.one('[role="dialog"] h2')?.textContent ?? '', /^Create competency$/)
    assert.ok(k.withText('Create'), 'the save button')
    assert.ok(!/Competency Name|Create Competency|Save Changes/.test(k.bodyText()), 'no Title Case left on the form')
  })
})

describe('an existing competency', () => {
  it('says Edit competency and Save changes', async () => {
    const k = await mount({
      id: 5, name: 'Stakeholder Management', description: 'Builds relationships.', category: 'Leadership Framework', sub_category: null, competency_type: 'leadership',
      proficiency_level: 'High', department: null, department_id: null, status: 'Active', approve_status: null, owner: null, created_at: null, updated_at: null, framework_id: 3,
    })
    assert.match(k.one('[role="dialog"] h2')?.textContent ?? '', /^Edit competency$/)
    assert.ok(k.withText('Save changes'))
    assert.equal((boxOf(k, 'Description') as HTMLTextAreaElement).value, 'Builds relationships.')
  })
})
