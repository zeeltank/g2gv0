'use client'

import { useMemo } from 'react'
import { levelBand } from '@/lib/competency/level-display'
import { getLaravelContext } from '@/lib/laravel-context'
import { competencyLibraryService, type CompetencyProficiencyLevel } from '@/services/competency/library'
import type { CompetencyGapRow } from '@/services/competency/gap'
import { useLoaded } from '../profile/use-loaded'

/**
 * WHAT THE LEVELS MEAN, for the two levels in play. "Level 2 against a target of 3" is two numbers; the descriptors turn it into a difference in behaviour, which is what a
 * development conversation is about. Only the level the person has reached and the target are shown: printing all five would bury them.
 *
 * Read when a row is opened. A failure is silent on purpose: the descriptors are context, and the row still shows its target, its level and its items without them.
 */
export function LevelDescriptors({ row, names }: { row: CompetencyGapRow; names: Record<number, string> }) {
  const context = useMemo(() => getLaravelContext(), [])
  const { state } = useLoaded<CompetencyProficiencyLevel[]>(`levels-${row.competency_id}`, async () => (await competencyLibraryService.getLevels(context, row.competency_id)).data?.levels ?? [])

  if (state.status !== 'ready' || state.value.length === 0) return null
  const scale = state.value

  // FO7: the level a person HAS REACHED, not the nearest one: 2.8 has reached 2 and is below a bar of 3, so "now" must not point at the level-3 text.
  const at = levelBand(row.measured_level)
  const wanted = [at, row.required_proficiency].filter((level): level is number => level != null)
  const shown = scale
    .filter((level) => wanted.includes(level.level))
    .map((level) => ({ ...level, text: level.descriptor ?? level.default_descriptor }))
    .filter((level) => level.text)

  if (shown.length === 0) return null

  return (
    <div className="space-y-2">
      {shown.map((level) => (
        <p key={level.level} className="text-sm text-muted-foreground">
          <span className="font-medium text-foreground">Level {level.level}{names[level.level] ? ` · ${names[level.level]}` : ''}</span>
          {level.level === row.required_proficiency && <span> · Target</span>}
          {level.level === at && <span> · Now</span>}
          {': '}{level.text}
          {/* An inherited descriptor is the organisation's generic wording, not something written for this competency; saying so stops it reading as more specific than it is. */}
          {!level.is_authored && <span> (organisation default)</span>}
        </p>
      ))}
    </div>
  )
}
