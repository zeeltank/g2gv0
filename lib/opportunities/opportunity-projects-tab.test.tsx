import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent, says } from '../agent/assertions'
import type { CrmOpportunity } from '../../types/crm'
import { withOpportunityExtras } from './model'
import { opportunity, options, pipelineAnswer } from './fixtures'
import { screenKit } from './screen-kit'

/**
 * The Projects tab of an OPPORTUNITY uses the same tab component as an organization's, and must stay what it was: a list of the projects tied to the opportunity, a row that opens the project,
 * and none of the organization's actions (Link project, Unlink), whatever rights the person holds on organizations. A project is connected to an organization, not to an opportunity, so the
 * actions would have nothing to act on.
 */

const picklists = { salesStage: [], leadSource: [], potentialType: [], forecastCategory: [] }
const ROWS = [{ id: '7', code: 'PRJ-00007', name: 'Kiosk rollout', status: 'IN PROGRESS', priority: 'High' }]

async function open(rows: unknown[]) {
  const screen = await screenKit({
    pathname: '/module/crm/sales/opportunities/31',
    respond: (call) => {
      if (call.path.endsWith('/product-master/options')) return { status: 1, data: options }
      if (call.path.endsWith('/crm/opportunities/pipeline')) return pipelineAnswer()
      if (call.path.endsWith('/crm/opportunities/31/projects')) return { status: 1, message: 'ok', data: rows }
      return undefined
    },
  })
  // A person who may edit organizations: the opportunity page must not hand that to the tab.
  const leaf = (id: number, label: string, access_link: string, extra: Record<string, unknown> = {}) => ({ id, label, icon: null, access_link, page_type: 'page', sort_order: id, parent_id: 199, children: [], ...extra })
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({
    status_code: 200, message: 'ok',
    data: [{ id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null, children: [
      leaf(210, 'Opportunities', '/module/crm/sales/opportunities'),
      leaf(452, 'Organizations', '/module/crm/marketing/organizations', { can_view: 1, can_add: 1, can_edit: 1, can_delete: 1 }),
    ] }],
  }))
  const { OpportunityDetailPage } = await import('../../components/domain/crm/opportunity-detail-page')
  const read = withOpportunityExtras(opportunity() as unknown as CrmOpportunity)
  await screen.mount(screen.k.h(OpportunityDetailPage, { opportunity: read, onSaved: () => undefined, onBack: () => undefined, picklists }), 60)
  await screen.k.click(screen.k.withText('Projects', 'div.flex.gap-1.border-b button')!)
  await screen.k.tick(60)
  return screen
}

describe('an opportunity\'s Projects tab', () => {
  afterEach(async () => { await disposeAll() })

  it('lists its projects and offers no Link project and no Unlink, even to a person who may edit organizations', async () => {
    const s = await open(ROWS)
    assert.deepEqual(s.k.all('[data-project-row]').map((row) => row.querySelector('p')?.textContent), ['Kiosk rollout'])
    assert.ok(!s.k.bodyText().includes('Link project'), 'the words are not on the page')
    absent(s.k.one('[data-link-project-trigger]'), 'no Link project button')
    assert.equal(s.k.all('[data-unlink]').length, 0)
    assert.ok(!s.k.bodyText().includes('1 project'), 'no header row either: the tab is what it was')
    assert.equal(s.calls.filter((c) => /\/projects\/options$/.test(c.path)).length, 0)
    s.restore()
  })

  it('says nothing is connected, with no button, when it has no projects', async () => {
    const s = await open([])
    says(s.k.bodyText(), 'No projects are connected yet.')
    absent(s.k.one('[data-link-project-trigger]'), 'no Link project button')
    s.restore()
  })
})
