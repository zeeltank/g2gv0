'use client'

import { useId } from 'react'

import { Switch } from '@/components/ui/switch'
import type { FieldRow } from '@/lib/fields/types'
import { COPY } from './copy'
import { typeTitle } from './editor-model'
import { TypeIcon } from './type-icon'

export interface OfferedStripProps {
  rows: readonly FieldRow[]
  /** This organisation's name, for the switch's name. */
  organisation: string
  /** May this person switch a field on or off. */
  canManage: boolean
  /** The field whose switch is on its way. */
  busyId: number | null
  onToggle: (row: FieldRow, enabled: boolean) => void
  onOpen: (row: FieldRow) => void
}

/**
 * "Offered by the platform": fields made once for every organisation. Each organisation decides whether to use one, so every row has a switch, off until it is
 * turned on, and the answers an organisation collects stay with that organisation. Nothing offered here is ever forced on.
 */
export function OfferedStrip({ rows, organisation, canManage, busyId, onToggle, onOpen }: OfferedStripProps) {
  const headingId = useId()

  if (rows.length === 0) return null

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-3">
      <div className="flex flex-col gap-1">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {COPY.offeredTitle}
        </h2>
        <p className="text-sm text-muted-foreground">{COPY.offeredIntro}</p>
      </div>

      <ul className="flex flex-col gap-2">
        {rows.map((row) => {
          const on = row.org_on === true

          return (
            <li key={row.id} className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-lg border border-border bg-card px-3 py-2">
              <button
                type="button"
                onClick={() => onOpen(row)}
                className="flex min-h-8 min-w-48 flex-1 items-center gap-3 rounded-md text-left outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <TypeIcon type={row.type} className="text-muted-foreground" />
                <span className="min-w-0">
                  <span className="block truncate text-sm font-medium text-foreground">{row.label}</span>
                  <span className="block truncate text-xs text-muted-foreground">{typeTitle(row.type)}</span>
                </span>
              </button>

              <div className="flex items-center gap-2">
                <span aria-hidden="true" className="w-6 text-right text-xs text-muted-foreground">
                  {on ? COPY.switchOn : COPY.switchOff}
                </span>
                <Switch
                  checked={on}
                  disabled={!canManage || busyId === row.id}
                  aria-label={COPY.switchLabel(row.label, organisation)}
                  onChange={(event) => onToggle(row, event.target.checked)}
                />
              </div>
            </li>
          )
        })}
      </ul>
    </section>
  )
}
