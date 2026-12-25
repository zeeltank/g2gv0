'use client'

/**
 * Client for Engine 8 ("Graph Intelligence Evaluation and Controlled Self-Improvement") —
 * read-only. The backend (`GraphIntelligenceQualityController`) never runs the evaluation
 * live; it only reads the committed `quality-baseline.json` from the last
 * `php artisan intelligence:evaluate --update-baseline` run, so `available: false` and an
 * empty metrics list is an honest "no run yet" state, not an error.
 */

import { aiRequest } from './client'

export interface GraphQualityMetric {
  key: string
  area: string
  value: number | null
  measurable_today: boolean
  direction: 'up' | 'down' | null
  is_gate: boolean
  gate_breached: boolean
  unblock_action: string | null
}

export interface GraphQualityDashboard {
  available: boolean
  dataset_version: string | null
  generated_at: string | null
  tenant: number | null
  metrics: GraphQualityMetric[]
  regenerate_command: string | null
}

const EMPTY_DASHBOARD: GraphQualityDashboard = {
  available: false,
  dataset_version: null,
  generated_at: null,
  tenant: null,
  metrics: [],
  regenerate_command: null,
}

/** Fills in anything the backend omits, so a partial payload renders instead of crashing the page. */
function normalizeDashboard(data: Partial<GraphQualityDashboard> | null | undefined): GraphQualityDashboard {
  return {
    ...EMPTY_DASHBOARD,
    ...data,
    metrics: Array.isArray(data?.metrics) ? data.metrics : [],
  }
}

export async function fetchGraphIntelligenceQuality(): Promise<GraphQualityDashboard> {
  const data = await aiRequest<Partial<GraphQualityDashboard>>('/knowledge-graph/quality/dashboard')
  return normalizeDashboard(data)
}
