import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'

/**
 * Talent > Performance: the screens that hard-coded five points now follow the cycle's own scale (3 to 10 points). The real Appraisals tab and its New Appraisal / Edit Appraisal dialog
 * ask the cycle (`GET /performance/cycles/{id}`) how many points it is rated on, and the final rating box stops there; a cycle that cannot be read, or that answers a number the
 * server would not take, leaves the box on 5, which is what every cycle has always been rated on. The dot beside a rating is read against the cycle's scale. The words of a rating are
 * never worked out on the screen: they come from the server. Only `fetch` is a stand-in.
 */

const APPRAISAL = {
  id: 5, user_id: 7, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-7', department_id: null, department: null, jobrole: null, cycle_id: 4, cycle: 'Half 2026', review_id: null,
  final_rating: 4, final_rating_label: 'Exceeds', recommendation: 'retain', recommendation_label: 'Retain', current_designation: null, proposed_designation: null, current_grade: null, proposed_grade: null,
  is_promotion: false, effective_date: null, effective_label: null, status: 'draft', status_label: 'Draft', approver_id: null, approver: null, approved_label: null, remarks: null, created_at: null,
}

const OPTIONS = {
  cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], goal_categories: [],
  employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
  recommendations: [{ value: 'retain', label: 'Retain' }],
  decision_statuses: [{ value: 'draft', label: 'Draft' }],
}

const FILTERS = { search: '', department_id: 'all', recommendation: 'all', status: 'all', sort_by: 'effective_date', sort_dir: 'asc' as const, page: 1, per_page: 25 }
const PAGINATION = { page: 1, per_page: 25, total: 1, last_page: 1 }

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

/** What the cycle endpoint says for each cycle a test cares about: a number, or `false` for an answer that fails. */
type Scales = Record<number, number | string | false>

async function openAppraisals(scales: Scales, cycleId: string | null = '3') {
  const screen = await screenKit({
    pathname: '/module/talent-management/performance-reviews-and-appraisals',
    respond: (call: Call) => {
      if (call.path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { entity: 's_performance_appraisals', surface: 'create', can_manage: false, fields: [] } }
      const cycle = /\/performance\/cycles\/(\d+)$/.exec(call.path)
      if (cycle && call.method === 'GET') {
        const scale = scales[Number(cycle[1])]
        if (scale === false || scale === undefined) return { status: 0, success: false, message: 'Cycle not found', data: null, __status: 404 }
        return { status: 1, message: 'ok', data: { id: Number(cycle[1]), name: 'Cycle', rating_scale_max: scale } }
      }
      return undefined
    },
  })
  active = screen

  const { AppraisalsTab } = await import('../../components/domain/talent/performance/performance-tabs')
  const { AuthContext } = await import('../../components/auth/gtg-auth')

  function Harness() {
    return screen.k.h(AppraisalsTab, {
      appraisals: [APPRAISAL], summary: null, pagination: PAGINATION, loading: false, error: null, retry: () => undefined, options: OPTIONS, filters: FILTERS, onFilterChange: () => undefined,
      onCreate: async () => ({ ok: true, message: 'ok' }), onUpdate: async () => ({ ok: true, message: 'ok' }), onDecide: () => undefined, onBulk: () => undefined, onDelete: () => undefined, saving: false, cycleId: cycleId ?? undefined,
    } as never)
  }

  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(Harness)), 80)

  const { k } = screen
  const openAdd = async () => {
    const add = k.all('button').find((candidate) => textOf(candidate).includes('New Appraisal'))
    assert.ok(add, 'the New Appraisal action is drawn')
    await k.click(add)
    await settle(k, 10)
  }
  const openEdit = async () => {
    await k.click(k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(k, 3)
    const edit = k.all('button').find((candidate) => textOf(candidate) === 'Edit appraisal')
    assert.ok(edit, 'the Edit appraisal action is drawn')
    await k.click(edit)
    await settle(k, 10)
  }
  /** The final rating box of the open dialog, found by its label. */
  const finalRating = () => {
    const label = k.all('[role="dialog"] label').find((candidate) => textOf(candidate).startsWith('Final rating')) as HTMLLabelElement | undefined
    // The label sits above its box in the same field: the box is the number input beside it.
    const box = (label?.parentElement?.querySelector('input[type="number"]') as HTMLInputElement | null | undefined) ?? null
    return { label: label ? textOf(label) : null, box }
  }
  const cycleCalls = () => screen.calls.filter((call) => /\/performance\/cycles\/\d+$/.test(call.path))

  return { ...screen, openAdd, openEdit, finalRating, cycleCalls }
}

