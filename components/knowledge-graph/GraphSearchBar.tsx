'use client'

/**
 * Cross-label text search against the real, live Neo4j graph
 * (`GraphModuleBrowser::search()`, via `searchGraph()`) — distinct from
 * `GraphCanvas`'s own in-canvas search, which only dims nodes already
 * loaded onto the current canvas. This one reaches the server and can
 * surface a node that isn't on screen at all yet.
 */

import { useEffect, useRef, useState } from 'react'
import { Loader2, Search } from 'lucide-react'

import { searchGraph, type GraphNode } from '@/lib/intelligence/knowledge-graph'
import { describeAiError } from '@/lib/intelligence/client'

export function GraphSearchBar({
  allowedLabels,
  onSelect,
  placeholder = 'Search the knowledge graph…',
  compact = false,
}: {
  /** Restrict results to these GraphSchema labels (e.g. a Decentralized module's label subset). Omitted/empty means every label. */
  allowedLabels?: string[]
  onSelect: (node: GraphNode) => void
  placeholder?: string
  compact?: boolean
}) {
  const [term, setTerm] = useState('')
  const [results, setResults] = useState<GraphNode[]>([])
  const [open, setOpen] = useState(false)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const containerRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    const needle = term.trim()

    // All state updates happen inside the timer callback (never synchronously
    // in the effect body) — including the "too short to search" reset, so a
    // keystroke never commits a state change outside the debounce window.
    const timer = window.setTimeout(() => {
      if (needle.length < 2) {
        setResults([])
        setLoading(false)
        return
      }

      setLoading(true)
      setError('')

      searchGraph(needle, allowedLabels ?? [], 20)
        .then((data) => {
          setResults(data.nodes)
          setOpen(true)
        })
        .catch((cause: unknown) => setError(describeAiError(cause)))
        .finally(() => setLoading(false))
    }, 280)

    return () => window.clearTimeout(timer)
  }, [term, allowedLabels])

  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (containerRef.current && !containerRef.current.contains(event.target as Node)) setOpen(false)
    }
    document.addEventListener('pointerdown', onPointerDown)
    return () => document.removeEventListener('pointerdown', onPointerDown)
  }, [])

  return (
    <div ref={containerRef} className="relative">
      <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted-foreground" />
      <input
        type="text"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        onFocus={() => results.length > 0 && setOpen(true)}
        placeholder={placeholder}
        aria-label={placeholder}
        className={`rounded-md border border-border bg-background py-1.5 pr-7 pl-8 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring ${compact ? 'w-full' : 'w-72'}`}
      />
      {loading && <Loader2 className="absolute top-1/2 right-2.5 size-3.5 -translate-y-1/2 animate-spin text-muted-foreground" />}

      {open && (results.length > 0 || error) && (
        <div className="absolute z-20 mt-1 max-h-72 w-full min-w-64 overflow-y-auto rounded-md border border-border bg-popover shadow-lg">
          {error ? (
            <p className="px-3 py-2 text-sm text-destructive">{error}</p>
          ) : (
            <ul>
              {results.map((node) => (
                <li key={node.id}>
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(node)
                      setOpen(false)
                      setTerm('')
                      setResults([])
                    }}
                    className="flex w-full flex-col items-start gap-0.5 px-3 py-2 text-left text-sm hover:bg-muted"
                  >
                    <span className="truncate font-medium text-foreground">{node.label}</span>
                    <span className="text-xs text-muted-foreground">{node.entityKey}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}

      {open && !loading && !error && results.length === 0 && term.trim().length >= 2 && (
        <div className="absolute z-20 mt-1 w-full min-w-64 rounded-md border border-border bg-popover px-3 py-2 text-sm text-muted-foreground shadow-lg">
          No matches.
        </div>
      )}
    </div>
  )
}
