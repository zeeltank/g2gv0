'use client'

import { useMemo } from 'react'
import { Controls, Handle, MarkerType, Position, ReactFlow, type Edge, type Node, type NodeProps } from '@xyflow/react'
import '@xyflow/react/dist/style.css'

import { MAP_FIT_PADDING, layoutMap, mapFrameHeight, type MapNode } from '@/lib/process/map-layout'
import { runStateLabel } from '@/lib/process/labels'
import { listSteps, type GraphModel } from '@/lib/process/steps'
import type { RunStepState } from '@/lib/process/types'
import { cn } from '@/lib/utils'

const STATE_BOX: Record<RunStepState, string> = {
  done: 'border-success/50 bg-success/5',
  now: 'border-primary bg-primary/5 ring-1 ring-primary',
  next: 'border-primary/40 bg-card',
  upcoming: 'border-border bg-card',
  skipped: 'border-dashed border-border bg-card text-muted-foreground',
  cancelled: 'border-destructive/40 bg-destructive/5',
}

type MapData = { step: MapNode } & Record<string, unknown>

function StepCard({ data }: NodeProps<Node<MapData>>) {
  const step = data.step
  const bookend = step.number === null

  return (
    <div
      className={cn(
        'flex h-full w-full flex-col justify-center rounded-lg border px-3 text-foreground',
        bookend ? 'items-center border-border bg-muted text-xs text-muted-foreground' : step.state ? STATE_BOX[step.state] : 'border-border bg-card',
      )}
    >
      <Handle type="target" position={Position.Top} isConnectable={false} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-border" />
      {bookend ? (
        <span>{step.title}</span>
      ) : (
        <>
          {/* The title may take two lines before it is cut, and carries all of itself; nothing on the card is smaller than 12 px, so at the size the frame fits it to it is still read. */}
          <p className="flex min-w-0 items-start gap-2 text-sm font-medium leading-4">
            <span className="flex size-5 shrink-0 items-center justify-center rounded bg-muted text-xs tabular-nums text-foreground">{step.number}</span>
            <span className="line-clamp-2 min-w-0 break-words" title={step.title}>{step.title}</span>
          </p>
          <p className="truncate pl-7 text-xs text-muted-foreground">{step.state ? runStateLabel(step.state) : step.who}</p>
        </>
      )}
      <Handle type="source" position={Position.Bottom} isConnectable={false} className="!size-1 !min-h-0 !min-w-0 !border-0 !bg-border" />
    </div>
  )
}

const NODE_TYPES = { step: StepCard }

// The library reads out its own sentences to a screen reader ("Press enter to select a node ..."), which are about moving and deleting things this map does not let anyone do
// and which use words this product does not. They are replaced with what is true of this picture.
const WORDS = {
  'node.a11yDescription.default': 'A step of the process. The map is for reading; change the process on the Steps tab.',
  'node.a11yDescription.keyboardDisabled': 'A step of the process. The map is for reading; change the process on the Steps tab.',
  'node.a11yDescription.ariaLiveMessage': () => '',
  'edge.a11yDescription.default': 'A connection from one step to the next.',
  'controls.ariaLabel': 'Map controls',
  'controls.zoomIn.ariaLabel': 'Zoom in',
  'controls.zoomOut.ariaLabel': 'Zoom out',
  'controls.fitView.ariaLabel': 'Show the whole map',
  'controls.interactive.ariaLabel': 'Lock or unlock the map',
  'minimap.ariaLabel': 'Overview of the map',
  'handle.ariaLabel': 'Connection point',
}

/**
 * The picture of a process: its steps top to bottom, arrows between them, a step coloured by where a run has got to when one is chosen.
 *
 * It is read-only on purpose (the step list is the one place a process is written), so nothing here can be dragged or connected. It can be moved around and zoomed with the
 * buttons in the corner; the mouse wheel does not zoom it, so scrolling the page past it still works. Everything it shows is also written out as text beside it.
 */
export function ProcessMap({ model, states }: { model: GraphModel; states: Record<string, RunStepState> | null }) {
  const { nodes, edges } = useMemo(() => {
    const laid = layoutMap(model, states)
    const placed: Array<Node<MapData>> = laid.nodes.map((node) => ({
      id: node.key,
      type: 'step',
      position: { x: node.x, y: node.y },
      width: node.width,
      height: node.height,
      draggable: false,
      selectable: false,
      connectable: false,
      focusable: false,
      data: { step: node },
    }))
    const drawn: Edge[] = laid.edges.map((edge) => ({
      id: edge.id,
      source: edge.source,
      target: edge.target,
      type: 'smoothstep',
      label: edge.label ?? undefined,
      labelStyle: { fill: 'var(--foreground)', fontSize: 12 },
      labelBgStyle: { fill: 'var(--card)' },
      style: { stroke: 'var(--muted-foreground)', strokeWidth: 1.5 },
      markerEnd: { type: MarkerType.ArrowClosed, width: 14, height: 14, color: 'var(--muted-foreground)' },
    }))

    return { nodes: placed, edges: drawn }
  }, [model, states])

  return (
    // The frame is as tall as the picture (up to a limit), so a long process is not squeezed into a fixed box.
    <div style={{ height: mapFrameHeight(listSteps(model).length) }} className="overflow-hidden rounded-lg border border-border bg-muted/20">
      <ReactFlow
        nodes={nodes}
        edges={edges}
        nodeTypes={NODE_TYPES}
        nodesDraggable={false}
        nodesConnectable={false}
        elementsSelectable={false}
        nodesFocusable={false}
        edgesFocusable={false}
        disableKeyboardA11y
        ariaLabelConfig={WORDS}
        zoomOnScroll={false}
        zoomOnDoubleClick={false}
        preventScrolling={false}
        minZoom={0.3}
        fitView
        fitViewOptions={{ padding: MAP_FIT_PADDING, maxZoom: 1 }}
        proOptions={{ hideAttribution: true }}
        className="bg-transparent"
      >
        <Controls showInteractive={false} />
      </ReactFlow>
    </div>
  )
}
