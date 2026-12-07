'use client'

/**
 * The right-side docked detail panel — ported from the K-12 reference's
 * `GraphDetailPanel` (docked/docked-light variants): a "Connected to"
 * accordion, one collapsible section per relation+direction group, each
 * section's open/closed state driven externally (`isGroupOpen`/
 * `onToggleGroup`) so clicking a hop expands or collapses that exact group
 * on the canvas, not just in the list. Renders the node's real `attributes`
 * generically (label-cased key/value pairs) — G2G's 32 labels each carry
 * different real SQL columns, so there is no fixed per-label template.
 */

import { ArrowRight, ChevronDown, ChevronRight, Loader2, X } from 'lucide-react'

import type { GraphEdge, GraphNode } from '@/lib/intelligence/knowledge-graph'
import type { GraphHop } from './graph-hops'
import { categoryColor } from './graph-category-color'

const HIDDEN_KEYS = new Set(['uid', 'source_table', 'source_pk', 'sub_institute_id'])

function labelCase(key: string): string {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replace(/_/g, ' ')
    .replace(/^./, (c) => c.toUpperCase())
}

function formatValue(value: unknown): string {
  if (value === null || value === undefined || value === '') return '—'
  if (typeof value === 'boolean') return value ? 'Yes' : 'No'

  return String(value)
}

export function GraphNodeDetailPanel({
  node,
  edge,
  edgeSourceLabel,
  edgeTargetLabel,
  hops = [],
  onClose,
  onItemClick,
  onExpand,
  expanding = false,
  isGroupOpen,
  onToggleGroup,
}: {
  node?: GraphNode | null
  /** When set (and `node` is not), the panel shows relationship detail instead of node detail. */
  edge?: GraphEdge | null
  edgeSourceLabel?: string
  edgeTargetLabel?: string
  hops?: GraphHop[]
  onClose: () => void
  /** Re-select a hop's item (e.g. re-centres the detail panel on it). */
  onItemClick?: (entityKey: string, recordId: string) => void
  /** Fetches this node's own relationships and fans them onto the canvas, grouped. */
  onExpand?: () => void
  expanding?: boolean
  isGroupOpen?: (hop: GraphHop) => boolean
  onToggleGroup?: (hop: GraphHop) => void
}) {
  if (edge && !node) {
    return (
      <Shell onClose={onClose}>
        <RelationshipBody edge={edge} sourceLabel={edgeSourceLabel} targetLabel={edgeTargetLabel} />
      </Shell>
    )
  }

  if (!node) return null

  return (
    <Shell onClose={onClose}>
      <NodeBody node={node} hops={hops} onItemClick={onItemClick} onExpand={onExpand} expanding={expanding} isGroupOpen={isGroupOpen} onToggleGroup={onToggleGroup} />
    </Shell>
  )
}

function Shell({ onClose, children }: { onClose: () => void; children: React.ReactNode }) {
  return (
    <aside className="flex h-full w-[320px] shrink-0 flex-col overflow-y-auto rounded-lg border border-border bg-card p-4">
      <button
        type="button"
        onClick={onClose}
        aria-label="Close"
        className="mb-2 self-end rounded-md p-1 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
      >
        <X className="size-4" />
      </button>
      {children}
    </aside>
  )
}

