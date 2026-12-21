'use client'

/**
 * Master setup: one area as one row a colleague could read out.
 *
 * Name, one status chip, then the setting as the server's own sentence ("Everyone gets 21 days on 1 April each year."), muted, with "+3 more" when there are more sentences than
 * the headline, then the small facts (who changed it and when, how many exceptions, a change that is coming). It is the Workflows row's grammar, so the two lists read alike.
 * The whole row opens the area; the name is the button, stretched over the row so that one target does it.
 *
 * Until a rule is set the line says what the area is for, so a row never reads as an empty box.
 */

import { chipKind } from '@/lib/master-setup/status'
import { formatDay } from '@/lib/master-setup/dates'
import { stripFromPoints } from '@/lib/master-setup/preview-model'
import type { AreaSummary } from '@/types/master-setup'
import { COPY } from './copy'
import { StatusChip } from './live-state'
import { YearStrip } from './year-strip'

/** The facts under the sentence, each a short line. */
export function factsOf(area: AreaSummary, today: string): string[] {
  const facts: string[] = []

  if (area.changed) {
    const day = area.changed.at ? formatDay(area.changed.at.slice(0, 10), today) : ''
    if (area.changed.by && day) facts.push(COPY.changedBy(area.changed.by, day))
    else if (day) facts.push(COPY.changedOn(day))
  }
  if (area.overrides > 0) facts.push(COPY.exceptions(area.overrides))
  if (area.live?.live && area.status === 'scheduled' && area.scheduled_from) facts.push(COPY.nextChange(formatDay(area.scheduled_from, today)))
  if (!area.can_edit) facts.push(COPY.viewOnly)

  return facts
}

export function AreaRow({ area, today, onOpen }: { area: AreaSummary; today: string; onOpen: (key: string) => void }) {
  const kind = chipKind(area)
  const facts = factsOf(area, today)
  const line = area.headline && area.headline.trim() !== '' ? area.headline : area.purpose
  const strip = area.strip && area.strip.length > 0 ? stripFromPoints(area.strip) : null

  return (
    <li data-area={area.key} className="relative flex flex-col gap-1.5 px-4 py-3 transition-colors focus-within:bg-muted/50 hover:bg-muted/50">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <button
          type="button"
          onClick={() => onOpen(area.key)}
          className="min-h-10 min-w-0 break-words rounded text-left text-sm font-medium text-foreground after:absolute after:inset-0 focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50 sm:min-h-8"
        >
          {area.title}
        </button>
        <StatusChip kind={kind} today={today} />
        {strip && <YearStrip model={strip} size="tiny" label={COPY.rowStrip(area.title)} />}
      </div>

      <p className="break-words text-sm text-muted-foreground">
        {line}
        {area.headline && area.more > 0 && (
          <>
            {' '}
            <span className="whitespace-nowrap text-xs">{COPY.more(area.more)}</span>
          </>
        )}
      </p>

      {facts.length > 0 && (
        <ul className="flex flex-wrap gap-x-4 gap-y-0.5 text-xs text-muted-foreground">
          {facts.map((fact) => (
            <li key={fact} className="break-words">{fact}</li>
          ))}
        </ul>
      )}
    </li>
  )
}
