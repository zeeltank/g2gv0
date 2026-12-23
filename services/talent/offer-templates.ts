/**
 * Offer letter templates: Talent > Administration > Templates.
 *
 * Backed by /talent/admin/offer-templates (hp_erp Docs/talent-management/OFFER-TEMPLATES-CONTRACT.md), which answers `{ status: 1|0, message, data }`:
 *
 *   GET  /talent/admin/offer-templates               the organisation's templates, active first          (admin, HR, auditors and executives may read)
 *   GET  /talent/admin/offer-templates/placeholders  the details a letter can merge in
 *   GET  /talent/admin/offer-templates/{id}          one template with its letter text
 *   POST /talent/admin/offer-templates/preview       { body } -> the whole letter as HTML, and the details it does not know    (write tier)
 *   POST /talent/admin/offer-templates               { title, body }                                      (administrator and HR only)
 *   PUT  /talent/admin/offer-templates/{id}          { title, body }
 *   POST /talent/admin/offer-templates/{id}/archive  and  /restore
 *
 * NO SUBJECT IS SENT. The organisation and the person come from the bearer token apiClient adds; the server ignores anything else a request says about either
 * (same as services/talent/me.ts), so there is nothing here to point at another organisation, and `created_by` is never ours to set.
 */

import { apiClient } from '@/services/core'
import { describeMyTalentFailure } from '@/services/talent/me'
import type { MyTalentFailure } from '@/types/my-talent'

export const OFFER_TEMPLATES_PATH = '/talent/admin/offer-templates'

/** What a refused write says. A 403 on Save, Archive or Restore is shown with this sentence whatever words the server used. */
export const OFFER_TEMPLATE_WRITE_REFUSED = 'Only an administrator or HR can change letter templates.'

/** The longest title and letter text the server accepts. */
export const OFFER_TEMPLATE_TITLE_MAX = 191
export const OFFER_TEMPLATE_BODY_MAX = 20000

export type OfferTemplateStatus = 'active' | 'archived'

/** One row of the list. */
export interface OfferTemplateRow {
  id: number
  title: string
  status: OfferTemplateStatus
  sort_order: number | null
  used_by_offers: number
  updated_at: string | null
  created_by_name: string | null
}

/** One template, as the editor needs it. `body` is the letter text the person writes, not HTML. */
export interface OfferTemplate {
  id: number
  title: string
  body: string
  status: OfferTemplateStatus
  sort_order: number | null
  updated_at: string | null
}

/** A detail a letter can merge in: `{candidate_name}` is `token`, "Candidate name" is `label`, `sample` is what the preview shows for it. */
export interface OfferPlaceholder {
  key: string
  token: string
  label: string
  sample: string
}

export interface OfferTemplatePreview {
  /** The whole letter, as a complete HTML document. Shown only inside a sandboxed frame, never injected into the page. */
  html: string
  /** Details written between curly brackets that the server does not know. */
  unknown_placeholders: string[]
}

export interface OfferTemplateInput {
  title: string
  body: string
  sort_order?: number
}

export type OfferTemplateFailure = MyTalentFailure

interface Envelope<T> {
  status: number | boolean
  message?: string
  data: T
}

/** Turns whatever a call threw into the sentence to print, and says what kind of failure it was. */
export function describeOfferTemplateFailure(error: unknown, fallback: string): OfferTemplateFailure {
  return describeMyTalentFailure(error, fallback)
}

function unwrap<T>(response: Envelope<T> | null | undefined): T {
  if (!response || response.status === 0 || response.status === false) {
    throw new Error(response?.message || 'The server did not accept that request.')
  }
  return response.data
}

function idOf(id: number): number {
  if (!Number.isInteger(id) || id <= 0) throw new Error('That template could not be identified.')
  return id
}

const statusOf = (value: unknown): OfferTemplateStatus => (value === 'archived' || value === 0 || value === '0' ? 'archived' : 'active')
const textOrNull = (value: unknown): string | null => (typeof value === 'string' && value.trim() !== '' ? value : null)
const numberOrNull = (value: unknown): number | null => (value === null || value === undefined || value === '' || !Number.isFinite(Number(value)) ? null : Number(value))

function toRow(raw: Record<string, unknown>): OfferTemplateRow {
  return {
    id: Number(raw.id),
    title: String(raw.title ?? ''),
    status: statusOf(raw.status),
    sort_order: numberOrNull(raw.sort_order),
    used_by_offers: Math.max(0, Math.floor(Number(raw.used_by_offers ?? 0)) || 0),
    updated_at: textOrNull(raw.updated_at),
    created_by_name: textOrNull(raw.created_by_name),
  }
}

