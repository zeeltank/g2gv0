/**
 * THE PERFORMANCE SCREENS USE THE PRODUCT DATE PICKER (24 Dec 2026, closure track FE-2, T-B30).
 *
 * Onboarding, Offboarding and Mobility choose a day with the product DatePicker; Performance still had 13 browser date boxes (`type="date"`), which look different in every browser
 * and cannot be styled or described in the product's words. They are swapped, and what is stored and sent does not change: the same "YYYY-MM-DD" text as before, in the
 * person's own calendar (never through UTC). Pinned here:
 *   - a scan of the two files' code: no native date box is left, and the one that is left on purpose is named (the bonus's payout month; the calibration session's date-and-time box
 *     became a DatePicker and a time list on 25 Dec 2026);
 *   - the real Goals dialog: the dates a goal already has are shown by the picker and sent back as they were, and a day that is picked is sent as "YYYY-MM-DD";
 *   - the Create review cycle dialog (six dates), the Launch reviews dialog and the bulk "Set due date" bar: each sends the day that was picked, as "YYYY-MM-DD".
 */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

const ROOT = join(__dirname, '..', '..')
const PERFORMANCE = 'components/domain/talent/performance'

/** A source file without its comments (a comment may name what the rule forbids). */
function code(path: string): string {
  return readFileSync(join(ROOT, path), 'utf8')
    .replace(/\r\n/g, '\n')
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:'"`\\])\/\/[^\n]*/g, '$1')
}

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const pad = (value: number) => String(value).padStart(2, '0')
/** A day of the month the calendar opens on when nothing is chosen yet: this one. */
const thisMonthDay = (day: number) => { const now = new Date(); return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(day)}` }

async function pickDay(k: Kit, trigger: Element, isoDay: string) {
  await k.click(trigger)
  await settle(k, 6, 20)
  const cell = k.all('td[data-day]').find((candidate) => candidate.getAttribute('data-day') === isoDay && !candidate.hasAttribute('data-outside'))
  const day = cell?.querySelector('button') as HTMLElement | null
  assert.ok(day, `${isoDay} is offered in the calendar`)
  await k.click(day)
  await settle(k, 6, 20)
}

/** The date picker of a field: the button next to its label. */
function dateOf(k: Kit, label: string): HTMLElement {
  const found = k.all('label').find((candidate) => textOf(candidate).replace(/\s*\*$/, '') === label)
  const trigger = found?.parentElement?.querySelector('button') as HTMLElement | null
  assert.ok(trigger, `the "${label}" date is drawn`)
  return trigger
}

describe('the Performance files carry no native date box', () => {
  const files = [`${PERFORMANCE}/performance-center.tsx`, `${PERFORMANCE}/performance-tabs.tsx`]

  it('has no type="date" in the code of either file, however it is written', () => {
    for (const file of files) {
      const source = code(file)
      assert.ok(source.length > 1000, `${file} is read`)
      assert.ok(!/type\s*=\s*["'{`]+\s*date\b/.test(source), `${file} still has a native date box`)
      assert.ok(!/type:\s*['"`]date['"`]/.test(source), `${file} still builds a native date box`)
    }
  })

  it('uses the product DatePicker, and writes a day the way the other Talent screens do (the local calendar, not UTC)', () => {
    for (const file of files) {
      const source = code(file)
      assert.ok(source.includes("from '@/components/ui/date-picker'"), `${file} imports the DatePicker`)
      assert.ok(source.includes("from '../onboarding/date-value'") && /toIsoDate\(/.test(source), `${file} turns what it picks into a local day`)
      assert.ok(!/toISOString|toLocaleDateString|Date\.parse/.test(source), `${file} reads a day through UTC or the browser's format`)
    }
  })

  it('leaves exactly one native box, on purpose: the bonus\'s payout month (the session\'s date-and-time is a DatePicker and a time list now)', () => {
    const tabs = code(`${PERFORMANCE}/performance-tabs.tsx`)
    assert.equal((tabs.match(/type="datetime-local"/g) ?? []).length, 0)
    assert.equal((tabs.match(/type="time"/g) ?? []).length, 0)
    assert.equal((tabs.match(/type="month"/g) ?? []).length, 1)
    assert.equal((code(`${PERFORMANCE}/performance-center.tsx`).match(/type="(?:datetime-local|month|time)"/g) ?? []).length, 0)
  })

  it('has one picker for each of the thirteen boxes that were swapped', () => {
    const tabs = code(`${PERFORMANCE}/performance-tabs.tsx`)
    const center = code(`${PERFORMANCE}/performance-center.tsx`)
    assert.equal((tabs.match(/<DatePicker/g) ?? []).length, 6, 'goals (2), appraisal, compensation, bonus, the calibration session\'s day')
    assert.equal((center.match(/<DatePicker/g) ?? []).length, 3, 'the shared labelled date, the bulk bar, the launch dialog')
    assert.equal((center.match(/<LabelledDate/g) ?? []).length, 6, 'the six dates of a review cycle')
  })
})

