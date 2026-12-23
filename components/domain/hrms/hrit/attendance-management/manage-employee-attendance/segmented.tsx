'use client'

import * as React from 'react'

import { cn } from '@/lib/utils'

export type SegmentedOption<T extends string> = {
  id: T
  label: string
  /** A number after the label ("Not set 38"). Omitted when it is not known yet. */
  count?: number | null
  /** The number is something to act on (a request is waiting), so it gets the primary tint. */
  attention?: boolean
}

/**
 * A short row of choices of which exactly one is on: filters, modes, a kind.
 *
 * Radio semantics with the arrow keys, because that is what it is. Quiet on purpose: the chosen one is a
 * tint and a darker text, not a filled block, so a row of them never out-shouts the table beneath it.
 */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
  label,
  className,
}: {
  value: T
  onChange: (next: T) => void
  options: ReadonlyArray<SegmentedOption<T>>
  /** Names the group for a screen reader. */
  label: string
  className?: string
}) {
  const refs = React.useRef<Record<string, HTMLButtonElement | null>>({})

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = options.findIndex((option) => option.id === value)
    const target =
      event.key === 'ArrowRight' || event.key === 'ArrowDown' ? index + 1
        : event.key === 'ArrowLeft' || event.key === 'ArrowUp' ? index - 1
          : null
    if (target === null) return
    event.preventDefault()
    const next = options[(target + options.length) % options.length]
    onChange(next.id)
    refs.current[next.id]?.focus()
  }

  return (
    <div role="radiogroup" aria-label={label} onKeyDown={onKeyDown} className={cn('flex flex-wrap gap-1.5', className)}>
      {options.map((option) => {
        const on = option.id === value
        return (
          <button
            key={option.id}
            ref={(element) => { refs.current[option.id] = element }}
            type="button"
            role="radio"
            aria-checked={on}
            // The label and the count are two inline spans with no space between them, so the name read "Not set38".
            aria-label={option.count !== undefined && option.count !== null ? `${option.label} ${option.count}` : undefined}
            tabIndex={on ? 0 : -1}
            onClick={() => onChange(option.id)}
            className={cn(
              'inline-flex h-7 items-center gap-1.5 rounded-md border px-2.5 text-xs font-medium transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring',
              on
                ? 'border-primary bg-primary/10 text-foreground'
                : 'border-input text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            {option.label}
            {option.count !== undefined && option.count !== null && (
              <span
                className={cn(
                  'tabular-nums',
                  on ? 'text-foreground' : option.attention && option.count > 0 ? 'font-semibold text-primary' : 'text-muted-foreground',
                )}
              >
                {option.count}
              </span>
            )}
          </button>
        )
      })}
    </div>
  )
}
