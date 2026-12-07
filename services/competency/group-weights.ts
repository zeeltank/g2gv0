/**
 * The weight of each competency group, and the switch that lets them feed the overall role fit (FO8).
 *
 *   GET /competency/group-weights           - the groups with what was typed for each and what each counts for, the switch, and whether the groups can be read at all
 *   PUT /competency/group-weights           - save numbers and / or the switch; partial (only what is sent), the Competency Framework edit lock
 *   GET /competency/group-weights/preview   - what turning the switch on would change for this organisation's people; writes nothing
 *
 * The preview is optional: a back end that does not have it yet answers 404, and the panel then shows the numbers without it. A back end that does not have the whole thing, or whose database
 * has no competency taxonomy yet, answers an error or `available: false`, and the panel is simply not shown.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface GroupWeightsApiResponse<T> {
  status: number
  message: string
  data: T
}

export interface GroupWeightsGroup {
  id: number
  name: string
  categories: number
  competencies: number
  /** What was typed for the group; null = nothing typed. */
  weight: number | null
  /** What the group counts for, as a percentage; all the shares add up to 100. */
  share: number
}

export interface GroupWeightsData {
  /** False while the competency taxonomy is not on the database: there are no groups to weigh. */
  available: boolean
  settings: { role_fit_uses_weights: boolean }
  defaults?: { role_fit_uses_weights: boolean }
  labels?: Partial<Record<'role_fit_uses_weights', string>>
  help?: Partial<Record<'role_fit_uses_weights', string>>
  groups: GroupWeightsGroup[]
  /** The competencies that have no group; null when there are none. They cannot be given a number: they take what is left. */
  not_filed: { competencies: number; share: number } | null
  typed_total: number
  /** Only on a save: what really changed. */
  changed?: Array<'weights' | 'role_fit_uses_weights'>
}

/** The body of a save. Every key is optional; a weight of null clears the number for that group. */
export interface GroupWeightsPatch {
  weights?: Array<{ group_id: number; weight: number | null }>
  role_fit_uses_weights?: boolean
}

/** What turning the switch on would change, measured with the weights as they are saved now. */
export interface GroupWeightsPreview {
  available: boolean
  switch_on: boolean
  groups: number
  people_in_scope: number
  people_checked: number
  roles_checked: number
  people_with_fit: number
  people_changed: number
  /** Percentage points. */
  average_points: number
  largest_points: number
  limited: boolean
  limit?: number
}

const BASE = '/competency/group-weights'

export const groupWeightsService = {
  get: (context: LaravelContext) => apiClient.get<GroupWeightsApiResponse<GroupWeightsData>>(BASE, withLaravelParams(context)),

  save: (context: LaravelContext, patch: GroupWeightsPatch) =>
    apiClient.put<GroupWeightsApiResponse<GroupWeightsData>>(BASE, { ...withLaravelParams(context), ...patch }),

  preview: (context: LaravelContext) => apiClient.get<GroupWeightsApiResponse<GroupWeightsPreview>>(`${BASE}/preview`, withLaravelParams(context)),
}
