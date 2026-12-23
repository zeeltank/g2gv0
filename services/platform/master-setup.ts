/**
 * Master setup: the calls to the server, one function per route, under `/api/platform/master-setup`.
 *
 * ── WHY THIS HAS ITS OWN TRANSPORT ──────────────────────────────────────────
 *
 * `platformRequest` (lib/platform/client.ts) cannot be cancelled: it takes no `AbortSignal`. The "What this does" panel asks the server on every change, a moment after the
 * person stops typing, and has to drop the answer to a question that is already out of date. So this file does what `platformRequest` does, in the same order and with the same
 * envelope `{ success, message, data, errors }`, and adds a `signal`. It throws the same error class (`PlatformApiError`), so a screen tests one type.
 * (An `AbortError` is passed through untouched: it is not a failure, it is a question that was withdrawn.)
 *
 * ── THE ORGANISATION IS NEVER SENT ──────────────────────────────────────────
 *
 * The server takes the organisation from the token, so no call here has a way to name one.
 *
 * ── WHY THERE IS AN OBJECT AS WELL AS THE FUNCTIONS ─────────────────────────
 *
 * Screens and hooks take a `MasterSetupClient`, so a test can hand them a fake with no network. The default is `masterSetupClient`, the real one. Nothing is cached.
 */

import { resolveApiBaseUrl } from '@/lib/api-config'
import { readLaravelSession } from '@/lib/laravel-session'
import { PlatformApiError } from '@/lib/platform/client'
import type {
  AreaDetail,
  AreasResponse,
  HistoryEntry,
  ImpactResult,
  LivePreview,
  OpeningMode,
  PersonHit,
  PreviewRequest,
  PreviewResult,
  ResolveResult,
  SaveRequest,
  SaveResult,
  ScopeRef,
  TurnOnResult,
} from '@/types/master-setup'

export { PlatformApiError }

const BASE = '/master-setup'

type Params = Record<string, string | number | undefined | null>

interface Envelope<T> {
  success: boolean
  message: string
  data: T | null
  errors?: Record<string, string[]> | null
}

const part = (value: string | number) => encodeURIComponent(String(value))

function urlOf(path: string, params?: Params): string {
  const url = `${resolveApiBaseUrl()}/platform${path}`
  if (!params) return url

  const search = new URLSearchParams()
  for (const [key, value] of Object.entries(params)) {
    if (value === undefined || value === null || value === '') continue
    search.set(key, String(value))
  }

  const query = search.toString()

  return query ? `${url}?${query}` : url
}

