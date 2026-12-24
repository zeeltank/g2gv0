'use client'

import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * A row of numbers to pick one level from (1 to 5 by default). It is a group of radio buttons, so the keyboard moves between the numbers with the arrow keys and the group is
 * one stop in the tab order. Each number is named "Rate {what} {n}" for a screen reader. Picking the number that is already chosen does nothing.
 */
export function RatingScale({ label, value, onPick, disabled = false, min = 1, max = 5 }: {
  /** What is being rated: the skill's or the item's name. */
  label: string
  value: number | null
  onPick: (level: number) => void
  disabled?: boolean
  min?: number
  max?: number
}) {
  const name = useId()
  const levels = Array.from({ length: Math.max(0, max - min + 1) }, (_, index) => min + index)

  return (
    <fieldset className="m-0 flex min-w-0 items-center gap-1 border-0 p-0" disabled={disabled}>
      <legend className="sr-only">Rating for {label}</legend>
      {levels.map((level) => (
        <label key={level} className="relative">
          <input
            type="radio"
            name={name}
            value={level}
            checked={value === level}
            onChange={() => onPick(level)}
            aria-label={`Rate ${label} ${level}`}
            className="peer sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              'flex size-8 cursor-pointer select-none items-center justify-center rounded-md border border-input text-sm tabular-nums text-muted-foreground transition-colors',
              'hover:bg-muted peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground',
              'peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-disabled:cursor-not-allowed peer-disabled:opacity-50',
            )}
          >
            {level}
          </span>
        </label>
      ))}
    </fieldset>
  )
}