describe('the Goals dialog', () => {
  const GOAL = {
    id: 4, title: 'Ship the roadmap', description: null, category: 'kra', category_label: 'KRA', weightage: 20, metric: null, target_value: null, achieved_value: null, unit: null, progress: 40,
    status: 'active', status_label: 'In Progress', start_date: '2026-12-01', start_label: '01 Dec 2026', due_date: '2026-12-31', due_label: '31 Dec 2026', is_overdue: false, self_rating: null,
    manager_rating: null, manager_comments: null, user_id: 7, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-7', department_id: null, department: null, cycle_id: 3, cycle: 'Half 2026', review_id: null,
  }
  const OPTIONS = {
    cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], goal_categories: [{ value: 'kra', label: 'KRA' }], recommendations: [], decision_statuses: [],
    employees: [{ value: '7', label: 'Asha Rao', employee_no: 'E-7', department_id: null }],
  }

  async function openGoal(goal: Record<string, unknown>) {
    const screen = await screenKit({
      pathname: '/module/talent-management/performance-reviews-and-appraisals',
      respond: (call: Call) => (call.path.includes('/field-settings/resolve/')
        ? { success: true, message: 'ok', data: { entity: 's_performance_goals', surface: 'edit', can_manage: false, fields: [] } }
        : undefined),
    })
    active = screen
    const { GoalsTab } = await import('../../components/domain/talent/performance/performance-tabs')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const updates: Array<{ id: number; payload: Record<string, unknown> }> = []
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
    const tab = screen.k.h(GoalsTab, {
      goals: [goal], summary: null, pagination: { page: 1, per_page: 25, total: 1, last_page: 1 }, loading: false, error: null, retry: () => undefined, options: OPTIONS,
      filters: { search: '', department_id: 'all', category: 'all', goal_status: 'all', sort_by: 'due_date', sort_dir: 'asc' as const, page: 1, per_page: 25 }, onFilterChange: () => undefined,
      onCreate: async () => ({ ok: true, message: 'ok' }),
      onUpdate: async (id: number, payload: Record<string, unknown>) => { updates.push({ id, payload }); return { ok: true, message: 'ok' } },
      onDelete: () => undefined, saving: false, cycleId: '3',
    } as never)
    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, tab), 80)
    const { k } = screen
    await k.click(k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(k, 3)
    await k.click(k.all('button').find((candidate) => textOf(candidate) === 'Edit goal')!)
    await settle(k, 10, 20)
    return { k, updates }
  }

  it('shows the dates a goal already has in the picker, and sends them back as they were when they are not touched', async () => {
    const { k, updates } = await openGoal(GOAL)

    assert.match(textOf(dateOf(k, 'Start date')), /December 1st, 2026/)
    assert.match(textOf(dateOf(k, 'Due date')), /December 31st, 2026/)
    await k.click(k.all('button').find((candidate) => textOf(candidate) === 'Save Goal')!)
    await settle(k, 6)

    assert.equal(updates.length, 1)
    assert.equal(updates[0].payload.start_date, '2026-12-01')
    assert.equal(updates[0].payload.due_date, '2026-12-31')
  })

  it('sends a day that is picked as "YYYY-MM-DD", the day that was chosen and no other', async () => {
    const { k, updates } = await openGoal(GOAL)
    await pickDay(k, dateOf(k, 'Due date'), '2026-12-20')

    assert.match(textOf(dateOf(k, 'Due date')), /December 20th, 2026/, 'the picker shows what was chosen')
    await k.click(k.all('button').find((candidate) => textOf(candidate) === 'Save Goal')!)
    await settle(k, 6)

    assert.equal(updates.length, 1)
    assert.equal(updates[0].payload.due_date, '2026-12-20')
    assert.equal(updates[0].payload.start_date, '2026-12-01', 'the other date is as it was')
  })

  it('sends a goal with no dates as null, as it always did', async () => {
    const { k, updates } = await openGoal({ ...GOAL, start_date: null, due_date: null })

    assert.match(textOf(dateOf(k, 'Start date')), /Pick a date/)
    await k.click(k.all('button').find((candidate) => textOf(candidate) === 'Save Goal')!)
    await settle(k, 6)

    assert.equal(updates[0].payload.start_date, null)
    assert.equal(updates[0].payload.due_date, null)
  })
})

