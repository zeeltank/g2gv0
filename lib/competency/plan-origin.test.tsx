import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { DevelopmentPlan, DevelopmentPlanPayload } from '../../services/competency/development-career'
import {
  KEEP_CURRENT_COMPETENCY,
  competencyChoices,
  competencyForSave,
  formatPlanLevel,
  planOriginPayload,
  planOriginView,
  planSourceLabel,
} from './plan-origin'

/**
 * Where a development plan started (PL1; review points #4 and #23; gap GAP19), from the plan form's side.
 *
 * The form used to drop the competency (it never sent it - 161 of 165 plans carry one and not one of them came from a screen). It now offers a Competency picker. What must never go
 * wrong again - the failure this module keeps having - is the form SAYING MORE THAN IT KNOWS:
 *  - a NEW plan sends the competency that was picked and the source `manual`, and never a level (the server records those from the engine);
 *  - an EDIT sends a competency only when the person changed the choice: an untouched save, a plan whose competency the list cannot offer (an older skill-era plan, one archived
 *    since) and a save of something else all leave the key out, so the server leaves the plan's competency exactly as stored;
 *  - clearing the competency is an explicit choice and says so ('' - the server stores NULL);
 *  - an older back end (no origin keys at all) shows no origin card and the form still works.
 * The rules are pure (lib/competency/plan-origin.ts); the rendered cases prove the real form obeys them.
 */

afterEach(disposeAll)

const OFFERED = [
  { id: 701, name: 'Stakeholder Management' },
  { id: 702, name: 'Negotiation' },
]

const EMPLOYEES = [
  { id: 12, name: 'Hira Shah', initials: 'HS', employee_no: 'E12', jobrole: 'Developer', jobrole_id: 3001, department_id: null },
]

/** A plan as the list / detail answers it from a server that keeps the origin. */
const plan = (over: Partial<DevelopmentPlan> = {}): DevelopmentPlan => ({
  id: 9,
  title: 'Systems plan',
  user_id: 12,
  employee_name: 'Hira Shah',
  employee_initials: 'HS',
  employee_no: 'E12',
  jobrole: 'Developer',
  department_id: null,
  department: null,
  status: 'active',
  status_label: 'In Progress',
  progress: 0,
  start_date: null,
  due_date: null,
  start_date_label: null,
  due_date_label: null,
  approver_id: null,
  owner_name: null,
  owner_initials: null,
  approval_status: null,
  competency_id: 701,
  framework_id: null,
  career_path_id: null,
  completed_at: null,
  competency_name: 'Stakeholder Management',
  competency_source: 'competency',
  starting_level: 2.5,
  target_level: 4,
  source: 'gap',
  ...over,
})

/** A plan from an older back end: none of the five origin keys. */
const OLD_KEYS = ['competency_name', 'competency_source', 'starting_level', 'target_level', 'source'] as const
const olderPlan = (over: Partial<DevelopmentPlan> = {}): DevelopmentPlan => {
  const p = plan(over)
  for (const key of OLD_KEYS) delete p[key]
  return p
}

describe('the words and numbers the plan panel prints', () => {
  it('says each source in the owner\'s words, makes an unknown word readable and says nothing for none', () => {
    assert.equal(planSourceLabel('manual'), 'Typed in by hand')
    assert.equal(planSourceLabel('gap'), 'A capability gap')
    assert.equal(planSourceLabel('career_path'), 'A career path step')
    assert.equal(planSourceLabel('assessment'), 'An assessment')
    assert.equal(planSourceLabel('peer_review'), 'Peer review')
    assert.equal(planSourceLabel(null), null)
    assert.equal(planSourceLabel('  '), null)
  })

  it('prints a level the way the gaps tab does and never turns "nothing recorded" into a number', () => {
    assert.equal(formatPlanLevel(2.5), '2.5')
    assert.equal(formatPlanLevel(4), '4')
    assert.equal(formatPlanLevel(2.666), '2.67')
    assert.equal(formatPlanLevel(null), null)
    assert.equal(formatPlanLevel(undefined), null)
  })

  it('draws the card for a server that keeps the origin, with honest words for what is empty, and not at all for an older one', () => {
    assert.deepEqual(planOriginView(plan()), {
      stored: true, competency: 'Stakeholder Management', startingLevel: '2.5', targetLevel: '4', source: 'A capability gap',
    })
    // stored but empty: the keys are there (null), so the card is drawn and says so
    assert.deepEqual(planOriginView(plan({ competency_id: null, competency_name: null, competency_source: null, starting_level: null, target_level: null, source: null })), {
      stored: true, competency: 'None chosen', startingLevel: 'Not recorded', targetLevel: 'Not set', source: 'Not recorded',
    })
    // a competency the server could not name is never blank
    assert.equal(planOriginView(plan({ competency_name: null })).competency, 'Competency (id 701)')
    // an older back end sends none of the keys: no card
    assert.equal(planOriginView(olderPlan()).stored, false)
  })
})

