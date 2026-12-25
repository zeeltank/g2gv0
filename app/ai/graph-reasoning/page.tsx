'use client'

/**
 * AI → Graph Reasoning.
 *
 * The first frontend consumer of `graph.reason` (the Universal Graph
 * Intelligence API's 6th capability) for G2G. Every finding is a live,
 * unpersisted read from `App\Domain\Intelligence\InsightService`'s own
 * deterministic HR/Commercial/Platform/Cross detectors — never a stored
 * recommendation, which is why each card is marked "not yet reviewed" rather
 * than carrying approve/reject actions (those exist for stored recommendations
 * on `/ai/recommendations`, a different screen and a different capability).
 *
 * G2G's InsightService is tenant/caller-wide, not single-subject (unlike
 * K-12's own graph.reason) — there is no subject picker here, only optional
 * filters matching InsightService::run()'s own filter contract.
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
  critical: 'border-red-300 bg-red-50 text-red-800',
  high: 'border-orange-300 bg-orange-50 text-orange-800',
  attention: 'border-amber-300 bg-amber-50 text-amber-800',
  info: 'border-slate-300 bg-slate-50 text-slate-700',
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
    <div className="space-y-2 rounded-lg border border-slate-200 bg-white p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className={`rounded-full border px-2 py-0.5 text-xs font-medium capitalize ${tone}`}>
            {finding.severity}
          </span>
          <span className="text-xs font-medium uppercase tracking-wide text-slate-400">{finding.domain}</span>
        </div>
        <span className="rounded-full border border-slate-200 px-2 py-0.5 text-xs text-slate-500">
          {finding.confidence.value} — not yet reviewed
        </span>
      </div>
      <h3 className="text-sm font-semibold text-slate-900">{finding.headline}</h3>
      {finding.narrative && <p className="text-[13px] leading-5 text-slate-700">{finding.narrative}</p>}
      {finding.evidence.length > 0 && (
        <ul className="space-y-0.5 border-t border-slate-100 pt-2">
          {finding.evidence.map((item, index) => (
            <li key={index} className="list-disc pl-4 text-xs text-slate-500">
              {evidenceLine(item)}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default function GraphReasoningPage() {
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
    <div className="space-y-6 px-1 pb-12">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-start sm:justify-between">
        <div>
          <h1 className="mt-1 text-2xl font-bold leading-tight tracking-tight text-slate-950">Graph Reasoning</h1>
          <p className="mt-1 max-w-2xl text-[12.5px] leading-5 text-slate-500">
            Deterministic HR/Commercial/Platform/Cross detectors, run live. Every finding is read-only and
            unreviewed — nothing here is a stored recommendation.
          </p>
        </div>
        <div className="flex items-end gap-2">
          <label className="flex flex-col gap-1 text-xs text-slate-500">
            Domain (optional)
            <select
              value={domain}
              onChange={(event) => setDomain(event.target.value)}
              className="w-40 rounded-md border border-slate-200 bg-white px-2 py-1 text-sm text-slate-900"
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
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3 py-1.5 text-[13px] font-semibold text-slate-700 transition hover:bg-slate-50 disabled:opacity-60"
          >
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
            Run
          </button>
        </div>
      </header>

      {loading && (
        <div className="flex items-center gap-2 px-1 py-16 text-sm text-slate-500">
          <Loader2 className="h-4 w-4 animate-spin" />
          Running detectors…
        </div>
      )}

      {!loading && error && (
        <div className="flex items-start gap-3 rounded-lg border border-red-200 bg-red-50 p-4">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          <p className="text-sm text-red-700">{error}</p>
        </div>
      )}

      {!loading && !error && result && (
        <div className="space-y-4">
          {result.restricted ? (
            <div className="flex items-start gap-3 rounded-lg border border-amber-300 bg-amber-50 p-4">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-700" />
              <p className="text-sm text-amber-900">{result.reason ?? 'This request is outside your assigned scope.'}</p>
            </div>
          ) : result.findings.length === 0 ? (
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-4">
              <p className="text-sm text-slate-500">No findings right now — every detector ran and none crossed its threshold.</p>
            </div>
          ) : (
            result.findings.map((finding) => <FindingCard key={finding.signal_key} finding={finding} />)
          )}
        </div>
      )}
    </div>
  )
}
