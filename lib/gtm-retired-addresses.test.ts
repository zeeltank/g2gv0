import { strict as assert } from 'node:assert'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { getRedirectStatusCodeFromError, getRedirectTypeFromError, getURLFromRedirectError } from 'next/dist/client/components/redirect'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import GtmCustomersRedirect from '../app/gtm/customers/page'
import GtmDealsRedirect from '../app/gtm/deals/page'
import GtmMonitoringRedirect from '../app/gtm/monitoring/page'
import CrmConsentRedirect from '../app/module/crm/marketing/consent/page'
import { CRM_CONTENT } from '../hooks/content-map-crm'

/**
 * The retired addresses of the GTM clean-up (25 Dec 2026): GTM Customers (Customer Success: an organization is the customer), the GTM Deals page (a deal is an opportunity), GTM Monitoring
 * (`scheduler:preflight` reports it) and the Consent placeholder. They live on ONLY as redirect pages (a bookmark, a saved link or an agent message still carries them), and nothing in the content map points at a screen that was
 * deleted. A page that redirects throws Next's redirect error, which carries the address and the status.
 */

function visit(page: () => unknown) {
  try {
    page()
  } catch (error) {
    if (isRedirectError(error)) return { url: getURLFromRedirectError(error)!, status: getRedirectStatusCodeFromError(error), type: getRedirectTypeFromError(error) }
    throw error
  }
  return assert.fail('the page did not redirect')
}

const PAGES: Array<{ address: string; folder: string; page: () => unknown; target: string }> = [
  { address: '/gtm/customers', folder: 'app/gtm/customers', page: GtmCustomersRedirect, target: '/module/crm/marketing/organizations' },
  { address: '/gtm/deals', folder: 'app/gtm/deals', page: GtmDealsRedirect, target: '/module/crm/sales/opportunities' },
  { address: '/gtm/monitoring', folder: 'app/gtm/monitoring', page: GtmMonitoringRedirect, target: '/gtm/command-center' },
  { address: '/module/crm/marketing/consent', folder: 'app/module/crm/marketing/consent', page: CrmConsentRedirect, target: '/module/crm/marketing/leads' },
]

const root = path.resolve(__dirname, '..')
const read = (file: string) => readFileSync(path.join(root, file), 'utf8')

describe('the redirect pages of the retired GTM addresses', () => {
  for (const { address, page, target } of PAGES) {
    it(`${address} sends a visit to ${target} as a temporary (307) redirect that replaces the history entry`, () => {
      assert.deepEqual(visit(page), { url: target, status: 307, type: 'replace' })
    })
  }

  it('takes no query string with it: the old screens\' filters mean nothing to the new ones', () => {
    for (const { page } of PAGES) assert.equal((page as { length: number }).length, 0, 'the page reads no search parameters')
  })

  it('keeps each redirect page as the only file in its folder, with no screen of its own', () => {
    for (const { folder } of PAGES) {
      assert.deepEqual(readdirSync(path.join(root, folder)), ['page.tsx'], folder)
      const source = read(`${folder}/page.tsx`)
      assert.match(source, /redirect\('\//, folder)
      assert.doesNotMatch(source, /'use client'|ProtectedLayout|GtgAppShell/, folder)
    }
  })
})

describe('nothing is left of the removed Customer Success and the two stubs', () => {
  it('maps none of the retired addresses of Customer Success or Consent in the content map: a visit never reaches a screen that no longer exists', () => {
    const mapped = CRM_CONTENT.map((route) => route.accessLink)
    for (const address of ['/gtm/customers', '/module/crm/customers', '/gtm/monitoring', '/module/crm/monitoring', '/module/crm/marketing/consent']) assert.equal(mapped.includes(address), false, address)
    assert.equal(mapped.includes('/gtm/deals'), true, 'the GTM Deals menu row stays, and the Opportunities board answers for it')
  })

  it('has deleted the Customer Success screens, their service and their test, the GTM Deals and Monitoring screens (with the Monitoring service) and the Consent placeholder', () => {
    for (const file of [
      'components/domain/gtm/customers-view.tsx', 'components/domain/gtm/customers-detail.tsx', 'components/domain/gtm/customers-renewals.tsx', 'components/domain/gtm/customers-agent.tsx',
      'services/gtm/customers.ts', 'lib/gtm/renewal-custom-fields.test.tsx', 'components/domain/gtm/deals-view.tsx', 'components/domain/gtm/monitoring-view.tsx', 'services/gtm/monitoring.ts',
      'components/domain/crm/consent-list-view.tsx',
    ]) {
      assert.equal(existsSync(path.join(root, file)), false, `${file} is gone`)
    }
  })

  it('keeps what the retired screens shared with others: money() for the Command Center, and the deal service the AI Coach tab calls', () => {
    assert.match(read('components/domain/gtm/gtm-shared.tsx'), /export function money\(/)
    assert.match(read('components/domain/gtm/command-center-view.tsx'), /money, useGtmReady\b.*from '\.\/gtm-shared'/)
    assert.match(read('services/gtm/gtm.ts'), /export const dealService/)
    assert.match(read('components/domain/crm/opportunity-ai-coach-tab.tsx'), /dealService/)
  })

  it('no longer offers Customer Success anywhere: not in the Command Center links, not in the Agents screen, not in the workflow words', () => {
    assert.doesNotMatch(read('components/domain/gtm/command-center-view.tsx'), /\/gtm\/customers|\/gtm\/monitoring|Renewals and customer health/)
    const agents = read('components/domain/gtm/agents-view.tsx')
    assert.doesNotMatch(agents, /gtm-customer-success|renewal/i)
    assert.match(agents, /Four GTM agents/)
    assert.doesNotMatch(read('lib/workflows/sentence.ts'), /gtm\.renewal|gtm\.customer/)
    assert.doesNotMatch(read('lib/workflows/labels.ts'), /gtm_renewals|Renewals/)
    assert.doesNotMatch(read('app/platform-services/workflow/_components/automations/record-sources.ts'), /renewal/i)
  })
})
