/**
 * Help Guide: typed calls over the platform transport (`lib/platform/client.ts`), one function per
 * endpoint of contract section 4.
 *
 * ── WHY THE PLATFORM TRANSPORT AND NOT `webClient` ──────────────────────────
 *
 * The contract says to use `webClient` and `withLaravelParams`. The endpoint is built on
 * `PlatformController::success()`, which answers `{success, message, data, errors}` (not the older
 * `{status_code, message, data}`), and `platformRequest` is the client that reads exactly that and
 * sends the token in the Authorization header. `withLaravelParams` would put the token and the
 * organisation in the URL, and the contract itself says neither comes from request input.
 *
 * The organisation is never an argument: it comes from the token's scope on the server.
 *
 * ── THE PDF ─────────────────────────────────────────────────────────────────
 *
 * `fetchGuideFile` is the one call that is not JSON. It goes through `apiClient.getBlob`, the same
 * call `accountService.fetchDocument` uses for a personnel document: the bytes are fetched with the
 * token in a header and handed to the page as a blob, because an `<iframe>` sends no header. A
 * refusal arrives as the server's own sentence. There is no call that takes a document id: a guide
 * is only ever opened through its entry, so every reading rule is applied by the server (contract 4.3).
 */

import { apiClient } from '@/services/core'
import { platformRequest } from '@/lib/platform/client'
import type {
  HelpEntry,
  HelpEntryBody,
  HelpEventBody,
  HelpInsights,
  HelpListParams,
  HelpListResponse,
} from './types'

export type {
  HelpContentType,
  HelpEntry,
  HelpEntryBody,
  HelpEntryStatus,
  HelpEventBody,
  HelpEventKind,
  HelpInsights,
  HelpListParams,
  HelpListResponse,
  HelpMatch,
  HelpModule,
  HelpUploadFields,
} from './types'

const BASE = '/help-guides'

export function fetchGuides(params: HelpListParams = {}): Promise<HelpListResponse> {
  return platformRequest<HelpListResponse>(BASE, {
    module_link: params.module_link,
    path: params.path,
    q: params.q?.trim() || undefined,
    content_type: params.content_type,
    limit: params.limit,
  })
}

export function fetchGuide(entryId: number): Promise<HelpEntry> {
  return platformRequest<HelpEntry>(`${BASE}/${entryId}`)
}

/** The PDF, as a Blob. 404 (not 403) when the reader may not see it. */
export function fetchGuideFile(entryId: number): Promise<Blob> {
  return apiClient.getBlob(`/platform/help-guides/${entryId}/file`)
}

/** Best effort: a lost event must never break reading, so the caller does not wait on it or show its failure. */
export function sendHelpEvent(body: HelpEventBody): Promise<unknown> {
  return platformRequest<unknown>(`${BASE}/events`, undefined, { method: 'POST', body }).catch(() => undefined)
}

/** Authors only (Help edit). A 403 here is also how the screens learn that the caller is not an author. */
export function fetchInsights(): Promise<HelpInsights> {
  return platformRequest<HelpInsights>(`${BASE}/insights`)
}

export function createEntry(body: HelpEntryBody): Promise<HelpEntry> {
  return platformRequest<HelpEntry>(`${BASE}/entries`, undefined, { method: 'POST', body })
}

export function updateEntry(entryId: number, body: Omit<HelpEntryBody, 'document_id'>): Promise<HelpEntry> {
  return platformRequest<HelpEntry>(`${BASE}/entries/${entryId}`, undefined, { method: 'PUT', body })
}

/** Removes the placement. The document stays in the Document Library. */
export function deleteEntry(entryId: number): Promise<unknown> {
  return platformRequest<unknown>(`${BASE}/entries/${entryId}`, undefined, { method: 'DELETE' })
}
