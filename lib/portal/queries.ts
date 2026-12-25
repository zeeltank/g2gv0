'use client'

/** One hook per portal screen's data. */
import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { portalRequest } from './client'
import type {
  Dashboard, Faq, Id, Invoice, InvoiceDetail, Me, PortalUpdate, ProductDetail, ProductSummary, Quote, QuoteDetail,
  TicketDetail, TicketSummary,
} from './types'

const segment = (id: Id) => encodeURIComponent(String(id))

export const portalKeys = {
  me: ['portal', 'me'] as const,
  dashboard: ['portal', 'dashboard'] as const,
  tickets: (status: string) => ['portal', 'tickets', status] as const,
  ticket: (id: Id) => ['portal', 'ticket', String(id)] as const,
}

function useRead<T>(key: readonly unknown[], path: string, enabled = true) {
  return useQuery({
    queryKey: key,
    queryFn: ({ signal }) => portalRequest<T>(path, { signal }),
    enabled,
  })
}

export function useMe() {
  return useQuery({
    queryKey: portalKeys.me,
    queryFn: ({ signal }) => portalRequest<Me>('me', { signal }),
    staleTime: 5 * 60_000,
  })
}

export const useDashboard = () => useRead<Dashboard>(portalKeys.dashboard, 'dashboard')
export const useProducts = () => useRead<ProductSummary[]>(['portal', 'products'], 'products')
export const useProduct = (id: Id) => useRead<ProductDetail>(['portal', 'product', String(id)], `products/${segment(id)}`)
export const useUpdates = () => useRead<PortalUpdate[]>(['portal', 'updates'], 'updates')

export const useTickets = (status: 'open' | 'closed' | 'all', enabled = true) =>
  useRead<TicketSummary[]>(portalKeys.tickets(status), status === 'all' ? 'tickets' : `tickets?status=${status}`, enabled)

export const useTicket = (id: Id, enabled = true) =>
  useRead<TicketDetail>(portalKeys.ticket(id), `tickets/${segment(id)}`, enabled)

export const useInvoices = (enabled = true) => useRead<Invoice[]>(['portal', 'invoices'], 'invoices', enabled)
export const useQuotes = (enabled = true) => useRead<Quote[]>(['portal', 'quotes'], 'quotes', enabled)

export const useInvoice = (id: Id, enabled = true) =>
  useRead<InvoiceDetail>(['portal', 'invoice', String(id)], `invoices/${segment(id)}`, enabled)

export const useQuote = (id: Id, enabled = true) =>
  useRead<QuoteDetail>(['portal', 'quote', String(id)], `quotes/${segment(id)}`, enabled)

export function useFaqs(search: string) {
  return useQuery({
    queryKey: ['portal', 'faqs', search],
    queryFn: ({ signal }) =>
      portalRequest<Faq[]>(search ? `faqs?search=${encodeURIComponent(search)}` : 'faqs', { signal }),
    // The old answers stay on screen while the next search is on its way, instead of flashing empty.
    placeholderData: keepPreviousData,
  })
}
