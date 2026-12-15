import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { CommandCenterData } from '../../services/competency/command-center'
import { ANALYTICS, NO_CENTERS, payload } from './dashboard-fixtures'

/**
 * "WAITING FOR YOUR DECISION" (Track C, 15 Dec 2026).
 *
 * The Dashboard used to count only development plans waiting for the signed-in person (`my_approvals`); a competency or framework sent for approval was invisible there. The figure now sums
 * what the person can actually decide: competency and framework requests on the Approvals tab (only for the people who decide there, only the rows decided there) plus those plans.
 * Read in source: App\Http\Controllers\Api\Competency\ApprovalController::index (the queue; each list cut at 200 rows, `source: 'approval'` for a competency or framework and
 * `'mapping-review'` for a role-mapping review), routes/api.php (`subject:record_readers` reads the queue, `subject:record_owners` decides), and the Approvals tab (audit/approval-queue.tsx: `mayDecide = isHrAdmin`).
 */

afterEach(disposeAll)

async function load() {
  const k = await kit()
  const view = await import('../../components/domain/competency/cm-command-center-view')
  const service = await import('../../services/competency/command-center')
  const targets = await import('../../components/domain/competency/cm-dashboard-targets')
  return { k, view, service, targets }
}

type Kit = Awaited<ReturnType<typeof kit>>
const card = (k: Kit, id: string) => (k.one(`[data-testid="${id}"]`)?.textContent ?? '').replace(/\s+/g, ' ').trim()

async function mount(over: { data?: CommandCenterData; decisions?: { status: 'off' | 'loading' | 'ready' | 'error'; competency: number; capped: boolean } } = {}) {
  const k = await kit()
  const { CommandCenterView } = await import('../../components/domain/competency/cm-command-center-view')
  const opened: Array<{ link: string; query?: string; name?: string }> = []
  await k.render(k.h(CommandCenterView, {
    filters: {},
    onFilterChange: () => undefined,
    onReset: () => undefined,
    loading: false,
    error: null,
    onRetry: () => undefined,
    data: over.data ?? payload(),
    filterOptions: NO_CENTERS,
    notice: null,
    onDismissNotice: () => undefined,
    onOpen: (link: string, query?: string, name?: string) => { opened.push({ link, query, name }) },
    analytics: { status: 'ready', data: ANALYTICS, onRetry: () => undefined },
    decisions: over.decisions,
  }))
  return { k, opened }
}

const withPlanApprovals = (n: number): CommandCenterData => {
  const base = payload()
  return payload({ work_queues: base.work_queues.map((q) => (q.key === 'my_approvals' ? { ...q, count: n } : q)) })
}

