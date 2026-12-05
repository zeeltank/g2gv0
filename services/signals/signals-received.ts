import { apiClient } from '@/services/core'

/**
 * "Signals Received" in Signals > Ingestion Engine > Connectors: what the LLM deliveries and the social / web connectors brought in and what became of each
 * item (saved, duplicate, rejected, needs a look). Read-only; filtered and paged on the server; the organisation comes from the token, never a parameter.
 */
export type ReceivedWorkspace = 'llm' | 'social'
export type ReceivedStatus = 'imported' | 'duplicate' | 'rejected' | 'needs_review'
export type ReceivedRange = 'all' | '7' | '30' | '90' | 'custom'

export interface ReceivedSignal {
  key: string
  workspace: ReceivedWorkspace
  status: ReceivedStatus
  status_label: string
  company: string | null
  title: string | null
  summary: string | null
  /** The source's own key: claude, gpt, deepseek, gemini, linkedin, youtube, facebook, instagram, website. */
  provider: string
  /** "LLM · Claude", "Social · LinkedIn", "Website · Public Web": the origin as it is kept on the signal. */
  badge: string
  /** The signal's OWN date (the day it was published or happened), never the day it was received. */
  published_at: string | null
  received_at: string | null
  imported_at: string | null
  location: string | null
  /** Only when the stored signal has a real score. */
  score: number | null
  context_status: 'assigned' | 'unassigned' | null
  evidence: { available: boolean; level: string | null; claim: string | null; url: string | null }
  source_url: string | null
  reason: { code: string | null; text: string; hint: string | null } | null
  /** The saved signal in Market Signals (null when nothing was saved). */
  opportunity_id: number | null
  opportunity_count?: number
  delivery_id: number | null
  delivery_ref: string | null
  via: string
  sync_id?: number | null
}

export interface ReceivedPage {
  items: ReceivedSignal[]
  page: number
  per_page: number
  total: number
  counts: Record<ReceivedStatus, number>
  truncated: boolean
  note: string | null
}

export interface ReceivedQuery {
  provider?: string
  range?: ReceivedRange
  from?: string
  to?: string
  status?: ReceivedStatus | 'all'
  search?: string
  page?: number
  perPage?: number
}

export interface SignalsReceivedApi {
  list(workspace: ReceivedWorkspace, query: ReceivedQuery): Promise<{ status: number; data: ReceivedPage }>
}

/** The query as the server reads it: empty and default values are left out. */
export function receivedParams(q: ReceivedQuery): Record<string, string> {
  const out: Record<string, string> = {}
  if (q.provider && q.provider !== 'all') out.provider = q.provider
  if (q.range && q.range !== 'all') out.range = q.range
  if (q.range === 'custom' && q.from) out.from = q.from
  if (q.range === 'custom' && q.to) out.to = q.to
  if (q.status && q.status !== 'all') out.status = q.status
  if (q.search?.trim()) out.search = q.search.trim()
  if (q.page && q.page > 1) out.page = String(q.page)
  if (q.perPage) out.per_page = String(q.perPage)
  return out
}

export const signalsReceivedService: SignalsReceivedApi = {
  list: (workspace, query) => apiClient.get(`/signals/ingestion/received/${workspace}`, receivedParams(query)),
}