function NodeBody({
  node,
  hops,
  onItemClick,
  onExpand,
  expanding,
  isGroupOpen,
  onToggleGroup,
}: {
  node: GraphNode
  hops: GraphHop[]
  onItemClick?: (entityKey: string, recordId: string) => void
  onExpand?: () => void
  expanding?: boolean
  isGroupOpen?: (hop: GraphHop) => boolean
  onToggleGroup?: (hop: GraphHop) => void
}) {
  const color = categoryColor(node.entityKey)
  const entries = Object.entries(node.attributes).filter(([key]) => !HIDDEN_KEYS.has(key))

  return (
    <>
      <div className="flex items-center gap-3">
        <div
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold text-white"
          style={{ background: `linear-gradient(145deg, ${color.dot}, ${color.dot}b3)`, boxShadow: `0 0 16px ${color.dot}66` }}
        >
          {node.label.slice(0, 1).toUpperCase()}
        </div>
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-wide" style={{ color: color.dot }}>
            {node.entityKey}
          </p>
          <h3 className="mt-0.5 truncate text-sm font-semibold text-card-foreground">{node.label}</h3>
        </div>
      </div>

      {onExpand && (
        <button
          type="button"
          onClick={onExpand}
          disabled={expanding}
          className="mt-3 inline-flex items-center gap-1.5 rounded-full border border-primary/30 px-3 py-1 text-xs font-medium text-primary disabled:opacity-60"
        >
          {expanding && <Loader2 className="size-3 animate-spin" />}
          Expand this node&apos;s connections
        </button>
      )}

      {entries.length > 0 && (
        <dl className="mt-4 divide-y divide-border">
          {entries.map(([key, value]) => (
            <div key={key} className="flex items-start justify-between gap-3 py-2 text-sm">
              <dt className="shrink-0 text-muted-foreground">{labelCase(key)}</dt>
              <dd className="min-w-0 truncate text-right font-medium text-card-foreground">{formatValue(value)}</dd>
            </div>
          ))}
        </dl>
      )}

      {hops.length > 0 && (
        <div className="mt-4 border-t border-border">
          <p className="pt-3 text-xs font-semibold text-muted-foreground">Connected to</p>
          {hops.map((hop) => (
            <HopSection key={hop.relation + hop.direction} hop={hop} onItemClick={onItemClick} isGroupOpen={isGroupOpen} onToggleGroup={onToggleGroup} />
          ))}
        </div>
      )}
    </>
  )
}

function RelationshipBody({ edge, sourceLabel, targetLabel }: { edge: GraphEdge; sourceLabel?: string; targetLabel?: string }) {
  const propertyEntries = Object.entries(edge.properties ?? {})

  return (
    <>
      <p className="text-[11px] font-semibold uppercase tracking-wide text-primary">Relationship</p>
      <h3 className="mt-1 text-xl font-semibold text-card-foreground">{edge.relation}</h3>

      <div className="mt-4 flex items-center gap-2 text-sm text-card-foreground">
        <span className="truncate rounded-md border border-border px-2.5 py-1">{sourceLabel ?? edge.source}</span>
        <ArrowRight className="size-4 shrink-0 text-muted-foreground" />
        <span className="truncate rounded-md border border-border px-2.5 py-1">{targetLabel ?? edge.target}</span>
      </div>

      {propertyEntries.length > 0 && (
        <dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 border-t border-border pt-3 text-sm">
          {propertyEntries.map(([key, value]) => (
            <div key={key} className="contents">
              <dt className="text-muted-foreground">{labelCase(key)}</dt>
              <dd className="text-card-foreground">{String(value)}</dd>
            </div>
          ))}
        </dl>
      )}
    </>
  )
}

function HopSection({
  hop,
  onItemClick,
  isGroupOpen,
  onToggleGroup,
}: {
  hop: GraphHop
  onItemClick?: (entityKey: string, recordId: string) => void
  isGroupOpen?: (hop: GraphHop) => boolean
  onToggleGroup?: (hop: GraphHop) => void
}) {
  const open = isGroupOpen?.(hop) ?? false

  return (
    <div className="border-b border-border">
      <button
        type="button"
        onClick={() => onToggleGroup?.(hop)}
        className="flex w-full items-center justify-between py-3 text-left text-sm font-semibold text-primary"
        title={open ? 'Click to collapse from the graph' : 'Click to expand onto the graph'}
      >
        <span>
          {hop.label} ({hop.total})
        </span>
        {open ? <ChevronDown className="size-4" /> : <ChevronRight className="size-4" />}
      </button>

      {open && (
        <ul className="pb-3">
          {hop.items.map((item) => (
            <li key={`${item.entityKey}:${item.recordId}`}>
              <button
                type="button"
                onClick={() => onItemClick?.(item.entityKey, item.recordId)}
                className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-sm text-card-foreground transition-colors hover:bg-muted"
              >
                <span className="size-2 shrink-0 rounded-full" style={{ background: categoryColor(item.entityKey).dot }} />
                <span className="truncate">{item.label}</span>
              </button>
            </li>
          ))}
          {hop.items.length === 0 && <li className="px-2 py-1.5 text-sm text-muted-foreground">None recorded.</li>}
        </ul>
      )}
    </div>
  )
}
