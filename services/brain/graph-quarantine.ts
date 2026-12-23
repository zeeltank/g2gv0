import type { LaravelContext } from '@/lib/laravel-context'

/**
 * Browser-side caller for `app/api/graph-quarantine/**` — the Next.js proxy in front of
 * hpbrain_backend's Enrichment Engine quarantine queue. Same shape as `services/crm/index.ts`'s
 * `bulkSendSms`/`bulkSendWhatsapp`: a same-origin `fetch()` with the signed-in user's own
 * Sanctum token on `Authorization`, because the route itself (not this file) is what mints the
 * cross-product service JWT and talks to EB.
 */

export interface QuarantineItem {
  id: string | number
  [key: string]: unknown
}

interface ProxyEnvelope<T> {
  success: boolean
  message?: string
  data?: T
}

async function call<T>(path: string, context: LaravelContext, init?: RequestInit): Promise<T> {
  const response = await fetch(path, {
    ...init,
    headers: {
      'Content-Type': 'application/json',
      ...(context.token ? { Authorization: `Bearer ${context.token}` } : {}),
      ...(init?.headers ?? {}),
    },
  })

  const json = (await response.json().catch(() => null)) as ProxyEnvelope<T> | null

  if (!response.ok || !json?.success) {
    throw new Error(json?.message || `The Enrichment Review service returned ${response.status}.`)
  }

  return json.data as T
}

export const graphQuarantineService = {
  list: (context: LaravelContext, tenantId: string) =>
    call<QuarantineItem[]>(`/api/graph-quarantine/${encodeURIComponent(tenantId)}`, context),

  get: (context: LaravelContext, tenantId: string, id: string) =>
    call<QuarantineItem>(`/api/graph-quarantine/${encodeURIComponent(tenantId)}/${encodeURIComponent(id)}`, context),

  approve: (context: LaravelContext, tenantId: string, id: string, targetEntityId: string, notes?: string) =>
    call<unknown>(
      `/api/graph-quarantine/${encodeURIComponent(tenantId)}/${encodeURIComponent(id)}/approve`,
      context,
      { method: 'POST', body: JSON.stringify({ targetEntityId, notes }) },
    ),

  reject: (context: LaravelContext, tenantId: string, id: string, notes?: string) =>
    call<unknown>(
      `/api/graph-quarantine/${encodeURIComponent(tenantId)}/${encodeURIComponent(id)}/reject`,
      context,
      { method: 'POST', body: JSON.stringify({ notes }) },
    ),
}