async function call<T>(path: string, init: { params?: Params; method?: 'GET' | 'POST'; body?: unknown; signal?: AbortSignal } = {}): Promise<T> {
  const session = readLaravelSession()
  if (!session?.token) throw new PlatformApiError('Sign in to use Platform Services.', 401)

  const body = init.body
  let response: Response

  try {
    response = await fetch(urlOf(path, init.params), {
      method: init.method ?? 'GET',
      // A screen that shows what a rule does today must not show an old answer.
      cache: 'no-store',
      signal: init.signal,
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${String(session.token)}`,
        ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
      },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
  } catch (cause) {
    // A withdrawn question is passed on as it is; anything else is the network.
    if (cause instanceof Error && cause.name === 'AbortError') throw cause
    throw new PlatformApiError('The server could not be reached.', 0)
  }

  const text = await response.text()
  let envelope: Envelope<T>

  try {
    envelope = (text.trim() ? JSON.parse(text) : {}) as Envelope<T>
  } catch {
    throw new PlatformApiError('The server sent an answer that could not be read.', response.status || 500)
  }

  if (!response.ok || envelope.success === false) {
    throw new PlatformApiError(envelope.message || `The request failed (${response.status}).`, response.status, envelope.errors ?? {})
  }

  return envelope.data as T
}

const scopeParams = (scope: ScopeRef): Params => ({ scope_type: scope.scope_type, scope_id: scope.scope_id })

/** Every area this person may open, with the setting in force in words. `module` narrows to one module's areas. */
export function getAreas(module?: string | null, signal?: AbortSignal): Promise<AreasResponse> {
  return call<AreasResponse>(`${BASE}/areas`, { params: { module: module ?? undefined }, signal })
}

export function getArea(key: string, signal?: AbortSignal): Promise<AreaDetail> {
  return call<AreaDetail>(`${BASE}/areas/${part(key)}`, { signal })
}

/** Every change of one group's rule, newest first. */
export function getHistory(key: string, scope: ScopeRef, signal?: AbortSignal): Promise<HistoryEntry[]> {
  return call<HistoryEntry[]>(`${BASE}/areas/${part(key)}/history`, { params: scopeParams(scope), signal })
}

/** How many people a rule for this group reaches, and the first few of them by name. */
export function getImpact(key: string, scope: ScopeRef, signal?: AbortSignal): Promise<ImpactResult> {
  return call<ImpactResult>(`${BASE}/areas/${part(key)}/impact`, { params: scopeParams(scope), signal })
}

/** Which rule applies to one person on one day, and why. */
export function getWhy(key: string, query: { user_id: number; as_of?: string }, signal?: AbortSignal): Promise<ResolveResult> {
  return call<ResolveResult>(`${BASE}/areas/${part(key)}/resolve`, { params: { user_id: query.user_id, as_of: query.as_of }, signal })
}

/** What a rule does for a person, without saving anything. */
export function previewPolicy(key: string, body: PreviewRequest, signal?: AbortSignal): Promise<PreviewResult> {
  return call<PreviewResult>(`${BASE}/areas/${part(key)}/preview`, { method: 'POST', body, signal })
}

/** Saves a change of a rule. It is a new change; nothing that was saved before is edited. */
export function saveChange(key: string, body: SaveRequest): Promise<SaveResult> {
  return call<SaveResult>(`${BASE}/areas/${part(key)}/versions`, { method: 'POST', body })
}

/** Up to 20 people of this organisation whose name matches. */
export function searchPeople(q: string, signal?: AbortSignal): Promise<PersonHit[]> {
  return call<PersonHit[]>(`${BASE}/people`, { params: { q }, signal })
}

/** What turning an area on would do. A 404 means this area has no on / off. */
export function getLivePreview(key: string, signal?: AbortSignal): Promise<LivePreview> {
  return call<LivePreview>(`${BASE}/areas/${part(key)}/live-preview`, { signal })
}

/**
 * Turns an area on. `opening` is how people start, one of the `modes` the preview gave; left out, the server uses the preview's own default (and an unknown value is the default too,
 * never an error). The answer says which way people started.
 */
export function turnOn(key: string, from: string, opening?: OpeningMode): Promise<TurnOnResult> {
  return call<TurnOnResult>(`${BASE}/areas/${part(key)}/turn-on`, { method: 'POST', body: { from, opening } })
}

export function turnOff(key: string): Promise<unknown> {
  return call<unknown>(`${BASE}/areas/${part(key)}/turn-off`, { method: 'POST', body: {} })
}

export interface MasterSetupClient {
  getAreas: typeof getAreas
  getArea: typeof getArea
  getHistory: typeof getHistory
  getImpact: typeof getImpact
  getWhy: typeof getWhy
  previewPolicy: typeof previewPolicy
  saveChange: typeof saveChange
  searchPeople: typeof searchPeople
  getLivePreview: typeof getLivePreview
  turnOn: typeof turnOn
  turnOff: typeof turnOff
}

/** Everything above as one object, so a screen or a hook can be handed another one (a fake, in a test). */
export const masterSetupClient: MasterSetupClient = {
  getAreas,
  getArea,
  getHistory,
  getImpact,
  getWhy,
  previewPolicy,
  saveChange,
  searchPeople,
  getLivePreview,
  turnOn,
  turnOff,
}
