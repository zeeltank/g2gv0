/**
 * Groups one node's own relationships (from a `fetchGraphNodeDetail()` call)
 * by relation type + direction, for the detail panel's "Connected to"
 * accordion and for the canvas's grouped, progressive expansion model.
 *
 * Ported from the K-12 reference's `buildHopsFromNodeDetail()`
 * (`app/_components/graph/graph-query-mapper.ts`).
 */

import type { GraphEdge, GraphNode } from '@/lib/intelligence/knowledge-graph'

export interface GraphHop {
  label: string
  relation: string
  direction: 'outgoing' | 'incoming'
  total: number
  items: Array<{ entityKey: string; recordId: string; label: string }>
}

export function buildHopsFromNodeDetail(centerId: string, nodes: GraphNode[], edges: GraphEdge[]): GraphHop[] {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const groups = new Map<string, { relation: string; direction: 'outgoing' | 'incoming'; items: GraphHop['items'] }>()

  for (const edge of edges) {
    const outgoing = edge.source === centerId
    const otherId = outgoing ? edge.target : edge.source
    const other = byId.get(otherId)
    if (!other) continue

    const key = `${edge.relation}::${outgoing ? 'out' : 'in'}`
    const group = groups.get(key) ?? { relation: edge.relation, direction: outgoing ? ('outgoing' as const) : ('incoming' as const), items: [] }
    group.items.push({ entityKey: other.entityKey, recordId: other.recordId, label: other.label })
    groups.set(key, group)
  }

  return Array.from(groups.values()).map((group) => ({
    label: `${group.relation} (${group.direction})`,
    relation: group.relation,
    direction: group.direction,
    total: group.items.length,
    items: group.items,
  }))
}

/** One relationship-group's identity: which node it hangs off, which relation, which direction. */
export function groupKey(nodeId: string, relation: string, direction: string): string {
  return `${nodeId}::${relation}::${direction}`
}

/**
 * Groups a node-detail fetch's own nodes/edges by relation+direction so each
 * group can be dropped straight into a caller's `expandedGroups` map.
 */
export function groupNodeDetailForExpansion(
  centerId: string,
  nodes: GraphNode[],
  edges: GraphEdge[],
): Map<string, { relation: string; direction: 'outgoing' | 'incoming'; nodes: GraphNode[]; edges: GraphEdge[] }> {
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const groups = new Map<string, { relation: string; direction: 'outgoing' | 'incoming'; nodes: GraphNode[]; edges: GraphEdge[] }>()

  for (const edge of edges) {
    const outgoing = edge.source === centerId
    const otherId = outgoing ? edge.target : edge.source
    const other = byId.get(otherId)
    if (!other) continue

    const direction = outgoing ? ('outgoing' as const) : ('incoming' as const)
    const key = `${edge.relation}::${direction}`
    const group = groups.get(key) ?? { relation: edge.relation, direction, nodes: [], edges: [] }
    group.nodes.push(other)
    group.edges.push(edge)
    groups.set(key, group)
  }

  return groups
}

/** Merges lists of objects with unique `id` fields into a single list preserving uniqueness. */
export function mergeById<T extends { id: string }>(...lists: (T[] | undefined)[]): T[] {
  const merged = new Map<string, T>()
  for (const list of lists) {
    if (!list) continue
    for (const item of list) merged.set(item.id, item)
  }
  return Array.from(merged.values())
}
