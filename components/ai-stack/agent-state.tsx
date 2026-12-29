'use client'

/** Which agent is doing the work, whether it was just made or already existed, and whether it is active. */

import { Loader2 } from 'lucide-react'

export function AgentState({ origin, active, busy, onActivate }: { origin?: string; active: boolean; busy: boolean; onActivate: () => void }) {
  return (
    <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
      <span className="rounded-full border border-border px-2 py-0.5">{origin === 'new' ? 'New agent made for this' : origin === 'existing' ? 'Your existing agent is used' : 'Your saved agent'}</span>
      <span className={`rounded-full px-2 py-0.5 font-medium ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-amber-50 text-amber-800'}`}>{active ? 'Active' : 'Not active'}</span>
      {!active && (
        <button type="button" disabled={busy} onClick={onActivate} className="inline-flex items-center gap-1.5 rounded-md bg-primary px-3 py-1 font-medium text-primary-foreground disabled:opacity-50">
          {busy && <Loader2 className="size-3 animate-spin" />} Activate agent
        </button>
      )}
      {!active && <span className="w-full text-muted-foreground">Activate it so it can do the work. It changes nothing until you say so below.</span>}
    </div>
  )
}