describe('waiting for your decision - what is counted', () => {
  it('counts only the pending competency and framework requests; a role-mapping review, a decided request and nothing else is left out', async () => {
    const { service } = await load()
    const rows = [
      ...Array.from({ length: 3 }, () => ({ source: 'approval', status: 'pending' })),
      ...Array.from({ length: 2 }, () => ({ source: 'mapping-review', status: 'pending' })),
      { source: 'approval', status: 'approved' },
      { source: 'approval', status: 'rejected' },
    ]
    assert.deepEqual(service.competencyRequestsToDecide(rows), { count: 3, capped: false })
    assert.deepEqual(service.competencyRequestsToDecide([]), { count: 0, capped: false })
  })

  it('says "at least" when the server cut its list at 200 rather than claim an exact figure', async () => {
    const { service } = await load()
    assert.equal(service.APPROVAL_LIST_LIMIT, 200)
    const full = Array.from({ length: 200 }, () => ({ source: 'approval', status: 'pending' }))
    assert.deepEqual(service.competencyRequestsToDecide(full), { count: 200, capped: true })
    assert.equal(service.competencyRequestsToDecide(full.slice(1)).capped, false)
  })

  it('adds the competency requests to the plans waiting for the person, and names each part', async () => {
    const { view, targets } = await load()
    const both = view.decisionStat(2, { status: 'ready', competency: 3, capped: false })

    assert.equal(both.label, 'Waiting for your decision')
    assert.equal(both.value, '5')
    assert.equal(both.caption, '3 competency or framework requests · 2 development plans')
    assert.equal(both.target, targets.APPROVALS, 'with a request to decide, the card opens the Approvals tab')
    assert.deepEqual([targets.APPROVALS.link, targets.APPROVALS.query], ['/module/capability-intelligence/audit', '?tab=approvals'])
    assert.match(both.ariaLabel ?? '', /^Waiting for your decision: 5, 3 competency or framework requests · 2 development plans\. Open Approvals & Audit Trail$/)

    const one = view.decisionStat(1, { status: 'ready', competency: 1, capped: false })
    assert.equal(one.caption, '1 competency or framework request · 1 development plan')
  })

  it('a person with only plans to approve is sent to Development & Career Paths, where a plan is approved, not to a tab that does not hold it', async () => {
    const { view, targets } = await load()
    const plansOnly = view.decisionStat(2, { status: 'ready', competency: 0, capped: false })

    assert.equal(plansOnly.value, '2')
    assert.equal(plansOnly.caption, '2 development plans')
    assert.equal(plansOnly.target, targets.DEVELOPMENT)
  })

  it('does not count what the person cannot act on: somebody who does not decide competency requests has none counted, whatever the figure was handed', async () => {
    const { view } = await load()

    // 'off' is what the screen gives anybody outside administrator, HR manager and HR executive: the request is never made.
    const reader = view.decisionStat(0, { status: 'off', competency: 7, capped: false })
    assert.equal(reader.value, '0')
    assert.equal(reader.caption, 'Nothing is waiting for you')
    assert.equal(reader.target, null)

    // not counted before the answer arrives, or when it never does
    assert.equal(view.decisionStat(0, { status: 'loading', competency: 7, capped: false }).value, '0')
    assert.equal(view.decisionStat(0, { status: 'error', competency: 7, capped: false }).value, '0')
    // and an older caller that gives nothing at all counts the plans alone
    assert.equal(view.decisionStat(2, undefined).value, '2')
  })

  it('while the request is on its way the card is a placeholder; when it failed the card says it counted plans only', async () => {
    const { view } = await load()

    assert.equal(view.decisionStat(0, { status: 'loading', competency: 0, capped: false }).state, 'loading')
    const failed = view.decisionStat(1, { status: 'error', competency: 0, capped: false })
    assert.equal(failed.state, 'ready')
    assert.equal(failed.value, '1')
    assert.match(failed.note ?? '', /Competency requests could not be checked just now, so they are not counted here\./)
  })

  it('a capped count reads "200+" in the figure and in its sentence', async () => {
    const { view } = await load()
    const capped = view.decisionStat(1, { status: 'ready', competency: 200, capped: true })

    assert.equal(capped.value, '201+')
    assert.match(capped.caption, /^200\+ competency or framework requests · 1 development plan$/)
  })
})

