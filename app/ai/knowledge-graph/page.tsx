'use client'

/**
 * Knowledge Graph — Centralized Explorer.
 *
 * A static route, so it takes precedence over `app/ai/[capability]/page.tsx`.
 * Browses the real, synchronized Neo4j graph by family (MODULE) and by
 * individual label within a family (SUBMODULE), replicating the K-12
 * LMS+PAL reference's interaction model (`CentralizedKnowledgeGraphExplorer.tsx`
 * / `ModuleKnowledgeGraph.tsx`): a click on a node selects it AND fans its
 * real relationships onto the canvas, grouped by relation+direction; a
 * second click on the same node collapses those groups again; "Expand all"
 * reopens everything already known plus probes a bounded batch of new
 * nodes; the detail panel's "Connected to" accordion drives the exact same
 * groups, so expanding a hop there expands it on the canvas too.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { List, Loader2 } from 'lucide-react'

import {
  fetchGraphForFamily,
  fetchGraphForLabel,
  fetchGraphModules,
  fetchGraphNodeDetail,
  fetchGraphSubmodules,
  type GraphEdge,
  type GraphModule,
  type GraphNode,
  type GraphSubmodule,
} from '@/lib/intelligence/knowledge-graph'
import { describeAiError } from '@/lib/intelligence/client'

import GraphCanvas from '@/components/knowledge-graph/GraphCanvas'
import { GraphInventoryPanel } from '@/components/knowledge-graph/GraphInventoryPanel'
import { GraphNodeDetailPanel } from '@/components/knowledge-graph/GraphNodeDetailPanel'
import { GraphPathFinder, type GraphPathResult } from '@/components/knowledge-graph/GraphPathFinder'
import { GraphSearchBar } from '@/components/knowledge-graph/GraphSearchBar'
import { GraphSidebarFilter } from '@/components/knowledge-graph/GraphSidebarFilter'
import { GraphStatusPill } from '@/components/knowledge-graph/GraphStatusPill'
import { buildHopsFromNodeDetail, groupKey, groupNodeDetailForExpansion, mergeById, type GraphHop } from '@/components/knowledge-graph/graph-hops'

import { CapabilityShell } from '../_components/CapabilityShell'

const RELATIONSHIP_LIMIT = 20
const GROUP_EXPAND_LIMIT = 25

export default function KnowledgeGraphPage() {
  return (
    <CapabilityShell slug="knowledge-graph">
      <KnowledgeGraphExplorer />
    </CapabilityShell>
  )
}

function KnowledgeGraphExplorer() {
  const [modules, setModules] = useState<GraphModule[]>([])
  const [selectedFamily, setSelectedFamily] = useState<string | null>(null)
  const [submodules, setSubmodules] = useState<GraphSubmodule[]>([])
  const [selectedLabel, setSelectedLabel] = useState<string | null>(null)

  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [isFullscreen, setIsFullscreen] = useState(false)

  // The base layer (the current family/label sample) and every
  // relationship-group explicitly expanded since. The canvas is *derived*
  // from these two (canvasNodes/canvasEdges below), not imperatively
  // mutated — removing one group's entry just removes its contribution.
  const [rootNodes, setRootNodes] = useState<GraphNode[]>([])
  const [rootEdges, setRootEdges] = useState<GraphEdge[]>([])
  const [expandedGroups, setExpandedGroups] = useState<Map<string, { nodes: GraphNode[]; edges: GraphEdge[] }>>(new Map())

  const [selectedNode, setSelectedNode] = useState<GraphNode | null>(null)
  const [selectedEdge, setSelectedEdge] = useState<GraphEdge | null>(null)
  const [nodeDetailNodes, setNodeDetailNodes] = useState<GraphNode[]>([])
  const [nodeDetailEdges, setNodeDetailEdges] = useState<GraphEdge[]>([])

  const [expandingNodeId, setExpandingNodeId] = useState<string | null>(null)
  const [nodeTotals, setNodeTotals] = useState<Map<string, { count: number; capped: boolean }>>(new Map())
  const nodeGroupsCache = useRef<Map<string, Map<string, { relation: string; direction: 'outgoing' | 'incoming'; nodes: GraphNode[]; edges: GraphEdge[] }>>>(new Map())

  // A found path (GraphPathFinder) takes over the canvas's lit/dimmed treatment — see applyBase().
  const [pathHighlight, setPathHighlight] = useState<{ nodes: Set<string>; edges: Set<string> } | null>(null)
  const [showInventory, setShowInventory] = useState(false)

  useEffect(() => {
    fetchGraphModules()
      .then((data) => {
        setModules(data.modules)
        if (data.modules.length > 0) setSelectedFamily((current) => current ?? data.modules[0]!.key)
      })
      .catch((cause: unknown) => setError(describeAiError(cause)))
  }, [])

  useEffect(() => {
    if (!selectedFamily) return

    fetchGraphSubmodules(selectedFamily)
      .then((data) => setSubmodules(data.submodules))
      .catch((cause: unknown) => setError(describeAiError(cause)))
  }, [selectedFamily])

  const applyBase = useCallback((nodes: GraphNode[], edges: GraphEdge[]) => {
    setRootNodes(nodes)
    setRootEdges(edges)
    setExpandedGroups(new Map())
    setNodeTotals(new Map())
    nodeGroupsCache.current = new Map()
    setSelectedNode(null)
    setSelectedEdge(null)
    setNodeDetailNodes([])
    setNodeDetailEdges([])
    setPathHighlight(null)
  }, [])

  // The graph itself: whole family, or one drilled-down label. `loading`/
  // `error` are reset by the handlers that change `selectedFamily`/
  // `selectedLabel` below, not synchronously here.
  useEffect(() => {
    if (!selectedFamily) return

    let cancelled = false

    const request = selectedLabel
      ? fetchGraphForLabel(selectedLabel, { sampleSize: 20, limit: 250 })
      : fetchGraphForFamily(selectedFamily, { sampleSize: 12, limit: 300 })

    request
      .then((data) => {
        if (cancelled) return
        applyBase(data.nodes, data.edges)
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [selectedFamily, selectedLabel])

  const selectFamily = useCallback((family: string) => {
    setLoading(true)
    setError('')
    setSelectedFamily(family)
    setSelectedLabel(null)
  }, [])

  const selectLabel = useCallback((label: string | null) => {
    setLoading(true)
    setError('')
    setSelectedLabel(label)
  }, [])

  const canvasNodes = useMemo(() => mergeById(rootNodes, ...Array.from(expandedGroups.values(), (g) => g.nodes)), [rootNodes, expandedGroups])
  const canvasEdges = useMemo(() => mergeById(rootEdges, ...Array.from(expandedGroups.values(), (g) => g.edges)), [rootEdges, expandedGroups])
  const nodesById = useMemo(() => new Map(canvasNodes.map((n) => [n.id, n])), [canvasNodes])

  const nodeMeta = useMemo(() => {
    const map = new Map<string, { totalCount: number; capped: boolean; open: boolean }>()
    for (const [nodeId, total] of nodeTotals) {
      const open = Array.from(expandedGroups.keys()).some((key) => key.startsWith(`${nodeId}::`))
      map.set(nodeId, { totalCount: total.count, capped: total.capped, open })
    }
    return map
  }, [nodeTotals, expandedGroups])

  const hops = useMemo(() => (selectedNode ? buildHopsFromNodeDetail(selectedNode.id, nodeDetailNodes, nodeDetailEdges) : []), [selectedNode, nodeDetailNodes, nodeDetailEdges])

  /** Fetches a node's first page of relationships into the detail-panel state and records its true relationship count. */
  const loadNodeDetail = useCallback(async (node: GraphNode): Promise<{ nodes: GraphNode[]; edges: GraphEdge[] } | null> => {
    try {
      const detail = await fetchGraphNodeDetail(node.entityKey, node.recordId, { relationshipLimit: RELATIONSHIP_LIMIT })
      setNodeDetailNodes(detail.nodes)
      setNodeDetailEdges(detail.edges)
      setNodeTotals((prev) =>
        new Map(prev).set(node.id, {
          count: detail.total_incoming + detail.total_outgoing,
          capped: Boolean(detail.total_incoming_capped || detail.total_outgoing_capped),
        }),
      )
      return { nodes: detail.nodes, edges: detail.edges }
    } catch (cause: unknown) {
      setError(describeAiError(cause))
      return null
    }
  }, [])

  const handleCanvasNodeClick = useCallback(
    async (node: GraphNode) => {
      setSelectedEdge(null)
      setSelectedNode(node)

      const alreadyOpen = Array.from(expandedGroups.keys()).some((key) => key.startsWith(`${node.id}::`))
      if (alreadyOpen) {
        setExpandedGroups((prev) => {
          const next = new Map(prev)
          for (const key of Array.from(next.keys())) if (key.startsWith(`${node.id}::`)) next.delete(key)
          return next
        })
        return
      }

      if (nodeTotals.get(node.id)?.count === 0) return

      setNodeDetailNodes([])
      setNodeDetailEdges([])
      setExpandingNodeId(node.id)
      try {
        const result = await loadNodeDetail(node)
        const groups = result ? groupNodeDetailForExpansion(node.id, result.nodes, result.edges) : new Map()
        nodeGroupsCache.current.set(node.id, groups)

        if (groups.size > 0) {
          setExpandedGroups((prev) => {
            const next = new Map(prev)
            for (const group of groups.values()) next.set(groupKey(node.id, group.relation, group.direction), { nodes: group.nodes, edges: group.edges })
            return next
          })
        }
      } finally {
        setExpandingNodeId(null)
      }
    },
    [expandedGroups, nodeTotals, loadNodeDetail],
  )

  /** Cross-label search result (GraphSearchBar) — replaces the canvas base with just this node, then probes its own relationships, regardless of the current family/label selection. */
  const jumpToNode = useCallback(
    (node: GraphNode) => {
      applyBase([node], [])
      void handleCanvasNodeClick(node)
    },
    [applyBase, handleCanvasNodeClick],
  )

  const handlePathFound = useCallback(
    (result: GraphPathResult) => {
      applyBase(result.nodes, result.edges)
      setPathHighlight({
        nodes: new Set(result.nodes.map((n) => n.id)),
        edges: new Set(result.edges.map((e) => e.id)),
      })
    },
    [applyBase],
  )

  const handleExpandAll = useCallback(async () => {
    const reopened = new Map(expandedGroups)
    for (const [nodeId, groups] of nodeGroupsCache.current) {
      for (const group of groups.values()) reopened.set(groupKey(nodeId, group.relation, group.direction), { nodes: group.nodes, edges: group.edges })
    }
    setExpandedGroups(reopened)

    if (canvasNodes.length > 120) return

    const candidates = canvasNodes.filter((n) => !nodeGroupsCache.current.has(n.id)).slice(0, 10)

    // Fired concurrently rather than one-at-a-time: each candidate is an
    // independent nodeDetail() call, so waiting for node 1's round trip
    // before even starting node 2's was adding up to 10x the latency for no
    // reason — none of these calls depend on each other's result.
    await Promise.all(
      candidates.map(async (node) => {
        const result = await loadNodeDetail(node)
        if (!result) return

        const groups = groupNodeDetailForExpansion(node.id, result.nodes, result.edges)
        nodeGroupsCache.current.set(node.id, groups)
        setExpandedGroups((prev) => {
          const next = new Map(prev)
          for (const group of groups.values()) next.set(groupKey(node.id, group.relation, group.direction), { nodes: group.nodes, edges: group.edges })
          return next
        })
      }),
    )
  }, [expandedGroups, canvasNodes, loadNodeDetail])

  const handleCollapseAll = useCallback(() => {
    setExpandedGroups(new Map())
    setSelectedNode(null)
    setSelectedEdge(null)
  }, [])

  const expandGroup = useCallback(
    async (node: GraphNode, hop: GraphHop) => {
      const key = groupKey(node.id, hop.relation, hop.direction)

      if (expandedGroups.has(key)) {
        setExpandedGroups((prev) => {
          const next = new Map(prev)
          next.delete(key)
          return next
        })
        return
      }

      try {
        const detail = await fetchGraphNodeDetail(node.entityKey, node.recordId, { relationshipLimit: GROUP_EXPAND_LIMIT, relation: hop.relation, direction: hop.direction })
        setExpandedGroups((prev) => new Map(prev).set(key, { nodes: detail.nodes, edges: detail.edges }))
      } catch (cause: unknown) {
        setError(describeAiError(cause))
      }
    },
    [expandedGroups],
  )

  const isGroupOpen = useCallback((hop: GraphHop) => (selectedNode ? expandedGroups.has(groupKey(selectedNode.id, hop.relation, hop.direction)) : false), [selectedNode, expandedGroups])
  const onToggleGroup = useCallback((hop: GraphHop) => { if (selectedNode) void expandGroup(selectedNode, hop) }, [selectedNode, expandGroup])

  return (
    <div className="mt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <ViewTabs
            isSubmodule={selectedLabel !== null}
            moduleLabel={modules.find((m) => m.key === selectedFamily)?.label ?? ''}
            submoduleLabel={submodules.find((s) => s.key === selectedLabel)?.label ?? ''}
            onModule={() => selectLabel(null)}
            canSubmodule={selectedLabel !== null}
          />
          <GraphStatusPill />
          <div className="relative">
            <button
              type="button"
              onClick={() => setShowInventory((v) => !v)}
              title="Live label inventory"
              className="inline-flex h-9 items-center gap-1.5 rounded-full border border-border bg-card px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
            >
              <List className="size-3.5" />
            </button>
            {showInventory && <GraphInventoryPanel onClose={() => setShowInventory(false)} />}
          </div>
        </div>

        <select
          value={selectedFamily ?? ''}
          onChange={(event) => selectFamily(event.target.value)}
          className="rounded-md border border-border bg-background px-3 py-1.5 text-sm text-foreground outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {modules.map((module) => (
            <option key={module.key} value={module.key}>
              {module.label} ({module.label_count})
            </option>
          ))}
        </select>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-3">
        <GraphSearchBar onSelect={jumpToNode} placeholder="Search the knowledge graph…" />
        <GraphPathFinder onPathFound={handlePathFound} onReset={() => setPathHighlight(null)} />
      </div>

      <div className={`mt-4 flex gap-4 ${isFullscreen ? 'fixed inset-0 z-50 m-0 bg-background p-4' : ''}`} style={isFullscreen ? undefined : { height: 640 }}>
        <GraphSidebarFilter submodules={submodules} selectedKey={selectedLabel} onSelect={selectLabel} />

        <div className="relative flex min-w-0 flex-1 flex-col">
          {loading && (
            <div className="flex flex-1 items-center justify-center gap-2 rounded-xl border border-border text-sm text-muted-foreground">
              <Loader2 className="size-4 animate-spin" />
              Loading the graph…
            </div>
          )}
          {error && !loading && (
            <div className="flex flex-1 items-center justify-center rounded-xl border border-border px-6 text-center text-sm text-destructive">{error}</div>
          )}
          {!loading && !error && (
            <GraphCanvas
              nodes={canvasNodes}
              edges={canvasEdges}
              selectedNodeId={selectedNode?.id ?? null}
              selectedEdgeId={selectedEdge?.id ?? null}
              nodeMeta={nodeMeta}
              loadingNodeId={expandingNodeId}
              onNodeClick={(node) => void handleCanvasNodeClick(node)}
              onEdgeClick={setSelectedEdge}
              onBackgroundClick={() => {
                setSelectedNode(null)
                setSelectedEdge(null)
              }}
              onExpandAll={() => void handleExpandAll()}
              onCollapseAll={handleCollapseAll}
              isFullscreen={isFullscreen}
              onToggleFullscreen={() => setIsFullscreen((v) => !v)}
              heightClassName="h-full"
              highlightedNodeIds={pathHighlight?.nodes ?? null}
              highlightedEdgeIds={pathHighlight?.edges ?? null}
            />
          )}
        </div>

        {(selectedNode || selectedEdge) && (
          <GraphNodeDetailPanel
            node={selectedNode}
            edge={selectedEdge}
            edgeSourceLabel={selectedEdge ? nodesById.get(selectedEdge.source)?.label : undefined}
            edgeTargetLabel={selectedEdge ? nodesById.get(selectedEdge.target)?.label : undefined}
            hops={hops}
            onClose={() => {
              setSelectedNode(null)
              setSelectedEdge(null)
            }}
            onItemClick={(entityKey, recordId) => {
              const match = canvasNodes.find((n) => n.entityKey === entityKey && n.recordId === recordId)
              if (match) void handleCanvasNodeClick(match)
            }}
            onExpand={selectedNode ? () => void handleCanvasNodeClick(selectedNode) : undefined}
            expanding={expandingNodeId !== null}
            isGroupOpen={isGroupOpen}
            onToggleGroup={onToggleGroup}
          />
        )}
      </div>
    </div>
  )
}

function ViewTabs({
  isSubmodule,
  moduleLabel,
  submoduleLabel,
  onModule,
  canSubmodule,
}: {
  isSubmodule: boolean
  moduleLabel: string
  submoduleLabel: string
  onModule: () => void
  canSubmodule: boolean
}) {
  return (
    <div className="inline-flex overflow-hidden rounded-md border border-border">
      <button
        type="button"
        onClick={onModule}
        className={`px-3 py-1.5 text-xs font-semibold ${!isSubmodule ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground hover:bg-muted'}`}
      >
        MODULE {moduleLabel}
      </button>
      <button
        type="button"
        disabled={!canSubmodule}
        className={`px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${isSubmodule ? 'bg-primary text-primary-foreground' : 'bg-card text-muted-foreground'}`}
      >
        SUBMODULE {submoduleLabel}
      </button>
    </div>
  )
}
