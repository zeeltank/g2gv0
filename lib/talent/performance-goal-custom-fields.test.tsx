import assert from 'node:assert/strict'
import * as React from 'react'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

/**
 * Talent > Performance > Goals: the existing Add Goal / Edit Goal dialog draws the organisation's own questions, sends the answers WITH the goal, keeps the dialog open with the server's sentence beside
 * the question when it refuses one, and says so when the goal was saved but its answers were not. The real tab, dialog, mutation hook, section and service; only `fetch` is a stand-in.
 */

const NOTE: ResolvedField = {
  id: 96,
  key: 'goal_owner_note',
  label: 'Goal owner note',
  type: 'text',
  required: true,
  editable: true,
  masked: false,
  help_text: null,
  section: 'details',
  options: [],
  number_min: null,
  number_max: null,
  preset: null,
  reason: 'Yours: made by this organisation.',
}

const GOAL = {
  id: 5, title: 'Deliver the roadmap', description: null, category: 'kra', category_label: 'KRA', weightage: 20, metric: null, target_value: null, achieved_value: null, unit: null, progress: 10,
  status: 'active', status_label: 'In Progress', start_date: null, start_label: null, due_date: null, due_label: null, is_overdue: false, self_rating: null, manager_rating: null, manager_comments: null,
  user_id: 7, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-7', department_id: null, department: null, cycle_id: 3, cycle: 'Annual 2026', review_id: null,
}

const OPTIONS = {
  cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], decision_statuses: [], recommendations: [], revision_types: [], bonus_types: [], cycle_types: [],
  employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
  goal_categories: [{ value: 'kra', label: 'KRA' }, { value: 'kpi', label: 'KPI' }],
}

const FILTERS = { search: '', department_id: 'all', category: 'all', goal_status: 'all', sort_by: 'due_date', sort_dir: 'asc' as const, page: 1, per_page: 25 }
const PAGINATION = { page: 1, per_page: 25, total: 1, last_page: 1 }

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

interface OpenOptions {
  fields?: ResolvedField[]
  canManage?: boolean
  create?: (call: Call) => unknown
  update?: (call: Call) => unknown
}

async function openGoals(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.includes('/field-settings/resolve/s_performance_goals/create')) {
        return { success: true, message: 'ok', data: { entity: 's_performance_goals', surface: 'create', can_manage: opts.canManage ?? false, fields: opts.fields ?? [] } }
      }
      if (call.path.includes('/field-settings/resolve/s_performance_goals/edit')) {
        return { success: true, message: 'ok', data: { entity: 's_performance_goals', surface: 'edit', can_manage: opts.canManage ?? false, fields: (opts.fields ?? []).map((field) => ({ ...field, value: 'Old note' })) } }
      }
      if (call.path.endsWith('/performance/goals') && call.method === 'POST') return opts.create ? opts.create(call) : { status: 1, message: 'Goal created', data: { ...GOAL, id: 6 } }
      if (call.path.endsWith('/performance/goals/5') && call.method === 'PUT') return opts.update ? opts.update(call) : { status: 1, message: 'Goal updated', data: GOAL }
      return undefined
    },
  })
  active = screen

  const { GoalsTab } = await import('../../components/domain/talent/performance/performance-tabs')
  const { usePerformanceMutations } = await import('../../hooks/use-performance')
  const { AuthContext } = await import('../../components/auth/gtg-auth')

  // The tab wired to the real mutation hook, as the Performance screen wires it: what the hook says about a save is shown under the table.
  function Harness() {
    const mutations = usePerformanceMutations()
    const [said, setSaid] = React.useState('')

    return screen.k.h('div', null,
      screen.k.h(GoalsTab, {
        goals: [GOAL], summary: null, pagination: PAGINATION, loading: false, error: null, retry: () => undefined, options: OPTIONS, filters: FILTERS, onFilterChange: () => undefined,
        onCreate: async (payload: never) => { const outcome = await mutations.createGoal(payload); setSaid(outcome.message); return outcome },
        onUpdate: async (id: number, payload: never) => { const outcome = await mutations.updateGoal(id, payload); setSaid(outcome.message); return outcome },
        onDelete: () => undefined, saving: mutations.saving, cycleId: '3',
      } as never),
      screen.k.h('p', { id: 'said' }, said),
    )
  }

  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(Harness)), 80)

  const { k } = screen
  const button = (name: string) => k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
  const dialog = () => k.one('[role="dialog"]') as HTMLElement | null
  const openAdd = async () => {
    const add = button('Add Goal')
    assert.ok(add, 'the existing Add Goal action is drawn')
    await k.click(add)
    await settle(k, 10)
  }
  const openEdit = async () => {
    await k.click(k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(k, 3)
    const edit = button('Edit goal')
    assert.ok(edit, 'the existing Edit goal action is drawn')
    await k.click(edit)
    await settle(k, 10)
  }
  const pickEmployee = async () => {
    const trigger = k.all('[role="dialog"] [role="combobox"]').find((candidate) => textOf(candidate).includes('Select employee'))
    assert.ok(trigger, 'the employee picker is in the dialog')
    await k.click(trigger)
    await settle(k, 4)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate).startsWith('Asha Rao'))
    assert.ok(option, 'Asha Rao is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 4)
  }
  const title = () => k.all('[role="dialog"] input').map((input) => input as HTMLInputElement).find((input) => input.placeholder.startsWith('e.g. Deliver'))
  const note = () => {
    const label = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).startsWith(NOTE.label)) as HTMLLabelElement | undefined
    return label?.htmlFor ? (k.one(`[id="${label.htmlFor}"]`) as HTMLInputElement | null) : null
  }
  const save = async (name: string) => {
    const submit = k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined
    assert.ok(submit, `the dialog has its own ${name} button`)
    await k.click(submit)
    await settle(k, 10)
  }
  const posts = () => screen.calls.filter((call) => call.path.endsWith('/performance/goals') && call.method === 'POST')
  const puts = () => screen.calls.filter((call) => call.path.endsWith('/performance/goals/5') && call.method === 'PUT')

  return { ...screen, button, dialog, openAdd, openEdit, pickEmployee, title, note, save, posts, puts }
}

