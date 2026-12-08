'use client'

/**
 * Every distinct `:G2gNode` label Neo4j actually holds right now, each with
 * a live count — `GraphModuleBrowser::liveLabelInventory()`, via
 * `fetchGraphInventory()`. A label GraphSchema doesn't recognise is still
 * shown (flagged `unknown`), since that's exactly the drift this exists to
 * surface, not hide. Toggled open from a button beside `GraphStatusPill`.
 */

import { useEffect, useState } from 'react'
import { Loader2, X } from 'lucide-react'

import { fetchGraphInventory, type InventoryRow } from '@/lib/intelligence/knowledge-graph'
import { describeAiError } from '@/lib/intelligence/client'

export function GraphInventoryPanel({ onClose }: { onClose: () => void }) {
  const [inventory, setInventory] = useState<InventoryRow[] | null>(null)
  const [error, setError] = useState('')

  useEffect(() => {
    let cancelled = false

    fetchGraphInventory()
      .then((data) => {
        if (!cancelled) setInventory(data.inventory)
      })
      .catch((cause: unknown) => {
        if (!cancelled) setError(describeAiError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [])

  return (
    <div className="absolute top-full right-0 z-20 mt-2 max-h-96 w-80 overflow-y-auto rounded-md border border-border bg-popover p-3 shadow-lg">
      <div className="mb-2 flex items-center justify-between">
        <h4 className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Live label inventory</h4>
        <button type="button" onClick={onClose} aria-label="Close" className="text-muted-foreground hover:text-foreground">
          <X className="size-3.5" />
        </button>
      </div>

      {error && <p className="text-sm text-destructive">{error}</p>}

      {!error && inventory === null && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Loading…
        </div>
      )}

      {!error && inventory !== null && (
        <ul className="space-y-1">
          {inventory.map((row) => (
            <li key={row.label} className="flex items-center justify-between gap-2 text-sm">
              <span className="truncate text-foreground">{row.label}</span>
              <span className="flex shrink-0 items-center gap-1.5">
                <span className="tabular-nums text-muted-foreground">{row.count}</span>
                {!row.known && (
                  <span className="rounded-full bg-amber-500/10 px-1.5 py-0.5 text-[10px] font-semibold text-amber-700 dark:text-amber-400">
                    unknown
                  </span>
                )}
              </span>
            </li>
          ))}
          {inventory.length === 0 && <li className="text-sm text-muted-foreground">No live labels found.</li>}
        </ul>
      )}
    </div>
  )
}
