'use client'

import { useId } from 'react'
import Link from 'next/link'
import { ChevronDown, ChevronRight } from 'lucide-react'
import type { CapabilityChange } from '@/services/competency/capability-progress'
import type { CompetencyGapRow } from '@/services/competency/gap'
import type { KasbaRatingItem, KasbaRatingResponse } from '@/services/organization/employee-profile-service'
import { readProblem, statusOf } from '../profile/shared'
import type { Loaded } from '../profile/use-loaded'
import { ITEMS_HR_ONLY, measuredText, reachedText, type RowStatus } from './competency-model'
import { HowItChanged } from './how-it-changed'
import { LevelDescriptors } from './level-descriptors'
import { RatedItems } from './rated-items'
import { StatusChip } from './status-chip'

/** One competency: a line that says where the person stands, and, when opened, what the levels mean, the items behind it, how it changed and where to edit its definition. */
export function CompetencyRow({ row, status, open, onToggle, items, itemsState, flaggedItems, progress, names, canEdit, canEditDefinition, libraryHref, onSave }: {
  row: CompetencyGapRow
  status: RowStatus
  open: boolean
  onToggle: () => void
  /** This competency's items; empty when the item ratings are not available. */
  items: ReadonlyArray<KasbaRatingItem>
  itemsState: Loaded<KasbaRatingResponse | null>
  flaggedItems: ReadonlySet<number>
  progress: Loaded<CapabilityChange[] | null>
  names: Record<number, string>
  canEdit: boolean
  canEditDefinition: boolean
  /** Where the Competency Library opens for this competency, or null when the person cannot open it. */
  libraryHref: string | null
  onSave: (item: KasbaRatingItem, rating: number, note?: string) => Promise<void>
}) {
  const panel = useId()
  const reached = reachedText(row.measured_level)
  const partly = measuredText(row)

  return (
    <li>
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={onToggle}
        className="flex w-full flex-wrap items-center gap-x-4 gap-y-2 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
      >
        {open ? <ChevronDown aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" /> : <ChevronRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />}
        <span className="min-w-[10rem] flex-1 text-sm font-medium text-foreground">
          {row.competency_name}
          {row.is_mandatory && <span className="ml-2 text-xs font-normal text-muted-foreground">Mandatory</span>}
        </span>
        <span className="text-xs tabular-nums text-muted-foreground">Target {row.required_proficiency}</span>
        {reached && <span className="text-xs tabular-nums text-muted-foreground">Reached {reached}</span>}
        <StatusChip status={status} />
        {partly && <span className="text-xs tabular-nums text-muted-foreground">{partly}</span>}
      </button>

      <div id={panel}>
        {open && (
          <div className="space-y-4 pb-4 pl-8">
            <LevelDescriptors row={row} names={names} />

            <ItemsPart row={row} items={items} state={itemsState} flaggedItems={flaggedItems} canEdit={canEdit} onSave={onSave} />

            <HowItChanged competencyId={row.competency_id} progress={progress} />

            {libraryHref && (
              <Link href={`${libraryHref}?competency_id=${row.competency_id}`} className="inline-block text-sm text-primary underline-offset-4 transition-colors hover:underline">
                {canEditDefinition ? 'Edit this competency in the Competency Library' : 'Open this competency in the Competency Library'}
              </Link>
            )}
          </div>
        )}
      </div>
    </li>
  )
}

function ItemsPart({ row, items, state, flaggedItems, canEdit, onSave }: {
  row: CompetencyGapRow
  items: ReadonlyArray<KasbaRatingItem>
  state: Loaded<KasbaRatingResponse | null>
  flaggedItems: ReadonlySet<number>
  canEdit: boolean
  onSave: (item: KasbaRatingItem, rating: number, note?: string) => Promise<void>
}) {
  if (state.status === 'loading') return <p role="status" className="text-sm text-muted-foreground">Loading the items…</p>
  // The item ratings are for HR; the rows above them are not. A refusal is one sentence in place of the items, not a failure of the part.
  if (state.status === 'failed') return <p className="text-sm text-muted-foreground">{statusOf(state.cause) === 403 ? ITEMS_HR_ONLY : readProblem(state.cause, 'Item ratings could not be loaded.')}</p>

  return <RatedItems key={row.competency_id} items={items} flaggedItems={flaggedItems} canEdit={canEdit} onSave={onSave} />
}