describe('Performance goal custom fields', () => {
  it('draws the shared custom section in the existing Add Goal dialog and sends the typed answer with the goal', async () => {
    const s = await openGoals({ fields: [NOTE], canManage: true })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.title()!, 'Deliver the roadmap')

    const box = s.note()
    assert.ok(box, 'the organisation’s question is drawn in the dialog')
    assert.ok(s.k.all('[role="dialog"] a').some((link) => (link.getAttribute('href') ?? '').includes('entity=s_performance_goals&surface=create')), 'a person who may manage fields is shown the link to Field settings')
    await typeInto(s.k, box, 'Roadmap owner')
    await s.save('Add Goal')

    assert.equal(s.posts().length, 1)
    const body = s.posts()[0].body as { title?: string; user_id_target?: number; custom_fields?: unknown }
    assert.deepEqual(body.custom_fields, { '96': 'Roadmap owner' })
    assert.equal(body.title, 'Deliver the roadmap')
    assert.equal(body.user_id_target, 7)
    assert.equal(s.dialog(), null, 'the dialog closes after the save')
  })

  it('blocks the save while a required answer is empty, with the sentence beside the question', async () => {
    const s = await openGoals({ fields: [NOTE] })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.title()!, 'Deliver the roadmap')

    await s.save('Add Goal')

    assert.equal(s.posts().length, 0, 'nothing was sent')
    assert.ok(s.dialog(), 'the dialog stays open')
    assert.ok(textOf(s.dialog()).includes('This field is required.'))
  })

  it('sends only the changed answer with an edit, and shows the server’s sentence beside the question when it refuses it', async () => {
    const s = await openGoals({
      fields: [NOTE],
      update: () => ({ status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.96': ['That owner is not on the roadmap.'] }, __status: 422 }),
    })
    await s.openEdit()
    await settle(s.k, 10)
    const box = s.note()
    assert.ok(box, 'the question is drawn on the edit dialog')
    assert.equal(box.value, 'Old note', 'with the stored answer')
    await typeInto(s.k, box, 'New owner')
    await s.save('Save Goal')

    assert.equal(s.puts().length, 1)
    assert.deepEqual((s.puts()[0].body as { custom_fields?: unknown }).custom_fields, { '96': 'New owner' })
    assert.ok(s.dialog(), 'the dialog stays open when the server refuses')
    assert.ok(textOf(s.dialog()).includes('That owner is not on the roadmap.'))
    assert.equal((s.note() as HTMLInputElement).value, 'New owner', 'and what was typed is still there')
  })

  it('says so when the goal was added but its custom fields were not saved', async () => {
    const s = await openGoals({
      fields: [NOTE],
      create: () => ({ status: 1, message: 'Goal created', data: { ...GOAL, id: 6 }, custom_fields: { error: 'The answers could not be stored.' } }),
    })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.title()!, 'Deliver the roadmap')
    await typeInto(s.k, s.note() as Element, 'Roadmap owner')
    await s.save('Add Goal')

    assert.equal(s.posts().length, 1)
    assert.equal(s.dialog(), null, 'the goal was added, so the dialog closes')
    assert.ok(textOf(s.k.one('#said')).includes('Its custom fields were NOT saved: The answers could not be stored.'))
  })

  it('hides the Field settings link from a person who may not manage fields, and is the dialog it always was without questions', async () => {
    const plain = await openGoals({ fields: [NOTE], canManage: false })
    await plain.openAdd()
    assert.ok(plain.note(), 'the question is still drawn')
    assert.equal(textOf(plain.dialog()).includes('Add or change custom fields'), false)
  })

  it('sends no custom_fields key when the organisation has no questions of its own', async () => {
    const s = await openGoals({ fields: [] })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.title()!, 'Deliver the roadmap')
    assert.equal(textOf(s.dialog()).includes('Additional details'), false)
    await s.save('Add Goal')

    assert.equal(s.posts().length, 1)
    assert.equal((s.posts()[0].body as { custom_fields?: unknown }).custom_fields, undefined)
  })
})
