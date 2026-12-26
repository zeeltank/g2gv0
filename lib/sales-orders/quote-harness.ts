import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import type { CrmQuote } from '../../types/crm'

/**
 * The quote page as a person meets it, for the two tests of the chain effort's W1 (quote-convert.test.tsx and quote-send.test.tsx): the REAL page, the REAL action bar and dialogs, the real
 * sidebar hook and service client, only the network replaced. The screen kit's own menu holds only Leads, so this harness puts the rows the actions need in the sidebar cache (the hook reads it
 * first), each with the rights a test gives it, and answers every request the page makes while it settles.
 */

export type Right = 'view' | 'add' | 'edit'

export interface Grants {
  quotes?: Right[]
  orders?: Right[]
  opportunities?: Right[]
  emails?: Right[]
}

/** Everything a sales person with all four screens holds. */
export const EVERYTHING: Required<Grants> = { quotes: ['view', 'add', 'edit'], orders: ['view', 'add', 'edit'], opportunities: ['view', 'add', 'edit'], emails: ['view', 'add'] }

const ROWS: Array<{ key: keyof Grants; id: number; label: string; link: string }> = [
  { key: 'quotes', id: 301, label: 'Quotes', link: '/module/crm/sales/quotes' },
  { key: 'orders', id: 302, label: 'Sales Orders', link: '/module/crm/sales/sales-orders' },
  { key: 'opportunities', id: 303, label: 'Opportunities', link: '/module/crm/sales/opportunities' },
  { key: 'emails', id: 304, label: 'Email Templates', link: '/module/crm/support/email-templates' },
]

/** The menu answer with the rows a test grants (a screen with no right is simply not in the menu, as the server's menu leaves it out). */
export function menuFor(grants: Grants) {
  return [{
    id: 199, label: 'Sales & Marketing', icon: null, access_link: '/module/crm', page_type: null, sort_order: 1, parent_id: null,
    children: ROWS.filter((row) => (grants[row.key] ?? []).length > 0).map((row, index) => ({
      id: row.id, label: row.label, icon: null, access_link: row.link, page_type: 'page', sort_order: index + 1, parent_id: 199, children: [],
      can_view: (grants[row.key] ?? []).includes('view') ? 1 : 0, can_add: (grants[row.key] ?? []).includes('add') ? 1 : 0,
      can_edit: (grants[row.key] ?? []).includes('edit') ? 1 : 0, can_delete: 0,
    })),
  }]
}

export function quote(over: Partial<CrmQuote> = {}): CrmQuote {
  return {
    id: '7', quoteNo: 'Q-0007', subject: 'Hillcrest ERP rollout', organizationId: '58', organizationName: 'Hillcrest Academy', contactId: '12', contactName: 'Priya Sharma',
    opportunityId: '31', opportunityName: 'Hillcrest deal', quoteStage: 'Draft', validTill: '2027-01-31', currency: 'INR', subtotal: 1000, discountPercent: null, discountAmount: 0,
    shippingHandlingAmount: 0, adjustment: 0, taxTotal: 180, total: 1180, billingStreet: null, billingCity: null, billingState: null, billingCode: null, billingCountry: null, billingPoBox: null,
    shippingStreet: null, shippingCity: null, shippingState: null, shippingCode: null, shippingCountry: null, shippingPoBox: null, termsConditions: null, description: null,
    assignedTo: '2', createdBy: '2', createdAt: null, updatedAt: null, ...over,
  }
}

export const SAVED_LINE = { id: '1', productId: '10', description: 'ScholarClone ERP', quantity: 2, unitPrice: 500, discountPercent: null, discountAmount: null, taxRateId: null, taxNameSnapshot: null, taxPercentSnapshot: null, lineTotal: 1000, sequenceNo: 0 }

const page = (items: unknown[]) => ({ status: 1, message: '', data: { items, pagination: { current_page: 1, last_page: 1, per_page: 100, total: items.length } } })

