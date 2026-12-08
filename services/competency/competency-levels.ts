/**
 * "What each level looks like", per competency (FO7, 7 Dec 2026).
 *
 *   GET /competency-library/competency/{id}/levels        - one competency's five levels (authored text, the organisation's wording it would inherit, whether it is authored)
 *   PUT /competency-library/competency/{id}/levels        - replace what is authored for the levels sent; a blank text clears that level; HR and administrators; a text over 500 characters is refused
 *   GET /competency-library/level-descriptions?ids=1,2,3  - the authored texts of MANY competencies in one call, for the rating screens (never one call per row)
 *
 * The batch read is new in this step. A back end that does not have it yet answers 404: the rating screens then show no description line and everything else works as before, so the
 * front end can be deployed first. It returns authored text only, for the caller's own organisation only.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'
import type { LevelDescriptions } from '@/lib/competency/level-display'
import type { CompetencyProficiencyLevel, CompetencyProficiencyLevelInput } from '@/services/competency/library'

const BASE = '/competency-library'

export interface CompetencyLevelsResponse {
  status: number
  message?: string
  data: { competency_id: number; levels: CompetencyProficiencyLevel[] }
}

export interface SaveLevelsResponse {
  status: number
  message?: string
  data: { competency_id: number; written: number; cleared: number }
}

export interface LevelDescriptionsResponse {
  status: number
  message?: string
  /** competency id (as a string key off the wire) -> level -> text. An empty answer arrives as `{}` or `[]`. */
  data: { descriptions: Record<string, Record<string, string>> | never[] }
}

/** The most competencies one batch read answers; the server refuses more, so the caller asks in pieces. */
export const BATCH_MAX = 200

export const competencyLevelsService = {
  get: (context: LaravelContext, competencyId: number) =>
    apiClient.get<CompetencyLevelsResponse>(`${BASE}/competency/${competencyId}/levels`, withLaravelParams(context)),

  /** Sends the rows given: all five from the editor, so a blank one clears its level. `indicators` is carried back as loaded - the editor does not show it - or it would be cleared. */
  save: (context: LaravelContext, competencyId: number, levels: CompetencyProficiencyLevelInput[]) =>
    apiClient.put<SaveLevelsResponse>(`${BASE}/competency/${competencyId}/levels`, { ...withLaravelParams(context), levels }),

  descriptions: (context: LaravelContext, ids: number[]) =>
    apiClient.get<LevelDescriptionsResponse>(`${BASE}/level-descriptions`, withLaravelParams(context, { ids: ids.join(',') })),
}

/** The batch answer as the screens use it: ids and levels as numbers; a malformed row is dropped rather than shown. */
export function toLevelDescriptions(answer: LevelDescriptionsResponse['data']['descriptions'] | null | undefined): LevelDescriptions {
  const out: LevelDescriptions = {}
  if (!answer || Array.isArray(answer)) return out
  for (const [competencyId, levels] of Object.entries(answer)) {
    const id = Number(competencyId)
    if (!Number.isInteger(id) || id <= 0 || !levels || typeof levels !== 'object') continue
    for (const [level, text] of Object.entries(levels)) {
      const n = Number(level)
      if (Number.isInteger(n) && n >= 1 && n <= 5 && typeof text === 'string' && text.trim() !== '') {
        out[id] = { ...(out[id] ?? {}), [n]: text }
      }
    }
  }
  return out
}
