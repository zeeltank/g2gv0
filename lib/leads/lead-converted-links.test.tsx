import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import type { Lead } from '../../types/crm'
import { lead } from './fixtures'
import { screenKit } from './screen-kit'

/**
 * A converted lead's page links to what the conversion made (chain effort, W2): "Open organization", "Open person", "Open opportunity". The real page and sidebar hook, only the network
 * replaced. A chip is drawn only for a record the lead made AND a page the person's menu holds; with no chip at all the old sentence stays.
 */

const picklists = { leadStatus: [], leadSource: [], industry: [], rating: [] }

/** The Sales & Marketing menu with the screens a test names. */
function menuWith(links: string[]) {
  return [{
    id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null,
    children: links.map((access_link, index) => ({ id: 300 + index, label: access_link, icon: null, access_link, page_type: 'page', sort_order: index + 1, parent_id: 199, children: [] })),
  }]
}

const ALL = ['/module/crm/marketing/leads', '/module/crm/marketing/organizations', '/module/crm/sales/opportunities']

async function open(over: Partial<Lead>, links: string[] = ALL) {
  const screen = await screenKit({ pathname: '/module/crm/marketing/leads/41' })
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuWith(links) }))
  const { LeadDetailPage } = await import('../../components/domain/crm/lead-detail-page')
  await screen.mount(screen.k.h(LeadDetailPage, { lead: lead(over), onSaved: () => undefined, onBack: () => undefined, picklists }), 40)
  const chip = (key: string) => screen.k.one(`[data-lead-open="${key}"]`)
  const banner = () => screen.k.one('[data-lead-converted]')
  return { ...screen, chip, banner }
}

const CONVERTED: Partial<Lead> = { converted: true, convertedOrganizationId: '5', convertedContactId: '12', convertedOpportunityId: '9' }

describe('a converted lead\'s page: links to what it made', () => {
  afterEach(async () => { await disposeAll() })

  it('draws one chip for each record the conversion made, and each opens that record', async () => {
    const s = await open(CONVERTED)
    assert.deepEqual(['organization', 'person', 'opportunity'].map((key) => s.chip(key)?.textContent?.trim()), ['Open organization', 'Open person', 'Open opportunity'])
    assert.ok(s.banner()!.textContent!.includes('This lead was converted.'))

    await s.k.click(s.chip('organization')!)
    await s.k.click(s.chip('person')!)
    await s.k.click(s.chip('opportunity')!)
    assert.deepEqual(s.router.written, [
      '/module/crm/marketing/organizations/5',
      '/module/crm/marketing/organizations/5?tab=people&person=12',
      '/module/crm/sales/opportunities/9',
    ])
    s.restore()
  })

  it('draws only the chips for what was made: a conversion that made just an opportunity has just that chip', async () => {
    const s = await open({ converted: true, convertedOpportunityId: '9' })
    assert.deepEqual(['organization', 'person', 'opportunity'].map((key) => s.chip(key) !== null), [false, false, true])
    s.restore()
  })

  it('draws no chip for a page the person\'s menu does not have, and no person chip without the Organizations page', async () => {
    const noOpportunities = await open(CONVERTED, ['/module/crm/marketing/leads', '/module/crm/marketing/organizations'])
    assert.deepEqual(['organization', 'person', 'opportunity'].map((key) => noOpportunities.chip(key) !== null), [true, true, false])
    noOpportunities.restore()
    await disposeAll()

    const noOrganizations = await open(CONVERTED, ['/module/crm/marketing/leads', '/module/crm/sales/opportunities'])
    assert.deepEqual(['organization', 'person', 'opportunity'].map((key) => noOrganizations.chip(key) !== null), [false, false, true], 'a person is opened through the Organizations page')
    noOrganizations.restore()
  })

  it('uses the support Organizations page when that is the one the person has', async () => {
    const s = await open(CONVERTED, ['/module/crm/support/organizations', '/module/crm/sales/opportunities'])
    await s.k.click(s.chip('organization')!)
    assert.equal(s.router.written.at(-1), '/module/crm/support/organizations/5')
    s.restore()
  })

  it('keeps the old sentence when there is no chip to draw, and draws nothing for a lead that was not converted', async () => {
    const none = await open(CONVERTED, ['/module/crm/marketing/leads'])
    assert.equal(none.k.all('[data-lead-open]').length, 0)
    assert.ok(none.banner()!.textContent!.includes('This lead was converted to an Organization and a Contact and an Opportunity.'))
    none.restore()
    await disposeAll()

    const fresh = await open({ converted: false, convertedOrganizationId: null, convertedContactId: null, convertedOpportunityId: null })
    absent(fresh.banner(), 'no banner')
    assert.equal(fresh.k.all('[data-lead-open]').length, 0)
    fresh.restore()
  })
})
