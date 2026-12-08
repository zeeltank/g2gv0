'use client'

/**
 * From/to node picker over the real, bounded shortest-path engine
 * (`GraphModuleBrowser::findPath()`, via `findGraphPath()`). Tenant scope
 * and per-hop authorization are always resolved server-side — this
 * component only ever sends the two endpoints' label+id and the optional
 * depth, never a tenant id of its own.
 */

import { useState } from 'react'
import { Route, X } from 'lucide-react'

import { findGraphPath, type GraphEdge, type GraphNode } from '@/lib/intelligence/knowledge-graph'
import { describeAiError } from '@/lib/intelligence/client'
import { GraphSearchBar } from './GraphSearchBar'

export interface GraphPathResult {
  nodes: GraphNode[]
  edges: GraphEdge[]
}

export function GraphPathFinder({
  allowedLabels,
  onPathFound,
  onReset,
}: {
  allowedLabels?: string[]
  onPathFound: (result: GraphPathResult) => void
  onReset: () => void
}) {
  const [from, setFrom] = useState<GraphNode | null>(null)
  const [to, setTo] = useState<GraphNode | null>(null)
  const [loading, setLoading] = useState(false)
  const [status, setStatus] = useState<'idle' | 'found' | 'not-found' | 'error'>('idle')
  const [message, setMessage] = useState('')

  const findPath = async () => {
    if (!from || !to) return

    setLoading(true)
    setStatus('idle')
    setMessage('')

    try {
      const result = await findGraphPath(from.entityKey, from.recordId, to.entityKey, to.recordId, { maxDepth: 6 })

      if (result.found && result.nodes.length > 0) {
        setStatus('found')
        onPathFound({ nodes: result.nodes, edges: result.edges })
      } else {
        setStatus('not-found')
        setMessage('No connected path exists between these two, within what this tenant can see.')
      }
    } catch (cause: unknown) {
      setStatus('error')
      setMessage(describeAiError(cause))
    } finally {
      setLoading(false)
    }
  }

  const reset = () => {
    setFrom(null)
    setTo(null)
    setStatus('idle')
    setMessage('')
    onReset()
  }

  return (
    <div className="flex flex-wrap items-center gap-2 rounded-md border border-border bg-card p-2">
      <Route className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />

      <div className="w-56">
        {from ? (
          <SelectedNodeChip node={from} onClear={() => setFrom(null)} />
        ) : (
          <GraphSearchBar allowedLabels={allowedLabels} onSelect={setFrom} placeholder="From node…" compact />
        )}
      </div>

      <span className="text-xs text-muted-foreground">to</span>

      <div className="w-56">
        {to ? (
          <SelectedNodeChip node={to} onClear={() => setTo(null)} />
        ) : (
          <GraphSearchBar allowedLabels={allowedLabels} onSelect={setTo} placeholder="To node…" compact />
        )}
      </div>

      <button
        type="button"
        disabled={!from || !to || loading}
        onClick={() => void findPath()}
        className="rounded-md bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground transition-colors disabled:opacity-50"
      >
        {loading ? 'Finding…' : 'Find path'}
      </button>

      {(from || to || status !== 'idle') && (
        <button type="button" onClick={reset} className="text-xs font-medium text-muted-foreground hover:text-foreground">
          Reset
        </button>
      )}

      {status === 'not-found' && <p className="text-xs text-muted-foreground">{message}</p>}
      {status === 'error' && <p className="text-xs text-destructive">{message}</p>}
    </div>
  )
}

function SelectedNodeChip({ node, onClear }: { node: GraphNode; onClear: () => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded-md border border-border bg-background px-2.5 py-1.5 text-sm">
      <span className="truncate">
        <span className="font-medium text-foreground">{node.label}</span>{' '}
        <span className="text-xs text-muted-foreground">{node.entityKey}</span>
      </span>
      <button type="button" onClick={onClear} aria-label="Clear" className="shrink-0 text-muted-foreground hover:text-foreground">
        <X className="size-3.5" />
      </button>
    </div>
  )
}
