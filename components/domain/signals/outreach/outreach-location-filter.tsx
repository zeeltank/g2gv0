'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { createLocationLoader, foldText, latestOnly, type CityOption, type CountryOption, type LocationLoader, type StateOption } from '@/lib/location-api'
import { getLaravelContext } from '@/lib/laravel-context'
import { FILTER_ALL_LABEL, FILTER_LABEL } from '@/lib/signals/outreach-model'
import { opportunitiesService } from '@/services/signals/opportunities'
import type { OutreachFilters } from '@/services/signals/outreach-types'
import { SearchableSelect, type SelectOption } from '../searchable-select'

type Load<T> = { status: 'idle' | 'loading' | 'ready' | 'error'; data: T }

const CITY_QUERY_DELAY_MS = 250

/** The "All ..." row at the top of each list: choosing it clears that level (and the levels under it). */
const allOption = (label: string): SelectOption => ({ value: '', label })

/**
 * The place filter of the Outreach tab: Country, State / Province and City, three searchable lists that follow each other.
 *  - Every level is optional. A level is disabled until the one above it is chosen; the deepest chosen level is what the list narrows by.
 *  - The lists come from the location data on the server. Cities are searched on the server, so a state with hundreds of them stays fast.
 *  - The cascade (another country clears state and city, another state clears the city) is `changeFilters`; this only reports the level that changed.
 * A chosen value that is not in the list is shown as it is, never blanked. `loader` is for tests; the app builds its own.
 */
