'use client'

/**
 * Why this development path - `/skill-development/explain` (Phase 7.4,
 * GraphRagRetriever). Grounded in the SAME skill_progress snapshot the
 * dashboard already shows plus the required-vs-measured gap against the
 * employee's resolved job role - never a new number of its own. Fetches on
 * open; a missing explanation is a normal state, never an error banner, the
 * same rule every sibling explain()/narrative() panel in this codebase
 * follows.
 */

import { useEffect, useState } from 'react'
import { Loader2, Sparkles } from 'lucide-react'
import { useAuth } from '@/hooks/use-auth'
import { getLaravelContext } from '@/lib/laravel-context'
import { lmsDashboardService, type SkillDevelopmentExplanation } from '@/services/lms/dashboard'

export function SkillDevelopmentExplain() {
  const { user } = useAuth()
  const [result, setResult] = useState<SkillDevelopmentExplanation | null>(null)
  const [isLoading, setIsLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    setIsLoading(true)
    setError(null)
    setResult(null)

    lmsDashboardService
      .explainDevelopmentPath(getLaravelContext(user))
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
  }, [user])

  if (isLoading) {
    return (
      <div className="flex items-center gap-2 px-6 py-6 text-xs text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Reading your skill progress and competency graph...
      </div>
    )
  }

  if (error) {
    return (
      <p className="px-6 py-6 text-center text-xs text-muted-foreground">
        No explanation is available right now (no AI model configured, or generation failed).
      </p>
    )
  }

  if (!result || !result.gap_summary || result.gap_summary.competencies.length === 0) {
    return (
      <p className="px-6 py-6 text-center text-xs text-muted-foreground">
        No job role is resolved for you yet, so there is no development path to compare against.
      </p>
    )
  }

  return (
    <div className="flex flex-col gap-3 px-6 pb-6">
      <ul className="space-y-1.5">
        {result.gap_summary.competencies.map((comp) => (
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
            <Sparkles className="size-3.5" /> Recommended next
          </p>
          <p className="mt-1.5 text-xs leading-relaxed text-foreground">{result.explanation}</p>
        </div>
      )}
    </div>
  )
}
