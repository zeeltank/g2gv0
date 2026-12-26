/**
 * The tabs of the Organization detail page. The name-matched "GTM & Signals" tab is retired: the Account 360 tab is where an organization's linked
 * records (the CRM organization, the GTM account and the Signals company) are shown, with the reason each is linked. The separate Projects tab is retired too (chain effort W11, 25 Dec 2026):
 * Products & Projects holds what the company bought with its delivery projects, and "Other projects" for the rest.
 */

export type OrgDetailTab = 'details' | 'people' | 'hierarchy' | 'products' | 'opportunities' | 'quotes' | 'tickets' | 'schedule' | 'comments' | 'documents' | 'emails' | 'history' | 'account_360' | 'custom'

/** The tabs an organization has, in order (People is for those who may see people). (A "Custom Fields" tab is added after them when the organization has custom fields.) */
export const ORG_DETAIL_TABS: ReadonlyArray<{ id: OrgDetailTab; label: string }> = [
  { id: 'details', label: 'Details' },
  // S18: the company's people. The page shows this tab only to a person who holds the contacts view right (it drops it from the list for anyone else).
  { id: 'people', label: 'People' },
  { id: 'hierarchy', label: 'Hierarchy' },
  // What the company bought and how far setting it up has got (customer implementation, 25 Dec 2026), and its other Task Management projects (chain effort W11: the Projects tab is folded in).
  { id: 'products', label: 'Products & Projects' },
  { id: 'opportunities', label: 'Opportunities' },
  { id: 'quotes', label: 'Quotes' },
  // The customer's support tickets (chain effort W6). The page shows this tab only to a person who holds the Support Tickets menu row (it drops it from the list for anyone else).
  { id: 'tickets', label: 'Tickets' },
  { id: 'account_360', label: 'Account 360' },
  { id: 'schedule', label: 'Schedule' },
  { id: 'comments', label: 'Comments' },
  { id: 'documents', label: 'Documents' },
  { id: 'emails', label: 'Emails' },
  { id: 'history', label: 'History' },
]

/**
 * The tab a link asks for (`?tab=account_360`), when it is one every organization has; Details otherwise. A tab that no longer exists (an old bookmark to
 * `cross_links`) and one that only some organizations have (`custom`) open Details instead of a blank page. The one retired tab that still has a home is Projects: an old link or bookmark
 * to `?tab=projects` lands on Products & Projects.
 */
export function tabFromSearch(search: string): OrgDetailTab {
  const wanted = new URLSearchParams(search).get('tab')
  const asked = wanted === 'projects' ? 'products' : wanted
  return ORG_DETAIL_TABS.find((tab) => tab.id === asked)?.id ?? 'details'
}
