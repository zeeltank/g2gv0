import type { GeoAnswer, GeoApi, GeoCity, GeoState, GeoZone } from '../../services/geo/geo'
import { NOT_RECORDED, type GeoFacets, type GeoFilter, type GeoOption } from './geo-model'

/**
 * A small India for the tests of everything that draws or sends a place: six zones, six states, nine cities (two cities called Aurangabad would be the trap in real data; here the names
 * are distinct so a wrong id is visible in the words). Test support only: it has no tests of its own, and it never touches the network.
 *
 *   West   Gujarat (1): Ahmedabad 11, Surat 12, Vadodara 13      Maharashtra (2): Mumbai 21, Pune 22
 *   South  Karnataka (3): Bengaluru 31, Mysuru 32                 Tamil Nadu (5): Chennai 51
 *   North  Delhi (4): New Delhi 41
 *   Outside India: Oregon (60, US), no city list.
 */

export const ZONES: GeoZone[] = [
  { code: 'north', name: 'North' }, { code: 'central', name: 'Central' }, { code: 'east', name: 'East' },
  { code: 'west', name: 'West' }, { code: 'south', name: 'South' }, { code: 'north_east', name: 'North-East' },
]

const state = (id: number, code: string, name: string, zone: string | null): GeoState => ({ id, code, name, kind: 'state', zone, zone_name: ZONES.find((z) => z.code === zone)?.name ?? null })

export const STATES: GeoState[] = [
  state(1, 'GJ', 'Gujarat', 'west'), state(2, 'MH', 'Maharashtra', 'west'), state(3, 'KA', 'Karnataka', 'south'),
  state(4, 'DL', 'Delhi', 'north'), state(5, 'TN', 'Tamil Nadu', 'south'),
]
export const US_STATES: GeoState[] = [state(60, 'OR', 'Oregon', null)]

export const CITIES: Record<number, GeoCity[]> = {
  1: [{ id: 11, name: 'Ahmedabad', source_id: 101 }, { id: 12, name: 'Surat', source_id: 102 }, { id: 13, name: 'Vadodara', source_id: 103 }],
  2: [{ id: 21, name: 'Mumbai', source_id: 201 }, { id: 22, name: 'Pune', source_id: 202 }],
  3: [{ id: 31, name: 'Bengaluru', source_id: 301 }, { id: 32, name: 'Mysuru', source_id: 302 }],
  4: [{ id: 41, name: 'New Delhi', source_id: 401 }],
  5: [{ id: 51, name: 'Chennai', source_id: 501 }],
}

export const zoneOfState = (stateId: number): string | null => STATES.find((s) => s.id === stateId)?.zone ?? null
export const stateName = (id: number): string => STATES.find((s) => s.id === id)?.name ?? `State ${id}`
export const cityName = (id: number): string => Object.values(CITIES).flat().find((c) => c.id === id)?.name ?? `City ${id}`

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

export interface FakeGeoCalls {
  zones: number
  states: Array<{ country: string; zone: string | null }>
  cities: Array<{ stateId: number; q: string; limit: number }>
}

/** The place API as a script. Every call is recorded; `overrides` replace what a method answers (or throws). `available: false` makes the server say it is not set up. */
export function fakeGeoApi(options: { available?: boolean; overrides?: Partial<GeoApi> } = {}) {
  const available = options.available ?? true
  const calls: FakeGeoCalls = { zones: 0, states: [], cities: [] }
  const answer = <T,>(data: T[], extra: Partial<GeoAnswer<T>> = {}): GeoAnswer<T> => ({ data: available ? data : [], available, total: data.length, truncated: false, ...extra })
  const api: GeoApi = {
    zones: async () => { calls.zones += 1; return options.overrides?.zones ? options.overrides.zones() : answer(ZONES) },
    states: async (country, zone) => {
      calls.states.push({ country, zone: zone ?? null })
      if (options.overrides?.states) return options.overrides.states(country, zone)
      const list = country.toUpperCase() === 'IN' ? STATES : country.toUpperCase() === 'US' ? US_STATES : []
      return answer(zone ? list.filter((s) => s.zone === zone) : list)
    },
    cities: async (stateId, q = '', limit = 50) => {
      calls.cities.push({ stateId, q, limit })
      if (options.overrides?.cities) return options.overrides.cities(stateId, q, limit)
      const all = (CITIES[stateId] ?? []).filter((c) => fold(c.name).includes(fold(q)))
      return answer(all.slice(0, limit), { total: all.length, truncated: all.length > limit })
    },
  }
  return { api, calls }
}

// ── The server's counting, written the way GeoFacets::compute does it, so a test can check that a bar never promises rows that are not there ──

export interface PlaceRow {
  id: number
  state_id: number | null
  city_id: number | null
}

const cityState = (cityId: number): number | null => { for (const [s, list] of Object.entries(CITIES)) if (list.some((c) => c.id === cityId)) return Number(s); return null }

