import type { FilterSpec } from '@/components/shared/scaffolds/list-query'

/**
 * The rules of Region > State > City that need no browser (the contract is hp_erp Docs/agentic-crm/briefs/GEO-CONTRACT.md, parts 2 and 9): how the three filters live in an address,
 * how they become a request, how choosing one level changes the levels under it, how the server's `geo_facets` become the options of three selects, and what a form's place holds.
 * Pure, so each rule is proved on its own (lib/geo/geo-model.test.ts). Nothing here reaches a network, a clock or the page.
 *
 * Three levels, one value each in the screen, but a comma list in the address and the request (`?zone=north,south&state=12,40&city=345`, each may hold `none` = Not recorded), because that is
 * what the server reads. A value that no screen could have offered is dropped when the address is read, so a stale link opens the unfiltered list instead of an error.
 */

/** The line the pickers show once: the place lists are the public Countries States Cities database, which asks for this credit. */
export const GEO_CREDIT = 'Place data: Countries States Cities Database (ODbL)'

/** "Not recorded": the value that picks the rows that have no place at this level. */
export const NOT_RECORDED = 'none'
export const NOT_RECORDED_LABEL = 'Not recorded'

export const GEO_LEVELS = ['zone', 'state', 'city'] as const
export type GeoLevel = (typeof GEO_LEVELS)[number]

/** The word of each select. Region is the zone of India (North, Central, East, West, South, North-East). */
export const GEO_LABEL: Readonly<Record<GeoLevel, string>> = { zone: 'Region', state: 'State', city: 'City' }
export const GEO_ALL_LABEL: Readonly<Record<GeoLevel, string>> = { zone: 'All regions', state: 'All states', city: 'All cities' }
/** The word for a list of several chosen values (an address can carry more than one; a select shows one). */
const MANY_WORD: Readonly<Record<GeoLevel, string>> = { zone: 'regions', state: 'states', city: 'cities' }
export const CITY_DISABLED_WORDS = 'choose a state first'

/** What the address and the request call each level. */
export const GEO_PARAM: Readonly<Record<GeoLevel, string>> = { zone: 'zone', state: 'state', city: 'city' }

/** The three filters as a screen's list query holds them (`useListQuery` filters: text, '' = not set). Spread it into the screen's `filters`. */
export const GEO_FILTER_SPECS: Readonly<Record<GeoLevel, FilterSpec>> = {
  zone: { default: '' },
  state: { default: '' },
  city: { default: '' },
}

// ── The filter ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What is chosen at each level: values as the server names them (a zone code, a state or city id as text, or `none`). An empty list is "all". */
export interface GeoFilter {
  zone: string[]
  state: string[]
  city: string[]
}

export const emptyGeoFilter = (): GeoFilter => ({ zone: [], state: [], city: [] })

const MAX_VALUES = 40
const TOKEN: Readonly<Record<GeoLevel, RegExp>> = {
  zone: /^(?:none|[a-z][a-z0-9_]{0,31})$/,
  state: /^(?:none|[1-9]\d{0,9})$/,
  city: /^(?:none|[1-9]\d{0,9})$/,
}

/** The values a comma list holds, each one a value this level could have offered; anything else, blanks and repeats are dropped. */
export function parseGeoList(level: GeoLevel, raw: string | null | undefined): string[] {
  const out: string[] = []
  for (const part of (raw ?? '').split(',')) {
    const token = part.trim().toLowerCase()
    if (token === '' || !TOKEN[level].test(token) || out.includes(token)) continue
    out.push(token)
    if (out.length >= MAX_VALUES) break
  }
  return out
}

const sameList = (a: readonly string[], b: readonly string[]): boolean => a.length === b.length && a.every((value, i) => value === b[i])

/** The one rule the levels share: a city only means something under a real state, so with no state chosen (or only "Not recorded") there is no city. */
function settle(filter: GeoFilter): GeoFilter {
  return filter.state.some((value) => value !== NOT_RECORDED) ? filter : { ...filter, city: [] }
}

/** The filter a list query's filters hold (`useListQuery`'s `query.filters`), or any record with the three names. */
export function geoFilterFromRecord(source: Partial<Record<GeoLevel, string | undefined>> | Readonly<Record<string, string | undefined>> | null | undefined): GeoFilter {
  const read = (level: GeoLevel) => parseGeoList(level, (source as Readonly<Record<string, string | undefined>> | null | undefined)?.[GEO_PARAM[level]])
  return settle({ zone: read('zone'), state: read('state'), city: read('city') })
}

