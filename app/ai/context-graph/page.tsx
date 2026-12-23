'use client'

/**
 * Context Graph — decision/recommendation evidence provenance.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`.
 * For G2G this means Signal/Lead/Opportunity → Evidence → Recommendation →
 * Decision — not a K-12-style learner profile. Reuses the same
 * recommendation list/decide functions `/ai/recommendations` already uses,
 * and adds the decision history and the real Neo4j anchor (when resolvable)
 * on top of the existing evidence/reasoning chain.
 */

import { useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Check, ChevronRight, Loader2, RefreshCw, ThumbsDown, ThumbsUp } from 'lucide-react'

import {
  decideRecommendation,
  fetchRecommendations,
  type Recommendation,
  type RecommendationCounts,
  type RecommendationDecision,
} from '@/lib/intelligence/ai-recommendations'
import { fetchContextGraph, type ContextGraph } from '@/lib/intelligence/context-graph'
import { fetchSharedContext, type SharedContextObject } from '@/lib/intelligence/shared-context'
import { describeAiError } from '@/lib/intelligence/client'
import GraphCanvas from '@/components/knowledge-graph/GraphCanvas'
import { GraphNodeDetailPanel } from '@/components/knowledge-graph/GraphNodeDetailPanel'
import type { GraphNode } from '@/lib/intelligence/knowledge-graph'

import { CapabilityShell } from '../_components/CapabilityShell'

export default function ContextGraphPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <ContextGraphConsole />
    </CapabilityShell>
  )
}

function ContextGraphConsole() {
  const [rows, setRows] = useState<Recommendation[]>([])
  const [counts, setCounts] = useState<RecommendationCounts | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [openId, setOpenId] = useState<string | null>(null)
  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    let cancelled = false

    fetchRecommendations(null)
      .then((data) => {
        if (cancelled) return
        setRows(data.recommendations)
        setCounts(data.counts)
        setLoading(false)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(describeAiError(cause))
        setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const reload = useCallback(() => {
    setLoading(true)
    setReloadToken((t) => t + 1)
  }, [])

  return (
    <div className="mt-8">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 className="text-base font-semibold text-foreground">Context Graph</h2>
          <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
            The evidence chain behind one recommendation — reasoning, evidence, the real
            decisions made on it, and (when resolvable) its anchor in the knowledge graph.
          </p>
        </div>
        {counts && <p className="text-xs text-muted-foreground">{counts.total} recommendations</p>}
        <button
          type="button"
          onClick={reload}
          className="inline-flex items-center gap-1.5 rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium text-foreground hover:bg-muted"
        >
          <RefreshCw className={`size-3.5 ${loading ? 'animate-spin' : ''}`} />
          Refresh
        </button>
      </header>

      {error && (
        <p className="mt-4 flex items-start gap-2 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" />
          {error}
        </p>
      )}

      <div className="mt-4 grid gap-5 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        <ul className="divide-y divide-border rounded-lg border border-border bg-card">
          {loading && rows.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">
              <Loader2 className="mx-auto size-4 animate-spin" />
            </li>
          )}
          {!loading && rows.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-muted-foreground">No recommendations yet.</li>
          )}
          {rows.map((row) => (
            <li key={row.id}>
              <button
                type="button"
                onClick={() => setOpenId(row.id)}
                className={`flex w-full items-start gap-2 px-4 py-3 text-left transition-colors hover:bg-muted ${
                  openId === row.id ? 'bg-muted' : ''
                }`}
              >
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium text-foreground">{row.title}</p>
                  <p className="mt-1 text-[11px] text-muted-foreground capitalize">{row.status}</p>
                </div>
                <ChevronRight className="mt-1 size-4 shrink-0 text-muted-foreground" />
              </button>
            </li>
          ))}
        </ul>

        <div className="min-w-0">
          {openId === null ? (
            <p className="rounded-lg border border-dashed border-border bg-muted/40 px-4 py-10 text-center text-sm text-muted-foreground">
              Select a recommendation to see its context graph.
            </p>
          ) : (
            <ContextPanel key={openId} id={openId} onDecided={reload} />
          )}
        </div>
      </div>
    </div>
  )
}

