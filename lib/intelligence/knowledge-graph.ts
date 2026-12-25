'use client'

/**
 * Client for the Knowledge Graph browsing API — `/api/ai/knowledge-graph/*`.
 *
 * Backs both the Centralized Explorer (`/ai/knowledge-graph`) and the
 * Decentralized Module Graphs (`/platform-services/decentralized-knowledge-graph`)
 * — one engine, two screens, matching the backend's `GraphBrowserController`.
 *
 * Every shape here mirrors the server's `GraphModuleBrowser` output exactly —
 * `attributes` is whatever real properties that node's own label carries in
 * SQL, never a fixed per-label template, so the detail panel can render it
 * generically.
 */

import { aiRequest } from './client'

export interface GraphNode {
  id: string
  entityKey: string
  recordId: string
  label: string
  attributes: Record<string, unknown>
  /** "You are here" — the record a screen is centred on (e.g. the Context Graph's anchor). Drives the canvas's pulsing "center" treatment. */
  current?: boolean
  /** The GraphSchema family this node's label belongs to (e.g. "competency"), so a cross-label search result can jump straight to the right family/sidebar scope without the client keeping its own copy of the family mapping. Absent/null only for a label GraphSchema doesn't recognise. */
  family?: string | null
}

export interface GraphEdge {
  id: string
  source: string
  target: string
  relation: string
  properties?: Record<string, unknown>
}

export interface GraphModule {
  key: string
  label: string
  label_count: number
}

export interface GraphSubmodule {
  key: string
  label: string
  node_count: number
}

export interface GraphPayload {
  nodes: GraphNode[]
  edges: GraphEdge[]
  error?: string
}

export interface FamilyGraphPayload extends GraphPayload {
  family: string
  label: string
  labels: string[]
}

export interface LabelGraphPayload extends GraphPayload {
  label: string
}

export interface NodeDetailPayload {
  node: GraphNode | null
  nodes: GraphNode[]
  edges: GraphEdge[]
  total_incoming: number
  total_outgoing: number
  /** True once the backend's own count stopped early (a hub node with thousands of edges) — `total_incoming` is then a floor, not an exact count. */
  total_incoming_capped?: boolean
  total_outgoing_capped?: boolean
  has_more: boolean
  error?: string
}

export interface SyncHealthTable {
  source_table: string
  label: string
  pending: number
  processing: number
  dead_letter: number
  failed: number
  last_drained_at: string | null
}

export interface GraphHealth {
  needs_attention: boolean
  dead_letter_count: number
  oldest_pending_seconds: number | null
  missing_labels: string[]
}

export interface InventoryRow {
  label: string
  count: number
  known: boolean
}

export function fetchGraphHealth(): Promise<GraphHealth> {
  return aiRequest('/knowledge-graph/health')
}

export function fetchGraphInventory(): Promise<{ inventory: InventoryRow[] }> {
  return aiRequest('/knowledge-graph/inventory')
}

export function fetchGraphModules(): Promise<{ modules: GraphModule[] }> {
  return aiRequest('/knowledge-graph/modules')
}

export function fetchGraphSubmodules(family: string): Promise<{ family: string; submodules: GraphSubmodule[] }> {
  return aiRequest(`/knowledge-graph/modules/${encodeURIComponent(family)}/submodules`)
}

export function fetchGraphForFamily(
  family: string,
  opts?: { sampleSize?: number; limit?: number },
): Promise<FamilyGraphPayload> {
  const params = new URLSearchParams()
  if (opts?.sampleSize) params.set('sample_size', String(opts.sampleSize))
  if (opts?.limit) params.set('limit', String(opts.limit))
  const qs = params.toString()

  return aiRequest(`/knowledge-graph/modules/${encodeURIComponent(family)}/graph${qs ? `?${qs}` : ''}`)
}

export function fetchGraphSyncHealth(family: string): Promise<{ family: string; tables: SyncHealthTable[] }> {
  return aiRequest(`/knowledge-graph/modules/${encodeURIComponent(family)}/sync-health`)
}

/**
 * A connected sample across an explicit set of labels at once — for a
 * Decentralized module whose scope is only PART of a GraphSchema family
 * (e.g. `lms` = [Course, Training], the other half of the `competency`
 * family `competency` itself claims). `fetchGraphForFamily` can't express
 * that restriction; this hits the backend's `graphForLabels()` engine
 * directly via the dedicated `/labels-graph` route.
 */
export function fetchGraphForLabels(
  labels: string[],
  opts?: { sampleSize?: number; limit?: number },
): Promise<GraphPayload & { labels: string[] }> {
  const params = new URLSearchParams()
  labels.forEach((label) => params.append('labels[]', label))
  if (opts?.sampleSize) params.set('sample_size', String(opts.sampleSize))
  if (opts?.limit) params.set('limit', String(opts.limit))

  return aiRequest(`/knowledge-graph/labels-graph?${params.toString()}`)
}

export function fetchGraphForLabel(
  label: string,
  opts?: { sampleSize?: number; limit?: number },
): Promise<LabelGraphPayload> {
  const params = new URLSearchParams()
  if (opts?.sampleSize) params.set('sample_size', String(opts.sampleSize))
  if (opts?.limit) params.set('limit', String(opts.limit))
  const qs = params.toString()

  return aiRequest(`/knowledge-graph/labels/${encodeURIComponent(label)}/graph${qs ? `?${qs}` : ''}`)
}

export function searchGraph(
  term: string,
  labels: string[] = [],
  limit = 30,
): Promise<{ term: string; nodes: GraphNode[] }> {
  const params = new URLSearchParams({ q: term, limit: String(limit) })
  labels.forEach((label) => params.append('labels[]', label))

  return aiRequest(`/knowledge-graph/search?${params.toString()}`)
}

export function findGraphPath(
  fromLabel: string,
  fromUid: string,
  toLabel: string,
  toUid: string,
  opts?: { maxDepth?: number; relationshipTypes?: string[] },
): Promise<{ found: boolean; nodes: GraphNode[]; edges: GraphEdge[] }> {
  const params = new URLSearchParams({
    from_label: fromLabel,
    from_uid: fromUid,
    to_label: toLabel,
    to_uid: toUid,
  })
  if (opts?.maxDepth) params.set('max_depth', String(opts.maxDepth))
  opts?.relationshipTypes?.forEach((type) => params.append('relationship_types[]', type))

  return aiRequest(`/knowledge-graph/path?${params.toString()}`)
}

export function fetchGraphNodeDetail(
  label: string,
  uid: string,
  opts?: { relationshipLimit?: number; skip?: number; relation?: string; direction?: 'incoming' | 'outgoing' },
): Promise<NodeDetailPayload> {
  const params = new URLSearchParams()
  if (opts?.relationshipLimit) params.set('relationship_limit', String(opts.relationshipLimit))
  if (opts?.skip) params.set('skip', String(opts.skip))
  if (opts?.relation) params.set('relation', opts.relation)
  if (opts?.direction) params.set('direction', opts.direction)
  const qs = params.toString()

  return aiRequest(`/knowledge-graph/nodes/${encodeURIComponent(label)}/${encodeURIComponent(uid)}${qs ? `?${qs}` : ''}`)
}
