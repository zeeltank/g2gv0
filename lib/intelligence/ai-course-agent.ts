'use client'

/**
 * Client for the Course Builder agent (`g2g:course_builder`), through the engine's common request.
 *
 * Two calls, so nothing is written before the person approves: `planCourse` asks the AI for the course and returns it for
 * review (nothing is saved); `createCourse` saves exactly that plan as a DRAFT through the LMS's own endpoints.
 */

import { runAgent } from './ai-agent-run'

export interface CoursePlan {
  title: string
  code: string | null
  summary: string
  category: string | null
  type: string
  language: string
  duration_minutes: number
  department_id: number
  department_name?: string
  jobrole: string | null
  learning_goals?: string[]
  modules: { title: string; description: string; lessons: { title: string; body: string }[] }[]
  quiz: { name: string; pass_percent: number; questions: { question: string; points: number; options: { answer: string; correct: boolean }[] }[] } | null
  certification: { issue: boolean; validity_months: number | null }
  /** Set when the name was already taken in the department and a free one was chosen. */
  notice?: string | null
  /** The organisation's own competencies this course is mapped to (checked against the real list). */
  competencies?: { id: number; name: string; proficiency_level: number; is_primary: boolean }[]
  /** Which small agents worked on this plan, in order. */
  team?: TeamMember[]
}

export interface TeamMember {
  key: string
  name: string
  job: string
  status: 'done' | 'failed'
  /** True when the agent was found in the shared engine's registry. */
  reused: boolean
  ms: number
  detail: string
}

export interface CourseStep {
  step: string
  ok: boolean
  detail: string
  id?: number
}

export interface PlanInput {
  requirement: string
  department_id: number
  jobrole?: string
  /** One of the Course Builder's own languages; blank = the language of the requirement. */
  language?: string
  modules: number
  lessons: number
  questions: number
}

export interface CreateOutcome {
  status: 'created' | 'partial'
  course_id: number | null
  steps: CourseStep[]
  message: string
}

async function run<T>(context: Record<string, unknown>): Promise<T> {
  const outcome = await runAgent<T>('g2g:course_builder', context, 'lms')
  if (outcome.status !== 'completed') {
    throw new Error(outcome.error || outcome.summary || 'The course agent could not run.')
  }
  return outcome.result
}

export async function planCourse(input: PlanInput): Promise<{ status: 'plan'; plan: CoursePlan; message: string }> {
  return run({ step: 'plan', ...input })
}

export async function createCourse(plan: CoursePlan): Promise<CreateOutcome> {
  return run({ step: 'create', plan })
}
