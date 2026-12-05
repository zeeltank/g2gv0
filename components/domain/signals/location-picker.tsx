'use client'

import { useEffect, useMemo, useRef, useState, type KeyboardEvent, type ReactNode } from 'react'
import type { LaravelContext } from '@/lib/laravel-context'
import { createLocationLoader, foldText, type CountriesAnswer, type CountryOption, type LocationLoader } from '@/lib/location-api'
import { GEO_CREDIT } from '@/lib/geo/geo-model'
import type { RegionDraft } from '@/lib/region-scope'
import { opportunitiesService } from '@/services/signals/opportunities'
import { geoLoader, type GeoApi, type GeoState, type GeoZone } from '@/services/geo/geo'
import { GeoCombobox, type GeoComboOption } from '@/components/domain/geo/geo-combobox'
import { useGeoCities } from '@/components/domain/geo/use-geo-cities'
import { SearchableSelect, type SelectOption } from './searchable-select'
import { StateDropdown } from './state-dropdown'

type Status = 'idle' | 'loading' | 'ready' | 'error'

/**
 * Loads the country list once and says where it stands. The answer is stored with the request it belongs to, so a reply for an earlier attempt can
 * never replace a newer one (a retry starts a new attempt).
 */
function useCountries(load: () => Promise<CountriesAnswer>, retry: number): { status: Status; data: CountriesAnswer | null } {
  const [result, setResult] = useState<{ attempt: number; data?: CountriesAnswer; failed?: boolean } | null>(null)
  const loadRef = useRef(load)
  useEffect(() => { loadRef.current = load })
  useEffect(() => {
    let live = true
    loadRef.current().then(
      (data) => { if (live) setResult({ attempt: retry, data }) },
      () => { if (live) setResult({ attempt: retry, failed: true }) },
    )
    return () => { live = false }
  }, [retry])
  const current = result?.attempt === retry ? result : null
  const status: Status = current === null ? 'loading' : current.failed ? 'error' : 'ready'
  return { status, data: current && !current.failed ? (current.data ?? null) : null }
}

/** Whether the place data (zones, states, cities) is set up on the server. Asked once; until it answers, and when it cannot be read, the plain State and City boxes stay. */
function useZones(geo: GeoApi): { status: 'loading' | 'ready' | 'off'; zones: GeoZone[] } {
  const [result, setResult] = useState<{ geo: GeoApi; zones: GeoZone[]; available: boolean } | null>(null)
  useEffect(() => {
    let live = true
    geo.zones().then(
      (answer) => { if (live) setResult({ geo, zones: answer.data, available: answer.available }) },
      () => { if (live) setResult({ geo, zones: [], available: false }) },
    )
    return () => { live = false }
  }, [geo])
  const current = result && result.geo === geo ? result : null
  return { status: current === null ? 'loading' : current.available ? 'ready' : 'off', zones: current?.zones ?? [] }
}

const countryOption = (c: CountryOption): SelectOption => ({ value: c.code, label: c.name, prefix: c.emoji, hint: c.code })

const FIELD =
  'h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

/**
 * Region form of Generate Signals: a searchable Country dropdown, then the place under it.
 *
 *  - For a country the place data holds states for (India, and every country's states), the place is three dependent searchable lists: Region (a zone of India: North, Central, East, West, South,
 *    North-East), State and City. Choosing a level clears the levels under it. A zone narrows the State list; with a Region chosen and no state, the place is "the whole zone" and is one place against the
 *    cap of five. City is off until a state is chosen and is searched on the server. Cities are in the data for India only: another country's city is typed.
 *  - For a country the data has no states for, or when the place data is not set up on the server (or cannot be read), State and City are the plain text boxes they always were: free text and optional,
 *    nothing looked up. Changing the country keeps what was typed there (a person fixing the country should not lose their text).
 *  - Our own ids and the zone's name never leave the browser: the place sent is the names, the dataset's codes (`country_code`, `state_code`, `city_id`) and, for a whole zone, `zone`.
 *  - `effectiveCountry` is what shows when nothing was picked yet (India for a new selection, or the saved place's country); it is never written over a saved place. A country the list does not know
 *    (an older saved region) is shown as it is. The data credit (ODbL) is shown once under the lists when they are in use.
 * It only reports what was entered through `onDraft`; the backend validates again.
 */
