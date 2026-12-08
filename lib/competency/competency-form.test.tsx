import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CompetencyLibraryItem, CompetencyLibraryPayload } from '../../services/competency/library'
import type { CompetencyDetailFields } from './competency-details'

/**
 * The Competency form, rendered for real and typed into (FO3, decision DEC12; gap GAP7 "forms silently throw data away").
 *
 * The ten details - department, proficiency scale note, business link, learning resources, assessment method, certifications, experience, SOP link, related competencies,
 * tags - were shown, typed, saved and thrown away; QF4 hid them. They are stored now, so the form shows them again. What these pin down is what must never go wrong again:
 *  - a NEW competency shows all ten and sends what was typed (and only that);
 *  - an EDIT of a record that carried the stored block shows the values, says nothing when nothing changed, and says only what changed (an emptied box clears it);
 *  - a record that did NOT carry the block (an older back end, a database without the table, or the list row used when the single read fails) shows no detail box and sends no
 *    detail key at all - and the competency's CRITICALITY, which the API calls `proficiency_level`, never lands in a box.
 * The data-loss rules themselves are in competency-details.test.ts; this file proves the form obeys them.
 */

afterEach(disposeAll)

const STORED: CompetencyDetailFields = {
  department: 'Operations',
  proficiency_scale: '1-5 level scale',
  business_link: 'https://example.test/business',
  learning_resources: 'Course A',
  assessment_method: null,
  certifications: null,
  experience_projects: null,
  sop_link: null,
  related_competencies: 'Negotiation',
  tags: 'core',
}

/** A competency as the list / single read returns it (the fields the form needs). `proficiency_level` is the CRITICALITY - the API's own naming. */
const record = (over: Partial<CompetencyLibraryItem> = {}): CompetencyLibraryItem => ({
  id: 5,
  name: 'Stakeholder Management',
  description: 'Builds relationships.',
  category: 'Leadership Framework',
  sub_category: null,
  competency_type: 'leadership',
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

async function mount(initial: CompetencyLibraryItem | null) {
  const k = await kit()
  const { CompetencyForm } = await import('../../components/domain/competency/competency-form')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const sent: CompetencyLibraryPayload[] = []
  const form = k.h(CompetencyForm, {
    initial,
    saving: false,
    frameworks: [{ id: 3, name: 'Leadership Framework' }],
    itemOptionsByType: {},
    departments: ['Operations', 'Finance'],
    onSubmit: async (payload: CompetencyLibraryPayload) => { sent.push(payload); return { ok: true, message: 'saved' } },
    onCancel: () => {},
    onSaved: () => {},
  })
  await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, form)))
  await k.tick(10)

  const input = (label: string) => k.one(`input[aria-label="${label}"]`) as HTMLInputElement | null
  const type = async (label: string, text: string) => {
    const el = input(label)
    assert.ok(el, `the "${label}" box exists`)
    const set = Object.getOwnPropertyDescriptor(k.w.HTMLInputElement.prototype, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(5)
  }
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button)
    await k.tick(10)
  }
  const openEvidence = async () => {
    const header = k.all('button').find((b) => /Evidence and resources/.test(b.textContent ?? ''))
    assert.ok(header, 'the Evidence and resources header exists')
    await k.click(header)
    await k.tick(5)
  }
  return { k, sent, input, type, press, openEvidence }
}

const EVIDENCE_LABELS = [
  'Business link', 'Learning resources', 'Assessment method', 'Certifications and qualifications', 'Experience and projects', 'SOP and practice link', 'Related competencies', 'Tags',
]

describe('a new competency', () => {
  it('shows all ten detail fields (the department list, the scale note and the eight evidence boxes behind their header)', async () => {
    const { k, input, openEvidence } = await mount(null)

    assert.ok(k.one('[aria-label="Department"]'), 'Department')
    assert.ok(input('Proficiency scale note'), 'Proficiency scale note')
    assert.match(k.bodyText(), /Evidence and resources/)
    for (const label of EVIDENCE_LABELS) assert.equal(input(label), null, `${label} stays behind its header until it is opened`)

    await openEvidence()
    for (const label of EVIDENCE_LABELS) assert.ok(input(label), label)
  })

  it('sends what was typed - trimmed, and only that - in one `details` block, never as flat keys', async () => {
    const { sent, type, press, openEvidence } = await mount(null)

    await type('Competency name', 'Negotiation')
    await type('Proficiency scale note', '1-5 level scale')
    await openEvidence()
    await type('Learning resources', 'Course A; guide B')
    await type('Tags', '  core, lead  ')
    await press('Create')

    assert.equal(sent.length, 1)
    assert.deepEqual(sent[0].details, { proficiency_scale: '1-5 level scale', learning_resources: 'Course A; guide B', tags: 'core, lead' })
    for (const flat of ['department', 'proficiency_level', 'learning_resources', 'bussiness_links', 'custom_tags']) {
      assert.equal(flat in sent[0], false, `no flat "${flat}" key`)
    }
  })

  it('says nothing about the details when none was typed', async () => {
    const { sent, type, press } = await mount(null)

    await type('Competency name', 'Negotiation')
    await press('Create')

    assert.equal('details' in sent[0], false)
  })
})

describe('editing a record that carried the stored details', () => {
  it('fills the boxes from the block (the evidence block opens by itself because it holds something) and an untouched save says nothing about them', async () => {
    const { k, sent, input, press } = await mount(record({ details: STORED }))

    assert.equal(input('Proficiency scale note')?.value, '1-5 level scale')
    assert.equal(input('Business link')?.value, 'https://example.test/business')
    assert.equal(input('Tags')?.value, 'core')
    assert.equal(input('Assessment method')?.value, '', 'nothing recorded is an empty box')
    assert.ok(k.bodyText().includes('Operations'), 'the stored department is shown')

    await press('Save changes')

    assert.equal(sent.length, 1)
    assert.equal('details' in sent[0], false, 'nothing changed, so nothing is sent over what is stored')
  })

  it('sends only what changed - and an emptied box is sent as an empty string, which clears it', async () => {
    const { sent, type, press } = await mount(record({ details: STORED }))

    await type('Tags', 'core, new')
    await type('Business link', '')
    await press('Save changes')

    assert.deepEqual(sent[0].details, { tags: 'core, new', business_link: '' })
  })
})

describe('editing a record that did NOT carry the details block', () => {
  it('shows no detail box, sends no detail key, and never puts the criticality in a box (older back end, database not migrated, or the list row after a failed read)', async () => {
    // exactly a list row: department is null, `proficiency_level` is the CRITICALITY, and there is no `details`
    const { k, sent, input, press } = await mount(record({ proficiency_level: 'High', department: null }))

    assert.equal(k.one('[aria-label="Department"]'), null, 'no Department')
    assert.equal(input('Proficiency scale note'), null, 'no scale note')
    assert.doesNotMatch(k.bodyText(), /Evidence and resources/)
    assert.ok(k.all('input').every((el) => (el as HTMLInputElement).value !== 'High'), 'the criticality is not in any box')

    await press('Save changes')

    assert.equal(sent.length, 1)
    for (const key of ['details', 'department', 'proficiency_level']) assert.equal(key in sent[0], false, `no "${key}" key`)
    assert.equal(sent[0].name, 'Stakeholder Management', 'the core save is unchanged')
  })
})
