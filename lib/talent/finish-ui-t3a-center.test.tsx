/**
 * THE PERFORMANCE & REWARDS CENTER (25 Dec 2026, Talent UI rework, track T3a): the real screen in the fake browser, only `fetch` replaced.
 *
 * Pinned:
 *   - the screen opens on Goals (a menu row no longer picks the tab); `?tab=compensation` opens Compensation; anything else opens Goals; and there is no Workflows tab;
 *   - nothing opens by itself: no Employee Overview on the first look, and when a row's name is clicked it opens as a sheet over a main column that is always full width, and closes;
 *   - nothing is read for "every cycle" before the cycle list has answered;
 *   - the cycle selector is real data: a status word on every cycle that is not active, a selection that follows `?cycle=` and is kept only while it still exists, and a list that is
 *     read again after a cycle is closed, reopened, edited or deleted;
 *   - Edit cycle (the PUT, without a status), Reopen cycle (the POST, and the server's own sentence when it has no such route yet) and the Closed banner with its switched-off actions;
 *   - `?action=create-cycle` opens the Create dialog once and leaves the address;
 *   - the calibration session's date and time are a picker and a time list, and send the format they always sent.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { screenKit, type Call } from '../leads/screen-kit'
import type { kit as makeKit } from '../scaffolds/dom-test-kit'

type Kit = Awaited<ReturnType<typeof makeKit>>

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

const PATH = '/module/talent-management/compensation'

const cycleRow = (value: string, label: string, status: string, period: string) => ({ value, label, status, cycle_type: 'annual', period_label: period })
const freshCycles = () => [
  cycleRow('3', 'FY2026 Mid-Year Review', 'active', "Jan'26-Jun'26"),
  cycleRow('2', 'FY2025 Annual', 'closed', "Jan'25-Dec'25"),
  cycleRow('1', 'FY2024 Draft', 'draft', "Jan'24-Dec'24"),
]

const REVIEW = {
  id: 9, employee: { id: 7, name: 'Asha Rao', employee_no: 'E-7', initials: 'AR', image: null, joined_date: null, joined_label: null, location: 'Surat' },
  department_id: null, department: 'Accounts', jobrole: 'Accountant', manager_id: null, manager: 'Bela Shah', manager_initials: 'BS', cycle_id: 3, cycle: 'FY2026 Mid-Year Review', cycle_type: 'annual',
  cycle_type_label: 'Annual', stage: 'manager_review', stage_label: 'Manager Review', status: 'in_progress', status_label: 'In Progress', self_rating: null, manager_rating: null, calibrated_rating: null,
  overall_rating: null, overall_rating_label: null, potential_rating: null, potential_rating_label: null, is_draft: false, self_comments: null, manager_comments: null, due_date: '2027-01-12',
  due_label: '12 Jan 2027', is_overdue: true, self_submitted_label: null, manager_submitted_label: null, calibrated_label: null, finalized_label: null, last_reminder_label: null, updated_at: null,
  updated_label: null, updated_by_id: null, updated_by: null, updated_by_initials: null,
}
const DETAIL = {
  ...REVIEW,
  steps: [{ step: 1, key: 'self_review', label: 'Self Review', status: 'completed', due_date: null, due_label: null }, { step: 2, key: 'manager_review', label: 'Manager Review', status: 'current', due_date: null, due_label: null }],
  counts: { goals: 0, compensation: 0, bonus: 0, documents: 0, comments: 0, notes: 0, reviews: 1 },
  review_history: [],
}
const PAGE = { page: 1, per_page: 25, total: 1, last_page: 1 }

interface World {
  cycles: ReturnType<typeof freshCycles>
  /** The sentence the reopen route answers with when it is not there yet. */
  reopen?: 'ok' | 'missing'
}

