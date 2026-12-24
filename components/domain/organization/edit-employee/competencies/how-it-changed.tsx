'use client'

import type { CapabilityChange } from '@/services/competency/capability-progress'
import type { Loaded } from '../profile/use-loaded'
import { readProblem, statusOf } from '../profile/shared'
import { changeLine, changesOf } from './competency-model'

export const HISTORY_REFUSED = "You do not have access to this person's history."

/**
 * "How it changed": the recorded changes of one competency, newest first as the server sends them: the day (or "Date not recorded"), which item, the level before and after, and
 * what caused it. Only the history is used from the progress answer; its own scores are not shown.
 */
export function HowItChanged({ competencyId, progress }: { competencyId: number; progress: Loaded<CapabilityChange[] | null> }) {
  let body
  if (progress.status === 'loading') {
    body = <p role="status" className="text-sm text-muted-foreground">Loading the history…</p>
  } else if (progress.status === 'failed') {
    body = <p className="text-sm text-muted-foreground">{statusOf(progress.cause) === 403 ? HISTORY_REFUSED : readProblem(progress.cause, 'The history could not be loaded.')}</p>
  } else {
    const lines = changesOf(progress.value, competencyId)
    body = lines.length === 0 ? (
      <p className="text-sm text-muted-foreground">No changes have been recorded for this competency yet.</p>
    ) : (
      <ul className="space-y-2">
        {lines.map((change) => {
          const line = changeLine(change)
          return (
            <li key={change.id} className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
              <span className="w-28 shrink-0 tabular-nums text-muted-foreground">{line.when}</span>
              <span className="min-w-[10rem] flex-1 text-foreground">
                {line.item}: <span className="tabular-nums">{line.from} → {line.to}</span>
                <span className="block text-xs text-muted-foreground">{line.source}</span>
              </span>
            </li>
          )
        })}
      </ul>
    )
  }

  return (
    <section className="space-y-2">
      <h5 className="text-sm font-medium text-foreground">How it changed</h5>
      {body}
    </section>
  )
}
