'use client'

/**
 * Client for the competency course autopilot — `/orchestration/competency-autopilot`.
 *
 * When an administrator switches it on, the Course Builder agent team prepares a DRAFT course for every competency that no
 * course develops yet (a new competency is picked up on the next cycle). It never publishes.
 */

import { aiRequest } from './client'

export interface AutopilotWaiting {
  id: number
  name: string
  state: 'waiting' | 'failed' | 'partial' | string
  attempts: number
  reason: string | null
  last: string | null
  /** Worked out from the job role that needs the competency; null when none does. */
  department: string | null
  jobrole: string | null
}

export interface AutopilotCreated {
  course_id: number
  title: string
  /** The competencies this course develops. */
  competencies: string[]
  published?: boolean
  /** autopilot = made by the autopilot; existing = the competency already had a course */
  by: 'autopilot' | 'existing' | string
}

export interface AutopilotItem {
  id: number
  name: string
  /** generating | waiting | failed | partial | blocked | autopilot (course made by the autopilot) | existing (already had a course) */
  state: string
  course_id: number | null
  /** Added to the Competency module in the last 3 days. */
  new: boolean
  department: string | null
  jobrole: string | null
  reason: string | null
}

export interface AutopilotLogLine {
  at: string
  type: 'started' | 'created' | 'failed' | 'partial' | string
  text: string
  course_id: number | null
}

export interface AutopilotStatus {
  flow: { waiting: number; making: number; ready: number; published: number; needs_person: number }
  log: AutopilotLogLine[]
  next_check: { at: string; seconds: number } | null
  /** null while switched off; false when it is on but no scheduled check has happened for 20 minutes. */
  scheduler_ok: boolean | null
  last_check: string | null
  items: AutopilotItem[]
  progress: { with_course: number; total: number; percent: number }
  enabled: boolean
  department_id: number | null
  batch: number
  modules: number
  lessons: number
  questions: number
  language: string
  switched_on_at: string | null
  last_run: { at: string; created: number; stopped: string | null; looked_at: number; courses?: { competency: string; course_id: number; title: string }[] } | null
  /** The cycle running right now, if any. */
  running: { competency_id?: number; competency: string; step: string; position: number; of: number; seconds: number } | null
  counts: { pending: number; failed: number; needs_person: number; created: number }
  competencies: number
  without_course: number
  waiting: AutopilotWaiting[]
  created: AutopilotCreated[]
  departments: { id: number; label: string }[]
  schedule: string
}

export interface AutopilotRun {
  /** True when the cycle was started in the background; the screen then follows its progress. */
  started?: boolean
  ran?: boolean
  reason?: string
  created?: { competency: string; course_id: number; title: string }[]
  stopped?: string | null
  looked_at?: number
  without_course_left?: number
}

const BASE = '/orchestration/competency-autopilot'

export const getAutopilot = () => aiRequest<AutopilotStatus>(BASE, 'GET')

export const saveAutopilot = (input: Partial<Pick<AutopilotStatus, 'enabled' | 'department_id' | 'batch' | 'modules' | 'lessons' | 'questions' | 'language'>>) =>
  aiRequest<AutopilotStatus>(BASE, 'POST', input)

export const runAutopilotNow = () => aiRequest<AutopilotRun>(`${BASE}/run`, 'POST', {})
