/**
 * The Audit Log API client.
 *
 * Every route hangs off `/api/audit` and answers the application's own envelope `{status, message, data}` (CONTRACT section 4), which is what `apiClient` parses. It
 * sends the caller's token as an `Authorization: Bearer` header and never as a query parameter, so the credential does not end up in an access log or a browser history.
 * The tenant is decided by the token on the server; nothing here sends one.
 */

import { ApiError, apiClient, buildApiUrl } from '@/services/core'
import { readLaravelSession } from '@/lib/laravel-session'
import { normaliseScopes } from '@/lib/audit/module-view'
import type {
  AuditEntryDetail,
  AuditFacets,
  AuditHealth,
  AuditPage,
  AuditQueryParams,
  AuditSource,
} from './types'

export type * from './types'

interface Envelope<T> {
  status?: number | string
  message?: string
  data?: T
}

function unwrap<T>(envelope: Envelope<T> | null | undefined, fallback: string): T {
  if (!envelope || String(envelope.status) === '0' || envelope.data === undefined || envelope.data === null) {
    throw new ApiError(envelope?.message || fallback, 200)
  }

  return envelope.data
}

/** The list's key is not named by the contract: `entries` is what the domain class returns, `events` is the other likely spelling. */
function toPage(data: unknown): AuditPage {
  const raw = (data ?? {}) as { entries?: unknown; events?: unknown; next_cursor?: unknown; as_of?: unknown }
  const entries = Array.isArray(raw.entries) ? raw.entries : Array.isArray(raw.events) ? raw.events : []

  return {
    entries: entries as AuditPage['entries'],
    next_cursor: typeof raw.next_cursor === 'string' && raw.next_cursor !== '' ? raw.next_cursor : null,
    as_of: typeof raw.as_of === 'string' ? raw.as_of : null,
  }
}

/** One event, with its changes. The detail may arrive bare or under `event`. */
function toDetail(data: unknown): AuditEntryDetail {
  const raw = data as { event?: AuditEntryDetail } & Partial<AuditEntryDetail>
  const detail = (raw && raw.id === undefined && raw.event ? raw.event : raw) as AuditEntryDetail

  return {
    ...detail,
    changes: Array.isArray(detail.changes) ? detail.changes : [],
    technical: detail.technical ?? null,
  }
}

async function errorFrom(response: Response, fallback: string): Promise<ApiError> {
  try {
    const payload = (await response.json()) as { message?: string; errors?: Record<string, string[]> }

    return new ApiError(payload.message || fallback, response.status, payload.errors)
  } catch {
    return new ApiError(fallback, response.status)
  }
}

export const auditService = {
  /** The central list. Newest first, 50 a page, `next_cursor` to go on. */
  events: async (params: AuditQueryParams = {}): Promise<AuditPage> =>
    toPage(unwrap(await apiClient.get<Envelope<unknown>>('/audit/events', params), 'The audit log could not be read.')),

  /**
   * One event with its changes; `technical` only for the full tier. The endpoint follows where the row came from, because each list has its own rule about who may open
   * a row: the central log (`/events/{id}`, needs the Audit right), My activity (`/mine/{id}`, a token is enough) and one record's history (`/history/{id}` with the same
   * subject, so the event must belong to that record).
   */
  event: async (id: number, source: AuditSource = { kind: 'events' }): Promise<AuditEntryDetail> => {
    const fallback = 'That entry could not be read.'

    if (source.kind === 'mine') {
      return toDetail(unwrap(await apiClient.get<Envelope<unknown>>(`/audit/mine/${id}`), fallback))
    }

    if (source.kind === 'history') {
      return toDetail(
        unwrap(
          await apiClient.get<Envelope<unknown>>(`/audit/history/${id}`, {
            subject_type: source.subjectType,
            subject_id: String(source.subjectId),
          }),
          fallback,
        ),
      )
    }

    return toDetail(unwrap(await apiClient.get<Envelope<unknown>>(`/audit/events/${id}`), fallback))
  },

  facets: async (): Promise<AuditFacets> => {
    const data = unwrap(await apiClient.get<Envelope<Partial<AuditFacets>>>('/audit/facets'), 'The filters could not be loaded.')

    return {
      modules: Array.isArray(data.modules) ? data.modules : [],
      actions: Array.isArray(data.actions) ? data.actions : [],
      outcomes: data.outcomes,
      tiers: data.tiers,
      can_export: data.can_export,
      scopes: normaliseScopes(data.scopes),
    }
  },

  /** The history of ONE record: `?subject_type=employee&subject_id=123`. */
  history: async (subjectType: string, subjectId: number | string, params: AuditQueryParams = {}): Promise<AuditPage> =>
    toPage(
      unwrap(
        await apiClient.get<Envelope<unknown>>('/audit/history', {
          ...params,
          subject_type: subjectType,
          subject_id: String(subjectId),
        }),
        'The history could not be read.',
      ),
    ),

  /** My activity: what I did, and what was done about me. Takes no subject, so it cannot be pointed at anyone else. */
  mine: async (params: AuditQueryParams = {}): Promise<AuditPage> =>
    toPage(unwrap(await apiClient.get<Envelope<unknown>>('/audit/mine', params), 'Your activity could not be read.')),

  health: async (): Promise<AuditHealth> =>
    unwrap(await apiClient.get<Envelope<AuditHealth>>('/audit/health'), 'The audit status could not be read.'),

  /** Whichever list `source` names. The one call the list hook makes. */
  page: (source: AuditSource, params: AuditQueryParams): Promise<AuditPage> => {
    if (source.kind === 'mine') return auditService.mine(params)
    if (source.kind === 'history') return auditService.history(source.subjectType, source.subjectId, params)

    return auditService.events(params)
  },

  /**
   * Where the CSV lives. A plain link to it cannot work (it needs the Authorization header), so the screen calls `downloadExport`; this is for a test, a log line or a
   * support note.
   */
  exportUrl: (params: AuditQueryParams = {}): string => buildApiUrl('/audit/export', params),

  /** The CSV as a file, fetched with the header. The server writes an `audit.exported` event of its own. */
  downloadExport: async (params: AuditQueryParams = {}): Promise<{ blob: Blob; filename: string }> => {
    const token = readLaravelSession()?.token
    const response = await fetch(buildApiUrl('/audit/export', params), {
      headers: { Accept: 'text/csv, application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
    })

    if (!response.ok) throw await errorFrom(response, 'The export could not be created.')

    const named = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(response.headers.get('Content-Disposition') ?? '')

    return { blob: await response.blob(), filename: named?.[1] ? decodeURIComponent(named[1]) : 'audit-log.csv' }
  },
}
