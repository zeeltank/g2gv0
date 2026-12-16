/**
 * Field settings: the calls to the server, one function per route of CONTRACT.md section 5.
 *
 * Every call goes through `platformRequest`, which adds the token, unwraps the platform envelope `{ success, message, data }` and throws a PlatformApiError
 * for a refusal. The routes live under `/api/platform/field-settings`, so the paths here start at `/field-settings`.
 *
 * ── THE ORGANISATION IS NEVER SENT ──────────────────────────────────────────
 *
 * The server takes the organisation from the token and ignores a header or a `sub_institute_id` on these routes (rule R5), so no call here has a way to name one.
 *
 * ── WHY THERE IS AN OBJECT AS WELL AS THE FUNCTIONS ─────────────────────────
 *
 * Screens and the hook take a `FieldsClient` so a test can hand them a fake with no network. The default is `fieldsClient`, the real one. Nothing here caches:
 * a screen that shows a field the server no longer has would be wrong in the way that matters most.
 */

import { platformRequest, PlatformApiError, describePlatformError } from '@/lib/platform/client'
import type {
  Catalogue,
  FieldInput,
  FieldUpdate,
  FormView,
  IdResult,
  ImpactResult,
  ListSurfaceKey,
  MoveDirection,
  OfferPreview,
  OrgStateResult,
  RecordValues,
  ResolveResult,
  SaveValuesResult,
  SurfaceKey,
  ValuesBatch,
} from './types'

export { PlatformApiError, describePlatformError }

const BASE = '/field-settings'

const part = (value: string | number) => encodeURIComponent(String(value))

export function getCatalogue(): Promise<Catalogue> {
  return platformRequest<Catalogue>(`${BASE}/catalogue`)
}

export function getForm(entity: string, surface: SurfaceKey): Promise<FormView> {
  return platformRequest<FormView>(`${BASE}/forms/${part(entity)}`, { surface })
}

export function createField(input: FieldInput): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields`, undefined, { method: 'POST', body: input })
}

export function updateField(id: number, input: FieldUpdate): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields/${part(id)}`, undefined, { method: 'PUT', body: input })
}

export function hideField(id: number): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields/${part(id)}/hide`, undefined, { method: 'POST' })
}

export function showField(id: number): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields/${part(id)}/show`, undefined, { method: 'POST' })
}

export function moveField(id: number, direction: MoveDirection): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields/${part(id)}/move`, undefined, { method: 'POST', body: { direction } })
}

/** How many organisations an offer would reach and how many already have a field of that name. Changes nothing. */
export function previewOffer(id: number): Promise<OfferPreview> {
  return platformRequest<OfferPreview>(`${BASE}/fields/${part(id)}/offer`, { dry: 1 }, { method: 'POST' })
}

/** Offers an organisation's field to every organisation. Platform owners only. */
export function offerField(id: number): Promise<IdResult> {
  return platformRequest<IdResult>(`${BASE}/fields/${part(id)}/offer`, undefined, { method: 'POST' })
}

/** An organisation switches a field the platform offers on or off for itself. */
export function setOrgState(id: number, enabled: boolean): Promise<OrgStateResult> {
  return platformRequest<OrgStateResult>(`${BASE}/fields/${part(id)}/org-state`, undefined, { method: 'POST', body: { enabled } })
}

/** How many saved answers hiding the field keeps. */
export function getImpact(id: number): Promise<ImpactResult> {
  return platformRequest<ImpactResult>(`${BASE}/fields/${part(id)}/impact`)
}

/** The fields one form shows this person, in order, with the record's answers when `record` is given. */
export function resolveFields(entity: string, surface: SurfaceKey | ListSurfaceKey, record?: number | null): Promise<ResolveResult> {
  return platformRequest<ResolveResult>(`${BASE}/resolve/${part(entity)}/${part(surface)}`, record ? { record } : undefined)
}

/** The answers of a list of records in one call: of every field the person may see in a list, or only of the fields named (a table that shows three columns asks for three). */
export function getValues(entity: string, ids: readonly number[], fields?: readonly number[]): Promise<ValuesBatch> {
  return platformRequest<ValuesBatch>(`${BASE}/values/${part(entity)}`, { ids: ids.join(','), ...(fields && fields.length > 0 ? { fields: fields.join(',') } : {}) })
}

/**
 * One record's answers: field id to answer.
 *
 * The contract names this route but gives its reply no shape (section 9 shows the batch and the save). It is read as the single-record form of the batch, and
 * the batch form (`values` keyed by record id first) is accepted too, so the screen keeps working whichever the server settles on.
 */
export async function getRecordValues(entity: string, id: number): Promise<RecordValues> {
  const reply = await platformRequest<{ fields?: RecordValues['fields']; values?: Record<string, unknown> }>(`${BASE}/values/${part(entity)}/${part(id)}`)
  const values = reply.values ?? {}
  const nested = values[String(id)]
  const own = nested !== null && typeof nested === 'object' && !Array.isArray(nested) ? (nested as Record<string, string | null>) : (values as Record<string, string | null>)

  return { fields: reply.fields ?? [], values: own }
}

/** Saves answers through the generic route, for a screen that is not yet adopted by the guard. A host that sends `custom_fields` with its own request does not need it. */
export function saveValues(entity: string, id: number, values: Record<string, string | null>): Promise<SaveValuesResult> {
  return platformRequest<SaveValuesResult>(`${BASE}/values/${part(entity)}/${part(id)}`, undefined, { method: 'POST', body: { values } })
}

/** Everything above as one object, so a screen or a hook can be handed another one (a fake, in a test). */
export interface FieldsClient {
  getCatalogue: typeof getCatalogue
  getForm: typeof getForm
  createField: typeof createField
  updateField: typeof updateField
  hideField: typeof hideField
  showField: typeof showField
  moveField: typeof moveField
  previewOffer: typeof previewOffer
  offerField: typeof offerField
  setOrgState: typeof setOrgState
  getImpact: typeof getImpact
  resolveFields: typeof resolveFields
  getValues: typeof getValues
  getRecordValues: typeof getRecordValues
  saveValues: typeof saveValues
}

export const fieldsClient: FieldsClient = {
  getCatalogue,
  getForm,
  createField,
  updateField,
  hideField,
  showField,
  moveField,
  previewOffer,
  offerField,
  setOrgState,
  getImpact,
  resolveFields,
  getValues,
  getRecordValues,
  saveValues,
}

/**
 * The sentences a failure carries, key to list of sentences. The server sends a list per key; one older route sends a single sentence, and a screen that read
 * `errors[key][0]` off that would show its first LETTER. Blank values and anything that is not text are dropped.
 */
export function fieldMessages(cause: unknown): Record<string, string[]> {
  // The platform's own failure carries `fieldErrors`; the older client the Sales and Marketing screens use (`ApiError`) carries the same Laravel `{ field: [sentences] }` as `errors`.
  const carried: unknown = cause instanceof PlatformApiError ? cause.fieldErrors : cause instanceof Error ? (cause as Error & { errors?: unknown }).errors : undefined

  if (carried === undefined || carried === null || typeof carried !== 'object' || Array.isArray(carried)) return {}

  const out: Record<string, string[]> = {}

  for (const [key, value] of Object.entries(carried) as Array<[string, unknown]>) {
    const list = (Array.isArray(value) ? value : [value]).filter((item): item is string => typeof item === 'string' && item.trim() !== '')
    if (list.length > 0) out[key] = list
  }

  return out
}