function ContextPanel({ id, onDecided }: { id: string; onDecided: () => void }) {
  const [ctx, setCtx] = useState<ContextGraph | null>(null)
  const [error, setError] = useState('')
  const [deciding, setDeciding] = useState(false)
  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null)

  useEffect(() => {
    // No reset of ctx/error here: this component is remounted fresh via
    // `key={openId}` in the parent on every selection change, so `ctx`/
    // `error` already start at their initial null/'' values each time.
    let cancelled = false

    fetchContextGraph(id)
      .then((data) => {
        if (cancelled) return
        setCtx(data)
      })
      .catch((cause: unknown) => {
        if (cancelled) return
        setError(describeAiError(cause))
      })

    return () => {
      cancelled = true
    }
  }, [id])

  const canvasNodes = ctx?.kg_context
    ? [
        { ...ctx.kg_context.node, current: true },
        ...ctx.kg_context.nodes.filter((n) => n.id !== ctx.kg_context!.node.id),
      ]
    : []
  const canvasEdges = ctx?.kg_context?.relationships ?? []

  // DISPLAY ONLY — never sent to any endpoint. `approve()`/`reject()` above
  // already resolve their OWN context server-side; this fetch exists only
  // to show role/provenance info in this panel. `node.id` is the exposed
  // uid ("g2g:{label}:{institute}:{entityId}" — GraphModuleBrowser's own
  // docblock), so the trailing segment is the real SQL entity id.
  const [sharedContext, setSharedContext] = useState<SharedContextObject | null>(null);

  useEffect(() => {
    const anchor = ctx?.kg_context
    if (!anchor) {
      setSharedContext(null)
      return
    }

    const entityId = anchor.node.id.split(':').pop()
    if (!entityId || !/^\d+$/.test(entityId)) {
      setSharedContext(null)
      return
    }

    let cancelled = false

    fetchSharedContext(anchor.anchor_label, entityId)
      .then((data) => { if (!cancelled) setSharedContext(data) })
      .catch(() => { if (!cancelled) setSharedContext(null) })

    return () => { cancelled = true }
  }, [ctx?.kg_context?.node.id, ctx?.kg_context?.anchor_label])

  const decide = async (decision: RecommendationDecision) => {
    setDeciding(true)
    try {
      await decideRecommendation(id, decision)
      onDecided()
      const refreshed = await fetchContextGraph(id)
      setCtx(refreshed)
    } catch (cause) {
      setError(describeAiError(cause))
    } finally {
      setDeciding(false)
    }
  }

  if (error) {
    return (
      <p className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
        <AlertTriangle className="mt-0.5 size-4 shrink-0" />
        {error}
      </p>
    )
  }

  if (!ctx || !ctx.recommendation) {
    return (
      <p className="flex items-center gap-2 rounded-lg border border-border bg-card px-4 py-6 text-sm text-muted-foreground">
        <Loader2 className="size-4 animate-spin" />
        Loading the context graph…
      </p>
    )
  }

  const { recommendation, reasoning, evidence, decisions, kg_context, kg_context_reason } = ctx

  return (
    <div className="space-y-4">
      <section className="rounded-lg border border-border bg-card p-4">
        <h3 className="text-base font-semibold text-card-foreground">{recommendation.title}</h3>
        <p className="mt-1 text-[11px] text-muted-foreground capitalize">{recommendation.status}</p>
        {recommendation.description && (
          <p className="mt-3 text-sm leading-6 text-muted-foreground">{recommendation.description}</p>
        )}

        {recommendation.is_pending && (
          <div className="mt-4 flex gap-2">
            <button
              type="button"
              disabled={deciding}
              onClick={() => decide('approve')}
              className="inline-flex items-center gap-1.5 rounded-md border border-emerald-500/30 bg-emerald-500/10 px-3 py-1.5 text-xs font-medium text-emerald-700 hover:bg-emerald-500/20 disabled:opacity-60 dark:text-emerald-400"
            >
              <ThumbsUp className="size-3.5" /> Approve
            </button>
            <button
              type="button"
              disabled={deciding}
              onClick={() => decide('reject')}
              className="inline-flex items-center gap-1.5 rounded-md border border-destructive/30 bg-destructive/5 px-3 py-1.5 text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-60"
            >
              <ThumbsDown className="size-3.5" /> Reject
            </button>
          </div>
        )}
      </section>

      {reasoning && (
        <section className="rounded-lg border border-border bg-card p-4">
          <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Reasoning</h4>
          <p className="mt-2 text-sm leading-6 text-foreground">{reasoning.description}</p>
        </section>
      )}

      {evidence.length > 0 && (
        <section className="rounded-lg border border-border bg-card p-4">
          <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Evidence</h4>
          <ul className="mt-2 space-y-2">
            {evidence.map((e) => (
              <li key={e.id} className="rounded-md border border-border bg-background px-3 py-2 text-sm">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {e.evidence_type} · {e.source}
                </p>
                <p className="mt-1 text-foreground">{e.content}</p>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="rounded-lg border border-border bg-card p-4">
        <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Decision history</h4>
        {decisions.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">No decision has been recorded on this recommendation yet.</p>
        ) : (
          <ul className="mt-2 space-y-2">
            {decisions.map((d, i) => (
              <li key={i} className="flex items-start gap-2 text-sm">
                <Check className="mt-0.5 size-3.5 shrink-0 text-emerald-600" />
                <div>
                  <p className="text-foreground">{d.message ?? `${d.decision} (${d.from ?? '?'} → ${d.to ?? '?'})`}</p>
                  <p className="text-[11px] text-muted-foreground">{d.at}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-lg border border-border bg-card p-4">
        <h4 className="text-xs font-semibold tracking-wider text-muted-foreground uppercase">Knowledge graph context</h4>
        {kg_context ? (
          <div className="mt-2 flex gap-3" style={{ height: 340 }}>
            <GraphCanvas
              nodes={canvasNodes}
              edges={canvasEdges}
              selectedNodeId={selectedNode?.id ?? null}
              selectedEdgeId={null}
              onNodeClick={setSelectedNode}
              onBackgroundClick={() => setSelectedNode(null)}
              heightClassName="h-full"
            />
            {selectedNode && (
              <GraphNodeDetailPanel node={selectedNode} onClose={() => setSelectedNode(null)} />
            )}
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted-foreground">{kg_context_reason ?? 'No resolvable graph anchor for this recommendation.'}</p>
        )}
        {sharedContext && (
          <p className="mt-3 border-t border-border pt-2 text-[11px] text-muted-foreground">
            {sharedContext.role_category && <>Viewing as: {sharedContext.role_category}. </>}
            {sharedContext.knowledge_refs.length > 0 && (
              <>
                Knowledge graph: {sharedContext.knowledge_refs.filter((r) => r.verified).length} of{' '}
                {sharedContext.knowledge_refs.length} reference(s) verified.
              </>
            )}
          </p>
        )}
      </section>
    </div>
  )
}