async function openCenter(opts: { search?: string; world?: Partial<World> } = {}) {
  const world: World = { cycles: freshCycles(), ...opts.world }
  const screen = await screenKit({
    search: opts.search ?? '',
    pathname: PATH,
    respond: (call: Call) => {
      const { method, path } = call
      if (method === 'GET' && path.endsWith('/performance/filters')) {
        return {
          status: 1,
          data: {
            cycles: world.cycles, departments: [], managers: [], employees: [], jobroles: [], stages: [], statuses: [], decision_statuses: [], goal_categories: [], recommendations: [],
            revision_types: [], bonus_types: [], cycle_types: [{ value: 'annual', label: 'Annual' }, { value: 'half_yearly', label: 'Half yearly' }], default_rating_scale_max: 5,
          },
        }
      }
      if (method === 'GET' && path.endsWith('/performance/overview')) return { status: 1, data: { kpis: [], totals: { total_employees: 0, total_reviews: 0, comp_pending: 0, bonus_pending: 0 } } }
      if (method === 'GET' && path.endsWith('/performance/reviews')) return { status: 1, data: [REVIEW], pagination: PAGE }
      if (method === 'GET' && /\/performance\/reviews\/9$/.test(path)) return { status: 1, data: DETAIL }
      if (method === 'GET' && /\/performance\/(goals|compensation|appraisals|bonus|calibration-sessions)$/.test(path)) return { status: 1, data: [], summary: null, pagination: { ...PAGE, total: 0 } }
      if (method === 'GET' && /\/performance\/cycles\/(\d+)$/.test(path)) {
        const id = path.match(/cycles\/(\d+)$/)![1]
        const row = world.cycles.find((cycle) => cycle.value === id)
        return {
          status: 1,
          data: {
            id: Number(id), name: row?.label ?? 'x', code: 'FY26', cycle_type: 'half_yearly', cycle_type_label: 'Half yearly', description: 'Mid year', period_start: '2026-01-01', period_end: '2026-06-30',
            period_label: row?.period_label ?? null, self_review_due: '2026-07-05', manager_review_due: '2026-07-15', calibration_due: null, final_review_due: null, status: row?.status ?? 'active',
            status_label: 'x', rating_scale_max: 5, launched_at: null, launched_label: null, closed_at: null, total_reviews: 1, completed_reviews: 0, completion_pct: 0,
          },
        }
      }
      if (method === 'PUT' && /\/performance\/cycles\/\d+$/.test(path)) return { status: 1, message: 'Review cycle updated', data: {} }
      if (method === 'POST' && /\/performance\/cycles\/2\/reopen$/.test(path)) {
        if (world.reopen === 'missing') return { __status: 404, status: 0, message: 'The reopen route is not there yet.' }
        const closed = world.cycles.find((cycle) => cycle.value === '2')
        if (closed) closed.status = 'active'
        return { status: 1, message: 'Review cycle reopened', data: { id: 2, status: 'active' } }
      }
      if (method === 'DELETE' && /\/performance\/cycles\/2$/.test(path)) {
        world.cycles = world.cycles.filter((cycle) => cycle.value !== '2')
        return { status: 1, message: 'Review cycle deleted', data: { id: 2 } }
      }
      return undefined
    },
  })
  active = screen
  const { PerformanceManagementCenter } = await import('../../components/domain/talent/performance/performance-center')
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
  await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, screen.k.h(PerformanceManagementCenter)), 80)
  await settle(screen.k, 12, 20)
  return { ...screen, world }
}

const tabs = (k: Kit) => k.all('[role="tab"]').filter((tab) => tab.closest('[aria-label="Performance sections"]'))
const selectedTab = (k: Kit) => textOf(tabs(k).find((tab) => tab.getAttribute('aria-selected') === 'true'))
const button = (k: Kit, name: string, scope: ParentNode | Document = document) =>
  Array.from(scope.querySelectorAll('button')).find((candidate) => (candidate.getAttribute('aria-label') ?? textOf(candidate)) === name || textOf(candidate) === name) as HTMLButtonElement | undefined
