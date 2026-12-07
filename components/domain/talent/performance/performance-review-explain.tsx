'use client'

/**
 * Why this review - `/performance/reviews/{id}/explain` (Phase 7.4,
 * GraphRagRetriever). The review's own ratings are unchanged and never
 * recomputed; this tab only adds the competency-gap evidence behind them,
 * narrated. Same "fetch on open, a missing explanation is a normal state"
 * rule as `employee-directory-sheets.tsx`'s Competency Gap narrative.
 */

import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { performanceService, type PerfReviewExplanation } from '@/services/talent/performance'

export function PerformanceReviewExplain({ reviewId }: { reviewId: number }) {
  const { user } = useAuth()
  const [result, setResult] = useState<PerfReviewExplanation | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)
    setResult(null)

    performanceService
      .explainReview(getLaravelContext(user), reviewId)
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
  }, [reviewId, user])

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Reading the competency graph behind this review...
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

  if (!result || !result.gap || result.gap.competencies.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        This job role has no competency requirements defined yet, so there is nothing to explain.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <ul className="space-y-1.5">
        {result.gap.competencies.map((comp) => (
          <li key={comp.competency_id} className="flex items-center justify-between text-xs">
            <span className="text-foreground">{comp.competency_name}</span>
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

      {result.explanation && (
        <div className="rounded-lg border border-border bg-primary/5 p-3">
          <p className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-widest text-muted-foreground">
            <Sparkles className="size-3.5" /> Why
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-foreground">{result.explanation}</p>
        </div>
      )}
    </div>
  )
}
