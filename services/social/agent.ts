/**
 * Social agent (Laravel /api/social/agent/*). The organisation and the person are decided by the server from the token.
 *
 * THIS FILE IS THE FRONT END'S HALF OF THE CONTRACT in `hp_erp/docs/agentic-crm/briefs/SOCIAL-AGENT-CONTRACT.md`. The back end answers exactly these shapes.
 * Times are ISO 8601 strings with an offset; send an instant (`new Date(...).toISOString()`), show it in the viewer's own zone.
 */

import { apiClient } from '@/services/core'
import type { LaravelContext } from '@/lib/laravel-context'
import type { SocialPost } from '@/services/social'

export type AgentPictureMode = 'auto' | 'photo' | 'card'
export type AgentReview = 'review' | 'auto'
export type AgentRunStatus = 'writing' | 'picture' | 'video' | 'ready' | 'done' | 'failed'
export type AgentStepKey = 'write' | 'picture' | 'video' | 'ready'
export type AgentStepState = 'waiting' | 'working' | 'done' | 'skipped' | 'failed'
export type AgentPictureSource = 'huggingface' | 'cloudflare' | 'pollinations' | 'card'

export interface AgentProduct {
  key: string
  label: string
  /** One plain line about what the product does. */
  summary: string
  /** Its readiness is "Live": the agent may say it is in use. */
  live: boolean
}

export interface AgentOptions {
  enabled: boolean
  products: AgentProduct[]
  video: { available: boolean; reason: string | null }
  picture: { providers: { key: AgentPictureSource; label: string; configured: boolean }[]; card: boolean }
  /** An administrator, and no second approver is required: "publish without review" can work. Only decides what the screen offers; the server decides. */
  can_publish_without_review: boolean
  timezone: string
  /** Runs this organisation may still start today. */
  runs_left_today: number
  /** Three example instructions built from the organisation's real products. */
  examples: string[]
}

export interface AgentDraft {
  headline: string
  caption: string
  hashtags: string[]
  cta: string
  image_prompt: string
  kicker: string
  icon: string
  motif: string
  theme: string
  product: string
  schedule_when: string | null
  publish_without_review: boolean
}

export interface AgentStep {
  key: AgentStepKey
  state: AgentStepState
  /** One plain sentence ("Hugging Face credit is finished, so the card was used."), or null. */
  note: string | null
}

export interface AgentRun {
  id: number
  status: AgentRunStatus
  source: 'manual' | 'daily'
  agent_id: number | null
  product: { key: string; label: string } | null
  brief: string
  draft: AgentDraft | null
  steps: AgentStep[]
  picture: { url: string; provider: AgentPictureSource; note: string | null } | null
  video: { state: 'off' | 'working' | 'ready' | 'failed' | 'unavailable'; url: string | null; duration_ms: number | null; note: string | null }
  schedule: { when: string | null; from: 'words' | 'picker' | null }
  /** `effective` can differ from `asked`: the note says why in one sentence. */
  review: { asked: AgentReview; effective: AgentReview; note: string | null }
  llm: 'deepseek' | 'gemini' | null
  connector_ids: number[]
  picture_mode: AgentPictureMode
  want_video: boolean
  post: { id: number; status: string } | null
  error: { code: string; message: string } | null
  created_at: string | null
  finished_at: string | null
}

export interface AgentRunSummary {
  id: number
  status: AgentRunStatus
  source: 'manual' | 'daily'
  agent_id: number | null
  product_label: string | null
  headline: string | null
  image_provider: AgentPictureSource | null
  post: { id: number; status: string } | null
  error: { code: string; message: string } | null
  created_at: string | null
}

export interface DailyAgent {
  id: number
  name: string
  status: 'active' | 'paused'
  product_keys: string[]
  connector_ids: number[]
  /** The time the post goes out, local HH:MM. */
  run_time: string
  timezone: string
  /** Monday to Sunday, one character each: 1 = runs that day. */
  weekdays: string
  approval: AgentReview
  picture_mode: AgentPictureMode
  video: boolean
  brief: string
  last_run: AgentRunSummary | null
  next_run_at: string | null
  created_by_name: string | null
}

export interface AgentRunInput {
  productKey: string | null
  brief: string
  connectorIds: number[]
  pictureMode: AgentPictureMode
  video: boolean
  /** A time chosen in the picker, or null to let the words decide. */
  when: string | null
  review: AgentReview
}

