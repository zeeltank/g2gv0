/**
 * Master setup: which status chip a row or a header shows. Pure; the words and icons are in the component and in copy.ts.
 *
 * An area with an on / off says whether it is in use ("Not turned on", "On from 1 Apr 2027"). Until a rule exists it says "Not set up", because "Not live" would tell a person who has
 * done nothing yet that something is waiting to be turned on. An area with no on / off says whether its rule is the product's own, coming, or the organisation's.
 */

import type { AreaDetail, AreaSummary } from '@/types/master-setup'
import { hasAnyRule, organisationLevel } from './levels'

export type ChipId = 'not_set_up' | 'scheduled' | 'customised' | 'not_live' | 'live'

export interface ChipKind {
  id: ChipId
  /** The day a "Scheduled" or "Live" chip names. */
  from: string | null
}

export function chipKind(area: Pick<AreaSummary, 'status' | 'live' | 'scheduled_from'>): ChipKind {
  if (area.live) {
    if (area.live.live) return { id: 'live', from: area.live.from }

    return area.status === 'not_set_up' ? { id: 'not_set_up', from: null } : { id: 'not_live', from: null }
  }

  if (area.status === 'scheduled') return { id: 'scheduled', from: area.scheduled_from }

  return { id: area.status === 'customised' ? 'customised' : 'not_set_up', from: null }
}

/** The one chip tone each chip takes (the look is in the component: the word and icon carry the meaning, the border only helps). */
export type ChipTone = 'neutral' | 'info' | 'caution' | 'positive'

export const CHIP_TONE_OF: Readonly<Record<ChipId, ChipTone>> = {
  not_set_up: 'neutral',
  scheduled: 'info',
  customised: 'positive',
  not_live: 'caution',
  live: 'positive',
}

/** The same chip for an open area, whose read carries the groups' rules instead of a ready-made status. */
export function chipKindOfDetail(detail: Pick<AreaDetail, 'levels' | 'live'>): ChipKind {
  const level = organisationLevel(detail.levels)
  const comingOnly = level !== null && level.in_force === null && level.scheduled !== null

  return chipKind({
    status: !hasAnyRule(detail) ? 'not_set_up' : comingOnly ? 'scheduled' : 'customised',
    live: detail.live,
    scheduled_from: comingOnly && level?.scheduled ? level.scheduled.effective_from : null,
  })
}
