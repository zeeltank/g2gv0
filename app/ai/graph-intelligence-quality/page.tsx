'use client'

/**
 * Graph Intelligence Quality — Engine 8 ("Graph Intelligence Evaluation and Controlled
 * Self-Improvement"). The exam board: a scorecard of how well Engines 1, 2, 4, 5, 6 and 7
 * are actually doing, compared against a committed baseline.
 *
 * Read-only by design: the underlying evaluation (`php artisan intelligence:evaluate`) must
 * only ever run as a dedicated CLI process (it dispatches real HTTP requests through the
 * app's own kernel), never from a web request — so there is no "run now" button here, only
 * the result of whoever last ran it from the command line. A metric the backend could not
 * measure yet is shown as "not measurable" with its own unblock action, never a fabricated
 * score.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`, following the
 * same shape as `/ai/graph-health` and `/ai/context-graph`.
 */

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw, ShieldAlert } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import { fetchGraphIntelligenceQuality, type GraphQualityDashboard, type GraphQualityMetric } from '@/lib/intelligence/graph-quality'

import { CapabilityShell } from '../_components/CapabilityShell'

export default function GraphIntelligenceQualityPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <GraphIntelligenceQualityConsole />
    </CapabilityShell>
  )
}

const AREA_LABELS: Record<string, string> = {
  isolation: 'Isolation',
  contract: 'Contract',
  context_graph: 'Engine 1 · Context Graph',
  evidence_rag: 'Engine 2 · Graph RAG',
  enrichment: 'Engine 4 · Enrichment',
  relationship: 'Engine 5 · Relationship Discovery',
  graph_health: 'Engine 6 · Health Monitoring',
  findings: 'Engine 7 · Findings',
}

function formatValue(metric: GraphQualityMetric): string {
  if (metric.value === null) return '—'
  // graph_health.overall_quality_score is 0-100; every other metric here is a 0-1 rate.
  if (metric.key === 'graph_health.overall_quality_score') return metric.value.toFixed(1)
  if (metric.key === 'relationship.candidate_review_backlog') return String(metric.value)
  return `${Math.round(metric.value * 1000) / 10}%`
}

function GraphIntelligenceQualityConsole() {
  const [dashboard, setDashboard] = useState<GraphQualityDashboard | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')

    fetchGraphIntelligenceQuality()
      .then((data) => {
        if (!cancelled) setDashboard(data)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'Could not load the quality scorecard.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const measured = dashboard?.metrics.filter((m) => m.value !== null) ?? []
  const notMeasurable = dashboard?.metrics.filter((m) => m.value === null) ?? []
  const gateBreaches = dashboard?.metrics.filter((m) => m.gate_breached) ?? []

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Graph Intelligence Quality</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            The exam board — a scorecard of how well Engines 1, 2, 4, 5, 6 and 7 are doing,
            compared against the last committed baseline.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setReloadToken((t) => t + 1)}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {loading && !dashboard && (
        <p className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </p>
      )}

      {!loading && dashboard && !dashboard.available && (
        <p className="mt-6 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
          <ShieldAlert className="mt-0.5 size-4 shrink-0" />
          No evaluation has been run yet. This scorecard is filled in by a developer running{' '}
          <code className="rounded bg-muted px-1 py-0.5 text-xs">php artisan intelligence:evaluate --update-baseline</code>{' '}
          from the command line — there is nothing to run from this page.
        </p>
      )}

      {!loading && dashboard && dashboard.available && (
        <>
          <section className="mt-6 grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Measured</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">
                {measured.length}
                <span className="text-sm font-normal text-muted-foreground"> / {dashboard.metrics.length}</span>
              </p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Not measurable yet</p>
              <p className="mt-1 text-2xl font-semibold text-foreground">{notMeasurable.length}</p>
            </div>
            <div className="rounded-lg border border-border bg-card p-4">
              <p className="text-[11px] font-medium tracking-wider text-muted-foreground uppercase">Gate breaches</p>
              <p className={`mt-1 text-2xl font-semibold ${gateBreaches.length > 0 ? 'text-destructive' : 'text-emerald-600 dark:text-emerald-400'}`}>
                {gateBreaches.length}
              </p>
            </div>
          </section>

          <p className="mt-4 text-xs text-muted-foreground">
            Last run {dashboard.generated_at ?? 'unknown'} · tenant {dashboard.tenant ?? '—'} · dataset v
            {dashboard.dataset_version ?? '—'}
          </p>

          <section className="mt-5 rounded-lg border border-border bg-card">
            <header className="border-b border-border px-4 py-3">
              <h3 className="text-sm font-semibold text-foreground">Metrics</h3>
            </header>
            <ul className="divide-y divide-border">
              {dashboard.metrics.map((metric) => (
                <li key={metric.key} className="flex flex-wrap items-start justify-between gap-3 px-4 py-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-foreground">
                      {AREA_LABELS[metric.area] ?? metric.area}
                      {metric.is_gate && (
                        <span className="ml-2 rounded bg-muted px-1.5 py-0.5 text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
                          gate
                        </span>
                      )}
                    </p>
                    <p className="mt-0.5 font-mono text-[11px] text-muted-foreground">{metric.key}</p>
                    {metric.unblock_action && (
                      <p className="mt-1 max-w-xl text-xs text-muted-foreground">{metric.unblock_action}</p>
                    )}
                  </div>
                  <div className="shrink-0 text-right">
                    <p
                      className={`text-lg font-semibold ${
                        metric.gate_breached
                          ? 'text-destructive'
                          : metric.value === null
                            ? 'text-muted-foreground'
                            : 'text-foreground'
                      }`}
                    >
                      {formatValue(metric)}
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
    </div>
  )
}