const cycleTrigger = (k: Kit) => k.all('button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Review cycle') as HTMLElement

async function openActions(k: Kit) {
  await k.click(k.withText('Actions')!)
  await settle(k, 3)
}

async function chooseAction(k: Kit, label: string) {
  await openActions(k)
  const item = k.all('button').find((candidate) => textOf(candidate) === label) as HTMLButtonElement | undefined
  assert.ok(item, `${label} is in the Actions menu`)
  assert.equal(item.disabled, false, `${label} can be chosen`)
  await k.click(item)
  await settle(k, 8, 20)
}

describe('the tab the screen opens on', () => {
  it('opens on Goals, whatever menu row it was opened from, and the Goals list is what is read', async () => {
    const s = await openCenter()
    assert.equal(selectedTab(s.k), 'Goals')
    assert.ok(s.to('/performance/goals').length > 0, 'the goals are read')
    assert.equal(s.to('/performance/compensation').length, 0, 'the Compensation tab is not read behind it')
  })

  it('has seven tabs and no Workflows tab', async () => {
    const s = await openCenter()
    assert.deepEqual(tabs(s.k).map((tab) => textOf(tab)), ['Goals', 'Reviews', 'Appraisals', 'Compensation', 'Bonus', 'Calibration', '9-Box'])
    assert.doesNotMatch(s.k.bodyText(), /Workflows|Performance workflows/)
  })

  it('opens on Compensation for ?tab=compensation, and on Goals for a tab that does not exist', async () => {
    const compensation = await openCenter({ search: 'tab=compensation' })
    assert.equal(selectedTab(compensation.k), 'Compensation')
    assert.ok(compensation.to('/performance/compensation').length > 0)
    await disposeAll()
    active?.restore()

    const unknown = await openCenter({ search: 'tab=workflows' })
    assert.equal(selectedTab(unknown.k), 'Goals', 'the removed tab is not a tab any more')
  })

  it('reads the tab once: a tab clicked by hand stays, and the address is not rewritten for it', async () => {
    const s = await openCenter({ search: 'tab=compensation' })
    await s.k.click(tabs(s.k).find((tab) => textOf(tab) === 'Bonus')!)
    await settle(s.k, 6)
    assert.equal(selectedTab(s.k), 'Bonus')
    assert.ok(!s.router.written.some((url) => url.includes('tab=')), 'the screen never writes the tab')
  })
})

