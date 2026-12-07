'use client'

/**
 * Why this succession slate - `/mobility/successions/{criticalJobroleId}/explain`
 * (Phase 7.4, GraphRagRetriever). The readiness ranking is read, not
 * recomputed, by the backend; this panel only renders the graph-grounded
 * explanation of it. Same "fetch on open, degrade silently on a missing
 * explanation" rule as MobilityJobMatchExplain.
 */

import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { mobilityService, type MobilitySuccessionExplanation } from '@/services/talent/mobility'

export function MobilitySuccessionExplain({ criticalJobroleId }: { criticalJobroleId: number }) {
  const { user } = useAuth()
  const [result, setResult] = useState<MobilitySuccessionExplanation | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)
    setResult(null)

    mobilityService
      .explainSuccession(criticalJobroleId)
      .then((res) => {
        if (!cancelled) setResult(res?.data ?? null)
      })
      .catch((err) => {
        if (!cancelled) setError(err instanceof Error ? err.message : null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [criticalJobroleId, user])

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Reading the succession slate and competency graph...
      </div>
    )
  }

  if (error) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        No explanation is available right now (no AI model configured, or generation failed).
      </p>
    )
  }

  if (!result || result.successors.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        No active successors nominated for this role yet.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {result.successors.map((s) => (
          <div key={s.successor_user_id} className="rounded-lg border border-border bg-card/50 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                {s.rank}. {s.name}
              </span>
              <span className="text-[10px] text-muted-foreground">
                {s.readiness}
                {s.emergency_successor ? ' · emergency' : ''}
              </span>
            </div>
            {s.gap_summary.competencies.length > 0 && (
              <ul className="mt-1.5 space-y-0.5">
                {s.gap_summary.competencies.map((comp) => (
                  <li key={comp.competency_id} className="flex items-center justify-between text-[10px]">
                    <span className="text-muted-foreground">{comp.competency_name}</span>
                    <span
                      className={
                        comp.state === 'met'
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : comp.state === 'gap'
                            ? 'text-destructive'
                            : 'text-muted-foreground'
                      }
                    >
                      {comp.state === 'unmeasured' ? 'unmeasured' : `${comp.measured_level ?? '—'} / ${comp.required_proficiency}`}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>

      {result.explanation && (
        <div className="rounded-lg border border-border bg-primary/5 p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            <Sparkles className="size-3.5" /> Why this order
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-foreground">{result.explanation}</p>
        </div>
      )}
    </div>
  )
}
