'use client'

import { useEffect, useMemo, useState, type KeyboardEvent, type ReactNode } from 'react'
import { chooseCity, chooseState, GEO_CREDIT, typeCity, typeState, type GeoPlace } from '@/lib/geo/geo-model'
import { geoLoader, type GeoApi, type GeoState } from '@/services/geo/geo'
import { GeoCombobox, type GeoComboOption } from './geo-combobox'
import { useGeoCities } from './use-geo-cities'

const OTHER_VALUE = '__other__'
const OTHER_OPTION: GeoComboOption = { value: OTHER_VALUE, label: 'Other / not in the list' }
const CITY_DISABLED_SENTENCE = 'Choose a state first.'

const FIELD =
  'h-9 w-full min-w-0 rounded-md border border-input bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50'

type StatesResult = { country: string; attempt: number; states: GeoState[]; available: boolean; failed: boolean }

/**
 * State, then City, for a FORM: two dependent searchable lists read from the place data (hp_erp `/api/geo`), and the way out for a place the data does not hold.
 *
 *  - State lists the country's states (India by default); City is off until a state is chosen, and says so; its list is searched on the server as the person types (a state has hundreds).
 *  - Choosing a state clears the city (it belonged to the old state). `value` and `onChange` carry `{ stateId, cityId, state, city }`: our ids when the person chose from a list, and always the words.
 *  - "Other / not in the list" is the last choice of both lists: it opens a plain box for the words, and the ids go (they would point at another place), so the record keeps what was typed and the
 *    server tries to match it. A record that has words and no ids (older data) shows its words in that box, untouched until the person changes them.
 *  - Until the lists arrive the two boxes show "Loading". If the place data is not set up on the server, or cannot be read, `fallback` (the screen's own plain State and City boxes, else two
 *    plain boxes here) is drawn instead, so a form is never stuck; a failed read says so and offers "Try again", and is not remembered.
 *  - The data credit (ODbL) is shown once, under the lists, whenever they are in use.
 *
 * `api` is the shared, remembering loader; a test hands in a fake.
 */
