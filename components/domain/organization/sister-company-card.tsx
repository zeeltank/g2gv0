'use client'

import { useState } from 'react'
import { Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import type { SisterRecord } from './sister-company-dialog'
import { monogramOf } from './organization-profile-model'

/**
 * One sister company. Blank stays blank: a column that was never filled shows a dash, and "0 staff" is a claim nobody made.
 *
 * Whoever may edit the profile gets Edit and Remove, as icon buttons whose names carry the company's name ("Edit RK Infratel"), so a list of six does not read as six identical
 * pairs to a screen reader. Both act on this one company and nothing else.
 */
export function SisterCompanyCard({
  sister,
  canEdit,
  onEdit,
  onRemove,
}: {
  sister: SisterRecord
  canEdit: boolean
  onEdit: () => void
  onRemove: () => void
}) {
  const name = (sister.legal_name ?? '').trim()
  const label = name || 'sister company'
  // A logo that will not load falls back to the monogram rather than a broken-image icon.
  const [broken, setBroken] = useState(false)

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-border bg-surface-muted p-4">
      <div className="flex items-start justify-between gap-2">
        {sister.logo_url && !broken ? (
          <img
            src={sister.logo_url}
            alt=""
            className="size-10 rounded-md border border-border bg-card object-contain"
            onError={() => setBroken(true)}
          />
        ) : (
          <div
            className="flex size-10 items-center justify-center rounded-md bg-secondary text-sm font-semibold text-secondary-foreground"
            aria-hidden="true"
          >
            {monogramOf(name)}
          </div>
        )}
        {canEdit && (
          <div className="flex items-center gap-1">
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Edit ${label}`} onClick={onEdit}>
              <Pencil aria-hidden="true" />
            </Button>
            <Button type="button" variant="ghost" size="icon-sm" aria-label={`Remove ${label}`} onClick={onRemove}>
              <Trash2 aria-hidden="true" />
            </Button>
          </div>
        )}
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground">{name || '—'}</p>
        <p className="text-xs text-muted-foreground">{sister.cin || '—'}</p>
      </div>
      <div className="flex items-center justify-between gap-3 border-t border-border pt-3 text-xs text-muted-foreground">
        <span className="truncate">{sister.registered_address || '—'}</span>
        {sister.employee_count ? (
          <span className="shrink-0 font-medium tabular-nums text-foreground">{sister.employee_count} staff</span>
        ) : null}
      </div>
    </div>
  )
}
