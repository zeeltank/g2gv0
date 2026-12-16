/**
 * The Map tab's picture of a process, as data: where each step sits and what joins them, and the same thing as sentences for anyone who cannot see the picture.
 *
 * The map is read-only and laid out by `dagre`, top to bottom, so a saved position can never be wrong (the old canvas kept positions; this draws from the steps and edges alone).
 * `states` colours it by a run's progress; without it every step is drawn the same. `mapSentences` is the text alternative: every step, who does it, and where it goes next.
 */

import dagre from '@dagrejs/dagre'
import { assigneeWords, isBookendType, isHumanStep } from './labels'
import { listSteps, stepLabel, stepNumber, thenWords, type GraphModel } from './steps'
import type { RunStepState } from './types'

export const NODE_WIDTH = 208
export const NODE_HEIGHT = 56
const BOOKEND_WIDTH = 88
const BOOKEND_HEIGHT = 32

/** The frame the map is drawn in is never shorter than this... */
export const MAP_FRAME_MIN = 512
/** ...nor taller than this: past it a long process is scaled to fit, and the text under the map says the same thing without the picture. */
export const MAP_FRAME_MAX = 960
/** How much room the picture leaves round itself in the frame, as a share of it. Small, because every bit of it is taken out of the size the words are drawn at. */
export const MAP_FIT_PADDING = 0.05

/** How tall the picture of a chain of `steps` steps is: Start and End, each step, and the gap before every one of them. */
function chainHeight(steps: number): number {
  return 112 + 104 * steps
}

/**
 * The height of the frame the map is drawn in. The picture is as tall as its steps, so the frame follows it: a fixed box made a long process shrink until its titles were 5 px
 * high and left a short one floating in empty space.
 */
export function mapFrameHeight(steps: number): number {
  return Math.min(Math.max(MAP_FRAME_MIN, chainHeight(Math.max(0, steps))), MAP_FRAME_MAX)
}

/** How much the picture is scaled to fit its frame (1 is the size it was drawn at; it is never enlarged). The words in it are drawn at this share of their size. */
export function mapScale(steps: number): number {
  return Math.min(1, mapFrameHeight(steps) / (chainHeight(Math.max(0, steps)) * (1 + MAP_FIT_PADDING)))
}

export interface MapNode {
  key: string
  title: string
  /** The number in the list; null for Start and End. */
  number: number | null
  type: string
  who: string
  x: number
  y: number
  width: number
  height: number
  state: RunStepState | null
}

export interface MapEdge {
  id: string
  source: string
  target: string
  label: string | null
}

export function layoutMap(model: GraphModel, states: Record<string, RunStepState> | null = null): { nodes: MapNode[]; edges: MapEdge[] } {
  const graph = new dagre.graphlib.Graph({ multigraph: true })
  graph.setGraph({ rankdir: 'TB', nodesep: 32, ranksep: 48, marginx: 16, marginy: 16 })
  graph.setDefaultEdgeLabel(() => ({}))

  const sizeOf = (type: string) => (isBookendType(type) ? { width: BOOKEND_WIDTH, height: BOOKEND_HEIGHT } : { width: NODE_WIDTH, height: NODE_HEIGHT })
  for (const step of model.steps) graph.setNode(step.node_key, sizeOf(step.step_type))

  const known = new Set(model.steps.map((step) => step.node_key))
  const edges: MapEdge[] = model.edges
    .filter((edge) => known.has(edge.source_node_key) && known.has(edge.target_node_key))
    .map((edge, index) => ({ id: `${edge.source_node_key}>${edge.target_node_key}#${index}`, source: edge.source_node_key, target: edge.target_node_key, label: edge.label }))

  for (const edge of edges) graph.setEdge(edge.source, edge.target, {}, edge.id)

  dagre.layout(graph)

  const nodes = model.steps.map((step): MapNode => {
    const placed = graph.node(step.node_key) as { x: number; y: number; width: number; height: number } | undefined
    const size = sizeOf(step.step_type)

    return {
      key: step.node_key,
      title: isBookendType(step.step_type) ? (step.step_type === 'start' ? 'Start' : 'End') : step.title,
      number: stepNumber(model, step.node_key),
      type: step.step_type,
      who: isBookendType(step.step_type) || !isHumanStep(step.step_type) ? '' : assigneeWords(step),
      x: (placed?.x ?? 0) - size.width / 2,
      y: (placed?.y ?? 0) - size.height / 2,
      width: size.width,
      height: size.height,
      state: states?.[step.node_key] ?? null,
    }
  })

  return { nodes, edges }
}

/** The map as text: one sentence per step, in list order. The picture adds nothing a person who cannot see it would miss. */
export function mapSentences(model: GraphModel): string[] {
  return listSteps(model).map((step) => {
    const who = assigneeWords(step)
    const whoPart = who === 'Nobody yet' && !isHumanStep(step.step_type) ? '' : `${who}. `

    return `${stepLabel(model, step.node_key)}. ${whoPart}${thenWords(model, step.node_key)}.`
  })
}

