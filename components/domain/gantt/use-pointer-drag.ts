'use client'

import { useEffect, useLayoutEffect, useRef, type PointerEvent } from 'react'
import { DragSession, type DragHandlers as SessionHandlers } from './drag'
import type { PointerProps } from './gantt-shapes'

/**
 * REAL POINTER EVENTS FOR ONE DRAG AT A TIME (the DOM half of drag.ts).
 *
 * `dragProps(contextFor)` gives an element the five handlers of a drag. On a press it takes the pointer (`setPointerCapture`) so the drag keeps following the pointer outside the element, and
 * for as long as the press lasts it watches the document for the things that must end it: Escape, the window losing focus, the tab being hidden, and a second pointer going down. Those
 * listeners are taken off again when the drag returns to idle by ANY road, so a cancelled drag leaves nothing behind and the next one starts clean.
 *
 * The callbacks are read through a ref that is refreshed after every render, so a drag that lasts across renders (every snapped step of a drag renders) always calls the newest ones. The
 * session itself is made the first time a pointer goes down, never during render.
 */

export function usePointerDrag<C>(handlers: SessionHandlers<C>) {
  const latest = useRef(handlers)
  useLayoutEffect(() => {
    latest.current = handlers
  })
  const sessionRef = useRef<DragSession<C> | null>(null)
  const cleanup = useRef<(() => void) | null>(null)

  const getSession = (): DragSession<C> => {
    if (sessionRef.current === null) {
      sessionRef.current = new DragSession<C>({
        onPressed: (context) => latest.current.onPressed?.(context),
        onStarted: (context, deltaX, at) => latest.current.onStarted?.(context, deltaX, at),
        onMoved: (context, deltaX, at) => latest.current.onMoved?.(context, deltaX, at),
        onCommitted: (context, deltaX, at) => latest.current.onCommitted?.(context, deltaX, at),
        onClicked: (context) => latest.current.onClicked?.(context),
        onAborted: (context, reason, wasDragging) => latest.current.onAborted?.(context, reason, wasDragging),
        onIdle: () => {
          cleanup.current?.()
          cleanup.current = null
          latest.current.onIdle?.()
        },
      })
    }
    return sessionRef.current
  }

  useEffect(
    () => () => {
      sessionRef.current?.input({ type: 'abort', reason: 'unmount' })
      cleanup.current?.()
      cleanup.current = null
    },
    [],
  )

  const watchDocument = (session: DragSession<C>) => {
    cleanup.current?.()
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' && event.key !== 'Esc') return
      event.preventDefault()
      session.input({ type: 'abort', reason: 'escape' })
    }
    const onBlur = () => session.input({ type: 'abort', reason: 'blur' })
    const onHidden = () => {
      if (document.hidden) session.input({ type: 'abort', reason: 'hidden' })
    }
    const onOther = (event: globalThis.PointerEvent) => session.input({ type: 'other-pointer', pointerId: event.pointerId })
    document.addEventListener('keydown', onKey, true)
    document.addEventListener('pointerdown', onOther, true)
    document.addEventListener('visibilitychange', onHidden)
    window.addEventListener('blur', onBlur)
    cleanup.current = () => {
      document.removeEventListener('keydown', onKey, true)
      document.removeEventListener('pointerdown', onOther, true)
      document.removeEventListener('visibilitychange', onHidden)
      window.removeEventListener('blur', onBlur)
    }
  }

  /** The handlers for an element. `contextFor` is asked when a pointer goes down, so it can read what was hit (the bar's body or one of its resize zones). */
  const dragProps = (contextFor: (event: PointerEvent<HTMLElement>) => C): PointerProps => ({
    onPointerDown: (event: PointerEvent<HTMLElement>) => {
      const session = getSession()
      const before = session.phase
      session.input({ type: 'down', pointerId: event.pointerId, pointerType: event.pointerType, isPrimary: event.isPrimary, button: event.button, at: { x: event.clientX, y: event.clientY } }, before === 'idle' ? contextFor(event) : undefined)
      if (before === 'idle' && session.phase === 'pressed') {
        try {
          event.currentTarget.setPointerCapture(event.pointerId)
        } catch {
          // A pointer that has already gone: the drag ends by itself with `pointerup` or `lostpointercapture`.
        }
        watchDocument(session)
      }
    },
    onPointerMove: (event: PointerEvent<HTMLElement>) => {
      sessionRef.current?.input({ type: 'move', pointerId: event.pointerId, at: { x: event.clientX, y: event.clientY } })
    },
    onPointerUp: (event: PointerEvent<HTMLElement>) => {
      sessionRef.current?.input({ type: 'up', pointerId: event.pointerId, at: { x: event.clientX, y: event.clientY } })
      try {
        if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId)
      } catch {
        // Nothing to release.
      }
    },
    onPointerCancel: (event: PointerEvent<HTMLElement>) => {
      sessionRef.current?.input({ type: 'abort', reason: 'pointercancel', pointerId: event.pointerId })
    },
    onLostPointerCapture: (event: PointerEvent<HTMLElement>) => {
      sessionRef.current?.input({ type: 'abort', reason: 'lost-capture', pointerId: event.pointerId })
    },
  })

  return { dragProps }
}