/** The filter an address holds (`URLSearchParams`, or anything with `get`). */
export function geoFilterFromParams(params: { get(name: string): string | null } | null | undefined): GeoFilter {
  const read = (level: GeoLevel) => parseGeoList(level, params?.get(GEO_PARAM[level]))
  return settle({ zone: read('zone'), state: read('state'), city: read('city') })
}

/** The filter as a list query's filters: a level that is not set is '' (so the address leaves it out). The inverse of `geoFilterFromRecord`. */
export function geoFilterToRecord(filter: GeoFilter): Record<GeoLevel, string> {
  const settled = settle(filter)
  return { zone: settled.zone.join(','), state: settled.state.join(','), city: settled.city.join(',') }
}

export const geoActive = (filter: GeoFilter): boolean => GEO_LEVELS.some((level) => filter[level].length > 0)

/** One string for a filter: two filters are the same exactly when their keys are equal (a page chosen under another filter is not this one's). */
export const geoKey = (filter: GeoFilter): string => GEO_LEVELS.map((level) => `${level}=${filter[level].join(',')}`).join('&')

/**
 * The part of a list request the filter makes: only the levels that are set, as the comma lists the server reads. `facets` (default on) adds `geo_facets=1`, which asks the server for the
 * options and their counts in the same answer. The server ignores all four on a host that has not run the database step, and answers `available: false`, which hides the bar.
 */
export function geoRequest(filter: GeoFilter, options: { facets?: boolean } = {}): Record<string, string> {
  const settled = settle(filter)
  const out: Record<string, string> = {}
  for (const level of GEO_LEVELS) if (settled[level].length > 0) out[GEO_PARAM[level]] = settled[level].join(',')
  if (options.facets !== false) out.geo_facets = '1'
  return out
}

/**
 * The filter after one change. `patch` names the level or levels that changed (an empty list clears one). THE CASCADE: choosing another value at a level, or clearing it, clears the levels
 * under it (a state that is not in the new region, a city that is not in the new state, would match nothing); a patch that names a lower level itself is taken as it is; a level
 * set to what it already was changes nothing under it.
 */
export function changeGeo(current: GeoFilter, patch: Partial<GeoFilter>): GeoFilter {
  const next: GeoFilter = { zone: [...current.zone], state: [...current.state], city: [...current.city] }
  const zoneChanged = patch.zone !== undefined && !sameList(patch.zone, current.zone)
  if (patch.zone !== undefined) next.zone = [...patch.zone]
  if (patch.state !== undefined) next.state = [...patch.state]
  else if (zoneChanged) next.state = []
  const stateChanged = !sameList(next.state, current.state)
  if (patch.city !== undefined) next.city = [...patch.city]
  else if (stateChanged) next.city = []

  return settle(next)
}

/** The filter as a screen's select reports it: one value (or '' for "all") at one level. */
export function chooseGeo(current: GeoFilter, level: GeoLevel, value: string): GeoFilter {
  if (value === MANY) return current
  return changeGeo(current, { [level]: value === '' ? [] : [value] })
}

/** A city can be chosen once a real state is: the select is off until then. */
export const cityEnabled = (filter: GeoFilter): boolean => filter.state.some((value) => value !== NOT_RECORDED)

// ── What the server counted ─────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface GeoOption {
  value: string
  label: string
  count: number
  /** A state's zone code, a city's state id (as the server sent them; null when not recorded). */
  zone?: string | null
  state?: string | null
}

/** `geo_facets` of a list answer. `available: false` means this host cannot filter by place yet: the bar is not drawn. */
export interface GeoFacets {
  available: boolean
  zones: GeoOption[]
  states: GeoOption[]
  cities: GeoOption[]
  /** True when the server listed only the most common cities (the list is cut at a few hundred). */
  citiesTruncated: boolean
}

const record = (value: unknown): Record<string, unknown> | null => (value && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : null)

function readOptions(raw: unknown): GeoOption[] {
  if (!Array.isArray(raw)) return []
  const out: GeoOption[] = []
  for (const item of raw) {
    const o = record(item)
    if (!o || (typeof o.value !== 'string' && typeof o.value !== 'number')) continue
    const count = Number(o.count)
    out.push({
      value: String(o.value),
      label: typeof o.label === 'string' && o.label.trim() !== '' ? o.label : String(o.value),
      count: Number.isFinite(count) && count >= 0 ? Math.floor(count) : 0,
      ...(o.zone !== undefined ? { zone: typeof o.zone === 'string' ? o.zone : null } : {}),
      ...(o.state !== undefined ? { state: o.state === null || o.state === undefined ? null : String(o.state) } : {}),
    })
  }
  return out
}