export interface World {
  grants?: Grants
  quote?: Partial<CrmQuote>
  /** The quote's saved lines (default: one). */
  lines?: unknown[]
  /** The opportunity the quote belongs to, as the server reads it; `null` = a 404 for it. */
  deal?: { organizationId: string | null; salesStage: string | null } | null
  /** The organisation's own won and lost stages, said by the pipeline answer. */
  pipeline?: { won?: string; lost?: string }
  contact?: { email: string | null }
  /** Answers to the writes; return undefined to get the default success. */
  respond?: Responder
  /** The quote's stage values (the picklist). */
  stages?: Array<{ value: string; label: string; sortOrder: number; isDefault: boolean }>
}

/** Mount the quote page for a world. `calls` is every request it made, in order. */
export async function openQuote(world: World = {}) {
  const screen = await screenKit({
    pathname: '/module/crm/sales/quotes/7',
    respond: async (call: Call) => {
      const own = await world.respond?.(call)
      if (own !== undefined) return own
      const { method, path } = call
      if (method === 'GET' && path.includes('/field-settings/resolve/')) return { success: true, message: 'ok', data: { fields: [], can_manage: false } }
      if (method === 'GET' && path.endsWith('/crm/tax-rates')) return { status: 1, message: '', data: [] }
      if (method === 'GET' && path.endsWith('/crm/quotes/7/line-items')) return { status: 1, message: '', data: world.lines ?? [SAVED_LINE] }
      if (method === 'GET' && path.endsWith('/crm/quotes/7/stage-history')) return { status: 1, message: '', data: [] }
      if (method === 'GET' && path.endsWith('/crm/opportunities/31')) {
        return world.deal === null ? { status: 0, message: 'Opportunity not found.', __status: 404 } : { status: 1, message: '', data: { id: '31', name: 'Hillcrest deal', organizationId: '58', salesStage: 'Proposal/Quotation', ...world.deal } }
      }
      if (method === 'GET' && path.endsWith('/crm/opportunities/pipeline')) return { status: 1, message: '', data: { stages: [], ...world.pipeline } }
      if (method === 'GET' && path.endsWith('/crm/contacts/12')) return { status: 1, message: '', data: { id: '12', firstName: 'Priya', lastName: 'Sharma', email: world.contact ? world.contact.email : 'priya@hillcrest.example.edu' } }
      if (method === 'GET' && path.endsWith('/crm/sales-orders')) return page([])
      if (method === 'GET' && path.endsWith('/crm/email-templates')) return page([])
      if (method === 'GET' && /\/crm\/(organizations|contacts|opportunities)$/.test(path)) return page([])
      if (method === 'GET' && path.endsWith('/table_data')) return [{ id: 2, first_name: 'Anil', last_name: 'Shah' }]
      return undefined
    },
  })
  // The sidebar hook reads its first answer from the browser's own storage when it mounts, so this replaces the Leads menu before anything is mounted.
  screen.k.w.sessionStorage.setItem('gtg-sidebar-cache-v3:1:16', JSON.stringify({ status_code: 200, message: 'ok', data: menuFor(world.grants ?? EVERYTHING) }))
  const { QuoteDetailPage } = await import('../../components/domain/crm/quote-detail-page')
  await screen.mount(screen.k.h(QuoteDetailPage, { quote: quote(world.quote), onSaved: () => undefined, onBack: () => undefined, quoteStages: world.stages ?? [] }), 80)

  const { k } = screen
  const header = (selector: string) => k.one(selector)
  const dialogButton = (label: string) => k.all('[role="dialog"] button').find((b) => b.textContent?.trim() === label) ?? null
  const writes = () => screen.calls.filter((c) => c.method !== 'GET')
  const tick = (name: 'accept' | 'won') => k.one(`[data-convert-tick="${name}"]`)
  const tickBox = (name: 'accept' | 'won') => tick(name)?.querySelector('input[type="checkbox"]') as HTMLInputElement | null
  return { ...screen, header, dialogButton, writes, tick, tickBox }
}

export type QuoteScreen = Awaited<ReturnType<typeof openQuote>>
