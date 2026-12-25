'use client'

/**
 * Findings (Graph Reasoning) — the browser-reachable Finding contract.
 * `/api/ai/v1/findings/retrieve` over hp_erp's registered FindingSources
 * (competency-gap root-cause/pattern/future-risk, competency relationship
 * candidates, graph health proposals), each classified VALIDATED_FACT,
 * HYPOTHESIS or PREDICTION. Read-only: a finding that should become an
 * action already reaches a human through its own existing review queue
 * (e.g. Competency Relationships' approve/reject) — this page is for
 * seeing what the engine found, not for deciding on it.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`.
 */

import { useEffect, useState } from 'react'
import { AlertTriangle, Loader2, RefreshCw } from 'lucide-react'

import { describeAiError } from '@/lib/intelligence/client'
import {
  fetchFindings,
  type Finding,
  type FindingClassification,
  type FindingsResult,
} from '@/lib/intelligence/findings'

import { CapabilityShell } from '../_components/CapabilityShell'

const CLASSIFICATION_LABELS: Record<FindingClassification, string> = {
  VALIDATED_FACT: 'Validated fact',
  HYPOTHESIS: 'Hypothesis',
  PREDICTION: 'Prediction',
}

const CLASSIFICATION_STYLES: Record<FindingClassification, string> = {
  VALIDATED_FACT: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400',
  HYPOTHESIS: 'border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-400',
  PREDICTION: 'border-sky-500/30 bg-sky-500/10 text-sky-700 dark:text-sky-400',
}

export default function KnowledgeGraphFindingsPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <FindingsConsole />
    </CapabilityShell>
  )
}

function FindingsConsole() {
  const [result, setResult] = useState<FindingsResult | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError('')

    fetchFindings()
      .then((data) => {
        if (!cancelled) setResult(data)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause, 'Could not load findings.'))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const groups: Record<FindingClassification, Finding[]> = { VALIDATED_FACT: [], HYPOTHESIS: [], PREDICTION: [] }
  for (const finding of result?.findings ?? []) {
    groups[finding.classification]?.push(finding)
  }
  const notOkSources = (result?.sources ?? []).filter((s) => s.state !== 'ok')

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Findings (Graph Reasoning)</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            Every finding classified as a validated fact, a hypothesis or a prediction, each with its own
            evidence and disclosed limitations — never a single top-level confidence figure for the whole list.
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

      {loading && !result && (
        <p className="mt-6 flex items-center justify-center gap-2 rounded-lg border border-border bg-card px-4 py-10 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" />
          Loading…
        </p>
      )}

      {!loading && result && (
        <div className="mt-5 space-y-5">
          {(Object.keys(groups) as FindingClassification[]).map((classification) =>
            groups[classification].length > 0 ? (
              <section key={classification} className="rounded-lg border border-border bg-card">
                <header className="flex items-center justify-between border-b border-border px-4 py-3">
                  <h3 className="text-sm font-semibold text-foreground">{CLASSIFICATION_LABELS[classification]}</h3>
                  <span className="text-xs text-muted-foreground">{groups[classification].length}</span>
                </header>
                <ul className="divide-y divide-border">
                  {groups[classification].map((finding) => (
                    <li key={finding.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-center gap-2">
                        <span
                          className={`rounded-md border px-2 py-0.5 text-[10.5px] font-semibold uppercase tracking-wide ${CLASSIFICATION_STYLES[finding.classification]}`}
                        >
                          {CLASSIFICATION_LABELS[finding.classification]}
                        </span>
                        <span className="text-[11px] text-muted-foreground">
                          {finding.finding_type.replace(/_/g, ' ')}
                        </span>
                        {finding.confidence !== null && (
                          <span className="text-[11px] font-medium text-muted-foreground">
                            {Math.round(finding.confidence * 100)}% confidence
                          </span>
                        )}
                      </div>
                      <p className="mt-1.5 text-sm font-medium text-foreground">{finding.statement}</p>
                      <p className="mt-1 text-[11.5px] text-muted-foreground">{finding.confidence_basis.explanation}</p>
                      {finding.evidence.length > 0 && (
                        <ul className="mt-1.5 space-y-0.5 text-[11.5px] text-muted-foreground">
                          {finding.evidence.slice(0, 4).map((item, index) => (
                            <li key={`${finding.id}-evidence-${index}`}>· {item.summary}</li>
                          ))}
                        </ul>
                      )}
                      {finding.limitations.length > 0 && (
                        <p className="mt-1.5 text-[11px] text-muted-foreground/80">{finding.limitations.join(' · ')}</p>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            ) : null,
          )}

          {result.findings.length === 0 && (
            <p className="rounded-lg border border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
              No findings yet for this organisation.
            </p>
          )}

          {notOkSources.length > 0 && (
            <section className="rounded-lg border border-border bg-card px-4 py-3">
              <h3 className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
                Sources with nothing to report
              </h3>
              <ul className="mt-1.5 space-y-0.5">
                {notOkSources.map((source) => (
                  <li key={source.key} className="text-[11.5px] text-muted-foreground">
                    {source.key}: {source.reason ?? source.state}
                  </li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}
    </div>
  )
}
