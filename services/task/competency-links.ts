/**
 * Which competencies a task is evidence of (Track EV-C, 7 Dec 2026).
 *
 *   GET  /task-management/workspace/{id}/competencies             the task's links, what its duty suggests, what the picker offers, whether this person may edit
 *   PUT  /task-management/workspace/{id}/competencies             replace the whole set (several competencies, each with an optional level of 1 to 4)
 *   POST /task-management/workspace/{id}/competencies/from-duty   copy the duty's competencies (no level)
 *
 * SAVE IS A SYNC: whatever is not sent back is removed, so the caller always sends the complete list. Every field the server adds later is optional here, so a front end
 * built today keeps working against a back end that has not been updated.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import { withLaravelParams } from '@/lib/laravel-context'

export interface TaskCompetencyLink {
  competency_id: number
  name: string | null
  code: string | null
  /** 1 to 4, or null: the task shows strength for this competency but is never a reason to move a level. */
  level: number | null
  origin: 'manual' | 'duty' | string
  /** False when the competency has been archived (or is not approved) since it was linked. */
  usable: boolean
}

export interface TaskCompetencySuggestion {
  competency_id: number
  name: string | null
  code: string | null
}

export interface TaskCompetencyChoice {
  id: number
  name: string | null
  code: string | null
}

export interface TaskCompetencyView {
  task_id: number
  /** False on a server that has not run the migration: the panel says so and offers nothing. */
  ready: boolean
  can_edit: boolean
  max_level: number
  links: TaskCompetencyLink[]
  suggestions: TaskCompetencySuggestion[]
  available: TaskCompetencyChoice[]
  rule: { task_moves_level: boolean; min_verified: number; window_days: number }
}

/** What a save sends for one competency. */
export interface TaskCompetencyInput {
  competency_id: number
  level: number | null
}

interface Envelope<T> {
  status: number
  message?: string
  data?: T
  errors?: Record<string, string>
}

const base = (taskId: number) => `/task-management/workspace/${taskId}/competencies`

export const taskCompetencyLinkService = {
  get: async (context: LaravelContext, taskId: number): Promise<TaskCompetencyView> => {
    const response = await apiClient.get<Envelope<TaskCompetencyView>>(base(taskId), withLaravelParams(context))
    if (!response.data) throw new Error(response.message || 'Could not load what this task shows.')

    return response.data
  },

  /** Replace the set. Resolves with the view as the server now holds it, so the screen shows what was saved, not what was sent. */
  save: async (context: LaravelContext, taskId: number, competencies: TaskCompetencyInput[]): Promise<TaskCompetencyView> => {
    const response = await apiClient.put<Envelope<TaskCompetencyView>>(base(taskId), { ...withLaravelParams(context), competencies })
    if (!response.data) throw new Error(response.message || 'The competencies could not be saved.')

    return response.data
  },

  fromDuty: async (context: LaravelContext, taskId: number): Promise<TaskCompetencyView> => {
    const response = await apiClient.post<Envelope<TaskCompetencyView>>(`${base(taskId)}/from-duty`, { ...withLaravelParams(context) })
    if (!response.data) throw new Error(response.message || 'The duty\'s competencies could not be added.')

    return response.data
  },
}