export function LocationPicker({
  context,
  draft,
  onDraft,
  effectiveCountry,
  disabled = false,
  loader: injected,
  stateDropdown = false,
  geo = geoLoader,
}: {
  context: LaravelContext
  draft: RegionDraft
  onDraft: (next: RegionDraft) => void
  effectiveCountry: string
  disabled?: boolean
  /** Tests give a loader backed by a stub; the app builds its own from the service. */
  loader?: LocationLoader
  /** Without the place data: show State / Province as a searchable list of the country's states (from the older location data) instead of a text box. Falls back to the text box when the country has no state list. */
  stateDropdown?: boolean
  /** The place data (zones, states, cities). Tests give a fake; the app uses the shared one that remembers answers. */
  geo?: GeoApi
}) {
  const loader = useMemo(() => injected ?? createLocationLoader(opportunitiesService, context), [injected, context])
  const [retry, setRetry] = useState(0)

  const countriesLoad = useCountries(() => loader.countries(), retry)
  const countryList = countriesLoad.data?.countries
  const countries: CountryOption[] = useMemo(() => countryList ?? [], [countryList])
  const wantedName = draft.country.trim() || effectiveCountry
  const country = useMemo(
    () => countries.find((c) => (draft.countryCode ? c.code === draft.countryCode : foldText(c.name) === foldText(wantedName))) ?? null,
    [countries, draft.countryCode, wantedName],
  )
  const countryValue: SelectOption | null = country ? countryOption(country) : wantedName ? { value: '__typed__', label: wantedName } : null
  const zones = useZones(geo)

  const pickCountry = (option: SelectOption | null) => {
    if (!option) return
    const chosen = countries.find((c) => c.code === option.value)
    if (!chosen) return
    // The typed state and city stay. They belonged to a free-text entry, not to a list, so there is no reason to erase them. What was CHOSEN from a list (a zone, a state of the old country) does not
    // belong to the new country and goes.
    const typedOnly = draft.stateId === undefined && !draft.zone
    onDraft(typedOnly
      ? { country: chosen.name, state: draft.state, city: draft.city, countryCode: chosen.code }
      : { country: chosen.name, state: '', city: '', countryCode: chosen.code })
  }
  // A typed value has no catalogue id, so none is kept.
  const base = (): RegionDraft => ({
    country: draft.country.trim() || effectiveCountry,
    state: draft.state,
    city: draft.city,
    ...(country ? { countryCode: country.code } : draft.countryCode ? { countryCode: draft.countryCode } : {}),
  })
  const setState = (state: string) => onDraft({ ...base(), state })
  const setCity = (city: string) => onDraft({ ...base(), city })
  const noSubmit = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.preventDefault()   // typing a place never submits a surrounding form
  }

  const stateText = (
    <div className="space-y-1.5">
      <label htmlFor="region-state" className="text-xs font-medium text-foreground">State / Province / Region</label>
      <input
        id="region-state"
        type="text"
        autoComplete="off"
        maxLength={80}
        placeholder="Enter state / province"
        value={draft.state}
        onChange={(event) => setState(event.target.value)}
        onKeyDown={noSubmit}
        disabled={disabled}
        className={FIELD}
      />
    </div>
  )
  const cityText = (
    <div className="space-y-1.5">
      <label htmlFor="region-city" className="text-xs font-medium text-foreground">City</label>
      <input
        id="region-city"
        type="text"
        autoComplete="off"
        maxLength={80}
        placeholder="Enter city"
        value={draft.city}
        onChange={(event) => setCity(event.target.value)}
        onKeyDown={noSubmit}
        disabled={disabled}
        className={FIELD}
      />
    </div>
  )

  // The plain boxes: what this form always was, and what is left when the place data cannot be used.
  const plainFields = (
    <>
      {stateDropdown ? (
        <StateDropdown
          loader={loader}
          countryCode={country?.code ?? null}
          value={draft.state}
          onPick={(picked) => onDraft({ ...base(), state: picked ? picked.name : '', ...(picked ? { stateCode: picked.code } : {}) })}
          disabled={disabled}
          fallback={stateText}
        />
      ) : stateText}
      {cityText}
    </>
  )

  // Two columns from the small breakpoint up (Country | Region, State | City): the form is half as tall, so the panel fits on the screen without scrolling.
  return (
    <div className="grid grid-cols-1 gap-x-3 gap-y-3 sm:grid-cols-2" data-region-form>
      <SearchableSelect
        id="region-country"
        label="Country"
        required
        options={countries.map(countryOption)}
        value={countryValue}
        onSelect={pickCountry}
        loading={countriesLoad.status === 'loading'}
        error={countriesLoad.status === 'error' ? 'The country list could not be loaded.' : null}
        emptyText="No country matches your search."
        placeholder="Choose a country"
        searchPlaceholder="Search country…"
        disabled={disabled}
      />
      {countriesLoad.status === 'error' && (
        <button type="button" onClick={() => setRetry((n) => n + 1)} className="text-left text-[11px] text-primary hover:underline sm:col-span-2">
          Could not load countries. Try again
        </button>
      )}

      {zones.status === 'ready' && country ? (
        <PlaceLists geo={geo} code={country.code} zones={zones.zones} draft={draft} onDraft={onDraft} base={base} disabled={disabled} plain={plainFields} />
      ) : plainFields}
    </div>
  )
}

