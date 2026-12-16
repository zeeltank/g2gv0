'use client'

import { cn } from '@/lib/utils'

/**
 * One choice out of a few, drawn as a row of chips and built from real radio buttons: arrow keys move between them, a screen reader hears "1 of 3", and the chip that is
 * chosen is marked by its tint and its border as well as by the radio underneath.
 */
export function ChoiceChips<T extends string>({
  legend,
  name,
  options,
  value,
  onChange,
  hideLegend = false,
}: {
  legend: string
  name: string
  options: ReadonlyArray<{ value: T; label: string; disabled?: boolean }>
  value: T
  onChange: (value: T) => void
  hideLegend?: boolean
}) {
  return (
    <fieldset className="min-w-0">
      <legend className={cn('mb-1.5 text-sm font-medium text-foreground', hideLegend && 'sr-only')}>{legend}</legend>
      <div className="flex flex-wrap gap-2">
        {options.map((option) => (
          <label key={option.value} className={cn('relative', option.disabled && 'opacity-50')}>
            <input
              type="radio"
              name={name}
              value={option.value}
              checked={option.value === value}
              disabled={option.disabled}
              onChange={() => onChange(option.value)}
              className="peer sr-only"
            />
            <span className="inline-flex h-8 cursor-pointer items-center rounded-lg border border-border bg-background px-3 text-sm text-foreground/80 transition-colors hover:bg-muted peer-checked:border-primary peer-checked:bg-primary/10 peer-checked:text-foreground peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed">
              {option.label}
            </span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