function toTemplate(raw: Record<string, unknown> | null | undefined): OfferTemplate {
  if (!raw) throw new Error('The server sent no template.')
  return {
    id: Number(raw.id),
    title: String(raw.title ?? ''),
    body: String(raw.body ?? ''),
    status: statusOf(raw.status),
    sort_order: numberOrNull(raw.sort_order),
    updated_at: textOrNull(raw.updated_at),
  }
}

function toPlaceholder(raw: Record<string, unknown>): OfferPlaceholder {
  const key = String(raw.key ?? '')
  return {
    key,
    token: typeof raw.token === 'string' && raw.token !== '' ? raw.token : `{${key}}`,
    label: String(raw.label ?? key),
    sample: String(raw.sample ?? ''),
  }
}

const listOf = (value: unknown): Record<string, unknown>[] => (Array.isArray(value) ? (value as Record<string, unknown>[]) : [])

export const offerTemplatesService = {
  /** GET /talent/admin/offer-templates - every template of the organisation, active first. */
  async list(): Promise<OfferTemplateRow[]> {
    const response = await apiClient.get<Envelope<Record<string, unknown>[]>>(OFFER_TEMPLATES_PATH)
    return listOf(unwrap(response)).map(toRow)
  },

  /** GET /talent/admin/offer-templates/placeholders - the details the "Insert a detail" list offers. */
  async placeholders(): Promise<OfferPlaceholder[]> {
    const response = await apiClient.get<Envelope<Record<string, unknown>[]>>(`${OFFER_TEMPLATES_PATH}/placeholders`)
    return listOf(unwrap(response)).map(toPlaceholder)
  },

  /** GET /talent/admin/offer-templates/{id} */
  async get(id: number): Promise<OfferTemplate> {
    const response = await apiClient.get<Envelope<Record<string, unknown>>>(`${OFFER_TEMPLATES_PATH}/${idOf(id)}`)
    return toTemplate(unwrap(response))
  },

  /** POST /talent/admin/offer-templates/preview - the whole letter for this text, with sample details. Saves nothing. */
  async preview(body: string): Promise<OfferTemplatePreview> {
    const response = await apiClient.post<Envelope<{ html?: unknown; unknown_placeholders?: unknown } | null>>(`${OFFER_TEMPLATES_PATH}/preview`, { body })
    const data = unwrap(response)
    const unknown = Array.isArray(data?.unknown_placeholders) ? data.unknown_placeholders.map(String) : []
    return { html: String(data?.html ?? ''), unknown_placeholders: unknown }
  },

  /** POST /talent/admin/offer-templates - 422 when the title is taken or a detail is not one the letter knows. */
  async create(input: OfferTemplateInput): Promise<OfferTemplate> {
    const response = await apiClient.post<Envelope<Record<string, unknown>>>(OFFER_TEMPLATES_PATH, bodyOf(input))
    return toTemplate(unwrap(response))
  },

  /** PUT /talent/admin/offer-templates/{id} */
  async update(id: number, input: OfferTemplateInput): Promise<OfferTemplate> {
    const response = await apiClient.put<Envelope<Record<string, unknown>>>(`${OFFER_TEMPLATES_PATH}/${idOf(id)}`, bodyOf(input))
    return toTemplate(unwrap(response))
  },

  /** POST /talent/admin/offer-templates/{id}/archive - hides it from the picker; offers already using it keep using it. Safe to repeat. */
  async archive(id: number): Promise<OfferTemplate> {
    const response = await apiClient.post<Envelope<Record<string, unknown>>>(`${OFFER_TEMPLATES_PATH}/${idOf(id)}/archive`, {})
    return toTemplate(unwrap(response))
  },

  /** POST /talent/admin/offer-templates/{id}/restore - safe to repeat. */
  async restore(id: number): Promise<OfferTemplate> {
    const response = await apiClient.post<Envelope<Record<string, unknown>>>(`${OFFER_TEMPLATES_PATH}/${idOf(id)}/restore`, {})
    return toTemplate(unwrap(response))
  },
}

/** Exactly the fields the contract lists, and `sort_order` only when there is one. */
function bodyOf(input: OfferTemplateInput): OfferTemplateInput {
  return {
    title: input.title,
    body: input.body,
    ...(input.sort_order === undefined ? {} : { sort_order: input.sort_order }),
  }
}
