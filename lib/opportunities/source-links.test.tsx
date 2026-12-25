import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { absent } from '../agent/assertions'
import { screenKit } from '../leads/screen-kit'
import { opportunity, options, pipelineAnswer } from './fixtures'
import { readOpportunityExtras, withOpportunityExtras } from './model'
import { screenKit as opportunityKit } from './screen-kit'
import type { CrmOpportunity } from '../../types/crm'

/**
 * Where a deal came from (chain effort, W2): how the server's three new keys are read, and the two Details fields a person sees ("Source lead" and "Source signal"), the real component and
 * sidebar hook with only the network replaced.
 */

describe('reading where a deal came from', () => {
  it('reads the signal id, its title and the lead from whichever spelling the server used', () => {
    assert.deepEqual(readOpportunityExtras({ sourceSignalId: '77', sourceSignalTitle: ' Opens a new campus ', sourceLead: { id: '41', leadNo: 'L-1001' } }), {
      sourceSignalId: '77', sourceSignalTitle: 'Opens a new campus', sourceLead: { id: '41', leadNo: 'L-1001' },
    })
    assert.deepEqual(readOpportunityExtras({ source_signal_id: 77, source_signal_title: 'Opens a new campus', source_lead: { id: 41, lead_no: 'L-1001' } }), {
      sourceSignalId: '77', sourceSignalTitle: 'Opens a new campus', sourceLead: { id: '41', leadNo: 'L-1001' },
    })
  })

  it('keeps "the server said none" apart from "the server did not say"', () => {
    assert.deepEqual(readOpportunityExtras({ sourceSignalId: null, sourceSignalTitle: null, sourceLead: null }), { sourceSignalId: null, sourceSignalTitle: null, sourceLead: null })
    assert.deepEqual(readOpportunityExtras({ name: 'An older server\'s deal' }), {}, 'no key, no answer: the screens read that as "this server does not say"')
  })

  it('reads nonsense as none, never as a link', () => {
    assert.deepEqual(readOpportunityExtras({ sourceSignalId: 'abc', sourceSignalTitle: '   ', sourceLead: { id: 'x' } }), { sourceSignalId: null, sourceSignalTitle: null, sourceLead: null })
    assert.deepEqual(readOpportunityExtras({ sourceSignalId: 0, sourceLead: 'L-1' }), { sourceSignalId: null, sourceLead: null })
    assert.deepEqual(readOpportunityExtras({ sourceLead: { id: '41' } }), { sourceLead: { id: '41', leadNo: null } }, 'a lead with no number is still a lead')
  })

  it('adds the keys to the deal as the service hands it on, and leaves the rest as it was', () => {
    const raw = { id: '9', name: 'Greenfield deal', sourceSignalId: '77', sourceLead: { id: '41', leadNo: 'L-1001' } } as unknown as CrmOpportunity
    const deal = withOpportunityExtras(raw)
    assert.equal(deal.name, 'Greenfield deal')
    assert.equal(deal.sourceSignalId, '77')
    assert.deepEqual(deal.sourceLead, { id: '41', leadNo: 'L-1001' })
    assert.equal('sourceSignalTitle' in deal, false, 'a list row carries no title')
  })
})

function menuWith(links: string[]) {
  return [{
    id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null,
    children: links.map((access_link, index) => ({ id: 300 + index, label: access_link, icon: null, access_link, page_type: 'page', sort_order: index + 1, parent_id: 199, children: [] })),
  }]
}

async function open(opportunity: Pick<CrmOpportunity, 'sourceLead' | 'sourceSignalId' | 'sourceSignalTitle'>, links = ['/module/crm/marketing/leads']) {
  const screen = await screenKit({ pathname: '/module/crm/sales/opportunities/9' })
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuWith(links) }))
  const { OpportunitySourceFields } = await import('../../components/domain/crm/opportunity-source-fields')
  await screen.mount(screen.k.h('dl', null, screen.k.h(OpportunitySourceFields, { opportunity })), 40)
  return { ...screen, lead: () => screen.k.one('[data-source-lead]'), signal: () => screen.k.one('[data-source-signal]'), text: () => screen.k.one('dl')!.textContent ?? '' }
}

