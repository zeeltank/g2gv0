/**
 * THE LIFE OF ONE DRAG, AS A STATE MACHINE (pure; no DOM, no React).
 *
 * A pointer goes down on a bar, a resize zone or a chip, moves, and goes up. Real hands do worse: a touch becomes a scroll and the browser sends `pointercancel`; the element that holds the
 * pointer disappears and capture is lost; the window loses focus; Escape is pressed; a second finger lands. Every one of those must clear the drag, restore the bar, and leave the next drag
 * working (research C, impeccable: "interrupted gestures: pointercancel, lost capture, blur or a second pointer must clear the drag state, and the next drag must work"). That is the whole
 * job of this file, kept apart from the DOM so each path can be proved with plain objects.
 *
 *   idle  --down (primary pointer, main button)-->  pressed  --move past the threshold-->  dragging  --up-->  committed
 *                                                      |                                      |
 *                                                      +--up--> clicked                       +--anything else--> aborted (back to idle)
 *
 * A press that never moves past the threshold is a CLICK, not a drag: a click on a bar opens the dates popover (WCAG 2.5.7: a way to do it without dragging). The threshold is 4 px for a
 * mouse and 8 px for a finger, which wobbles. Only the horizontal movement counts, because only the horizontal movement means anything on a timeline; a touch that goes vertical is a scroll
 * and the browser takes it (the shapes carry `touch-action: pan-y`) and sends `pointercancel`.
 */

export type DragPart = 'move' | 'resize-start' | 'resize-end' | 'add-start'

/** Why a drag ended without a drop. */
export type AbortReason = 'pointercancel' | 'lost-capture' | 'blur' | 'escape' | 'second-pointer' | 'hidden' | 'unmount'

export interface Point {
  x: number
  y: number
}

export type DragState =
  | { phase: 'idle' }
  | { phase: 'pressed'; pointerId: number; pointerType: string; start: Point; threshold: number }
  | { phase: 'dragging'; pointerId: number; pointerType: string; start: Point }

export type DragInput =
  | { type: 'down'; pointerId: number; pointerType: string; isPrimary: boolean; button: number; at: Point }
  | { type: 'move'; pointerId: number; at: Point }
  | { type: 'up'; pointerId: number; at: Point }
  /** Something ended the drag. `pointerId` is set for the events that name one (`pointercancel`, `lostpointercapture`); the others (blur, Escape) end whatever drag there is. */
  | { type: 'abort'; reason: AbortReason; pointerId?: number }
  /** A pointer went down somewhere else while a drag is under way. */
  | { type: 'other-pointer'; pointerId: number }

export type DragEffect =
  | { type: 'pressed' }
  | { type: 'started'; deltaX: number; at: Point }
  | { type: 'moved'; deltaX: number; at: Point }
  | { type: 'committed'; deltaX: number; at: Point }
  | { type: 'clicked' }
  | { type: 'aborted'; reason: AbortReason; wasDragging: boolean }

export const IDLE: DragState = { phase: 'idle' }

/** How far a pointer must move sideways before a press is a drag: a finger wobbles more than a mouse. */
export function thresholdFor(pointerType: string): number {
  return pointerType === 'touch' ? 8 : pointerType === 'pen' ? 6 : 4
}

export interface DragStep {
  state: DragState
  effect: DragEffect | null
}

const NOTHING = (state: DragState): DragStep => ({ state, effect: null })

function abort(state: DragState, reason: AbortReason): DragStep {
  if (state.phase === 'idle') return NOTHING(state)
  return { state: IDLE, effect: { type: 'aborted', reason, wasDragging: state.phase === 'dragging' } }
}

export function dragStep(state: DragState, input: DragInput): DragStep {
  switch (input.type) {
    case 'down': {
      if (state.phase !== 'idle') {
        // The same pointer again is a stray duplicate; another one is a second finger, and a second finger ends the drag.
        return state.pointerId === input.pointerId ? NOTHING(state) : abort(state, 'second-pointer')
      }
      // Only the primary pointer's main button starts a drag: not a right click, not a second touch point.
      if (!input.isPrimary || input.button !== 0) return NOTHING(state)
      return { state: { phase: 'pressed', pointerId: input.pointerId, pointerType: input.pointerType, start: input.at, threshold: thresholdFor(input.pointerType) }, effect: { type: 'pressed' } }
    }

    case 'move': {
      if (state.phase === 'idle' || state.pointerId !== input.pointerId) return NOTHING(state)
      const deltaX = input.at.x - state.start.x
      if (state.phase === 'dragging') return { state, effect: { type: 'moved', deltaX, at: input.at } }
      if (Math.abs(deltaX) < state.threshold) return NOTHING(state)
      return { state: { phase: 'dragging', pointerId: state.pointerId, pointerType: state.pointerType, start: state.start }, effect: { type: 'started', deltaX, at: input.at } }
    }

    case 'up': {
      if (state.phase === 'idle' || state.pointerId !== input.pointerId) return NOTHING(state)
      if (state.phase === 'pressed') return { state: IDLE, effect: { type: 'clicked' } }
      return { state: IDLE, effect: { type: 'committed', deltaX: input.at.x - state.start.x, at: input.at } }
    }

    case 'abort': {
      if (input.pointerId !== undefined && state.phase !== 'idle' && state.pointerId !== input.pointerId) return NOTHING(state)
      return abort(state, input.reason)
    }

    case 'other-pointer': {
      if (state.phase === 'idle' || state.pointerId === input.pointerId) return NOTHING(state)
      return abort(state, 'second-pointer')
    }
  }
}

export interface DragHandlers<C> {
  onPressed?: (context: C) => void
  onStarted?: (context: C, deltaX: number, at: Point) => void
  onMoved?: (context: C, deltaX: number, at: Point) => void
  onCommitted?: (context: C, deltaX: number, at: Point) => void
  onClicked?: (context: C) => void
  onAborted?: (context: C, reason: AbortReason, wasDragging: boolean) => void
  /** After every return to idle, by any road: the place to take document listeners off. */
  onIdle?: () => void
}

/** One drag at a time, with the context (which task, which part) it began with. The DOM layer feeds it inputs; it calls back with what happened. */
export class DragSession<C> {
  private state: DragState = IDLE
  private context: C | null = null

  constructor(private readonly handlers: DragHandlers<C>) {}

  get phase(): DragState['phase'] {
    return this.state.phase
  }

  /** The pointer that is being followed, or null. */
  get pointerId(): number | null {
    return this.state.phase === 'idle' ? null : this.state.pointerId
  }

  input(input: DragInput, context?: C): DragEffect | null {
    const wasIdle = this.state.phase === 'idle'
    const { state, effect } = dragStep(this.state, input)
    this.state = state
    if (wasIdle && state.phase === 'pressed' && context !== undefined) this.context = context
    const held = this.context
    if (effect && held !== null) {
      switch (effect.type) {
        case 'pressed':
          this.handlers.onPressed?.(held)
          break
        case 'started':
          this.handlers.onStarted?.(held, effect.deltaX, effect.at)
          break
        case 'moved':
          this.handlers.onMoved?.(held, effect.deltaX, effect.at)
          break
        case 'committed':
          this.handlers.onCommitted?.(held, effect.deltaX, effect.at)
          break
        case 'clicked':
          this.handlers.onClicked?.(held)
          break
        case 'aborted':
          this.handlers.onAborted?.(held, effect.reason, effect.wasDragging)
          break
      }
    }
    if (state.phase === 'idle') {
      this.context = null
      if (!wasIdle) this.handlers.onIdle?.()
    }
    return effect
  }
}
