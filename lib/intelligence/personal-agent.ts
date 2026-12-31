/** A person's own agent: what the first-visit questions offer, and what was made from the answers. */

import { aiRequest } from '@/lib/intelligence/client'
import type { TaskState } from '@/lib/intelligence/ai-task'

export interface PersonalAgent {
  id: number
  name: string
  title: string
  avatar: string
  helps: string[]
  priorities?: string[]
  areas?: string[]
  style?: string
  active: boolean
}

export interface PersonalHome {
  name: string
  job: string
  agents: PersonalAgent[]
  needs_onboarding: boolean
  can_work: boolean
  recent: { agent_id: number; agent: string; requirement: string; at: string }[]
  options: { helps: string[]; priorities: string[]; areas: string[]; styles: string[] }
}

export interface PersonalAnswers {
  about: string
  helps: string[]
  priorities: string[]
  areas: string[]
  style: string
  avatar: string
}

export const personalHome = () => aiRequest<PersonalHome>('/personal-agents', 'GET')
export const designPersonal = (a: PersonalAnswers) => aiRequest<{ names: string[]; title: string }>('/personal-agents/design', 'POST', a)
export const createPersonal = (a: PersonalAnswers & { name: string; title: string }) => aiRequest<PersonalAgent>('/personal-agents/create', 'POST', a)
export const skipPersonal = () => aiRequest<{ skipped: boolean }>('/personal-agents/skip', 'POST', {})
export const askPersonal = (agent_id: number, requirement: string) => aiRequest<TaskState>('/personal-agents/ask', 'POST', { agent_id, requirement })
