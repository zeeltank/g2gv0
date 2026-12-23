import assert from 'node:assert/strict'
import * as React from 'react'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { ResolvedField } from '../fields/types'

/**
 * Talent > Performance > Appraisals: the existing New Appraisal / Edit Appraisal dialog draws the organisation's own questions, sends the answers WITH the appraisal, keeps the dialog open with the
 * server's sentence beside the question when it refuses one, and says so when the appraisal was saved but its answers were not. The real tab, dialog, mutation hook, section and service; only
 * `fetch` is a stand-in.
 */

const NOTE: ResolvedField = {
  id: 97,
  key: 'appraisal_owner_note',
  label: 'Appraisal owner note',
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

const APPRAISAL = {
  id: 5, user_id: 7, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-7', department_id: null, department: null, jobrole: null, cycle_id: 3, cycle: 'Annual 2026', review_id: null,
  final_rating: 4, final_rating_label: 'Exceeds', recommendation: 'retain', recommendation_label: 'Retain', current_designation: null, proposed_designation: null, current_grade: null, proposed_grade: null,
  is_promotion: false, effective_date: null, effective_label: null, status: 'draft', status_label: 'Draft', approver_id: null, approver: null, approved_label: null, remarks: null, created_at: null,
}

const OPTIONS = {
  cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], goal_categories: [],
  employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
  recommendations: [{ value: 'retain', label: 'Retain' }, { value: 'promote', label: 'Promote' }],
  decision_statuses: [{ value: 'draft', label: 'Draft' }, { value: 'pending_approval', label: 'Pending approval' }],
}

const FILTERS = { search: '', department_id: 'all', recommendation: 'all', status: 'all', sort_by: 'effective_date', sort_dir: 'asc' as const, page: 1, per_page: 25 }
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

