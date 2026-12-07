'use client'

/** The "Needs attention" status pill — reads real sync-health data, never a hardcoded value. */

import { useEffect, useState } from 'react'
import { AlertTriangle, CheckCircle2 } from 'lucide-react'

import { fetchGraphHealth, type GraphHealth } from '@/lib/intelligence/knowledge-graph'

export function GraphStatusPill() {
  const [health, setHealth] = useState<GraphHealth | null>(null)

  useEffect(() => {
    let cancelled = false

    fetchGraphHealth()
      .then((data) => {
        if (!cancelled) setHealth(data)
      })
      .catch(() => {
        // A pill that cannot load says nothing, rather than a false "all clear".
      })

    return () => {
      cancelled = true
    }
  }, [])

  if (!health) return null

  if (!health.needs_attention) {
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1 text-xs font-medium text-emerald-700 dark:text-emerald-400">
        <CheckCircle2 className="size-3.5" />
        Synced
      </span>
    )
  }

  const reasons: string[] = []
  if (health.dead_letter_count > 0) reasons.push(`${health.dead_letter_count} dead-lettered`)
  if (health.missing_labels.length > 0) reasons.push(`${health.missing_labels.length} unknown label(s)`)
  if (health.oldest_pending_seconds && health.oldest_pending_seconds > 3600) {
    reasons.push(`oldest pending ${Math.round(health.oldest_pending_seconds / 3600)}h ago`)
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-full border border-amber-500/30 bg-amber-500/10 px-2.5 py-1 text-xs font-medium text-amber-700 dark:text-amber-400"
      title={reasons.join(', ')}
    >
      <AlertTriangle className="size-3.5" />
      Needs attention
    </span>
  )
}