describe('Performance appraisals: the final rating follows the cycle’s scale', () => {
  it('stops at 7 for a cycle rated on 7 points, in the name of the box and in the box', async () => {
    const s = await openAppraisals({ 3: 7 })
    await s.openAdd()
    const { label, box } = s.finalRating()
    assert.equal(label, 'Final rating (0-7)')
    assert.ok(box, 'the box is drawn')
    assert.equal(box.getAttribute('max'), '7')
    assert.equal(box.getAttribute('min'), '0')
  })

  it('stops at 10 for a cycle rated on 10 points, and at 3 for one rated on 3', async () => {
    const ten = await openAppraisals({ 3: 10 })
    await ten.openAdd()
    assert.equal(ten.finalRating().label, 'Final rating (0-10)')
    assert.equal(ten.finalRating().box?.getAttribute('max'), '10')
    active?.restore()
    await disposeAll()

    const three = await openAppraisals({ 3: 3 })
    await three.openAdd()
    assert.equal(three.finalRating().label, 'Final rating (0-3)')
    assert.equal(three.finalRating().box?.getAttribute('max'), '3')
  })

  it('stays at 5 for a cycle on 5 points', async () => {
    const s = await openAppraisals({ 3: 5 })
    await s.openAdd()
    assert.equal(s.finalRating().label, 'Final rating (0-5)')
    assert.equal(s.finalRating().box?.getAttribute('max'), '5')
  })

  it('asks the cycle only when the dialog is opened, and only once for it', async () => {
    const s = await openAppraisals({ 3: 7 })
    assert.equal(s.cycleCalls().length, 0, 'a closed dialog asks nothing')
    await s.openAdd()
    assert.deepEqual(s.cycleCalls().map((call) => call.path.replace(/^.*\/performance/, '/performance')), ['/performance/cycles/3'])
  })

  it('stays at 5 when the cycle cannot be read, which is how the screen has always behaved', async () => {
    const s = await openAppraisals({ 3: false })
    await s.openAdd()
    assert.equal(s.finalRating().label, 'Final rating (0-5)')
    assert.equal(s.finalRating().box?.getAttribute('max'), '5')
  })

  it('stays at 5 when the cycle answers a number the server would not take', async () => {
    for (const odd of [2, 11, 0, 'many']) {
      const s = await openAppraisals({ 3: odd })
      await s.openAdd()
      assert.equal(s.finalRating().label, 'Final rating (0-5)', `a scale of ${String(odd)}`)
      active?.restore()
      await disposeAll()
    }
  })

  it('stays at 5 when the dialog has no cycle to ask about', async () => {
    const s = await openAppraisals({ 3: 7 }, null)
    await s.openAdd()
    assert.equal(s.finalRating().label, 'Final rating (0-5)')
    assert.equal(s.cycleCalls().length, 0, 'there is no cycle to ask')
  })

  it('follows the appraisal’s own cycle when an appraisal is edited, not the cycle chosen on the screen', async () => {
    const s = await openAppraisals({ 3: 7, 4: 9 })
    await s.openEdit()
    assert.equal(s.finalRating().label, 'Final rating (0-9)', 'the appraisal belongs to cycle 4')
    assert.equal(s.finalRating().box?.getAttribute('max'), '9')
    assert.equal(s.finalRating().box?.value, '4', 'and its rating is as it was')
  })
})

/** The dot beside a rating, read against the scale of the cycle it belongs to. */
describe('Performance: the dot beside a rating', () => {
  async function dotOf(rating: number, scaleMax?: number) {
    const screen = await screenKit({ pathname: '/module/talent-management/performance-reviews-and-appraisals' })
    active = screen
    const { RatingCell } = await import('../../components/domain/talent/performance/performance-shared')
    await screen.mount(screen.k.h(RatingCell, scaleMax === undefined ? { rating, label: 'Meets' } : { rating, label: 'Meets', scaleMax }), 10)
    const dot = screen.k.one('span.rounded-full') as HTMLElement
    const text = textOf(screen.k.w.document.body as unknown as HTMLElement)
    const colour = /bg-(success|primary|warning)/.exec(dot.className)?.[1] ?? 'none'
    active?.restore()
    await disposeAll()

    return { colour, text }
  }

  it('is as it has always been on 5 points: green from 4, blue from 3, amber below', async () => {
    assert.equal((await dotOf(5)).colour, 'success')
    assert.equal((await dotOf(4)).colour, 'success')
    assert.equal((await dotOf(3.9)).colour, 'primary')
    assert.equal((await dotOf(3)).colour, 'primary')
    assert.equal((await dotOf(2.9)).colour, 'warning')
    assert.equal((await dotOf(1)).colour, 'warning')
    assert.equal((await dotOf(4, 5)).colour, 'success', 'saying 5 is the same as not saying')
  })

  it('moves with the scale: four fifths is green, three fifths is blue', async () => {
    assert.equal((await dotOf(8, 10)).colour, 'success')
    assert.equal((await dotOf(7, 10)).colour, 'primary')
    assert.equal((await dotOf(6, 10)).colour, 'primary')
    assert.equal((await dotOf(5, 10)).colour, 'warning')
    assert.equal((await dotOf(3, 3)).colour, 'success')
    assert.equal((await dotOf(2, 3)).colour, 'primary')
    assert.equal((await dotOf(1, 3)).colour, 'warning')
    assert.equal((await dotOf(6, 7)).colour, 'success')
    assert.equal((await dotOf(5, 7)).colour, 'primary')
    assert.equal((await dotOf(4, 7)).colour, 'warning', '4 of 7 is below three fifths')
    assert.equal((await dotOf(3, 7)).colour, 'warning')
  })

  it('shows the server’s word as it was sent and works none out', async () => {
    const { text } = await dotOf(7, 10)
    assert.ok(text.includes('Meets'), `the server's word is shown: ${text}`)
  })
})