async function openAppraisals(opts: OpenOptions = {}) {
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.includes('/field-settings/resolve/s_performance_appraisals/create')) {
        return { success: true, message: 'ok', data: { entity: 's_performance_appraisals', surface: 'create', can_manage: opts.canManage ?? false, fields: opts.fields ?? [] } }
      }
      if (call.path.includes('/field-settings/resolve/s_performance_appraisals/edit')) {
        return { success: true, message: 'ok', data: { entity: 's_performance_appraisals', surface: 'edit', can_manage: opts.canManage ?? false, fields: (opts.fields ?? []).map((field) => ({ ...field, value: 'Old note' })) } }
      }
      if (call.path.endsWith('/performance/appraisals') && call.method === 'POST') return opts.create ? opts.create(call) : { status: 1, message: 'Appraisal created', data: { ...APPRAISAL, id: 6 } }
      if (call.path.endsWith('/performance/appraisals/5') && call.method === 'PUT') return opts.update ? opts.update(call) : { status: 1, message: 'Appraisal updated', data: APPRAISAL }
      return undefined
    },
  })
  active = screen

  const { AppraisalsTab } = await import('../../components/domain/talent/performance/performance-tabs')
  const { usePerformanceMutations } = await import('../../hooks/use-performance')
  const { AuthContext } = await import('../../components/auth/gtg-auth')

  // The tab wired to the real mutation hook, as the Performance screen wires it: what the hook says about a save is shown under the table.
  function Harness() {
    const mutations = usePerformanceMutations()
    const [said, setSaid] = React.useState('')

    return screen.k.h('div', null,
      screen.k.h(AppraisalsTab, {
        appraisals: [APPRAISAL], summary: null, pagination: PAGINATION, loading: false, error: null, retry: () => undefined, options: OPTIONS, filters: FILTERS, onFilterChange: () => undefined,
        onCreate: async (payload: never) => { const outcome = await mutations.createAppraisal(payload); setSaid(outcome.message); return outcome },
        onUpdate: async (id: number, payload: never) => { const outcome = await mutations.updateAppraisal(id, payload); setSaid(outcome.message); return outcome },
        onDecide: () => undefined, onBulk: () => undefined, onDelete: () => undefined, saving: mutations.saving, cycleId: '3',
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
    const add = k.all('button').find((candidate) => textOf(candidate).includes('New Appraisal'))
    assert.ok(add, 'the existing New Appraisal action is drawn')
    await k.click(add)
    await settle(k, 10)
  }
  const openEdit = async () => {
    await k.click(k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(k, 3)
    const edit = button('Edit appraisal')
    assert.ok(edit, 'the existing Edit appraisal action is drawn')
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
  const posts = () => screen.calls.filter((call) => call.path.endsWith('/performance/appraisals') && call.method === 'POST')
  const puts = () => screen.calls.filter((call) => call.path.endsWith('/performance/appraisals/5') && call.method === 'PUT')

  return { ...screen, button, dialog, openAdd, openEdit, pickEmployee, note, save, posts, puts }
}

describe('Performance appraisal custom fields', () => {
  it('draws the shared custom section in the existing New Appraisal dialog and sends the typed answer with the appraisal', async () => {
    const s = await openAppraisals({ fields: [NOTE], canManage: true })
    await s.openAdd()
    await s.pickEmployee()

    const box = s.note()
    assert.ok(box, 'the organisation’s question is drawn in the dialog')
    assert.ok(s.k.all('[role="dialog"] a').some((link) => (link.getAttribute('href') ?? '').includes('entity=s_performance_appraisals&surface=create')), 'a person who may manage fields is shown the link to Field settings')
    await typeInto(s.k, box, 'HR owner')
    await s.save('Create Appraisal')

    assert.equal(s.posts().length, 1)
    const body = s.posts()[0].body as { user_id_target?: number; cycle_id?: number; custom_fields?: unknown }
    assert.deepEqual(body.custom_fields, { '97': 'HR owner' })
    assert.equal(body.user_id_target, 7)
    assert.equal(body.cycle_id, 3)
    assert.equal(s.dialog(), null, 'the dialog closes after the save')
  })

  it('blocks the save while a required answer is empty, with the sentence beside the question', async () => {
    const s = await openAppraisals({ fields: [NOTE] })
    await s.openAdd()
    await s.pickEmployee()

    await s.save('Create Appraisal')

    assert.equal(s.posts().length, 0, 'nothing was sent')
    assert.ok(s.dialog(), 'the dialog stays open')
    assert.ok(textOf(s.dialog()).includes('This field is required.'))
  })

  it('sends only the changed answer with an edit, and shows the server’s sentence beside the question when it refuses it', async () => {
    const s = await openAppraisals({
      fields: [NOTE],
      update: () => ({ status: 0, success: false, message: 'Some custom fields need attention.', data: null, errors: { 'custom_fields.97': ['That owner has left.'] }, __status: 422 }),
    })
    await s.openEdit()
    await settle(s.k, 10)
    const box = s.note()
    assert.ok(box, 'the question is drawn on the edit dialog')
    assert.equal(box.value, 'Old note', 'with the stored answer')
    await typeInto(s.k, box, 'New owner')
    await s.save('Save Appraisal')

    assert.equal(s.puts().length, 1)
    assert.deepEqual((s.puts()[0].body as { custom_fields?: unknown }).custom_fields, { '97': 'New owner' })
    assert.ok(s.dialog(), 'the dialog stays open when the server refuses')
    assert.ok(textOf(s.dialog()).includes('That owner has left.'))
    assert.equal((s.note() as HTMLInputElement).value, 'New owner', 'and what was typed is still there')
  })

  it('says so when the appraisal was created but its custom fields were not saved', async () => {
    const s = await openAppraisals({
      fields: [NOTE],
      create: () => ({ status: 1, message: 'Appraisal created', data: { ...APPRAISAL, id: 6 }, custom_fields: { error: 'The answers could not be stored.' } }),
    })
    await s.openAdd()
    await s.pickEmployee()
    await typeInto(s.k, s.note() as Element, 'HR owner')
    await s.save('Create Appraisal')

    assert.equal(s.posts().length, 1)
    assert.equal(s.dialog(), null, 'the appraisal was created, so the dialog closes')
    assert.ok(textOf(s.k.one('#said')).includes('Its custom fields were NOT saved: The answers could not be stored.'))
  })

  it('hides the Field settings link from a person who may not manage fields', async () => {
    const plain = await openAppraisals({ fields: [NOTE], canManage: false })
    await plain.openAdd()
    assert.ok(plain.note(), 'the question is still drawn')
    assert.equal(textOf(plain.dialog()).includes('Add or change custom fields'), false)
  })

  it('sends no custom_fields key when the organisation has no questions of its own', async () => {
    const s = await openAppraisals({ fields: [] })
    await s.openAdd()
    await s.pickEmployee()
    assert.equal(textOf(s.dialog()).includes('Additional details'), false)
    await s.save('Create Appraisal')

    assert.equal(s.posts().length, 1)
    assert.equal((s.posts()[0].body as { custom_fields?: unknown }).custom_fields, undefined)
  })
})