export interface AgentAcceptInput {
  action: 'draft' | 'submit' | 'release'
  when?: 'now' | string | null
  caption?: string
  hashtags?: string[]
  headline?: string
  connectorIds?: number[]
  attach?: 'picture' | 'video'
}

export interface AgentAccepted {
  post: SocialPost
  /** Set when the server did less than asked (for example "Send for approval" instead of "Publish now"). */
  downgraded: { to: 'submit' | 'draft'; reason: string } | null
}

export interface DailyAgentInput {
  name: string
  productKeys: string[]
  connectorIds: number[]
  runTime: string
  timezone?: string
  weekdays?: string
  approval: AgentReview
  pictureMode: AgentPictureMode
  video: boolean
  brief: string
}

type One<T> = { status: number; data: T }

const qs = (c: LaravelContext, extra: Record<string, string> = {}) =>
  new URLSearchParams({ sub_institute_id: c.subInstituteId, ...(c.token ? { token: c.token } : {}), ...extra }).toString()

export const socialAgentService = {
  options: (c: LaravelContext) => apiClient.get<One<AgentOptions>>(`/social/agent/options?${qs(c)}`),

  createRun: (c: LaravelContext, input: AgentRunInput) =>
    apiClient.post<One<AgentRun>>(`/social/agent/runs?${qs(c)}`, {
      product_key: input.productKey,
      brief: input.brief,
      connector_ids: input.connectorIds,
      picture_mode: input.pictureMode,
      video: input.video,
      when: input.when,
      review: input.review,
    }),

  run: (c: LaravelContext, id: number) => apiClient.get<One<AgentRun>>(`/social/agent/runs/${id}?${qs(c)}`),

  /** A new picture (and the video again when wanted) for the same words. */
  newPicture: (c: LaravelContext, id: number, mode: AgentPictureMode) =>
    apiClient.post<One<AgentRun>>(`/social/agent/runs/${id}/picture?${qs(c)}`, { mode }),

  accept: (c: LaravelContext, id: number, input: AgentAcceptInput) =>
    apiClient.post<One<AgentAccepted>>(`/social/agent/runs/${id}/accept?${qs(c)}`, {
      action: input.action,
      when: input.when ?? null,
      ...(input.caption !== undefined ? { caption: input.caption } : {}),
      ...(input.hashtags !== undefined ? { hashtags: input.hashtags } : {}),
      ...(input.headline !== undefined ? { headline: input.headline } : {}),
      ...(input.connectorIds !== undefined ? { connector_ids: input.connectorIds } : {}),
      ...(input.attach !== undefined ? { attach: input.attach } : {}),
    }),

  runs: (c: LaravelContext, query: { agentId?: number; limit?: number } = {}) =>
    apiClient.get<One<{ runs: AgentRunSummary[] }>>(
      `/social/agent/runs?${qs(c, {
        ...(query.agentId ? { agent_id: String(query.agentId) } : {}),
        ...(query.limit ? { limit: String(query.limit) } : {}),
      })}`,
    ),

  agents: (c: LaravelContext) => apiClient.get<One<{ agents: DailyAgent[] }>>(`/social/agent/agents?${qs(c)}`),

  createAgent: (c: LaravelContext, input: DailyAgentInput) =>
    apiClient.post<One<DailyAgent>>(`/social/agent/agents?${qs(c)}`, {
      name: input.name,
      product_keys: input.productKeys,
      connector_ids: input.connectorIds,
      run_time: input.runTime,
      ...(input.timezone ? { timezone: input.timezone } : {}),
      ...(input.weekdays ? { weekdays: input.weekdays } : {}),
      approval: input.approval,
      picture_mode: input.pictureMode,
      video: input.video,
      brief: input.brief,
    }),

  runAgentNow: (c: LaravelContext, id: number) => apiClient.post<One<AgentRun>>(`/social/agent/agents/${id}/run-now?${qs(c)}`, {}),

  setAgentStatus: (c: LaravelContext, id: number, status: 'active' | 'paused') =>
    apiClient.post<One<DailyAgent>>(`/social/agent/agents/${id}/status?${qs(c)}`, { status }),

  deleteAgent: (c: LaravelContext, id: number) => apiClient.delete<One<null>>(`/social/agent/agents/${id}`, {
    sub_institute_id: c.subInstituteId,
    ...(c.token ? { token: c.token } : {}),
  }),
}
