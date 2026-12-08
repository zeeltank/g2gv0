/**
 * The three capability-engine switches and what each would change (FO1a-d).
 *
 *   GET /competency/engine-settings           - the three switches, with their words (record readers)
 *   PUT /competency/engine-settings           - change them; partial (only the keys sent), the Competency Framework edit lock
 *   GET /competency/engine-settings/preview   - what each switch WOULD change for this organisation, before anyone turns one on; writes nothing
 *
 * The preview is optional: a back end that does not have it yet answers 404, and the panel then shows the switches without the numbers.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface EngineApiResponse<T> {
  status: number
  message: string
  data: T
}

export type EngineSwitchKey = 'no_target_is_not_met' | 'self_rating_is_unverified' | 'stale_after_days'

export interface EngineSettings {
  no_target_is_not_met: boolean
  self_rating_is_unverified: boolean
  /** 0 = ratings never go stale; otherwise a rating older than this many days is stale. */
  stale_after_days: number
}

export interface EngineSettingsResponse {
  settings: EngineSettings
  defaults?: EngineSettings
  labels?: Partial<Record<EngineSwitchKey, string>>
  help?: Partial<Record<EngineSwitchKey, string>>
  limits?: { stale_after_days?: { min: number; max: number; suggested: number } }
  /** Only on a save: the keys that really changed. */
  changed?: EngineSwitchKey[]
}

/** How many requirement rows, people and competencies differ from today's answer. */
export interface EnginePreviewChange {
  rows: number
  people: number
  competencies: number
}

export interface EnginePreviewScenario {
  label: string
  switches: EngineSettings
  counts: Record<'met' | 'gap' | 'unmeasured' | 'no_target' | 'unverified' | 'stale', number>
  changed: EnginePreviewChange
  /** The Dashboard's own people figures under these switches. */
  dashboard?: Record<string, number>
}

/** The numbers that do not depend on any switch. */
export interface EnginePreviewFacts {
  people_active: number
  people_with_role: number
  requirement_rows: number
  requirement_rows_without_target: number
  measured_pairs: number
  self_only_pairs: number
  ratings_total: number
  ratings_older_than_stale_days: number
  oldest_rating: string | null
  newest_rating: string | null
}

export interface EnginePreview {
  tenant: number
  today: string
  stale_days: number
  current: EngineSettings
  facts: EnginePreviewFacts
  scenarios: Record<string, EnginePreviewScenario>
}

const BASE = '/competency/engine-settings'

export const engineSettingsService = {
  get: (context: LaravelContext) =>
    apiClient.get<EngineApiResponse<EngineSettingsResponse>>(BASE, withLaravelParams(context)),

  /** Partial: only the keys sent are written. */
  save: (context: LaravelContext, patch: Partial<EngineSettings>) =>
    apiClient.put<EngineApiResponse<EngineSettingsResponse>>(BASE, { ...withLaravelParams(context), ...patch }),

  /** `staleDays` is the window the "stale" scenario counts with (the number typed in the box before it is saved). */
  preview: (context: LaravelContext, staleDays?: number) =>
    apiClient.get<EngineApiResponse<EnginePreview>>(
      `${BASE}/preview`,
      withLaravelParams(context, staleDays && staleDays > 0 ? { stale_days: String(staleDays) } : {}),
    ),
}