describe('what the competency picker offers and what a save may say', () => {
  it('offers "No competency" first, then the list, and shows what the plan holds', () => {
    const none = competencyChoices(null, OFFERED)
    assert.deepEqual(none.options.map((o) => o.label), ['No competency', 'Stakeholder Management', 'Negotiation'])
    assert.equal(none.defaultValue, '')

    assert.equal(competencyChoices(plan(), OFFERED).defaultValue, '701', 'a real competency the list offers is simply selected')
    assert.equal(competencyChoices(olderPlan(), OFFERED).defaultValue, '701', 'an older back end names no source: trust the list')
  })

  it('keeps a competency the list does not offer - archived since, or a skill saved under an older number - as "(current)" and selects it', () => {
    const archived = competencyChoices(plan({ competency_id: 555, competency_name: 'Old Negotiation' }), OFFERED)
    assert.equal(archived.defaultValue, KEEP_CURRENT_COMPETENCY)
    assert.deepEqual(archived.options.map((o) => o.label), ['No competency', 'Old Negotiation (current)', 'Stakeholder Management', 'Negotiation'])

    // 701 is in the list, but this plan's 701 is a SKILL (tenant 1's seeded plans): the list's 701 is a different thing and must not be shown as the plan's
    const skill = competencyChoices(plan({ competency_source: 'skill', competency_name: 'Business Continuity Management' }), OFFERED)
    assert.equal(skill.defaultValue, KEEP_CURRENT_COMPETENCY)
    assert.ok(skill.options.some((o) => o.label === 'Business Continuity Management (current)'))

    // the server could not name it: still a readable label, never blank or "undefined"
    assert.ok(competencyChoices(plan({ competency_id: 555, competency_name: null }), OFFERED).options.some((o) => o.label === 'Competency (id 555) (current)'))
  })

  it('says nothing unless the person chose, and then says only the change', () => {
    const held = { competency_id: 701 }
    assert.deepEqual(competencyForSave(held, null), {}, 'never touched')
    assert.deepEqual(competencyForSave(held, KEEP_CURRENT_COMPETENCY), {}, 'keep what it has')
    assert.deepEqual(competencyForSave(held, '701'), {}, 'chose what it already holds')
    assert.deepEqual(competencyForSave(held, '702'), { competency_id: 702 }, 'moved to another')
    assert.deepEqual(competencyForSave(held, ''), { competency_id: '' }, 'cleared on purpose')
    assert.deepEqual(competencyForSave({ competency_id: null }, ''), {}, 'cleared what was never there')
    assert.deepEqual(competencyForSave(null, ''), {})
    assert.deepEqual(competencyForSave(null, '702'), { competency_id: 702 })
  })

  it('adds the source `manual` to a create and never to an edit', () => {
    assert.deepEqual(planOriginPayload(null, '702'), { competency_id: 702, source: 'manual' })
    assert.deepEqual(planOriginPayload(null, null), { source: 'manual' })
    assert.deepEqual(planOriginPayload({ competency_id: 701 }, '702'), { competency_id: 702 })
    assert.deepEqual(planOriginPayload({ competency_id: 701 }, null), {})
  })
})

async function mount(initial: DevelopmentPlan | null, competencies = OFFERED) {
  const k = await kit()
  const { PlanForm } = await import('../../components/domain/competency/cm-development-career')
  const { Dialog, DialogContent } = await import('../../components/ui/dialog')
  const sent: DevelopmentPlanPayload[] = []
  const form = k.h(PlanForm, {
    initial,
    employees: EMPLOYEES,
    owners: [],
    departments: [],
    careerPaths: [],
    competencies,
    saving: false,
    onSubmit: async (payload: DevelopmentPlanPayload) => { sent.push(payload); return { ok: true, message: 'saved' } },
    onCancel: () => {},
    onSaved: () => {},
  })
  await k.render(k.h(Dialog, { open: true }, k.h(DialogContent, null, form)))
  await k.tick(10)

  const typeInto = async (selector: string, text: string) => {
    const el = k.one(selector) as HTMLInputElement | HTMLTextAreaElement | null
    assert.ok(el, `${selector} exists`)
    const proto = el.tagName === 'TEXTAREA' ? k.w.HTMLTextAreaElement.prototype : k.w.HTMLInputElement.prototype
    const set = Object.getOwnPropertyDescriptor(proto, 'value')!.set!
    await k.act(async () => { set.call(el, text); el.dispatchEvent(new k.w.Event('input', { bubbles: true })) })
    await k.tick(5)
  }
  /** Opens a Select (found by its visible text or aria-label) and picks the option whose text starts with `optionText`. */
  const choose = async (trigger: { text?: string; label?: string }, optionText: string) => {
    const button = trigger.label
      ? (k.one(`button[role="combobox"][aria-label="${trigger.label}"]`) as HTMLElement | null)
      : k.withText(trigger.text ?? '', 'button[role="combobox"]')
    assert.ok(button, `the picker "${trigger.label ?? trigger.text}" exists`)
    await k.click(button)
    await k.tick(10)
    const option = k.all('[role="option"]').find((el) => (el.textContent ?? '').trim().startsWith(optionText))
    assert.ok(option, `the option "${optionText}" is offered`)
    await k.act(async () => { option.dispatchEvent(new k.w.Event('pointerdown', { bubbles: true, cancelable: true })) })
    await k.tick(10)
  }
  const press = async (text: string) => {
    const button = k.withText(text)
    assert.ok(button, `the "${text}" button exists`)
    await k.click(button)
    await k.tick(10)
  }
  const pickerText = () => (k.one('button[role="combobox"][aria-label="Competency"]')?.textContent ?? '').trim()
  return { k, sent, typeInto, choose, press, pickerText }
}