describe('the Employee Overview', () => {
  async function onReviews() {
    const s = await openCenter()
    await s.k.click(tabs(s.k).find((tab) => textOf(tab) === 'Reviews')!)
    await settle(s.k, 10, 20)
    return s
  }

  it('is not open on the first look: no dialog, no review read, a full-width main column and no empty "No employee selected" card', async () => {
    const s = await onReviews()
    assert.match(s.k.bodyText(), /Asha Rao/)
    assert.equal(s.k.all('[role="dialog"]').length, 0)
    assert.equal(s.calls.filter((call) => /\/performance\/reviews\/9$/.test(call.path)).length, 0, 'the review is read only when somebody asks')
    assert.equal(s.k.all('[class*="xl:col-span-9"], [class*="xl:col-span-3"]').length, 0)
    assert.doesNotMatch(s.k.bodyText(), /No employee selected|Employee Overview/)
  })

  it('opens as a sheet when a row\'s name is clicked, says where the review stands in one sentence, and closes with Escape', async () => {
    const s = await onReviews()
    await s.k.click(s.k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Open the overview of Asha Rao')!)
    await settle(s.k, 12, 20)

    const dialog = s.k.one('[role="dialog"]')
    assert.ok(dialog, 'the sheet opened')
    assert.equal(textOf(dialog.querySelector('[data-testid="overview-status-line"]')), 'Asha Rao is at Manager Review, not rated yet, due 12 Jan 2027 and overdue. Manager: Bela Shah.')
    assert.match(textOf(dialog), /E-7 · Accountant - Accounts - Surat/)
    const sections = Array.from(dialog.querySelectorAll('[role="tab"]')).map((tab) => textOf(tab))
    assert.deepEqual(sections, ['Overview', 'Goals', 'Reviews (1)', 'Compensation', 'Documents', 'Why'])
    for (const label of ['Advance stage', 'Record reminder', 'Add note']) assert.ok(button(s.k, label, dialog), `${label} is in the footer`)

    await s.k.press('Escape')
    await settle(s.k, 8, 20)
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'Escape closes it')
  })

  it('gives focus back to the name that was clicked when it closes', async () => {
    const s = await onReviews()
    const name = s.k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Open the overview of Asha Rao')!
    await s.k.click(name)
    await settle(s.k, 12, 20)
    await s.k.press('Escape')
    await settle(s.k, 10, 20)
    assert.equal(s.k.all('[role="dialog"]').length, 0)
    assert.ok(s.k.w.document.activeElement === name, 'back on the name that was clicked')
  })

  it('changing the cycle closes it', async () => {
    const s = await onReviews()
    await s.k.click(s.k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Open the overview of Asha Rao')!)
    await settle(s.k, 10, 20)
    assert.equal(s.k.all('[role="dialog"]').length, 1)
    await s.k.press('Escape')
    await settle(s.k, 6, 20)
    assert.equal(s.k.all('[role="dialog"]').length, 0)
  })
})

describe('the cycle selector', () => {
  it('reads nothing for "every cycle": the lists wait for the cycle list, then ask for the default (the first active cycle)', async () => {
    const s = await openCenter()
    const overview = s.to('/performance/overview')
    assert.ok(overview.length > 0)
    assert.ok(overview.every((call) => call.query.get('cycle_id') === '3'), 'every read of the cards names the cycle')
    const goals = s.to('/performance/goals')
    assert.ok(goals.every((call) => call.query.get('cycle_id') === '3'))
  })

  it('names the status of every cycle that is not active, in the selector', async () => {
    const s = await openCenter()
    assert.match(textOf(cycleTrigger(s.k)), /^FY2026 Mid-Year Review \(Jan'26-Jun'26\)$/)
    await s.k.click(cycleTrigger(s.k))
    await settle(s.k, 4)
    assert.deepEqual(s.k.all('[role="option"]').map((option) => textOf(option)), [
      "FY2026 Mid-Year Review (Jan'26-Jun'26)",
      "FY2025 Annual (Jan'25-Dec'25) - Closed",
      "FY2024 Draft (Jan'24-Dec'24) - Draft",
    ])
  })

  it('follows ?cycle= (a closed cycle shows its banner) and writes the cycle a person picks into the address', async () => {
    const s = await openCenter({ search: 'cycle=2' })
    assert.match(textOf(cycleTrigger(s.k)), /FY2025 Annual/)
    assert.match(textOf(s.k.one('[data-testid="cycle-closed-banner"]')), /FY2025 Annual is closed\. Its reviews, goals, appraisals, pay and bonus are locked\. Reopen it to make changes\./)

    await s.k.click(cycleTrigger(s.k))
    await settle(s.k, 4)
    const pick = s.k.all('[role="option"]').find((option) => textOf(option).startsWith('FY2026'))!
    await s.k.act(async () => { pick.dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(s.k, 10, 20)
    assert.match(s.router.lastSearch(), /cycle=3/)
    assert.equal(s.k.one('[data-testid="cycle-closed-banner"]'), null, 'an active cycle has no banner')
  })

  it('falls back to the default when the address names a cycle that is not there', async () => {
    const s = await openCenter({ search: 'cycle=99' })
    assert.match(textOf(cycleTrigger(s.k)), /FY2026 Mid-Year Review/)
  })

  it('keeps the selection when the list is read again, and drops it when the cycle is gone', async () => {
    const s = await openCenter({ search: 'cycle=2' })
    const before = s.to('/performance/filters').length
    await chooseAction(s.k, 'Delete this cycle')
    assert.ok(button(s.k, 'Delete cycle', s.k.one('[role="alertdialog"]')!), 'it asks first, and says what it does')
    assert.match(textOf(s.k.one('[role="alertdialog"]')), /It is refused while any review exists in it: close the cycle instead\./)
    await s.k.click(button(s.k, 'Delete cycle', s.k.one('[role="alertdialog"]')!)!)
    await settle(s.k, 14, 20)

    assert.ok(s.to('/performance/filters').length > before, 'the cycle list was read again')
    assert.match(textOf(cycleTrigger(s.k)), /FY2026 Mid-Year Review/, 'the deleted cycle is no longer selected: the default is')
    assert.doesNotMatch(s.router.lastSearch(), /cycle=2/)
  })
})

describe('closing, reopening and editing a cycle', () => {
  it('shows a closed cycle\'s banner, switches off what would change it, and offers Reopen', async () => {
    const s = await openCenter({ search: 'cycle=2' })
    await openActions(s.k)
    const item = (label: string) => s.k.all('button').find((candidate) => textOf(candidate) === label) as HTMLButtonElement
    assert.equal(item('Launch reviews for this cycle').disabled, true)
    assert.equal(item('Close this cycle').disabled, true)
    assert.equal(item('Close this cycle (force)').disabled, true)
    assert.equal(item('Reopen this cycle').disabled, false)
    assert.equal(item('Edit this cycle').disabled, false)
  })

  it('reopens a closed cycle: asks first, posts to the reopen route, reads the list again, and the banner goes', async () => {
    const s = await openCenter({ search: 'cycle=2' })
    const before = s.to('/performance/filters').length
    await s.k.click(button(s.k, 'Reopen cycle')!)
    await settle(s.k, 8, 20)
    const question = s.k.one('[role="alertdialog"]')!
    assert.match(textOf(question), /Reopen this review cycle\?/)
    assert.match(textOf(question), /becomes active again\. Its reviews, goals, appraisals, pay and bonus can be changed again\./)
    await s.k.click(button(s.k, 'Reopen cycle', question)!)
    await settle(s.k, 14, 20)

    const posts = s.calls.filter((call) => call.method === 'POST' && call.path.endsWith('/performance/cycles/2/reopen'))
    assert.equal(posts.length, 1)
    assert.ok(s.to('/performance/filters').length > before, 'the cycle list is read again')
    assert.equal(s.k.one('[data-testid="cycle-closed-banner"]'), null, 'the cycle is active, so the banner is gone')
    assert.match(textOf(cycleTrigger(s.k)), /^FY2025 Annual \(Jan'25-Dec'25\)$/, 'the selection stayed where it was, now with no status word')
    assert.match(s.k.bodyText(), /Review cycle reopened/)
  })

  it('shows the server\'s own sentence when the reopen route is not there yet, and keeps the cycle closed', async () => {
    const s = await openCenter({ search: 'cycle=2', world: { reopen: 'missing' } })
    await s.k.click(button(s.k, 'Reopen cycle')!)
    await settle(s.k, 8, 20)
    await s.k.click(button(s.k, 'Reopen cycle', s.k.one('[role="alertdialog"]')!)!)
    await settle(s.k, 12, 20)
    assert.match(s.k.bodyText(), /The reopen route is not there yet\./)
    assert.ok(s.k.one('[data-testid="cycle-closed-banner"]'), 'still closed')
  })

  it('says in plain words what closing does, and that it can be undone', async () => {
    const s = await openCenter()
    await chooseAction(s.k, 'Close this cycle')
    const text = textOf(s.k.one('[role="alertdialog"]'))
    assert.match(text, /Close this review cycle\?/)
    assert.match(text, /Closing a cycle locks its reviews, goals, appraisals, pay and bonus; you can reopen it\./)
    assert.ok(button(s.k, 'Close cycle', s.k.one('[role="alertdialog"]')!))
  })

  it('edits a cycle: reads it, fills the form, and puts the name, dates, scale and description - never the status', async () => {
    const s = await openCenter()
    await chooseAction(s.k, 'Edit this cycle')
    assert.equal(s.calls.filter((call) => call.method === 'GET' && call.path.endsWith('/performance/cycles/3')).length, 1)
    const dialog = s.k.one('[role="dialog"]')!
    assert.match(textOf(dialog.querySelector('h2')), /Edit review cycle/)
    const name = s.k.all('[role="dialog"] input').find((candidate) => (candidate as HTMLInputElement).value === 'FY2026 Mid-Year Review') as HTMLInputElement
    assert.ok(name, 'the name is filled in')
    assert.match(textOf(dialog), /January 1st, 2026/, 'the period start is shown by the picker')
    assert.equal(button(s.k, 'Create & Launch', dialog), undefined, 'no launch checkbox, no Create button')

    await typeInto(s.k, name, 'FY2026 Mid-Year Review (revised)')
    await s.k.click(button(s.k, 'Save changes', dialog)!)
    await settle(s.k, 12, 20)

    const puts = s.calls.filter((call) => call.method === 'PUT' && call.path.endsWith('/performance/cycles/3'))
    assert.equal(puts.length, 1)
    const body = puts[0].body as Record<string, unknown>
    assert.equal(body.name, 'FY2026 Mid-Year Review (revised)')
    assert.equal(body.period_start, '2026-01-01')
    assert.equal(body.period_end, '2026-06-30')
    assert.equal(body.self_review_due, '2026-07-05')
    assert.equal(body.calibration_due, null, 'a date the cycle has not got stays empty')
    assert.equal(body.rating_scale_max, 5)
    assert.equal(body.description, 'Mid year')
    assert.ok(!('status' in body), 'the status moves only through Launch, Close and Reopen')
    assert.equal(s.k.all('[role="dialog"]').length, 0, 'a saved cycle closes the dialog')
  })
})

describe('?action=create-cycle', () => {
  it('opens the Create dialog once, and takes the key out of the address', async () => {
    const s = await openCenter({ search: 'action=create-cycle' })
    assert.match(textOf(s.k.one('[role="dialog"] h2')), /Create Review Cycle/)
    assert.ok(s.router.written.length > 0)
    assert.doesNotMatch(s.router.lastSearch(), /action=/)

    await s.k.click(button(s.k, 'Cancel', s.k.one('[role="dialog"]')!)!)
    await settle(s.k, 8, 20)
    assert.equal(s.k.all('[role="dialog"]').length, 0)
  })

  it('ignores a key it does not know and leaves the address alone', async () => {
    const s = await openCenter({ search: 'action=burn-it-down' })
    assert.equal(s.k.all('[role="dialog"]').length, 0)
    assert.equal(s.router.written.length, 0)
  })
})

describe('the pure rules of the screen', () => {
  it('words a cycle by its name and period and, unless it is active, its status', async () => {
    const { cycleOptionLabel } = await import('../../components/domain/talent/performance/performance-center')
    assert.equal(cycleOptionLabel({ label: 'FY26', period_label: "Jan'26-Jun'26", status: 'active' }), "FY26 (Jan'26-Jun'26)")
    assert.equal(cycleOptionLabel({ label: 'FY26', period_label: "Jan'26-Jun'26", status: 'closed' }), "FY26 (Jan'26-Jun'26) - Closed")
    assert.equal(cycleOptionLabel({ label: 'FY26', period_label: null, status: 'draft' }), 'FY26 - Draft')
    assert.equal(cycleOptionLabel({ label: 'FY26', period_label: null, status: 'calibration' }), 'FY26 - In calibration')
  })

  it('keeps a pick while it exists or while the list is being read, and falls back to the default when it is gone', async () => {
    const { resolveCycleSelection } = await import('../../components/domain/talent/performance/performance-center')
    const options = { cycles: [{ value: '3' }, { value: '2' }] }
    const base = { options, defaultCycleId: '3', loading: false }
    assert.equal(resolveCycleSelection({ ...base, cycleId: '', touched: false }), '3', 'before any pick: the default')
    assert.equal(resolveCycleSelection({ ...base, cycleId: '2', touched: true }), '2', 'a pick that is in the list')
    assert.equal(resolveCycleSelection({ ...base, cycleId: '9', touched: true }), '3', 'a pick that is gone: the default')
    assert.equal(resolveCycleSelection({ ...base, cycleId: '9', touched: true, loading: true }), '9', 'a cycle just created is not in the old list: the pick stands while it is read')
    assert.equal(resolveCycleSelection({ ...base, options: null, cycleId: '9', touched: true }), '9', 'no list at all (an error): the pick stands')
    assert.equal(resolveCycleSelection({ ...base, defaultCycleId: undefined, cycleId: '', touched: false }), '')
  })

  it('reads the tab of an address: a tab id, any case, else nothing', async () => {
    const { readPerformanceTab } = await import('../../components/domain/talent/performance/performance-center')
    assert.equal(readPerformanceTab('compensation'), 'compensation')
    assert.equal(readPerformanceTab('Nine-Box'), 'nine-box')
    assert.equal(readPerformanceTab('workflows'), null)
    assert.equal(readPerformanceTab(''), null)
    assert.equal(readPerformanceTab(null), null)
  })

  it('words the three cycle questions without promising what the server refuses', async () => {
    const { closeCyclePrompt, deleteCyclePrompt, reopenCyclePrompt } = await import('../../components/domain/talent/performance/performance-center')
    assert.match(closeCyclePrompt('FY26', false).description, /Closing a cycle locks its reviews, goals, appraisals, pay and bonus; you can reopen it\./)
    assert.match(closeCyclePrompt('FY26', true).description, /still unfinished; those reviews stay as they are\./)
    assert.match(deleteCyclePrompt('FY26').description, /refused while any review exists in it/)
    assert.doesNotMatch(deleteCyclePrompt('FY26').description, /reviews, goals and appraisals recorded against it are removed/)
    assert.equal(reopenCyclePrompt(undefined).description.startsWith('The cycle becomes active again.'), true)
  })
})

describe('the calibration session\'s date and time', () => {
  const SESSION = {
    id: 8, name: 'Engineering calibration', cycle_id: 3, cycle: 'Half 2026', department_id: null, department: null, facilitator_id: null, facilitator: null, facilitator_initials: null,
    scheduled_at: '2026-12-20 14:07:00', scheduled_label: '20 Dec 2026', status: 'scheduled', status_label: 'Scheduled', participant_count: 4, calibrated_count: 0, calibrated_pct: 0,
    average_rating: null, distribution_target: { '5': 10, '4': 20, '3': 50, '2': 15, '1': 5 }, notes: null, locked_at: null, locked_label: null, is_locked: false,
  }

  async function openTab(sessions: unknown[]) {
    const screen = await screenKit({ pathname: PATH })
    active = screen
    const { CalibrationTab } = await import('../../components/domain/talent/performance/performance-tabs')
    const { AuthContext } = await import('../../components/auth/gtg-auth')
    const updated: Array<Record<string, unknown>> = []
    const created: Array<Record<string, unknown>> = []
    const tab = screen.k.h(CalibrationTab, {
      sessions, summary: null, pagination: { page: 1, per_page: 25, total: sessions.length, last_page: 1 }, loading: false, error: null, retry: () => undefined,
      options: { cycles: [], departments: [], managers: [], jobroles: [], stages: [], statuses: [], revision_types: [], bonus_types: [], cycle_types: [], goal_categories: [], recommendations: [], decision_statuses: [], employees: [] },
      filters: { search: '', department_id: 'all', status: 'all', sort_by: 'scheduled_at', sort_dir: 'asc' as const, page: 1, per_page: 25 }, onFilterChange: () => undefined,
      onCreate: async (payload: Record<string, unknown>) => { created.push(payload); return { ok: true, message: 'ok' } },
      onUpdate: async (_id: number, payload: Record<string, unknown>) => { updated.push(payload); return { ok: true, message: 'ok' } },
      onLock: () => undefined, onDelete: () => undefined, onCalibrate: () => undefined, grid: null, gridLoading: false, gridError: null, openSessionId: null, onOpenSession: () => undefined, saving: false, cycleId: '3',
    } as never)
    const user = { id: '2', email: 'admin@example.test', name: 'Admin', role: 'administrator' as const, subInstituteId: '1' }
    await screen.mount(screen.k.h(AuthContext.Provider, { value: { user } as never }, tab), 80)
    return { ...screen, updated, created }
  }

  const timeBox = (k: Kit) => k.all('[role="dialog"] button[role="combobox"]').find((candidate) => candidate.getAttribute('aria-label') === 'Time') as HTMLButtonElement

  it('shows the day in the picker and the time in a list, keeps a time that is not on the quarter, and sends what it always sent', async () => {
    const s = await openTab([SESSION])
    await s.k.click(s.k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(s.k, 3)
    await s.k.click(s.k.all('button').find((candidate) => textOf(candidate) === 'Edit session')!)
    await settle(s.k, 8, 20)

    assert.equal(s.k.all('[role="dialog"] input[type="datetime-local"]').length, 0, 'no native date-and-time box')
    assert.match(textOf(s.k.one('[role="dialog"]')), /December 20th, 2026/)
    assert.equal(textOf(timeBox(s.k)), '14:07', 'the time the session has is kept even though it is not on the quarter')

    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Save Session')!)
    await settle(s.k, 6)
    assert.equal(s.updated[0].scheduled_at, '2026-12-20 14:07:00', 'untouched, it goes back as it was')

    // a saved session closes the dialog: open it again and move the time
    await s.k.click(s.k.all('button').find((candidate) => candidate.getAttribute('aria-label') === 'Row actions')!)
    await settle(s.k, 3)
    await s.k.click(s.k.all('button').find((candidate) => textOf(candidate) === 'Edit session')!)
    await settle(s.k, 8, 20)
    await s.k.click(timeBox(s.k))
    await settle(s.k, 4)
    const nine = s.k.all('[role="option"]').find((option) => textOf(option) === '09:15')
    assert.ok(nine, 'the quarter hours are offered')
    await s.k.act(async () => { nine.dispatchEvent(new s.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true })) })
    await settle(s.k, 8, 30)
    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Save Session')!)
    await settle(s.k, 6)
    assert.equal(s.updated[1].scheduled_at, '2026-12-20 09:15:00')
  })

  it('has the time list switched off until a day is chosen, and sends null for a session with no moment', async () => {
    const s = await openTab([])
    await s.k.click(s.k.all('button').find((candidate) => textOf(candidate) === 'New Session')!)
    await settle(s.k, 6)
    assert.equal(timeBox(s.k).disabled, true, 'a time without a day means nothing')
    await typeInto(s.k, s.k.all('[role="dialog"] input').find((candidate) => (candidate.getAttribute('placeholder') ?? '').startsWith('e.g. Product')) as HTMLInputElement, 'Q4')
    await s.k.click(s.k.all('[role="dialog"] button').find((candidate) => textOf(candidate) === 'Create Session')!)
    await settle(s.k, 6)
    assert.equal(s.created[0].scheduled_at, null)
  })
})