export function OutreachLocationFilter({ filters, onChange, loader: injected }: {
  filters: OutreachFilters
  onChange: (patch: { country?: string; state?: string; city?: string }) => void
  loader?: LocationLoader
}) {
  const loader = useMemo(() => injected ?? createLocationLoader(opportunitiesService, getLaravelContext()), [injected])
  const [retry, setRetry] = useState(0)

  const [countries, setCountries] = useState<Load<CountryOption[]>>({ status: 'loading', data: [] })
  useEffect(() => {
    let live = true
    setCountries((c) => ({ ...c, status: 'loading' }))
    loader.countries().then(
      (a) => { if (live) setCountries({ status: 'ready', data: a.countries ?? [] }) },
      () => { if (live) setCountries({ status: 'error', data: [] }) },
    )
    return () => { live = false }
  }, [loader, retry])

  const country = useMemo(() => (filters.country ? countries.data.find((c) => foldText(c.name) === foldText(filters.country!)) ?? null : null), [countries.data, filters.country])

  // States are kept with the country they belong to, so an answer for an earlier country is never shown for a new one.
  const [states, setStates] = useState<{ code: string; load: Load<StateOption[]> } | null>(null)
  useEffect(() => {
    if (!country) return
    let live = true
    setStates({ code: country.code, load: { status: 'loading', data: [] } })
    loader.states(country.code).then(
      (a) => { if (live) setStates({ code: country.code, load: { status: 'ready', data: a.states ?? [] } }) },
      () => { if (live) setStates({ code: country.code, load: { status: 'error', data: [] } }) },
    )
    return () => { live = false }
  }, [loader, country, retry])
  const stateLoad: Load<StateOption[]> = country && states?.code === country.code ? states.load : { status: country ? 'loading' : 'idle', data: [] }
  const state = useMemo(() => (filters.state ? stateLoad.data.find((s) => foldText(s.name) === foldText(filters.state!)) ?? null : null), [stateLoad.data, filters.state])

  // Cities of the chosen state, searched on the server for what was typed.
  const [cityQuery, setCityQuery] = useState('')
  const [cities, setCities] = useState<{ key: string; load: Load<CityOption[]>; truncated: boolean; total: number } | null>(null)
  const latest = useRef(latestOnly())
  const cityKey = country && state ? `${country.code}|${state.code}|${foldText(cityQuery)}` : null
  useEffect(() => {
    if (!country || !state || cityKey === null) return
    const ticket = latest.current.next()
    const timer = setTimeout(() => {
      setCities((c) => ({ key: cityKey, load: { status: 'loading', data: c?.key === cityKey ? c.load.data : [] }, truncated: false, total: 0 }))
      loader.cities(country.code, state.code, cityQuery).then(
        (a) => { if (latest.current.isLatest(ticket)) setCities({ key: cityKey, load: { status: 'ready', data: a.cities ?? [] }, truncated: Boolean(a.truncated), total: a.total ?? 0 }) },
        () => { if (latest.current.isLatest(ticket)) setCities({ key: cityKey, load: { status: 'error', data: [] }, truncated: false, total: 0 }) },
      )
    }, cityQuery === '' ? 0 : CITY_QUERY_DELAY_MS)
    return () => clearTimeout(timer)
  }, [loader, country, state, cityKey, cityQuery, retry])
  const cityLoad: Load<CityOption[]> = cityKey !== null && cities?.key === cityKey ? cities.load : { status: cityKey ? 'loading' : 'idle', data: [] }
  useEffect(() => { setCityQuery('') }, [filters.state, filters.country])

  const countryOptions = useMemo(() => [allOption(FILTER_ALL_LABEL.country), ...countries.data.map((c): SelectOption => ({ value: c.name, label: c.name, prefix: c.emoji }))], [countries.data])
  const stateOptions = useMemo(() => [allOption(FILTER_ALL_LABEL.state), ...stateLoad.data.map((s): SelectOption => ({ value: s.name, label: s.name }))], [stateLoad.data])
  const cityOptions = useMemo(() => [...(cityQuery === '' ? [allOption(FILTER_ALL_LABEL.city)] : []), ...cityLoad.data.map((c): SelectOption => ({ value: c.name, label: c.name }))], [cityLoad.data, cityQuery])

  const chosen = (value: string | undefined): SelectOption | null => (value ? { value, label: value } : null)
  const noStates = stateLoad.status === 'ready' && stateLoad.data.length === 0
  const failed = countries.status === 'error' || stateLoad.status === 'error' || cityLoad.status === 'error'

  return (
    <>
      <div className="min-w-0 space-y-1">
        <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground">{FILTER_LABEL.country}</span>
        <SearchableSelect
          variant="filter"
          id="outreach-filter-country"
          label={FILTER_LABEL.country}
          options={countryOptions}
          value={chosen(country?.name ?? filters.country)}
          onSelect={(o) => onChange({ country: o?.value ?? '' })}
          loading={countries.status === 'loading'}
          error={countries.status === 'error' ? 'The country list could not be loaded.' : null}
          emptyText="No country matches your search."
          placeholder={FILTER_ALL_LABEL.country}
          searchPlaceholder="Search country…"
        />
      </div>
      <div className="min-w-0 space-y-1">
        <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground">{FILTER_LABEL.state}</span>
        <SearchableSelect
          variant="filter"
          id="outreach-filter-state"
          label={FILTER_LABEL.state}
          options={stateOptions}
          value={chosen(state?.name ?? filters.state)}
          onSelect={(o) => onChange({ state: o?.value ?? '' })}
          loading={stateLoad.status === 'loading'}
          error={stateLoad.status === 'error' ? 'The state list could not be loaded.' : null}
          emptyText="No state matches your search."
          placeholder={FILTER_ALL_LABEL.state}
          searchPlaceholder="Search state…"
          disabled={!filters.country || noStates}
          helper={noStates ? 'This country has no states in the location data.' : null}
        />
      </div>
      <div className="min-w-0 space-y-1">
        <span aria-hidden="true" className="block text-xs font-medium text-muted-foreground">{FILTER_LABEL.city}</span>
        <SearchableSelect
          variant="filter"
          id="outreach-filter-city"
          label={FILTER_LABEL.city}
          options={cityOptions}
          value={chosen(filters.city)}
          onSelect={(o) => onChange({ city: o?.value ?? '' })}
          onQuery={setCityQuery}
          loading={cityLoad.status === 'loading'}
          error={cityLoad.status === 'error' ? 'The city list could not be loaded.' : null}
          note={cities?.key === cityKey && cities?.truncated ? `Showing the first ${cityLoad.data.length} of ${cities.total}. Type to narrow.` : null}
          emptyText={cityQuery ? 'No city matches your search.' : 'No cities are listed for this state.'}
          placeholder={FILTER_ALL_LABEL.city}
          searchPlaceholder="Search city…"
          disabled={!filters.state}
        />
      </div>
      {failed && (
        <button type="button" onClick={() => setRetry((n) => n + 1)} className="col-span-full justify-self-start text-xs text-primary hover:underline">
          Could not load the places. Try again
        </button>
      )}
    </>
  )
}
