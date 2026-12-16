'use client'

import type { DragEvent } from 'react'
import { ArrowDown, ArrowUp, GripVertical } from 'lucide-react'

import { IconButton } from '@/components/ui/icon-button'
import { StatusBadge } from '@/components/ui/status-badge'
import { assigneeWords, dueWords, hasNobody, isHumanStep } from '@/lib/process/labels'
import { flowWords, stepByKey, stepNumber, type GraphModel } from '@/lib/process/steps'
import type { StepType } from '@/lib/process/types'
import { cn } from '@/lib/utils'
import { StepTypeChip } from '../chips'
import { Glyph } from '../glyph'
import { AddStepMenu } from './add-step-menu'

export interface DragState {
  dragging: boolean
  /** A step is being dragged over this one, and would land here. */
  over: boolean
  onStart: (event: DragEvent) => void
  onOver: (event: DragEvent) => void
  onDrop: (event: DragEvent) => void
  onEnd: () => void
}

/**
 * One step in the list: its number, its title (which opens it), what kind it is, who does it and when, where it goes if that is not simply the next row, and the buttons that
 * move it.
 *
 * The whole card opens the step: the title is the button, stretched over the card by its own `::after`, so a click anywhere on the card (the amber "Nobody yet" included) is a click
 * on that one button, and the buttons that move the step sit above it. The buttons are the way to reorder; dragging the row is the same thing for people who prefer it, never the
 * only way. What is wrong with a step is said once, in the list above the steps; the card says only who does it, and "Nobody yet" is a state of the step, not a second alarm.
 * A very long title takes two lines and carries its whole self in `title`.
 */
export function StepRow({
  model,
  stepKey,
  count,
  canEdit,
  roles,
  drag,
  onOpen,
  onMove,
  onAdd,
}: {
  model: GraphModel
  stepKey: string
  count: number
  canEdit: boolean
  roles: ReadonlyArray<{ value: string; label: string }> | null
  drag: DragState
  onOpen: () => void
  onMove: (delta: number) => void
  onAdd: (type: StepType) => void
}) {
  const step = stepByKey(model, stepKey)
  const number = stepNumber(model, stepKey)
  if (!step || number === null) return null

  const title = step.title.trim() || 'Untitled step'
  const nobody = (isHumanStep(step.step_type) || step.step_type === 'notification') && hasNobody(step)
  const who = isHumanStep(step.step_type) || step.step_type === 'notification' ? assigneeWords(step, roles ?? undefined) : ''
  const when = dueWords(step)
  const flow = flowWords(model, stepKey)

  return (
    <li
      id={`step-${stepKey}`}
      data-step={stepKey}
      draggable={canEdit}
      onDragStart={drag.onStart}
      onDragOver={drag.onOver}
      onDrop={drag.onDrop}
      onDragEnd={drag.onEnd}
      className={cn(
        'relative flex min-h-16 items-start gap-3 rounded-lg border border-border bg-card p-3 transition-colors hover:bg-muted/40',
        drag.over && 'border-primary bg-primary/5',
        drag.dragging && 'opacity-50',
        count > 50 && '[contain-intrinsic-size:auto_76px] [content-visibility:auto]',
      )}
    >
      {canEdit ? <Glyph icon={GripVertical} className="mt-1.5 hidden cursor-grab text-muted-foreground sm:block" /> : null}
      <span className="mt-0.5 flex size-6 shrink-0 items-center justify-center rounded-md bg-muted text-xs tabular-nums text-foreground">{number}</span>

      <div className="min-w-0 flex-1">
        <button
          type="button"
          onClick={onOpen}
          title={title}
          aria-label={`${canEdit ? 'Edit' : 'Open'} step ${number}: ${title}`}
          className="line-clamp-2 min-w-0 cursor-pointer break-words rounded-sm text-left text-sm font-medium text-foreground after:absolute after:inset-0 after:rounded-lg hover:underline focus-visible:outline-none focus-visible:after:ring-2 focus-visible:after:ring-ring"
        >
          {title}
        </button>

        {/* The kind of step is a part of this line, not of the title's: beside a long title on a phone it took the room the title needed. Each dot belongs to what it comes before, so a line that wraps never ends on one. */}
        <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-muted-foreground">
          <StepTypeChip type={step.step_type} />
          {nobody ? (
            <StatusBadge variant="warning" size="sm">
              Nobody yet
            </StatusBadge>
          ) : who ? (
            <span className="min-w-0 truncate" title={who}>
              {who}
            </span>
          ) : null}
          {when ? (
            <span>
              {nobody || who ? <span aria-hidden="true">{'· '}</span> : null}
              {when}
            </span>
          ) : null}
        </div>

        {flow ? <p className="mt-0.5 text-xs text-muted-foreground">{flow}</p> : null}
      </div>

      {canEdit ? (
        <div className="relative z-10 flex shrink-0 items-center self-center">
          <IconButton type="button" variant="ghost" aria-label={`Move step ${number} up`} disabled={number === 1} onClick={() => onMove(-1)} className="text-muted-foreground">
            <Glyph icon={ArrowUp} />
          </IconButton>
          <IconButton type="button" variant="ghost" aria-label={`Move step ${number} down`} disabled={number === count} onClick={() => onMove(1)} className="text-muted-foreground">
            <Glyph icon={ArrowDown} />
          </IconButton>
          <AddStepMenu compact ariaLabel={`Add a step after step ${number}`} onAdd={onAdd} />
        </div>
      ) : null}
    </li>
  )
}