const fold = foldText

/**
 * The three lists for one country: Region (India only), State, City. It draws `plain` (the free-text boxes) instead when the country has no states in the data, so a person is never stuck.
 * The States are asked for with the Region chosen, so choosing a Region narrows the list; an answer is kept with the country and the region it belongs to.
 */
function PlaceLists({ geo, code, zones, draft, onDraft, base, disabled, plain }: {
  geo: GeoApi
  code: string
  zones: GeoZone[]
  draft: RegionDraft
  onDraft: (next: RegionDraft) => void
  base: () => RegionDraft
  disabled: boolean
  plain: ReactNode
}) {
  const india = code === 'IN'
  const zone = india ? (draft.zone ?? '') : ''
  const [result, setResult] = useState<{ code: string; zone: string; states: GeoState[]; ok: boolean } | null>(null)
  useEffect(() => {
    let live = true
    geo.states(code, zone || null).then(
      (answer) => { if (live) setResult({ code, zone, states: answer.data, ok: answer.available }) },
      () => { if (live) setResult({ code, zone, states: [], ok: false }) },
    )
    return () => { live = false }
  }, [geo, code, zone])
  const answer = result && result.code === code && result.zone === zone ? result : null
  const states = useMemo(() => answer?.states ?? [], [answer])

  // The chosen state: by our id when the list gave it, else by the name already in the draft (a place typed or saved before).
  const chosen = draft.stateId !== undefined ? states.find((s) => s.id === draft.stateId) ?? null : draft.state.trim() ? states.find((s) => fold(s.name) === fold(draft.state)) ?? null : null
  const cities = useGeoCities(geo, india && chosen ? chosen.id : null)

  if (answer && (!answer.ok || (answer.states.length === 0 && !zone))) return <>{plain}</>

  const place = (extra: Partial<RegionDraft>): RegionDraft => {
    const b = base()
    return { country: b.country, state: '', city: '', ...(b.countryCode ? { countryCode: b.countryCode } : {}), ...extra }
  }
  const zoneChoice: GeoComboOption | null = zone ? { value: zone, label: zones.find((z) => z.code === zone)?.name ?? zone } : null
  const stateChoice: GeoComboOption | null = chosen ? { value: String(chosen.id), label: chosen.name } : draft.state.trim() ? { value: '__typed__', label: draft.state } : null
  const cityChoice: GeoComboOption | null = draft.city.trim() ? { value: draft.cityId !== undefined ? String(draft.cityId) : '__typed__', label: draft.city } : null

  // A city typed under a chosen state: the state (and the region) stay, only the city's words change.
  const cityText = (
    <div className="space-y-1.5">
      <label htmlFor="region-city" className="text-xs font-medium text-foreground">City</label>
      <input
        id="region-city"
        type="text"
        autoComplete="off"
        maxLength={80}
        placeholder="Enter city"
        value={draft.city}
        onChange={(event) => onDraft({ ...draft, city: event.target.value, cityId: undefined })}
        onKeyDown={(event) => { if (event.key === 'Enter') event.preventDefault() }}
        disabled={disabled}
        className={FIELD}
      />
    </div>
  )

  return (
    // `contents`: the lists are cells of the form's own grid, not a second stack under it.
    <div className="contents" data-geo-place={answer ? 'ready' : 'loading'}>
      {india && zones.length > 0 && (
        <GeoCombobox
          id="region-zone"
          label="Region"
          options={zones.map((z) => ({ value: z.code, label: z.name }))}
          value={zoneChoice}
          onSelect={(option) => onDraft(place(option ? { zone: option.value } : {}))}
          emptyText="No region matches your search."
          placeholder="All regions"
          searchPlaceholder="Search region…"
          disabled={disabled}
          clearable
        />
      )}

      <GeoCombobox
        id="region-state"
        label="State / Province / Region"
        options={states.map((s) => ({ value: String(s.id), label: s.name, hint: s.code }))}
        value={stateChoice}
        onSelect={(option) => {
          const picked = option ? states.find((s) => String(s.id) === option.value) : null
          onDraft(place({ ...(zone ? { zone } : {}), ...(picked ? { state: picked.name, stateCode: picked.code, stateId: picked.id } : {}) }))
        }}
        loading={!answer}
        emptyText="No state matches your search."
        placeholder="Choose a state"
        searchPlaceholder="Search state…"
        disabled={disabled}
        clearable
      />

      {!india ? cityText : cities.noList ? cityText : (
        <GeoCombobox
          id="region-city"
          label="City"
          options={cities.cities.map((c) => ({ value: String(c.source_id), label: c.name }))}
          value={cityChoice}
          onSelect={(option) => {
            const picked = option ? cities.cities.find((c) => String(c.source_id) === option.value) : null
            onDraft(place({
              ...(zone ? { zone } : {}),
              state: draft.state, ...(draft.stateCode ? { stateCode: draft.stateCode } : {}), ...(draft.stateId !== undefined ? { stateId: draft.stateId } : chosen ? { stateId: chosen.id, stateCode: chosen.code } : {}),
              ...(picked ? { city: picked.name, cityId: picked.source_id } : {}),
            }))
          }}
          onQuery={cities.setQuery}
          loading={cities.loading}
          error={cities.failed ? 'The cities could not be loaded. Close the list and open it again.' : null}
          note={cities.truncated ? `Showing the first ${cities.cities.length} of ${cities.total}. Type to narrow.` : null}
          emptyText="No city matches your search."
          placeholder="Choose a city"
          searchPlaceholder="Search city…"
          disabled={disabled || !chosen}
          disabledNote="Choose a state first."
          clearable
        />
      )}

      <p className="text-[11px] text-muted-foreground sm:col-span-2" data-geo-credit>{GEO_CREDIT}</p>
    </div>
  )
}
