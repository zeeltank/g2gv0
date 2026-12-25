/**
 * THE RECRUITMENT SCREEN, END TO END THROUGH ITS HOOKS (21 Dec 2026, track F1).
 *
 * The real Recruitment screen is rendered against the fake back end with only the service calls replaced, like lib/competency/cmB-candidate-assessments-home.test.tsx.
 * Pinned:
 *   - a refusal (HTTP 403) says what is missing and offers NO "Try again"; a failure that can be retried (500) keeps its button;
 *   - the requisition list shows what the endpoint really sends (priority from `job_level`, filled from `hires`, the creator by name), and its figure above
 *     is the server's total, not the length of the page on screen;
 *   - moving a card to Offer or Hired makes no change and says where to go instead.
 *
 * Everything comes in through `require`, like lib/screen-access/shell.test.tsx.
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { menuRow } from './screen-access/fake-server'
import { cleanup, harness, waitFor } from './screen-access/harness'
import { routerHarness } from './signals/router-harness'

afterEach(async () => {
  mock.restoreAll()
  await cleanup()
})

const RECRUITMENT = '/module/talent-management/recruitment'

interface Options {
  search?: string
  jobs?: () => Promise<unknown[]>
  requisitions?: unknown
  managers?: Array<{ id: number; first_name: string; last_name: string; employee_no?: string | null }>
  kanban?: unknown[]
}

async function mountRecruitment(options: Options = {}) {
  const t = await harness({
    pathname: RECRUITMENT,
    configure: (server) => { server.state.menu = [menuRow(1, 'Home', '/dashboard'), menuRow(2, 'Talent Management', '/module/talent-management', [menuRow(3, 'Recruitment', RECRUITMENT)])] },
  })
  const { AuthContext } = require('../components/auth/gtg-auth') as typeof import('../components/auth/gtg-auth')
  const { QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { recruitmentService } = require('../services/talent/recruitment') as typeof import('../services/talent/recruitment')
  const { RecruitmentCenter } = require('../components/domain/talent/recruitment/recruitment-center') as typeof import('../components/domain/talent/recruitment/recruitment-center')

  const calls = { moved: [] as string[] }
  const empty = async () => []
  for (const name of ['getApplications', 'getInterviewers', 'getInterviews', 'getOffers', 'getPendingFeedback'] as const) mock.method(recruitmentService, name, empty as never)
  mock.method(recruitmentService, 'getJobs', (options.jobs ?? empty) as never)
  mock.method(recruitmentService, 'getCandidateKanban', (async () => ({ data: options.kanban ?? [] })) as never)
  mock.method(recruitmentService, 'getRequisitions', (async () => options.requisitions ?? { data: [] }) as never)
  mock.method(recruitmentService, 'getTeamOverview', (async () => ({ data: {} })) as never)
  mock.method(recruitmentService, 'getFunnel', (async () => ({ data: [] })) as never)
  mock.method(recruitmentService, 'getReferenceData', (async () => ({ managers: options.managers ?? [], departments: [] })) as never)
  mock.method(recruitmentService, 'updateApplication', (async (id: string) => { calls.moved.push(String(id)); return { data: {} } }) as never)

  const user = { id: '2', email: 'a@example.test', name: 'Person', role: 'administrator' }
  const router = await routerHarness(options.search ?? '', RECRUITMENT)
  await t.k.render(router.wrap(t.k.h(
    QueryClientProvider, { client: t.client },
    t.k.h(AuthContext.Provider, { value: { user } as never }, t.k.h(RecruitmentCenter, null)),
  )))
  const text = () => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
  return { ...t, calls, text }
}

const refusal = () => Object.assign(new Error('You do not have permission to perform this action.'), { status: 403 })

describe('a refusal is not a failure to retry', () => {
  it('says what is missing and who can grant it, and draws no Try again button', async () => {
    const t = await mountRecruitment({ jobs: async () => { throw refusal() } })
    await waitFor(t.k, () => t.text().includes('You do not have access to Recruitment.'), 'the permission message', 300)

    assert.ok(t.text().includes('Ask an administrator for the Recruitment permission.'))
    assert.equal(t.k.all('button').some((button) => /try again/i.test(button.textContent ?? '')), false, 'nothing to retry')
  })

  it('keeps Try again for a failure that a retry can fix', async () => {
    const t = await mountRecruitment({ jobs: async () => { throw Object.assign(new Error('Server error'), { status: 500 }) } })
    await waitFor(t.k, () => t.text().includes('Recruitment data could not be loaded'), 'the failure message', 300)

    assert.ok(t.k.all('button').some((button) => /try again/i.test(button.textContent ?? '')), 'a retry is offered')
  })
})

describe('the requisition list shows what the endpoint really sends', () => {
  const row = { id: 14, title: 'Maths teacher', department: 'Academics', location: 'Ahmedabad', positions: 3, hires: 2, job_level: 'Critical', status: 'Active', created_by: 63, created_at: '2026-12-01 10:00:00' }

  it('shows the priority, the filled count and the creator by name; the figure above is the server\'s total', async () => {
    const t = await mountRecruitment({
      search: 'tab=requisitions',
      requisitions: { success: true, page: 1, limit: 10, total: 37, data: [row] },
      managers: [{ id: 63, first_name: 'Hema', last_name: 'Rao', employee_no: 'E-63' }],
    })
    await waitFor(t.k, () => t.text().includes('Maths teacher'), 'the requisition row', 300)

    const cells = t.k.all('tbody tr')[0]?.textContent ?? ''
    assert.ok(cells.includes('Critical'), 'the priority is the endpoint\'s job_level, not Medium')
    assert.ok(cells.includes('2/3'), 'filled / headcount comes from hires')
    assert.ok(cells.includes('Hema Rao'), 'the creator is a name')
    assert.ok(!/\b63\b/.test(cells), 'and never the numeric id')

    const label = t.k.all('span').find((span) => span.textContent?.trim() === 'Open Requisitions')
    assert.ok(label, 'the figure is drawn')
    assert.ok((label.parentElement?.textContent ?? '').includes('37'), 'it is the API total, not the one row on screen')
    assert.ok(t.text().includes('Page 1 of 4'), 'and the list pages')
  })

  it('shows a dash, not the id, for a creator nobody can name', async () => {
    const t = await mountRecruitment({ search: 'tab=requisitions', requisitions: { success: true, page: 1, limit: 10, total: 1, data: [{ ...row, created_by: 9999 }] } })
    await waitFor(t.k, () => t.text().includes('Maths teacher'), 'the requisition row', 300)

    const cells = t.k.all('tbody tr')[0]?.textContent ?? ''
    assert.ok(!cells.includes('9999'))
  })
})

describe('a card cannot be dragged into Offer or Hired', () => {
  it('moves nothing and says where to go instead', async () => {
    const t = await mountRecruitment({
      search: 'tab=candidates',
      kanban: [{ candidate_id: 5, first_name: 'Meera', last_name: 'Shah', email: 'm@example.test', mobile: '1', status: 'Shortlisted', stage: 'Screened', job_id: 3, position: 'Teacher' }],
    })
    await waitFor(t.k, () => t.text().includes('Meera Shah'), 'the candidate card', 300)

    const card = t.k.all('[draggable="true"]').find((node) => node.textContent?.includes('Meera Shah'))
    assert.ok(card, 'the card is drawn')
    const columns = t.k.all('div').filter((node) => node.className.includes('min-w-[200px]'))
    const offer = columns.find((column) => column.textContent?.trim().startsWith('Offer'))
    assert.ok(offer, 'the Offer column is drawn')

    const data = new Map<string, string>([['text/recruitment-candidate-id', '5']])
    const transfer = { setData: (key: string, value: string) => data.set(key, value), getData: (key: string) => data.get(key) ?? '', effectAllowed: 'move', dropEffect: 'move' }
    await t.k.act(async () => {
      const drop = new t.k.w.Event('drop', { bubbles: true, cancelable: true })
      Object.defineProperty(drop, 'dataTransfer', { value: transfer })
      offer.dispatchEvent(drop)
    })
    await t.k.tick(40)

    assert.deepEqual(t.calls.moved, [], 'no status was written')
    assert.ok(t.text().includes('An offer is made, not dragged'), 'and the person is told why')
  })
})
