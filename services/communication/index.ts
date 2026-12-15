/**
 * Communication: typed calls over the platform transport (`lib/platform/client.ts`), one function per endpoint of CONTRACT section 9.
 *
 * ── THE ORGANISATION IS NEVER AN ARGUMENT ───────────────────────────────────
 *
 * It comes from the token's scope on the server. The only scoping input a screen has is `module` (`?module=hrms`, the decentralised view of the same page); absent
 * means the central view. Every function that reads or writes takes it as an optional last argument and passes it through the transport's params map, which drops
 * an empty value, so the central view sends no `module` at all.
 *
 * ── WHAT THIS FILE DOES NOT DO ──────────────────────────────────────────────
 *
 * It formats nothing and words nothing: times arrive as `*_label`, states as `state_label`, refusals as sentences. A 422 reaches the caller as a `PlatformApiError`
 * whose `fieldErrors` maps a bare field name (`server`, `port`, `body`) to its sentence.
 *
 * The self-service preference calls (My Profile > Notifications) are not here: they answer the older account envelope and live in `services/account`.
 */

import { platformRequest } from '@/lib/platform/client'
import type {
  AccountsPayload,
  AccountTestResult,
  CommunicationAccount,
  CommunicationOverview,
  CreateAccountBody,
  ExplainBody,
  ExplainResult,
  MessageDetail,
  MessageFilters,
  MessagesPayload,
  MessageChannel,
  MessageTypeRow,
  PreviewBody,
  PreviewResult,
  RulesPayload,
  SaveRulesBody,
  SaveTemplateBody,
  SendBody,
  SendResult,
  TemplateChannel,
  TemplatePayload,
  UpdateAccountBody,
} from '@/lib/communication/types'

const BASE = '/communication'

/** A key such as `smtp:12` holds a colon; the router decodes it, so it is encoded the same way for every call. */
const part = (value: string | number) => encodeURIComponent(String(value))

// ── Strip ────────────────────────────────────────────────────────────────────

export function fetchOverview(module?: string): Promise<CommunicationOverview> {
  return platformRequest<CommunicationOverview>(`${BASE}/overview`, { module })
}

// ── Accounts ─────────────────────────────────────────────────────────────────

export function fetchAccounts(module?: string): Promise<AccountsPayload> {
  return platformRequest<AccountsPayload>(`${BASE}/accounts`, { module })
}

export function createAccount(body: CreateAccountBody, module?: string): Promise<{ account: CommunicationAccount }> {
  return platformRequest<{ account: CommunicationAccount }>(`${BASE}/accounts`, { module }, { method: 'POST', body })
}

/** A secret left out, or sent empty, keeps the stored one; so does any non-secret field left out (9b answer 6). */
export function updateAccount(key: string, body: UpdateAccountBody, module?: string): Promise<{ account: CommunicationAccount }> {
  return platformRequest<{ account: CommunicationAccount }>(`${BASE}/accounts/${part(key)}`, { module }, { method: 'PUT', body })
}

/** The existing soft delete. */
export function deleteAccount(key: string, module?: string): Promise<{ removed: boolean }> {
  return platformRequest<{ removed: boolean }>(`${BASE}/accounts/${part(key)}`, { module }, { method: 'DELETE' })
}

/** `to` must be the caller's own address or number, or on the test list; the server answers 422 with a sentence otherwise. */
export function testAccount(key: string, to?: string, module?: string): Promise<AccountTestResult> {
  return platformRequest<AccountTestResult>(`${BASE}/accounts/${part(key)}/test`, { module }, {
    method: 'POST',
    body: to ? { to } : {},
  })
}

// ── Message types and their templates ────────────────────────────────────────

/** 9b answer 5: a named array inside `data`, never a bare array. */
export function fetchMessageTypes(params: { module?: string; q?: string } = {}): Promise<{ types: MessageTypeRow[] }> {
  return platformRequest<{ types: MessageTypeRow[] }>(`${BASE}/message-types`, { module: params.module, q: params.q })
}

export function fetchTemplate(type: string, module?: string): Promise<TemplatePayload> {
  return platformRequest<TemplatePayload>(`${BASE}/templates/${part(type)}`, { module })
}

export function saveTemplate(type: string, channel: MessageChannel, body: SaveTemplateBody, module?: string): Promise<TemplateChannel> {
  return platformRequest<TemplateChannel>(`${BASE}/templates/${part(type)}/${part(channel)}`, { module }, { method: 'PUT', body })
}

/** Back to the platform default. */
export function resetTemplate(type: string, channel: MessageChannel, module?: string): Promise<{ reset: boolean }> {
  return platformRequest<{ reset: boolean }>(`${BASE}/templates/${part(type)}/${part(channel)}`, { module }, { method: 'DELETE' })
}

export function previewTemplate(type: string, channel: MessageChannel, body: PreviewBody, module?: string): Promise<PreviewResult> {
  return platformRequest<PreviewResult>(`${BASE}/templates/${part(type)}/${part(channel)}/preview`, { module }, { method: 'POST', body })
}

/** One real message to the caller, never to anyone else (9a). The outcome is one result of `POST /send`. */
export function sendTemplateTest(
  type: string,
  channel: MessageChannel,
  body: { subject?: string; body: string },
  module?: string,
): Promise<{ result: SendResult['results'][number] }> {
  return platformRequest<{ result: SendResult['results'][number] }>(
    `${BASE}/templates/${part(type)}/${part(channel)}/test`,
    { module },
    { method: 'POST', body },
  )
}

// ── Activity ─────────────────────────────────────────────────────────────────

export function fetchMessages(filters: MessageFilters = {}): Promise<MessagesPayload> {
  return platformRequest<MessagesPayload>(`${BASE}/messages`, {
    module: filters.module,
    state: filters.state,
    channel: filters.channel,
    from: filters.from,
    to: filters.to,
    q: filters.q,
    page: filters.page,
  })
}

export function fetchMessage(id: number | string, module?: string): Promise<MessageDetail> {
  return platformRequest<MessageDetail>(`${BASE}/messages/${part(id)}`, { module })
}

/** Only where CONTRACT section 4 allows it; otherwise the server answers 409 with the reason as a sentence. */
export function retryMessage(id: number | string, module?: string): Promise<unknown> {
  return platformRequest<unknown>(`${BASE}/messages/${part(id)}/retry`, { module }, { method: 'POST', body: {} })
}

// ── Rules ────────────────────────────────────────────────────────────────────

export function fetchRules(module?: string): Promise<RulesPayload> {
  return platformRequest<RulesPayload>(`${BASE}/rules`, { module })
}

/** `mode: 'live'` without `confirm_live: true` is refused with a 422: the confirmation is enforced here as well as on the screen. */
export function saveRules(body: SaveRulesBody, module?: string): Promise<RulesPayload> {
  return platformRequest<RulesPayload>(`${BASE}/rules`, { module }, { method: 'PUT', body })
}

// ── Explain and send ─────────────────────────────────────────────────────────

/** ONE recipient per call (9b answer 9): a dialog with several asks once for each. */
export function explainSend(body: ExplainBody, module: string | undefined = body.module): Promise<ExplainResult> {
  return platformRequest<ExplainResult>(`${BASE}/explain`, { module }, { method: 'POST', body })
}

/** The module the message is sent for is in the body, and also in the address, because the right the server checks is named by the address. */
export function sendMessage(body: SendBody, module: string | undefined = body.module): Promise<SendResult> {
  return platformRequest<SendResult>(`${BASE}/send`, { module }, { method: 'POST', body })
}