/** What a list answers when it cannot filter by place: nothing to choose, and the bar is not drawn. */
export const UNAVAILABLE_FACETS: GeoFacets = { available: false, zones: [], states: [], cities: [], citiesTruncated: false }

/**
 * `geo_facets` read from whatever the server sent. Null when it sent none (a server that does not know the filters yet, or a request that did not ask): the bar is not drawn for null
 * either, so an older server shows exactly the screen it always did.
 */
export function readGeoFacets(raw: unknown): GeoFacets | null {
  const r = record(raw)
  if (!r || typeof r.available !== 'boolean') return null
  if (!r.available) return UNAVAILABLE_FACETS
  return { available: true, zones: readOptions(r.zones), states: readOptions(r.states), cities: readOptions(r.cities), citiesTruncated: r.cities_truncated === true }
}

/** The `geo_facets` of a list answer: a top-level key beside `data` (Leads, Opportunities, Organizations, People, Signals, Outreach Companies and People), or inside `data` when `data` is an object (the Messages queue). */
export function pickGeoFacets(answer: unknown): GeoFacets | null {
  const top = record(answer)
  if (!top) return null
  const direct = readGeoFacets(top.geo_facets)
  if (direct) return direct
  const inner = record(top.data)
  return inner ? readGeoFacets(inner.geo_facets) : null
}

// ── The options of one select ───────────────────────────────────────────────────────────────────────────────────────────────────────────

/** "Name (12)": an option with the number of rows it picks. */
export const optionText = (label: string, count: number): string => `${label} (${count})`

/** The value of the select entry that stands for several chosen values at once. It cannot be chosen, only shown. */
export const MANY = '*'

export interface GeoChoice {
  value: string
  label: string
}

const LIST_KEY: Readonly<Record<GeoLevel, 'zones' | 'states' | 'cities'>> = { zone: 'zones', state: 'states', city: 'cities' }

/** What the select of a level shows as its value: the one chosen value, '' for "all", or MANY when an address carried several. */
export function geoSelectValue(filter: GeoFilter, level: GeoLevel): string {
  const chosen = filter[level]
  return chosen.length === 0 ? '' : chosen.length === 1 ? chosen[0] : MANY
}

/** Names the server has told us (by level and value), kept by the bar so a chosen option that has dropped out of the counts is still called by its name. */
export type GeoNames = ReadonlyMap<string, string>

export const geoNameKey = (level: GeoLevel, value: string): string => `${level}:${value}`

/** The names of every option of an answer added to `known`. Returns `known` itself when nothing was new, so it can be used to derive state without a loop. */
export function rememberGeoNames(known: GeoNames, facets: GeoFacets | null | undefined): GeoNames {
  if (!facets) return known
  let next: Map<string, string> | null = null
  for (const level of GEO_LEVELS) {
    for (const option of facets[LIST_KEY[level]]) {
      const key = geoNameKey(level, option.value)
      if (option.value === NOT_RECORDED || known.get(key) === option.label) continue
      next ??= new Map(known)
      next.set(key, option.label)
    }
  }
  return next ?? known
}

/**
 * The choices of one level, in the order they are drawn: "All ...", what the server counted as "Name (count)" in its own order, then "Not recorded (count)". A chosen value the server did
 * not list (its rows are gone under the other filters, or the answer has not arrived) stays, with 0, so a person can see and undo what is applied; several chosen values show as one "N selected".
 * Without facets (not read yet) only "All ..." and what is chosen are offered.
 */
export function geoChoices(level: GeoLevel, facets: GeoFacets | null | undefined, filter: GeoFilter, names: GeoNames = new Map()): GeoChoice[] {
  const chosen = filter[level]
  const choices: GeoChoice[] = [{ value: '', label: GEO_ALL_LABEL[level] }]
  const listed = new Set<string>()
  let none: GeoOption | null = null
  for (const option of facets?.[LIST_KEY[level]] ?? []) {
    if (option.value === NOT_RECORDED) { none = option; continue }
    if (option.count > 0 || chosen.includes(option.value)) {
      choices.push({ value: option.value, label: optionText(option.label, option.count) })
      listed.add(option.value)
    }
  }
  if (chosen.length > 1) {
    choices.push({ value: MANY, label: `${chosen.length} ${MANY_WORD[level]} selected` })
  } else {
    for (const value of chosen) {
      if (value === NOT_RECORDED || listed.has(value)) continue
      choices.push({ value, label: optionText(names.get(geoNameKey(level, value)) ?? `${GEO_LABEL[level]} ${value}`, 0) })
    }
  }
  if ((none && none.count > 0) || chosen.includes(NOT_RECORDED)) choices.push({ value: NOT_RECORDED, label: optionText(NOT_RECORDED_LABEL, none?.count ?? 0) })
  return choices
}