describe('a new plan', () => {
  it('sends the competency that was picked and the source `manual` - and never a level', async () => {
    const { sent, typeInto, choose, press } = await mount(null)

    await typeInto('input[placeholder^="e.g. Systems Leadership"]', 'Grow stakeholder skills')
    await choose({ text: 'Select employee' }, 'Hira Shah')
    await choose({ label: 'Competency' }, 'Stakeholder Management')
    await press('Create Plan')

    assert.equal(sent.length, 1)
    assert.equal(sent[0].title, 'Grow stakeholder skills')
    assert.equal(sent[0].user_id_target, '12')
    assert.equal(sent[0].competency_id, 701)
    assert.equal(sent[0].source, 'manual')
    for (const key of ['starting_level', 'target_level']) assert.equal(key in sent[0], false, `the form never sends ${key}`)
  })

  it('without a competency sends none, but still says where the plan came from', async () => {
    const { sent, typeInto, choose, press, pickerText } = await mount(null)

    assert.equal(pickerText(), 'No competency')
    await typeInto('input[placeholder^="e.g. Systems Leadership"]', 'A general plan')
    await choose({ text: 'Select employee' }, 'Hira Shah')
    await press('Create Plan')

    assert.equal(sent.length, 1)
    assert.equal('competency_id' in sent[0], false)
    assert.equal(sent[0].source, 'manual')
  })
})

describe('editing a plan', () => {
  it('shows the competency the plan holds and an untouched save says nothing about it, or about the source or the levels', async () => {
    const { sent, press, pickerText } = await mount(plan())

    assert.equal(pickerText(), 'Stakeholder Management')
    await press('Save Changes')

    assert.equal(sent.length, 1)
    for (const key of ['competency_id', 'source', 'starting_level', 'target_level']) assert.equal(key in sent[0], false, `no "${key}" key`)
    assert.equal(sent[0].title, 'Systems plan', 'the rest of the save is unchanged')
  })

  it('keeps a competency the list does not offer: it is shown as "(current)" and a save of something else leaves it alone', async () => {
    // archived since: not in the list any more
    const { sent, typeInto, press, pickerText } = await mount(plan({ competency_id: 555, competency_name: 'Old Negotiation' }))

    assert.equal(pickerText(), 'Old Negotiation (current)', 'never "No competency" for a plan that has one')
    await typeInto('textarea', 'A new objective')
    await press('Save Changes')

    assert.equal(sent[0].objective, 'A new objective')
    assert.equal('competency_id' in sent[0], false, 'the competency was never chosen, so it is never sent')
  })

  it('does the same for an older plan whose saved number is a skill, even though the list has a competency with that number', async () => {
    const { sent, press, pickerText } = await mount(plan({ competency_source: 'skill', competency_name: 'Business Continuity Management' }))

    assert.equal(pickerText(), 'Business Continuity Management (current)')
    await press('Save Changes')

    assert.equal('competency_id' in sent[0], false)
  })

  it('sends the new competency when it is changed and an empty string when it is cleared on purpose', async () => {
    const moved = await mount(plan())
    await moved.choose({ label: 'Competency' }, 'Negotiation')
    await moved.press('Save Changes')
    assert.equal(moved.sent[0].competency_id, 702)
    assert.equal('source' in moved.sent[0], false, 'an edit never changes where a plan came from')
    await disposeAll()

    const cleared = await mount(plan())
    await cleared.choose({ label: 'Competency' }, 'No competency')
    await cleared.press('Save Changes')
    assert.equal(cleared.sent[0].competency_id, '')
  })

  it('works against an older back end: a plan without any origin key shows its competency, saves, and sends nothing new', async () => {
    const { sent, press, pickerText } = await mount(olderPlan())

    assert.equal(pickerText(), 'Stakeholder Management')
    await press('Save Changes')

    assert.equal(sent.length, 1)
    for (const key of ['competency_id', 'source', 'starting_level', 'target_level']) assert.equal(key in sent[0], false, `no "${key}" key`)
  })

  it('still lets a plan with no competency be saved while the list is empty (the list failed to load)', async () => {
    const { sent, press, pickerText } = await mount(plan({ competency_id: null, competency_name: null, competency_source: null }), [])

    assert.equal(pickerText(), 'No competency')
    await press('Save Changes')

    assert.equal(sent.length, 1)
    assert.equal('competency_id' in sent[0], false)
  })
})
