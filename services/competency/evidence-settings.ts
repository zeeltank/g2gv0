import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export type EvidenceMode = 'off' | 'proposal' | 'automatic'
export interface EvidenceSettings {
  evidence_mode: EvidenceMode
  assessment_level_basis: 'course_level' | 'score_capped'
  max_auto_level: number
  task_moves_level: boolean
  task_min_verified: number
  task_window_days: number
}
export interface EvidenceSettingsResponse {
  settings: EvidenceSettings
  defaults?: EvidenceSettings
  labels?: Record<string, string>
  help?: Record<string, string>
  can_edit: boolean
  changed?: string[]
}

const BASE = '/competency/evidence-settings'

export const evidenceSettingsService = {
  get: (context: LaravelContext) => apiClient.get<{ status: number; message: string; data: EvidenceSettingsResponse }>(BASE, withLaravelParams(context)),
  save: (context: LaravelContext, patch: Partial<EvidenceSettings>) => apiClient.put<{ status: number; message: string; data: EvidenceSettingsResponse }>(BASE, { ...withLaravelParams(context), ...patch }),
}
