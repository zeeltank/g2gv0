'use client'

import { useCallback, useMemo } from 'react'
import { getLaravelContext } from '@/lib/laravel-context'
import { capabilityProgressService, type CapabilityChange } from '@/services/competency/capability-progress'
import { competencyGapService, type CompetencyGap } from '@/services/competency/gap'
import { fetchKasbaRatings, type KasbaRatingResponse } from '@/services/organization/employee-profile-service'
import { dataOf } from '../profile/shared'
import { useLoaded, type Loaded } from '../profile/use-loaded'

export type CompetencyData = {
  /** The one source of every status and of the headline: GET /competency/gap. */
  gap: Loaded<CompetencyGap | null>
  /** The items behind each competency and the person's rating of each: GET /competency/kasba-rating (HR only; anybody else is refused with a 403). */
  items: Loaded<KasbaRatingResponse | null>
  /** How each competency changed: the history of GET /competency/capability-progress. Its own scores are not used. */
  progress: Loaded<CapabilityChange[] | null>
  /** Reads all three again after a rating was saved. What is on screen stays until the new answers arrive. */
  reloadAll: () => void
}

/**
 * The three reads the Competencies part is made of. They are separate on purpose: a person who may see the competencies but not the item ratings, or whose history cannot be
 * read, still sees every row. With `enabled` false (the person has no job role) nothing is requested.
 */
export function useCompetencyData(employeeId: number, enabled: boolean): CompetencyData {
  const context = useMemo(() => getLaravelContext(), [])

  const gap = useLoaded<CompetencyGap | null>(`gap-${employeeId}-${enabled}`, async () => (enabled ? dataOf(await competencyGapService.mine(context, employeeId)) : null))
  const items = useLoaded<KasbaRatingResponse | null>(`items-${employeeId}-${enabled}`, async () => (enabled ? await fetchKasbaRatings(employeeId, context) : null))
  const progress = useLoaded<CapabilityChange[] | null>(`progress-${employeeId}-${enabled}`, async () => (enabled ? (await capabilityProgressService.get(context, employeeId)).data?.history ?? [] : null))

  const reloadGap = gap.reload
  const reloadItems = items.reload
  const reloadProgress = progress.reload
  const reloadAll = useCallback(() => { reloadGap(); reloadItems(); reloadProgress() }, [reloadGap, reloadItems, reloadProgress])

  return { gap: gap.state, items: items.state, progress: progress.state, reloadAll }
}
