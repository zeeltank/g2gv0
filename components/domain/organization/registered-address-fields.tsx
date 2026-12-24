'use client'

import { useEffect, useMemo, useRef } from 'react'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { GeoPlacePicker } from '@/components/domain/geo/geo-place-picker'
import { geoCountryCode } from '@/lib/geo/geo-country'
import { emptyPlace, type GeoPlace } from '@/lib/geo/geo-model'
import { countryOptions } from '@/lib/region-scope'
import { geoLoader, type GeoApi } from '@/services/geo/geo'
import { FormField, TextInput } from './components'
import { resolvePlace } from './organization-profile-model'

export type AddressFieldsValue = {
  line1: string
  line2: string
  /** Two letters, or '' when no country was ever recorded. */
  countryCode: string
  postalCode: string
  /** State and City as the lists hold them: our ids when chosen from a list, and always the words. */
  place: GeoPlace
}

/**
 * The registered address as six separate boxes: Address line 1, Address line 2, Country, State, City, Postal code.
 *
 * Country comes first among the place boxes because it decides which states are listed and how the postal code is checked. State and City are the shared place lists
 * (GeoPlacePicker); a place the lists do not hold is typed. A saved State and City arrive as words, so once, when the form opens, they are looked up in the lists and shown as
 * chosen from them; a person who has already changed Country, State or City by then is never overwritten.
 */
export function RegisteredAddressFields({
  value,
  onChange,
  postalError = null,
  api = geoLoader,
}: {
  value: AddressFieldsValue
  onChange: (next: AddressFieldsValue) => void
  /** Why the postal code cannot be kept, shown under its box. */
  postalError?: string | null
  /** The place lists. The shared, remembering loader unless a test hands in another. */
  api?: GeoApi
}) {
  const countries = useMemo(() => {
    const options = countryOptions().map((country) => ({ value: country.code, label: country.name }))
    // A code the browser's own list does not know is still shown, never hidden.
    return value.countryCode !== '' && !options.some((option) => option.value === value.countryCode)
      ? [{ value: value.countryCode, label: value.countryCode }, ...options]
      : options
  }, [value.countryCode])

  const latest = useRef({ value, onChange })
  useEffect(() => { latest.current = { value, onChange } })
  const start = useRef(value)
  const changedByPerson = useRef(false)

  useEffect(() => {
    let live = true
    const first = start.current
    resolvePlace(api, geoCountryCode(first.countryCode), first.place).then(
      (place) => {
        if (!live || changedByPerson.current || place === first.place) return
        latest.current.onChange({ ...latest.current.value, place })
      },
      () => undefined,
    )
    return () => { live = false }
  }, [api])

  const set = (patch: Partial<AddressFieldsValue>) => onChange({ ...value, ...patch })

  return (
    <div className="grid grid-cols-1 gap-5 sm:grid-cols-2">
      <div className="sm:col-span-2">
        <FormField label="Address line 1" htmlFor="registered-line1">
          <TextInput id="registered-line1" value={value.line1} onChange={(event) => set({ line1: event.target.value })} />
        </FormField>
      </div>
      <div className="sm:col-span-2">
        <FormField label="Address line 2" htmlFor="registered-line2">
          <TextInput id="registered-line2" value={value.line2} onChange={(event) => set({ line2: event.target.value })} />
        </FormField>
      </div>

      <div className="sm:col-span-2">
        <FormField label="Country">
          <SearchableSelect
            aria-label="Country"
            className="[&>button]:h-8"
            options={countries}
            value={value.countryCode}
            onChange={(code) => {
              changedByPerson.current = true
              // The state and city belonged to the country that was there before.
              set({ countryCode: code, place: code === value.countryCode ? value.place : emptyPlace() })
            }}
            placeholder="Choose a country"
            searchPlaceholder="Search countries…"
            emptyMessage="No country matches"
          />
        </FormField>
      </div>

      <div className="sm:col-span-2">
        <GeoPlacePicker
          value={value.place}
          onChange={(place) => {
            changedByPerson.current = true
            set({ place })
          }}
          country={geoCountryCode(value.countryCode)}
          idPrefix="registered"
          api={api}
        />
      </div>

      <FormField label="Postal code" htmlFor="registered-postal">
        <Input
          id="registered-postal"
          value={value.postalCode}
          onChange={(event) => set({ postalCode: event.target.value })}
          inputMode="numeric"
          maxLength={20}
          autoComplete="postal-code"
          spellCheck={false}
          aria-invalid={postalError ? true : undefined}
          aria-describedby={postalError ? 'registered-postal-error' : undefined}
        />
        {postalError && (
          <p id="registered-postal-error" role="alert" className="text-xs text-destructive">
            {postalError}
          </p>
        )}
      </FormField>
    </div>
  )
}