describe('the Performance centre\'s own dialogs', () => {
  async function mountFrom<P extends Record<string, unknown>>(name: 'CreateCycleDialog' | 'LaunchDialog' | 'BulkActionsBar', props: P) {
    const screen = await screenKit({ pathname: '/module/talent-management/performance-reviews-and-appraisals' })
    active = screen
    const center = await import('../../components/domain/talent/performance/performance-center') as Record<string, unknown>
    const Component = center[name]
    assert.equal(typeof Component, 'function', `${name} is exported for the test`)
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(Component as never, props as never)), 60)
    await settle(screen.k, 6, 20)
    return screen.k
  }

  it('Create review cycle: six dates, each sent as the day that was picked', async () => {
    const submitted: Array<{ payload: Record<string, unknown>; launchNow: boolean }> = []
    const k = await mountFrom('CreateCycleDialog', {
      open: true, cycleTypes: [{ value: 'annual', label: 'Annual' }], defaultPoints: 5, saving: false, onClose: () => undefined,
      onSubmit: (payload: Record<string, unknown>, launchNow: boolean) => { submitted.push({ payload, launchNow }) },
    })
    await typeInto(k, k.all('[role="dialog"] input').find((candidate) => (candidate.getAttribute('placeholder') ?? '').startsWith('e.g. FY')) as HTMLInputElement, 'FY 2027 Annual')
    const days: Record<string, [string, number]> = {
      'Period start': ['period_start', 2], 'Period end': ['period_end', 28], 'Self review due': ['self_review_due', 5], 'Manager review due': ['manager_review_due', 10],
      'Calibration due': ['calibration_due', 15], 'Final review due': ['final_review_due', 20],
    }
    for (const [label, [, day]] of Object.entries(days)) {
      await pickDay(k, dateOf(k, label), thisMonthDay(day))
      assert.doesNotMatch(textOf(dateOf(k, label)), /Pick a date/, `${label} shows the day that was chosen`)
    }
    await k.click(k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Create & Launch')!)
    await settle(k, 6)

    assert.equal(submitted.length, 1)
    for (const [, [field, day]] of Object.entries(days)) assert.equal(submitted[0].payload[field], thisMonthDay(day), field)
  })

  it('Create review cycle: dates left empty are sent as null, and a period that ends before it starts is still refused', async () => {
    const submitted: Array<Record<string, unknown>> = []
    const k = await mountFrom('CreateCycleDialog', {
      open: true, cycleTypes: [{ value: 'annual', label: 'Annual' }], defaultPoints: 5, saving: false, onClose: () => undefined,
      onSubmit: (payload: Record<string, unknown>) => { submitted.push(payload) },
    })
    await typeInto(k, k.all('[role="dialog"] input').find((candidate) => (candidate.getAttribute('placeholder') ?? '').startsWith('e.g. FY')) as HTMLInputElement, 'FY 2027 Annual')
    await pickDay(k, dateOf(k, 'Period start'), thisMonthDay(20))
    await pickDay(k, dateOf(k, 'Period end'), thisMonthDay(5))
    await k.click(k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Create & Launch')!)
    await settle(k, 6)
    assert.equal(submitted.length, 0, 'nothing was sent')
    assert.match(textOf(k.one('[role="dialog"]')), /The period end must be on or after the period start\./)

    await pickDay(k, dateOf(k, 'Period end'), thisMonthDay(25))
    await k.click(k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Create & Launch')!)
    await settle(k, 6)
    assert.equal(submitted.length, 1)
    assert.equal(submitted[0].period_start, thisMonthDay(20))
    assert.equal(submitted[0].self_review_due, null)
    assert.equal(submitted[0].final_review_due, null)
  })

  it('Launch reviews: the due date is sent as the day that was picked, and as null when it is left blank', async () => {
    const sent: Array<Record<string, unknown>> = []
    const props = { open: true, cycleName: 'FY 2027 Annual', departments: [], employees: [], saving: false, onClose: () => undefined, onSubmit: (payload: Record<string, unknown>) => { sent.push(payload) } }
    const k = await mountFrom('LaunchDialog', props)
    await k.click(k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Launch Reviews')!)
    await settle(k, 4)
    assert.equal(sent[0].due_date, null, 'blank is null')

    await pickDay(k, dateOf(k, 'Due date'), thisMonthDay(12))
    await k.click(k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Launch Reviews')!)
    await settle(k, 4)
    assert.equal(sent[1].due_date, thisMonthDay(12))
  })

  it('the bulk "Set due date" bar: sends the picked day with the action, and does nothing without one', async () => {
    const runs: Array<{ action: string; extra: unknown }> = []
    const k = await mountFrom('BulkActionsBar', { selectedIds: [1, 2], managers: [], stages: [], saving: false, onRun: (action: string, extra?: unknown) => { runs.push({ action, extra }) } })
    const bulk = k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Bulk action')
    assert.ok(bulk, 'the action choice is drawn')
    await k.click(bulk)
    await settle(k, 4)
    const option = k.all('[role="option"]').find((candidate) => textOf(candidate) === 'Set due date')
    assert.ok(option, 'Set due date is offered')
    await k.act(async () => { option.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(k, 8, 40)

    const apply = () => k.all('button').find((candidate) => textOf(candidate) === 'Apply')!
    await k.click(apply())
    assert.equal(runs.length, 0, 'no day, nothing sent')
    const trigger = k.all('button').find((candidate) => textOf(candidate) === 'New due date')
    assert.ok(trigger, 'the picker asks for the new due date')
    await pickDay(k, trigger, thisMonthDay(18))
    await k.click(apply())
    assert.deepEqual(runs, [{ action: 'set_due_date', extra: { due_date: thisMonthDay(18) } }])
  })
})
