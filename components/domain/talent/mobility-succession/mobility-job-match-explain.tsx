'use client'

/**
 * Why this candidate order - `/mobility/jobs/{id}/explain` (Phase 7.4,
 * GraphRagRetriever). The ranking itself is the existing recruitment
 * pipeline stage, read by the backend - not recomputed here or there. This
 * panel only asks for the graph-grounded explanation and renders what comes
 * back, the same "fetch on open, degrade silently" rule
 * `employee-directory-sheets.tsx` already applies to the Competency Gap
 * narrative: a missing explanation is a normal state, never an error banner.
 */

import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { mobilityService, type MobilityJobMatchExplanation } from '@/services/talent/mobility'

export function MobilityJobMatchExplain({ jobId }: { jobId: number }) {
  const { user } = useAuth()
  const [result, setResult] = useState<MobilityJobMatchExplanation | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)
    setResult(null)

    mobilityService
      .explainJobMatch(jobId)
      .then((res) => {
        if (!cancelled) setResult(res?.data ?? null)
      })
      .catch((err) => {
        // A missing explanation (no AI configured, generation failed) is a
        // normal, silent state - only a real transport failure surfaces here.
        if (!cancelled) setError(err instanceof Error ? err.message : null)
      })
      .finally(() => {
        if (!cancelled) setIsLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [jobId, user])

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 py-6 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Reading the candidate order and competency graph...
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

  if (!result || result.candidates.length === 0) {
    return (
      <p className="py-6 text-center text-xs text-muted-foreground">
        No active candidates to explain yet.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-col gap-2">
        {result.candidates.map((c) => (
          <div key={c.user_id} className="rounded-lg border border-border bg-card/50 p-2.5">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold text-foreground">
                {c.rank}. {c.name}
              </span>
              <span className="text-[10px] text-muted-foreground">{c.application_status}</span>
            </div>
            {c.gap_summary.competencies.length > 0 && (
              <ul className="mt-1.5 space-y-0.5">
                {c.gap_summary.competencies.map((comp) => (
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

      {/* Missing is normal (no AI configured, nothing to explain) - never shown as an error. */}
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