describe('the deal\'s Details: Source lead and Source signal', () => {
  afterEach(async () => { await disposeAll() })

  it('names the lead by its number and the signal by its title, and each opens its own page', async () => {
    const s = await open({ sourceLead: { id: '41', leadNo: 'L-1001' }, sourceSignalId: '77', sourceSignalTitle: 'Opens a new campus' })
    assert.equal(s.lead()?.textContent, 'L-1001')
    assert.equal(s.signal()?.textContent, 'Opens a new campus')
    assert.ok(s.text().includes('Source lead') && s.text().includes('Source signal'))

    await s.k.click(s.lead()!)
    await s.k.click(s.signal()!)
    assert.deepEqual(s.router.written, ['/module/crm/marketing/leads/41', '/signals?status=all&q=Opens%20a%20new%20campus'])
    s.restore()
  })

  it('draws a field only for a source the deal has', async () => {
    const none = await open({ sourceLead: null, sourceSignalId: null, sourceSignalTitle: null })
    assert.equal(none.text(), '', 'nothing at all')
    none.restore()
    await disposeAll()

    const leadOnly = await open({ sourceLead: { id: '41', leadNo: 'L-1001' }, sourceSignalId: null })
    assert.ok(leadOnly.text().includes('Source lead'))
    assert.equal(leadOnly.text().includes('Source signal'), false)
    leadOnly.restore()
    await disposeAll()

    const signalOnly = await open({ sourceSignalId: '77', sourceSignalTitle: 'Opens a new campus' })
    assert.equal(signalOnly.text().includes('Source lead'), false)
    assert.ok(signalOnly.text().includes('Source signal'))
    signalOnly.restore()
  })

  it('names a lead with no number by its id, and shows plain text where the menu has no Leads page', async () => {
    const noNumber = await open({ sourceLead: { id: '41', leadNo: null } })
    assert.equal(noNumber.lead()?.textContent, 'Lead #41')
    noNumber.restore()
    await disposeAll()

    const noLeadsPage = await open({ sourceLead: { id: '41', leadNo: 'L-1001' } }, ['/module/crm/sales/opportunities'])
    absent(noLeadsPage.lead(), 'no button for a page the person cannot open')
    assert.ok(noLeadsPage.text().includes('L-1001'), 'the number is still said')
    noLeadsPage.restore()
  })

  it('says a signal the server gave no title for by its number, as plain text', async () => {
    const s = await open({ sourceSignalId: '77', sourceSignalTitle: null })
    absent(s.signal(), 'no title to search for, so no link')
    assert.ok(s.text().includes('Signal #77'))
    s.restore()
  })
})

describe('the deal\'s own page: the Details tab', () => {
  afterEach(async () => { await disposeAll() })

  const picklists = { salesStage: [], leadSource: [], potentialType: [], forecastCategory: [] }

  async function openPage(over: Record<string, unknown>) {
    const screen = await opportunityKit({
      pathname: '/module/crm/sales/opportunities/31',
      respond: (call) => {
        if (call.path.endsWith('/product-master/options')) return { status: 1, data: options }
        if (call.path.endsWith('/crm/opportunities/pipeline')) return pipelineAnswer()
        return undefined
      },
    })
    screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuWith(['/module/crm/sales/opportunities', '/module/crm/marketing/leads']) }))
    const { OpportunityDetailPage } = await import('../../components/domain/crm/opportunity-detail-page')
    const read = withOpportunityExtras(opportunity(over) as unknown as CrmOpportunity)
    await screen.mount(screen.k.h(OpportunityDetailPage, { opportunity: read, onSaved: () => undefined, onBack: () => undefined, picklists }), 40)
    return screen
  }

  it('draws Source lead and Source signal in its Details when the server says them', async () => {
    const s = await openPage({ sourceSignalId: '77', sourceSignalTitle: 'Opens a new campus', sourceLead: { id: '41', leadNo: 'L-1001' } })
    const details = s.k.all('dl').find((dl) => dl.textContent?.includes('Closing Date'))
    assert.ok(details, 'the Details list is drawn')
    assert.ok(details.textContent!.includes('Source lead') && details.textContent!.includes('L-1001'))
    assert.ok(details.textContent!.includes('Source signal') && details.textContent!.includes('Opens a new campus'))
    await s.k.click(s.k.one('[data-source-lead]')!)
    assert.equal(s.router.written.at(-1), '/module/crm/marketing/leads/41')
    s.restore()
  })

  it('draws neither on a deal with no source, and none of the page\'s other Details change', async () => {
    const s = await openPage({ sourceSignalId: null, sourceLead: null })
    const details = s.k.all('dl').find((dl) => dl.textContent?.includes('Closing Date'))
    assert.ok(details)
    assert.equal(details.textContent!.includes('Source lead'), false)
    assert.equal(details.textContent!.includes('Source signal'), false)
    for (const label of ['Organization', 'Campaign', 'Closing Date', 'Lead Source', 'Type', 'Forecast Category', 'Next Step', 'Assigned To']) assert.ok(details.textContent!.includes(label), label)
    s.restore()
  })
})