export function GeoPlacePicker({
  value,
  onChange,
  country = 'IN',
  allowOther = true,
  idPrefix = 'geo',
  stateLabel = 'State',
  cityLabel = 'City',
  maxLength = 100,
  disabled = false,
  fallback,
  api = geoLoader,
}: {
  value: GeoPlace
  onChange: (next: GeoPlace) => void
  /** Two-letter country code whose states are listed. Null (a Country the lists do not know) draws `fallback` and asks for nothing. */
  country?: string | null
  /** Without it the way out ("Other / not in the list") and the typed boxes are not offered, for a record that has only ids (an opportunity's place) and no words to keep. */
  allowOther?: boolean
  /** Ids of the controls are `${idPrefix}-state`, `${idPrefix}-city` and, for typed words, `${idPrefix}-state-text` / `${idPrefix}-city-text`. */
  idPrefix?: string
  stateLabel?: string
  cityLabel?: string
  maxLength?: number
  disabled?: boolean
  /** What to draw when the lists are not available. */
  fallback?: ReactNode
  api?: GeoApi
}) {
  const [retry, setRetry] = useState(0)
  const [result, setResult] = useState<StatesResult | null>(null)
  const [otherState, setOtherState] = useState(false)
  const [otherCity, setOtherCity] = useState(false)

  // The states of the country. The answer is kept with the country and the attempt it belongs to, so a slow answer for an earlier one never replaces a newer one.
  useEffect(() => {
    if (country === null) return
    let live = true
    api.states(country).then(
      (answer) => { if (live) setResult({ country, attempt: retry, states: answer.data, available: answer.available, failed: false }) },
      () => { if (live) setResult({ country, attempt: retry, states: [], available: false, failed: true }) },
    )
    return () => { live = false }
  }, [api, country, retry])

  const current = result && result.country === country && result.attempt === retry ? result : null
  const status: 'loading' | 'ready' | 'unavailable' | 'failed' = country === null ? 'unavailable' : !current ? 'loading' : current.failed ? 'failed' : current.available && current.states.length > 0 ? 'ready' : 'unavailable'
  const states = useMemo(() => current?.states ?? [], [current])
  const stateOptions = useMemo<GeoComboOption[]>(() => states.map((s) => ({ value: String(s.id), label: s.name, hint: s.code })), [states])

  const showOtherState = allowOther && value.stateId === null && (otherState || value.state.trim() !== '')
  const stateChoice: GeoComboOption | null = value.stateId !== null
    ? { value: String(value.stateId), label: states.find((s) => s.id === value.stateId)?.name ?? (value.state || `State ${value.stateId}`) }
    : showOtherState ? OTHER_OPTION : null

  const pickState = (option: GeoComboOption | null) => {
    setOtherCity(false)
    if (option === null) { setOtherState(false); onChange(chooseState(null)); return }
    if (option.value === OTHER_VALUE) { setOtherState(true); onChange(typeState({ ...value, city: '' }, '')); return }
    const picked = states.find((s) => String(s.id) === option.value)
    if (!picked) return
    setOtherState(false)
    onChange(chooseState({ id: picked.id, name: picked.name }))
  }

  if (status === 'loading') {
    return (
      <div className="space-y-3" aria-busy="true" data-geo-place="loading">
        <GeoCombobox id={`${idPrefix}-state`} label={stateLabel} options={[]} value={null} onSelect={() => undefined} loading disabled emptyText="" placeholder="Loading places…" />
        <GeoCombobox id={`${idPrefix}-city`} label={cityLabel} options={[]} value={null} onSelect={() => undefined} disabled emptyText="" placeholder="" disabledNote={CITY_DISABLED_SENTENCE} />
      </div>
    )
  }

  if (status !== 'ready') {
    return (
      <div className="space-y-3" data-geo-place={status}>
        {fallback ?? (
          <>
            <PlainField id={`${idPrefix}-state-text`} label={stateLabel} value={value.state} onChange={(words) => onChange(typeState(value, words))} maxLength={maxLength} disabled={disabled} />
            <PlainField id={`${idPrefix}-city-text`} label={cityLabel} value={value.city} onChange={(words) => onChange(typeCity(value, words))} maxLength={maxLength} disabled={disabled} />
          </>
        )}
        {status === 'failed' && (
          <p role="alert" className="text-[11px] text-foreground">
            The list of places could not be loaded.{' '}
            <button type="button" onClick={() => setRetry((n) => n + 1)} className="font-medium underline underline-offset-2 hover:no-underline">Try again</button>
          </p>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-3" data-geo-place="ready">
      <div className="space-y-1.5">
        <GeoCombobox
          id={`${idPrefix}-state`}
          label={stateLabel}
          options={stateOptions}
          pinned={allowOther ? OTHER_OPTION : null}
          value={stateChoice}
          onSelect={pickState}
          emptyText="No state matches your search."
          placeholder="Choose a state"
          searchPlaceholder="Search state…"
          disabled={disabled}
          clearable
        />
        {showOtherState && (
          <PlainField id={`${idPrefix}-state-text`} label={`${stateLabel} (typed)`} value={value.state} onChange={(words) => onChange(typeState(value, words))} maxLength={maxLength} disabled={disabled} />
        )}
      </div>

      <CityField
        api={api}
        idPrefix={idPrefix}
        label={cityLabel}
        place={value}
        onChange={onChange}
        maxLength={maxLength}
        disabled={disabled}
        stateTyped={showOtherState}
        allowOther={allowOther}
        other={otherCity}
        setOther={setOtherCity}
      />

      <p className="text-[11px] text-muted-foreground" data-geo-credit>{GEO_CREDIT}</p>
    </div>
  )
}

/** One plain labelled text box (the words of a place the lists do not hold). Enter never submits a surrounding form. */
function PlainField({ id, label, value, onChange, maxLength, disabled }: { id: string; label: string; value: string; onChange: (words: string) => void; maxLength: number; disabled: boolean }) {
  const noSubmit = (event: KeyboardEvent<HTMLInputElement>) => { if (event.key === 'Enter') event.preventDefault() }
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="text-xs font-medium text-foreground">{label}</label>
      <input id={id} type="text" autoComplete="off" maxLength={maxLength} value={value} onChange={(event) => onChange(event.target.value)} onKeyDown={noSubmit} disabled={disabled} className={FIELD} />
    </div>
  )
}

/**
 * The City half: a list searched on the server under a chosen state, or a plain box for typed words (a typed state, or a country the data holds no cities for). It is its own component so the
 * search it holds starts again when it is drawn again.
 */
function CityField({ api, idPrefix, label, place, onChange, maxLength, disabled, stateTyped, allowOther, other, setOther }: {
  api: GeoApi
  idPrefix: string
  label: string
  place: GeoPlace
  onChange: (next: GeoPlace) => void
  maxLength: number
  disabled: boolean
  stateTyped: boolean
  allowOther: boolean
  other: boolean
  setOther: (value: boolean) => void
}) {
  const stateId = place.stateId
  const { cities, loading, failed, truncated, total, noList: noCityList, setQuery } = useGeoCities(api, stateId)
  const cityOptions: GeoComboOption[] = cities.map((c) => ({ value: String(c.id), label: c.name }))

  // No state yet: the list is off, and says why.
  if (stateId === null && !stateTyped) {
    return <GeoCombobox id={`${idPrefix}-city`} label={label} options={[]} value={null} onSelect={() => undefined} disabled emptyText="" placeholder="Choose a city" disabledNote={CITY_DISABLED_SENTENCE} />
  }
  // A typed state, or a state the data holds no cities for: only the words (and nothing, where words cannot be kept).
  if (!allowOther && noCityList) return null
  if (stateTyped || noCityList) {
    return <PlainField id={`${idPrefix}-city-text`} label={label} value={place.city} onChange={(words) => onChange(typeCity(place, words))} maxLength={maxLength} disabled={disabled} />
  }

  // Words that were typed, or that an older record holds with no id: shown in their own box beside the "Other" choice.
  const typedWords = allowOther && place.cityId === null && (other || place.city.trim() !== '')
  const choice: GeoComboOption | null = place.cityId !== null
    ? { value: String(place.cityId), label: cities.find((c) => c.id === place.cityId)?.name ?? (place.city || `City ${place.cityId}`) }
    : typedWords ? OTHER_OPTION : null
  return (
    <div className="space-y-1.5">
      <GeoCombobox
        id={`${idPrefix}-city`}
        label={label}
        options={cityOptions}
        pinned={allowOther ? OTHER_OPTION : null}
        value={choice}
        onSelect={(option) => {
          if (option === null) { setOther(false); onChange(chooseCity(place, null)); return }
          if (option.value === OTHER_VALUE) { setOther(true); onChange(typeCity(place, '')); return }
          const picked = cities.find((c) => String(c.id) === option.value)
          if (picked) { setOther(false); onChange(chooseCity(place, { id: picked.id, name: picked.name })) }
        }}
        onQuery={setQuery}
        loading={loading}
        error={failed ? 'The cities could not be loaded. Close the list and open it again.' : null}
        note={truncated ? `Showing the first ${cities.length} of ${total}. Type to narrow.` : null}
        emptyText="No city matches your search."
        placeholder="Choose a city"
        searchPlaceholder="Search city…"
        disabled={disabled}
        clearable
      />
      {typedWords && <PlainField id={`${idPrefix}-city-text`} label={`${label} (typed)`} value={place.city} onChange={(words) => onChange(typeCity(place, words))} maxLength={maxLength} disabled={disabled} />}
    </div>
  )
}
