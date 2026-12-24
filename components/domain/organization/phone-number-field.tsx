'use client'

import { useMemo } from 'react'
import { Input } from '@/components/ui/input'
import { SearchableSelect } from '@/components/ui/searchable-select'
import { FormField } from './components'
import { dialOptions, readPhone, type DialChoice } from './organization-profile-model'

/**
 * A phone number as two boxes: the country code, then the digits that follow it.
 *
 * The number is kept WITHOUT its code, and the code on its own, so neither can end up inside the other (that is how "+91 +91" was printed). A number pasted with its code
 * ("+91 98765 43210", or another country's) is split: the code goes to the list and the digits to the box.
 */
export function PhoneNumberField({
  label = 'Phone number',
  id = 'phone',
  dial,
  number,
  dialCodes,
  onChange,
  error = null,
}: {
  label?: string
  id?: string
  /** "+91". */
  dial: string
  /** Digits only, no country code. */
  number: string
  /** The calling codes the server lists, India first. Empty while they load or when they cannot be read: the code that is set stays the only choice. */
  dialCodes: readonly DialChoice[]
  onChange: (next: { dial: string; number: string }) => void
  /** Why the number cannot be kept, shown under the boxes. */
  error?: string | null
}) {
  const options = useMemo(() => dialOptions(dialCodes, dial), [dialCodes, dial])
  const known = useMemo(() => options.map((option) => option.value), [options])

  return (
    <FormField label={label} htmlFor={id}>
      <div className="flex items-start gap-2">
        <div className="w-28 shrink-0">
          <SearchableSelect
            aria-label="Country code"
            // The list's own button is taller than a text box; this one sits level with the number beside it.
            className="[&>button]:h-8"
            options={options}
            value={dial}
            onChange={(code) => onChange({ dial: code, number })}
            placeholder="Code"
            searchPlaceholder="Search country or code…"
            emptyMessage="No country matches"
          />
        </div>
        <Input
          id={id}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          value={number}
          onChange={(event) => onChange(readPhone(event.target.value, dial, known))}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? `${id}-error` : undefined}
        />
      </div>
      {error && (
        <p id={`${id}-error`} role="alert" className="text-xs text-destructive">
          {error}
        </p>
      )}
    </FormField>
  )
}
