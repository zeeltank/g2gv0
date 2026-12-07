/**
 * The default level of one member of a framework (P1, 7 Dec 2026).
 *
 *   POST /competency/frameworks/{id}/items   { competency_id, required_proficiency }   - the route that has always carried a framework item's level
 *
 * One call per member, `required_proficiency` always SENT: a number 1-5, or null for "No default" (a request that leaves the key out keeps what is saved). The back end refuses a competency
 * that is not filed under this framework (422) and a level outside 1-5 (422), and the Competency Framework add lock refuses a person without the right (403); the answer carries the level it kept.
 * An older back end answers `{ id }` only, so everything beyond `id` is optional.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface FrameworkItemSaved {
  status: number
  message: string
  data: { id: number; competency_id?: number; required_proficiency?: number | null }
}

export const frameworkDefaultLevelsService = {
  save: (context: LaravelContext, frameworkId: number, competencyId: number, level: number | null) =>
    apiClient.post<FrameworkItemSaved>(`/competency/frameworks/${frameworkId}/items`, {
      ...withLaravelParams(context),
      competency_id: competencyId,
      required_proficiency: level,
    }),
}
