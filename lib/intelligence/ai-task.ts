/**
 * Client for the general task agent — `/orchestration/task/*`.
 *
 * A task moves on a few steps per `continueTask` call, so long work never times out. Every change waits for `decideTask`.
 */

import { aiRequest } from './client'

export type RecordTable = { title: string; source: string; total: number; columns: string[]; rows: string[][] }

export interface TaskState {
  id: string
  status: 'working' | 'need_info' | 'needs_approval' | 'done' | 'cannot' | 'paused'
  requirement: string
  plan: string[]
  log: { text: string; ok: boolean }[]
  questions: { question: string; options: string[] }[]
  answer: string
  /** The agent the person gave the work to, and what they typed (without the agent's standing instructions). */
  for?: string | null
  request?: string
  /** Records exactly as the application returned them: the figures here are never written by the model. */
  tables?: RecordTable[]
  /** Whether running this every day makes sense, and the wording to run it with. */
  repeats?: boolean
  daily_requirement?: string
  changed: number
  verified: boolean
  /** A second agent's look at the finished answer; null when it could not be made. */
  check?: { ok: boolean; problems: string[] } | null
  feedback?: { right: boolean; note: string } | null
  usage?: { ai_calls: number; seconds: number; about_tokens: number } | null
  agent: { id: string | null; name: string; origin: 'existing' | 'new' } | null
  pending: { key: string; say: string; call: string; values: Record<string, unknown>; danger: string } | null
}

export interface TaskAgent {
  id: string
  name: string
  requirement: string
  tools: number
}

const BASE = '/orchestration/task'
const at = (id: string, step: string) => `${BASE}/${encodeURIComponent(id)}/${step}`

export const listTaskAgents = () => aiRequest<{ agents: TaskAgent[] }>(`${BASE}/agents`)
export const startTask = (requirement: string, agentId?: string) => aiRequest<TaskState>(BASE, 'POST', { requirement, agent_id: agentId })
export const continueTask = (id: string) => aiRequest<TaskState>(at(id, 'continue'), 'POST', {})
export const answerTask = (id: string, answers: { question: string; answer: string }[]) => aiRequest<TaskState>(at(id, 'answer'), 'POST', { answers })
export const decideTask = (id: string, key: string, approve: boolean) => aiRequest<TaskState>(at(id, 'decide'), 'POST', { key, approve })
export const rateTask = (id: string, right: boolean, note = '') => aiRequest<TaskState>(at(id, 'feedback'), 'POST', { right, note })
export const resumeTask = (id: string) => aiRequest<TaskState>(at(id, 'resume'), 'POST', {})
