'use client'

import { useId } from 'react'

import { FIELD_TYPES, isOfferedType, type FieldType } from '@/lib/fields/types'
import { cn } from '@/lib/utils'
import { COPY, LEGACY_TYPE_TITLE, TYPE_COPY } from './copy'
import { TypeIcon } from './type-icon'

export interface TypeTilesProps {
  value: string
  onChange: (type: FieldType) => void
  /** The field exists: its type cannot change, because every saved answer would change meaning with it. Says so under the tiles. */
  locked: boolean
  /** Nothing can be changed for now (a save is running, or this person may only look). */
  disabled?: boolean
}

/**
 * The type of a field, as nine tiles in plain words ("choose from your list") and not a drop-down of the maker's terms.
 *
 * Real radio buttons under the tiles, so the arrow keys, the group name and the checked state are the browser's own. Only the nine types a person may add are
 * here: a `file` has no upload path yet and an old `checkbox` holds one value, so neither is offered, and a field that already has one of them says so beneath
 * the tiles instead of showing nothing selected.
 */
export function TypeTiles({ value, onChange, locked, disabled = false }: TypeTilesProps) {
  const name = useId()
  const old = !isOfferedType(value)
  const off = locked || disabled

  return (
    <fieldset disabled={off} className="flex min-w-0 flex-col gap-2">
      <legend className="mb-2 text-sm font-medium text-foreground">{COPY.typeLegend}</legend>

      <div className="grid auto-rows-fr grid-cols-2 gap-2">
        {FIELD_TYPES.map((type) => (
          <label
            key={type}
            className={cn(
              'relative flex min-h-14 cursor-pointer items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors motion-reduce:transition-none',
              'has-[:checked]:border-primary has-[:checked]:bg-primary/5 has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring',
              off && 'cursor-not-allowed opacity-60',
            )}
          >
            <input type="radio" name={name} value={type} checked={value === type} onChange={() => onChange(type)} className="sr-only" />
            <TypeIcon type={type} className="mt-1 text-muted-foreground" />
            <span className="min-w-0">
              <span className="block text-sm font-medium text-foreground">{TYPE_COPY[type].title}</span>
              <span className="block text-xs text-muted-foreground">{TYPE_COPY[type].hint}</span>
            </span>
          </label>
        ))}
      </div>

      {old && <p className="text-xs text-muted-foreground">{COPY.legacyType(LEGACY_TYPE_TITLE[value] ?? value)}</p>}
      {locked && <p className="text-xs text-muted-foreground">{COPY.typeLocked}</p>}
    </fieldset>
  )
}
