'use client'

/**
 * Reasoning Detectors (Live) — the first frontend consumer of `graph.reason` (the Universal
 * Graph Intelligence API's 6th capability) for G2G. Every finding is a live, unpersisted read
 * from `App\Domain\Intelligence\InsightService`'s own deterministic HR/Commercial/Platform/
 * Cross detectors — never a stored recommendation, which is why each card is marked "not yet
 * reviewed" rather than carrying approve/reject actions (those exist for stored recommendations
 * on the Recommendation Engine tab, a different screen and a different capability).
 *
 * G2G's InsightService is tenant/caller-wide, not single-subject (unlike K-12's own
 * graph.reason) — there is no subject picker here, only optional filters matching
 * InsightService::run()'s own filter contract.
 *
 * Distinct from the Findings tab on purpose, not a duplicate of it: this runs `graph.reason`
 * live and unclassified (no FACT/HYPOTHESIS/PREDICTION label, no stored row), where Findings
 * reads the already-classified, already-persisted Finding contract.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'

import { apiClient } from '@/services/core'

type FindingConfidence = {
  model: 'measured' | 'rule_based' | 'ai_estimate' | 'kind'
  value: string | number | null
  band: string | null
  basis: unknown
}

type Finding = {
  signal_key: string
  domain: string
  score: number | null
  severity: string
  confidence: FindingConfidence
  headline: string
  narrative: string
  graph_path: unknown[] | null
  evidence: Array<Record<string, unknown>>
  governed: boolean
  persisted: boolean
}

type ReasonResult = {
  findings: Finding[]
  restricted: boolean
  reason: string | null
}

type Envelope<T> = { success: boolean; message: string; data: T | null; errors: unknown }

const SEVERITY_TONE: Record<string, string> = {
  critical: 'border-destructive/30 bg-destructive/5 text-destructive',
  high: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  attention: 'border-amber-500/20 bg-amber-500/5 text-amber-700 dark:text-amber-400',
  info: 'border-border bg-muted text-muted-foreground',
}

/**
 * One evidence item is always `{kind, label, ...data}` — see
 * `App\Domain\Intelligence\Evidence::toArray()` in hp_erp. `label` alone is
 * deliberately generic for an `entity` item ("Task", never a task's name —
 * no free text leaves the server for that kind), so the number/id in `data`
 * is what actually distinguishes one line from the next. Dropping it, as the
 * first version of this card did, left ten identical "Task" bullets.
 */
function evidenceLine(item: Record<string, unknown>): string {
  const label = typeof item.label === 'string' ? item.label : 'Evidence'

  switch (item.kind) {
    case 'metric': {
      const value = item.value ?? '—'
      const unit = typeof item.unit === 'string' ? ` ${item.unit}` : ''
      const source = typeof item.source === 'string' ? ` (${item.source})` : ''
      return `${label}: ${value}${unit}${source}`
    }
    case 'window':
      return `${label}: ${String(item.from ?? '?')} – ${String(item.to ?? '?')}`
    case 'entity':
      // Still no name here, by design — just enough to identify which record.
      return `${label} #${String(item.entity_id ?? '?')}`
    default:
      return label
  }
}

function FindingCard({ finding }: { finding: Finding }) {
  const tone = SEVERITY_TONE[finding.severity] ?? SEVERITY_TONE.info

  return (
    <div className="space-y-2 rounded-lg border border-border bg-card p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${tone}`}>
            {finding.severity}
          </span>
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">{finding.domain}</span>
        </div>
        <span className="rounded-full border border-border px-2 py-0.5 text-xs text-muted-foreground">
          {finding.confidence.value} — not yet reviewed
        </span>
      </div>
      <h3 className="text-sm font-semibold text-foreground">{finding.headline}</h3>
      {finding.narrative && <p className="text-[13px] leading-5 text-muted-foreground">{finding.narrative}</p>}
      {finding.evidence.length > 0 && (
        <ul className="space-y-0.5 border-t border-border pt-2">
          {finding.evidence.map((item, index) => (
            <li key={index} className="list-disc pl-4 text-xs text-muted-foreground">
              {evidenceLine(item)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export function ReasoningDetectorsConsole() {
  const [domain, setDomain] = useState('')
  const [result, setResult] = useState<ReasonResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const load = useCallback(async (overrideDomain?: string) => {
    setLoading(true)
    setError(null)

    try {
      const params: Record<string, string> = {}
      const d = overrideDomain ?? domain
      if (d) params.domain = d

      const envelope = await apiClient.get<Envelope<ReasonResult>>('/ai/v1/graph/reason', params)

      if (!envelope.success || !envelope.data) {
        throw new Error(envelope.message || 'The reasoning request failed.')
      }

      setResult(envelope.data)
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'The reasoning request failed.')
      setResult(null)
    } finally {
      setLoading(false)
    }
  }, [domain])

  useEffect(() => {
    void load()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Reasoning (Live)</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Deterministic HR/Commercial/Platform/Cross detectors, run live. Every finding is
            read-only and unreviewed — nothing here is a stored recommendation.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-muted-foreground">
            Domain (optional)
            <select
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              className="w-40 rounded-md border border-border bg-background px-2 py-1 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
            >
              <option value="">Every domain</option>
              <option value="hr">HR</option>
              <option value="commercial">Commercial</option>
              <option value="platform">Platform</option>
              <option value="cross">Cross</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted disabled:opacity-60"
          >
            {loading ? <Loader2 className="size-3.5 animate-spin" /> : <RefreshCw className="size-3.5" />}
            Run
          </button>
        </div>
      </header>

      {loading && (
        <p className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Running detectors…
        </p>
      )}

      {!loading && error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      {!loading && !error && result && (
        <div className="mt-5 space-y-4">
          {result.restricted ? (
            <p className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/5 px-4 py-3 text-sm text-amber-700 dark:text-amber-400">
              <AlertTriangle className="mt-0.5 size-4 shrink-0" />
              {result.reason ?? 'This request is outside your assigned scope.'}
            </p>
          ) : result.findings.length === 0 ? (
            <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
              No findings right now — every detector ran and none crossed its threshold.
            </p>
          ) : (
            result.findings.map((finding) => <FindingCard key={finding.signal_key} finding={finding} />)
          )}
        </div>
      )}
    </div>
  )
}
