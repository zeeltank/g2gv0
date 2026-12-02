import { apiClient } from '@/services/core'

/**
 * The place lists of Region (zone) > State > City: hp_erp `GET /api/geo/zones`, `/api/geo/states`, `/api/geo/cities` (GEO-CONTRACT.md part 2.1). Reference data that is the same for every
 * organisation, so the signed-in token the shared client sends is all that is asked: no organisation or user is named here.
 *
 * Every answer is read into `{ data, available, ... }`. `available` is false when the server has not run its database step yet (it answers `meta.available: false`), when the answer carries no
 * `meta` at all (an older server), and the screens then keep the plain boxes they always had. The ids are OUR ids: use `id` for filters and for saving on a record; `code` is the dataset's own
 * state code and `source_id` the dataset's city id (what a Generate Signals place sends).
 */

export interface GeoZone {
  code: string
  name: string
}

export interface GeoState {
  id: number
  code: string
  name: string
  kind: string | null
  /** The zone code (`north`, `north_east`, ...); null outside India. */
  zone: string | null
  zone_name: string | null
}

export interface GeoCity {
  id: number
  name: string
  source_id: number
}

export interface GeoAnswer<T> {
  data: T[]
  /** False until the server's place tables exist; the screens draw their plain boxes then. */
  available: boolean
  /** Cities only: how many cities match, and whether the list was cut to `limit`. */
  total: number
  truncated: boolean
}

/** What the pickers need. Components take this shape, so a test can hand them a fake. */
export interface GeoApi {
  zones(): Promise<GeoAnswer<GeoZone>>
  states(country: string, zone?: string | null): Promise<GeoAnswer<GeoState>>
  cities(stateId: number, query?: string, limit?: number): Promise<GeoAnswer<GeoCity>>
}

export const CITY_LIMIT = 50

interface Raw<T> {
  status?: number
  data?: T[]
  meta?: { available?: boolean; total?: number; truncated?: boolean }
}

function read<T>(raw: Raw<T> | null | undefined): GeoAnswer<T> {
  const data = Array.isArray(raw?.data) ? raw.data : []
  return { data, available: raw?.meta?.available === true, total: typeof raw?.meta?.total === 'number' ? raw.meta.total : data.length, truncated: raw?.meta?.truncated === true }
}

/** The calls themselves. Nothing is remembered here: see `createGeoLoader`. */
export const geoService: GeoApi = {
  zones: async () => read(await apiClient.get<Raw<GeoZone>>('/geo/zones')),
  states: async (country, zone) => read(await apiClient.get<Raw<GeoState>>('/geo/states', { country: country.toUpperCase(), ...(zone ? { zone } : {}) })),
  cities: async (stateId, query = '', limit = CITY_LIMIT) => read(await apiClient.get<Raw<GeoCity>>('/geo/cities', { state_id: String(stateId), ...(query.trim() ? { q: query.trim() } : {}), limit: String(limit) })),
}

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * The same calls, remembered for the session: the lists change only when the owner refreshes the data, so a picker opened ten times asks the server once. Two callers that ask for the same
 * thing at the same time share one request. A FAILURE is never remembered (the next call asks again), and neither is an answer that says the server is not set up (it may be after the next
 * deploy, and asking is cheap).
 */
export function createGeoLoader(api: GeoApi = geoService): GeoApi & { readonly requests: number } {
  const memo = new Map<string, Promise<GeoAnswer<unknown>>>()
  let sent = 0

  const once = <T>(key: string, make: () => Promise<GeoAnswer<T>>): Promise<GeoAnswer<T>> => {
    const hit = memo.get(key)
    if (hit) return hit as Promise<GeoAnswer<T>>
    sent += 1
    const promise = make().then(
      (answer) => {
        if (!answer.available) memo.delete(key)
        return answer
      },
      (error) => {
        memo.delete(key)
        throw error
      },
    )
    memo.set(key, promise as Promise<GeoAnswer<unknown>>)
    return promise
  }

  return {
    zones: () => once('zones', () => api.zones()),
    states: (country, zone) => once(`states|${country.toUpperCase()}|${zone ?? ''}`, () => api.states(country, zone)),
    cities: (stateId, query = '', limit = CITY_LIMIT) => once(`cities|${stateId}|${fold(query)}|${limit}`, () => api.cities(stateId, query, limit)),
    get requests() { return sent },
  }
}

/** The one shared by every picker in the page (a browser tab is one session). */
export const geoLoader = createGeoLoader()
