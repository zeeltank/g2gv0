'use client'

import { useCallback, useMemo, useState } from 'react'
import { Button } from '@/components/ui/button'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { COMPETENCY_LIBRARY_ACCESS_LINK } from '@/lib/gtg-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import type { Employee } from '@/types/employee'
import { rateKasbaItem, type KasbaType } from '@/services/competency/kasba-rating-by-item'
import { kasbaRatingService } from '@/services/competency/kasba-rating'
import type { KasbaRatingItem } from '@/services/organization/employee-profile-service'
import { Loading, PlainState, SectionHead } from '../profile/parts'
import { readProblem, statusOf } from '../profile/shared'
import { LEGEND, flaggedCompetencies, headlineOf, itemTitle, itemsByCompetency, noteToSend, rowStatusOf } from './competency-model'
import { CompetencyRow } from './competency-row'
import { StatusChip } from './status-chip'
import { useCompetencyData } from './use-competency-data'
import { NO_ROLE } from '../job-role/role-model'

export const COMPETENCIES_REFUSED = "You do not have access to this person's competencies."

/**
 * How this person measures up against what the role requires. The headline and every status come from the one competency answer of the server (/competency/gap); the items
 * behind each competency, and the history, are read beside it and can fail without taking the rows away.
 */
export function CompetenciesSection({ employee, hasRole, canEdit, canEditDefinition, onNotice }: {
  employee: Employee
  hasRole: boolean
  canEdit: boolean
  canEditDefinition: boolean
  onNotice: (message: string) => void
}) {
  const context = useMemo(() => getLaravelContext(), [])
  const id = Number(employee.id)
  const data = useCompetencyData(id, hasRole)
  const names = useProficiencyNames()
  const { resolveAccessLink } = useSidebarNavigation()
  const [open, setOpen] = useState<ReadonlySet<number>>(new Set())

  const library = resolveAccessLink(COMPETENCY_LIBRARY_ACCESS_LINK)
  const libraryHref = library === COMPETENCY_LIBRARY_ACCESS_LINK ? library : null

  const toggle = useCallback((competencyId: number) => {
    setOpen((previous) => {
      const next = new Set(previous)
      if (next.has(competencyId)) next.delete(competencyId)
      else next.add(competencyId)
      return next
    })
  }, [])

  /** Rates one item. The note is always re-sent (noteToSend); every read is repeated afterwards so the statuses follow the new rating. */
  const save = async (item: KasbaRatingItem, rating: number, note?: string) => {
    const withNote = noteToSend(item, note)
    if (item.item_id != null) {
      await rateKasbaItem({ userId: employee.id, kasbaType: item.kasba_type.toLowerCase() as KasbaType, itemId: item.item_id, rating, ...withNote }, context)
    } else {
      await kasbaRatingService.save({ user_id: id, kasba_item_id: item.kasba_item_id, rating, ...withNote }, context)
    }
    onNotice(`${note === undefined ? 'Rating' : 'Note'} saved for ${itemTitle(item)}`)
    data.reloadAll()
  }

  const head = <SectionHead title="Competencies" purpose="How this person measures up against what the role requires." />

  if (!hasRole) return <div className="space-y-4">{head}<PlainState>{NO_ROLE}</PlainState></div>
  if (data.gap.status === 'loading') return <div className="space-y-4">{head}<Loading>Loading the competencies…</Loading></div>

  if (data.gap.status === 'failed') {
    return (
      <div className="space-y-4">
        {head}
        <PlainState tone="error" action={<Button type="button" variant="outline" size="sm" onClick={data.reloadAll}>Try again</Button>}>
          {statusOf(data.gap.cause) === 403 ? COMPETENCIES_REFUSED : readProblem(data.gap.cause, 'The competencies could not be loaded.')}
        </PlainState>
      </div>
    )
  }

  const gap = data.gap.value
  const rows = gap?.competencies ?? []
  if (!gap || rows.length === 0) return <div className="space-y-4">{head}<PlainState>This role has no competency requirements yet.</PlainState></div>

  const flagged = flaggedCompetencies(gap)
  const flaggedItems = new Set((gap.mandatory_below_required ?? []).map((entry) => entry.kasba_item_id))
  const headline = headlineOf(gap)
  const items = itemsByCompetency(data.items.status === 'ready' ? data.items.value?.data?.items ?? [] : [])

  return (
    <div className="space-y-5">
      {head}

      <ul aria-label="What the labels mean" className="flex flex-wrap items-center gap-2">
        {LEGEND.map((status) => <li key={status}><StatusChip status={status} /></li>)}
      </ul>

      <p className="text-sm text-muted-foreground">
        <span className="font-medium tabular-nums text-foreground">{headline.met} of {headline.required}</span> competencies met
        {headline.mandatoryBelow > 0 && (
          <>
            {' · '}
            <span className="font-medium tabular-nums text-destructive">{headline.mandatoryBelow}</span> mandatory below target
          </>
        )}
      </p>

      <ul className="divide-y divide-border border-y border-border">
        {rows.map((row) => (
          <CompetencyRow
            key={row.competency_id}
            row={row}
            status={rowStatusOf(row, flagged)}
            open={open.has(row.competency_id)}
            onToggle={() => toggle(row.competency_id)}
            items={items.get(row.competency_id) ?? []}
            itemsState={data.items}
            flaggedItems={flaggedItems}
            progress={data.progress}
            names={names}
            canEdit={canEdit}
            canEditDefinition={canEditDefinition}
            libraryHref={libraryHref}
            onSave={save}
          />
        ))}
      </ul>
    </div>
  )
}
