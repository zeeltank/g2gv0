import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { ORG_DETAIL_TABS, tabFromSearch } from './detail-tabs'

describe('the tabs of the Organization detail page', () => {
  // S18 (25 Nov 2026), ON PURPOSE: the People tab sits right after Details. Products (25 Dec 2026) sits after Hierarchy, and since chain effort W11 it is "Products & Projects": the old Projects
  // tab, once the last one, is folded into it.
  it('keeps the tabs it had, in order, with People right after Details, and Account 360 where it was', () => {
    assert.deepEqual(ORG_DETAIL_TABS.map((t) => t.label), ['Details', 'People', 'Hierarchy', 'Products & Projects', 'Opportunities', 'Quotes', 'Tickets', 'Account 360', 'Schedule', 'Comments', 'Documents', 'Emails', 'History'])
  })

  it('has one Products & Projects tab (the id stays `products`) and no separate Projects tab', () => {
    assert.deepEqual(ORG_DETAIL_TABS.filter((t) => t.id === 'products').map((t) => t.label), ['Products & Projects'])
    assert.ok(!ORG_DETAIL_TABS.some((t) => t.id === ('projects' as string) || t.label === 'Projects'), 'the Projects tab is gone')
  })

  it('sends an old link or bookmark to ?tab=projects to Products & Projects', () => {
    assert.equal(tabFromSearch('?tab=projects'), 'products')
    assert.equal(tabFromSearch('?tab=projects&x=1'), 'products')
    assert.equal(tabFromSearch('tab=projects'), 'products')
    assert.equal(tabFromSearch('?tab=products'), 'products', 'and the tab\'s own id still opens it')
    assert.equal(tabFromSearch('?tab=projectsx'), 'details', 'only that exact word is an alias')
  })

  // Chain effort W6 (25 Dec 2026): the customer's support tickets, right after Quotes. The page draws the tab only for a person who holds the Support Tickets menu row.
  it('has a Tickets tab a link can open', () => {
    assert.ok(ORG_DETAIL_TABS.some((t) => t.id === 'tickets' && t.label === 'Tickets'))
    assert.equal(tabFromSearch('?tab=tickets'), 'tickets')
  })

  it('opens the Products tab a link asks for', () => {
    assert.equal(tabFromSearch('?tab=products&product=7'), 'products')
  })

  it('has no GTM & Signals tab any more: its content is the linked records of the Account 360 tab', () => {
    assert.ok(!ORG_DETAIL_TABS.some((t) => t.id === ('cross_links' as string) || /GTM & Signals/i.test(t.label)))
    assert.ok(ORG_DETAIL_TABS.some((t) => t.id === 'account_360'))
  })

  it('opens the tab a link asks for, and Details for anything else', () => {
    assert.equal(tabFromSearch(''), 'details')
    assert.equal(tabFromSearch('?tab=account_360'), 'account_360')
    assert.equal(tabFromSearch('?tab=people&person=31'), 'people')
    assert.equal(tabFromSearch('tab=opportunities&x=1'), 'opportunities')
    assert.equal(tabFromSearch('?tab=nonsense'), 'details')
  })

  it('opens Details for an old bookmark to the retired tab, and for a tab only some organizations have', () => {
    assert.equal(tabFromSearch('?tab=cross_links'), 'details')
    assert.equal(tabFromSearch('?tab=custom'), 'details')
  })
})