describe('waiting for your decision - on the page', () => {
  it('the fourth figure is the sum, opens the Approvals tab, and the same requests are a row in "Do these next" that opens the same tab', async () => {
    const { k, opened } = await mount({ data: withPlanApprovals(1), decisions: { status: 'ready', competency: 3, capped: false } })

    assert.equal(card(k, 'kpi-decisions'), 'Waiting for your decision4' + '3 competency or framework requests · 1 development plan')
    await k.click(k.one('[data-testid="kpi-decisions"] button')!)
    assert.deepEqual(opened, [{ link: '/module/capability-intelligence/audit', query: '?tab=approvals', name: 'Approvals & Audit Trail' }])

    // the to-do list holds it right after the plan approval, and the first three are numbered
    const row = k.one('[data-action="competency_requests"]')
    assert.ok(row, 'the requests are a row in the list')
    assert.match(row?.textContent ?? '', /3 competency or framework requests are waiting for your decision.*Approve them, or send them back with a reason\./)
    await k.click(row!.querySelector('button')!)
    assert.deepEqual(opened[1], { link: '/module/capability-intelligence/audit', query: '?tab=approvals', name: 'Approvals & Audit Trail' })
  })

  it('the sentence under the title counts them too, so it agrees with the figure and the list', async () => {
    const without = await mount({ data: withPlanApprovals(0), decisions: { status: 'ready', competency: 0, capped: false } })
    assert.match(without.k.one('h1')?.nextElementSibling?.textContent ?? '', /and 4 things need you\.$/)
    await disposeAll()

    const withRequests = await mount({ data: withPlanApprovals(0), decisions: { status: 'ready', competency: 3, capped: false } })
    assert.match(withRequests.k.one('h1')?.nextElementSibling?.textContent ?? '', /and 5 things need you\.$/)
  })

  it('a person who does not decide sees the old figure exactly: plans only, no row about requests', async () => {
    const { k } = await mount({ data: withPlanApprovals(1), decisions: { status: 'off', competency: 0, capped: false } })

    assert.equal(card(k, 'kpi-decisions'), 'Waiting for your decision1' + '1 development plan')
    assert.equal(k.one('[data-action="competency_requests"]'), null)
    assert.ok(k.one('[data-action="my_approvals"]'), 'the plan approval is still a row')
  })

  it('nothing waiting: the figure is 0, says so, and is not a button', async () => {
    const { k } = await mount({ decisions: { status: 'ready', competency: 0, capped: false } })
    assert.equal(card(k, 'kpi-decisions'), 'Waiting for your decision0Nothing is waiting for you')
    assert.equal(k.all('[data-testid="kpi-decisions"] button').length, 0)
  })

  it('nextRows keeps an open assessment as information at the foot, never counted', async () => {
    const { view } = await load()
    const base = payload()
    const queues = base.work_queues.map((q) => ({ ...q, count: { open_assessments: 6, my_approvals: 1 }[q.key] ?? 0 }))
    const rows = view.nextRows((await import('../../lib/competency/dashboard-figures')).doNext(payload({ work_queues: queues })), { status: 'ready', competency: 2, capped: false })

    assert.deepEqual(rows.now.map((r) => r.key), ['my_approvals', 'competency_requests', 'next_levels'])
    assert.equal(rows.later[rows.later.length - 1].key, 'open_assessments')
    assert.equal(rows.attention, rows.now.length + rows.later.filter((r) => r.key !== 'open_assessments').length)
  })
})

describe('waiting for your decision - the screen asks only the people who decide', () => {
  const source = readFileSync(new URL('../../components/domain/competency/cm-command-center.tsx', import.meta.url), 'utf8').replace(/\r\n/g, '\n')

  it('the approvals queue is asked for only when the signed-in role is one that decides (isHrAdmin), and the request is made nowhere else', () => {
    assert.match(source, /useWaitingCompetencyRequests\(isHrAdmin\(user\?\.role\)\)/)
    const hook = source.slice(source.indexOf('function useWaitingCompetencyRequests'), source.indexOf('function CommandCenterScreen'))
    assert.ok(hook.indexOf('if (!enabled) return') > -1 && hook.indexOf('if (!enabled) return') < hook.indexOf('competencyApprovalService.list'), 'the gate comes before the request')
    assert.equal((source.match(/competencyApprovalService\.list\(/g) ?? []).length, 1, 'one request, in that hook')
    assert.match(hook, /\{ status: 'pending' \}/)
    assert.match(hook, /return enabled \? state : \{ status: 'off'/, 'a person who does not decide is never handed a count')
  })

  it('the calendar request is made again (the calendar was put back on 15 Dec 2026), once, by the container', () => {
    assert.equal((source.match(/useCommandCenterCalendar\(/g) ?? []).length, 1, 'one request, in the container')
  })
})