/**
 * The number a list can promise for a chosen option: what the server counted for it. Used by the honesty tests (choosing an option with its parents kept gives exactly the count it showed).
 */
export function promisedCount(facets: GeoFacets, level: GeoLevel, value: string): number | null {
  return facets[LIST_KEY[level]].find((option) => option.value === value)?.count ?? null
}

// ── A place in a form ───────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/**
 * What a form's State and City hold: our ids when the person chose from the lists, and always the words (the catalogue's name for a choice, or what was typed under "Other / not in the
 * list"). A typed place has null ids: it is saved as words and the server tries to match them.
 */
export interface GeoPlace {
  stateId: number | null
  cityId: number | null
  state: string
  city: string
}

export const emptyPlace = (): GeoPlace => ({ stateId: null, cityId: null, state: '', city: '' })

export const placeIsEmpty = (place: GeoPlace): boolean => place.stateId === null && place.cityId === null && place.state.trim() === '' && place.city.trim() === ''

/** The place a record holds: its ids (when it has them) and its words. */
export function placeOf(record: { stateId?: number | string | null; cityId?: number | string | null; state?: string | null; city?: string | null }): GeoPlace {
  const id = (value: number | string | null | undefined): number | null => {
    const n = typeof value === 'number' ? value : typeof value === 'string' && /^\d+$/.test(value.trim()) ? Number(value.trim()) : NaN
    return Number.isSafeInteger(n) && n >= 1 ? n : null
  }
  return { stateId: id(record.stateId), cityId: id(record.cityId), state: record.state ?? '', city: record.city ?? '' }
}

/** A state chosen from the list (null clears): its city goes, because it belonged to the old state. */
export const chooseState = (state: { id: number; name: string } | null): GeoPlace => (state ? { stateId: state.id, cityId: null, state: state.name, city: '' } : emptyPlace())

/** A city chosen from the list under the current state (null clears the city and keeps the state). */
export const chooseCity = (place: GeoPlace, city: { id: number; name: string } | null): GeoPlace => ({ ...place, cityId: city ? city.id : null, city: city ? city.name : '' })

/** Words typed under "Other / not in the list": the ids go (they would point at another place), the words stay. The city is kept: it was typed or chosen separately. */
export const typeState = (place: GeoPlace, words: string): GeoPlace => ({ ...place, stateId: null, cityId: null, state: words })
export const typeCity = (place: GeoPlace, words: string): GeoPlace => ({ ...place, cityId: null, city: words })

/**
 * The ids a save sends. Only a place chosen from the lists carries ids (the server then replaces the whole place with the catalogue's names, contract 2.3 rule 1). A typed place, or a place
 * that was cleared, sends no ids at all: the words alone go and the server re-reads them and drops ids that would point at an old place (rule 2). A form that was not touched sends neither.
 */
export function placeIds(place: GeoPlace): { stateId?: number; cityId?: number | null } {
  return place.stateId === null ? {} : { stateId: place.stateId, cityId: place.cityId }
}

/** "Ahmedabad, Gujarat": the words of a place, smallest first. */
export const placeLabel = (place: Pick<GeoPlace, 'state' | 'city'>): string => [place.city, place.state].map((part) => part.trim()).filter(Boolean).join(', ')

// ── Saved views ─────────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

/** What a saved view keeps of the place filter, beside what it already kept: the three levels as the address holds them (text, '' = not set). */
export function geoViewConditions(filter: GeoFilter): Record<GeoLevel, string> {
  return geoFilterToRecord(filter)
}

/**
 * The place filter a saved view asks for, or null when the view says nothing about the place (a view saved before the place filter existed leaves the person's own place alone, the way it
 * already leaves a search alone when it holds none). A level the view holds that is not a real value means "all" at that level.
 */
export function geoFromView(conditions: Record<string, unknown>): GeoFilter | null {
  if (!GEO_LEVELS.some((level) => level in conditions)) return null
  const read = (level: GeoLevel) => (typeof conditions[level] === 'string' ? (conditions[level] as string) : '')
  return geoFilterFromRecord({ zone: read('zone'), state: read('state'), city: read('city') })
}

/** The export address's place: the three levels only (the options are not asked for by a file). */
export const geoExportParams = (filter: GeoFilter): Record<string, string> => geoRequest(filter, { facets: false })