/** The rows a filter keeps (zone, state and city ANDed; each level an OR of its values; `none` = no value). `levels` leaves a level out, as the server does when it counts a level with its parents only. */
export function keep(rows: PlaceRow[], filter: GeoFilter, levels: Array<'zone' | 'state' | 'city'> = ['zone', 'state', 'city']): PlaceRow[] {
  const ok = (values: string[], has: (value: string) => boolean, none: boolean) => values.length === 0 || values.some((v) => (v === NOT_RECORDED ? none : has(v)))
  return rows.filter((row) => {
    if (levels.includes('zone') && !ok(filter.zone, (v) => row.state_id !== null && zoneOfState(row.state_id) === v, row.state_id === null)) return false
    if (levels.includes('state') && !ok(filter.state, (v) => row.state_id === Number(v), row.state_id === null)) return false
    if (levels.includes('city') && !ok(filter.city, (v) => row.city_id === Number(v), row.city_id === null)) return false
    return true
  })
}

/** `geo_facets` of a list: each level counted with the levels ABOVE it applied, cities only once a real state is chosen. */
export function facetsOf(rows: PlaceRow[], filter: GeoFilter): GeoFacets {
  const count = (list: Array<string | number | null>) => { const m = new Map<string | number | null, number>(); for (const k of list) m.set(k, (m.get(k) ?? 0) + 1); return m }
  const zoneCounts = count(rows.map((r) => (r.state_id === null ? null : zoneOfState(r.state_id))))
  const zones: GeoOption[] = ZONES.filter((z) => (zoneCounts.get(z.code) ?? 0) > 0).map((z) => ({ value: z.code, label: z.name, count: zoneCounts.get(z.code) ?? 0 }))
  if ((zoneCounts.get(null) ?? 0) > 0) zones.push({ value: NOT_RECORDED, label: 'Not recorded', count: zoneCounts.get(null) ?? 0 })

  const underZone = keep(rows, filter, ['zone'])
  const stateCounts = count(underZone.map((r) => r.state_id))
  const states: GeoOption[] = [...stateCounts.entries()].filter(([id]) => id !== null).map(([id, n]) => ({ value: String(id), label: stateName(id as number), count: n, zone: zoneOfState(id as number) }))
    .sort((a, b) => a.label.localeCompare(b.label))
  if ((stateCounts.get(null) ?? 0) > 0) states.push({ value: NOT_RECORDED, label: 'Not recorded', count: stateCounts.get(null) ?? 0, zone: null })

  let cities: GeoOption[] = []
  if (filter.state.some((v) => v !== NOT_RECORDED)) {
    const underState = keep(rows, filter, ['zone', 'state'])
    const cityCounts = count(underState.map((r) => r.city_id))
    cities = [...cityCounts.entries()].filter(([id]) => id !== null).map(([id, n]) => ({ value: String(id), label: cityName(id as number), count: n, state: String(cityState(id as number)) }))
      .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
    if ((cityCounts.get(null) ?? 0) > 0) cities.push({ value: NOT_RECORDED, label: 'Not recorded', count: cityCounts.get(null) ?? 0, state: null })
  }
  return { available: true, zones, states, cities, citiesTruncated: false }
}

/** The same answer in the server's own wire shape (snake_case, `selected` echoed), as a list sends it under `geo_facets`. */
export function wireFacets(facets: GeoFacets, selected: Record<string, string> = {}) {
  return { available: facets.available, zones: facets.zones, states: facets.states, cities: facets.cities, cities_truncated: facets.citiesTruncated, selected }
}

/** Reads the three filter params of a request (a record, or URLSearchParams) the way the server does. */
export function filterOfParams(params: Record<string, string | undefined> | URLSearchParams): GeoFilter {
  const get = (name: string) => (params instanceof URLSearchParams ? params.get(name) : params[name]) ?? ''
  const list = (raw: string) => raw.split(',').map((p) => p.trim()).filter(Boolean)
  return { zone: list(get('zone')), state: list(get('state')), city: list(get('city')) }
}

/** A dozen rows over the fixture places, for the lists: Gujarat 5 (Ahmedabad 2, Surat 1, no city 2), Maharashtra 3 (Mumbai 2, Pune 1), Karnataka 2 (Bengaluru 2), Delhi 1, nowhere 2. */
export const PLACE_ROWS: PlaceRow[] = [
  { id: 1, state_id: 1, city_id: 11 }, { id: 2, state_id: 1, city_id: 11 }, { id: 3, state_id: 1, city_id: 12 }, { id: 4, state_id: 1, city_id: null }, { id: 5, state_id: 1, city_id: null },
  { id: 6, state_id: 2, city_id: 21 }, { id: 7, state_id: 2, city_id: 21 }, { id: 8, state_id: 2, city_id: 22 },
  { id: 9, state_id: 3, city_id: 31 }, { id: 10, state_id: 3, city_id: 31 },
  { id: 11, state_id: 4, city_id: 41 },
  { id: 12, state_id: null, city_id: null }, { id: 13, state_id: null, city_id: null },
]
