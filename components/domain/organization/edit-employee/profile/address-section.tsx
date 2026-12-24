'use client'

import { useMemo } from 'react'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { GeoPlacePicker } from '@/components/domain/geo/geo-place-picker'
import { Field } from '@/components/shared/scaffolds/form-field'
import { FormLayout } from '@/components/shared/scaffolds/form-layout'
import { geoCountryCode } from '@/lib/geo/geo-country'
import { countryOptions } from '@/lib/region-scope'
import { Questions, SaveRow, SectionHead } from './parts'
import type { ProfileDraft } from './use-profile-draft'

/**
 * Where the person lives. Country first, because it decides which states and cities are listed and how a PIN code is checked; a country that was never recorded is not
 * made up (the box says so), and the place lists start with India until one is chosen.
 */
export function AddressSection({ draft }: { draft: ProfileDraft }) {
  const { form, errors, set } = draft

  const countries = useMemo(() => {
    const options = countryOptions().map((country) => ({ value: country.code, label: country.name }))
    // A code the browser's own list does not know is still shown, never hidden.
    return form.country_code !== '' && !options.some((option) => option.value === form.country_code)
      ? [{ value: form.country_code, label: form.country_code }, ...options]
      : options
  }, [form.country_code])

  return (
    <FormLayout onSubmit={() => { void draft.save() }}>
      <fieldset disabled={!draft.canEdit || draft.saving} className="m-0 min-w-0 space-y-5 border-0 p-0">
        <SectionHead title="Address" purpose="Where the person lives, for letters and records." />

        <div className="grid max-w-xl gap-4">
          <Field label="Address line 1" error={errors.address}>
            {(control) => <Input {...control} value={form.address} maxLength={191} autoComplete="off" onChange={(event) => set('address', event.target.value)} />}
          </Field>
          <Field label="Address line 2" error={errors.address_2}>
            {(control) => <Input {...control} value={form.address_2} maxLength={191} autoComplete="off" onChange={(event) => set('address_2', event.target.value)} />}
          </Field>

          <Field label="Country" error={errors.country_code}>
            {() => (
              <SearchableSelect
                aria-label="Country"
                className="[&>button]:h-8"
                options={countries}
                value={form.country_code}
                onChange={draft.setCountry}
                placeholder="Choose a country"
                searchPlaceholder="Search countries"
                emptyMessage="No country matches"
                disabled={!draft.canEdit || draft.saving}
              />
            )}
          </Field>

          <GeoPlacePicker
            value={draft.place}
            onChange={draft.setPlace}
            country={geoCountryCode(form.country_code)}
            idPrefix="profile-place"
            disabled={!draft.canEdit || draft.saving}
          />
          {(errors.state || errors.city) && <p role="alert" className="text-xs text-destructive">{[errors.state, errors.city].filter(Boolean).join(' ')}</p>}

          <Field label="PIN code" error={errors.pincode}>
            {(control) => <Input {...control} value={form.pincode} inputMode="numeric" maxLength={20} autoComplete="off" spellCheck={false} onChange={(event) => set('pincode', event.target.value)} />}
          </Field>
        </div>

        <Questions draft={draft} section="address" />
        <SaveRow draft={draft} />
      </fieldset>
    </FormLayout>
  )
}
