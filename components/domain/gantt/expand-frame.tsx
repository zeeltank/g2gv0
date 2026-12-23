'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'
import { Maximize2, Minimize2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { CONTENT_ROOT, contentBoxOf, contentRootOf, type ContentBox } from './content-area'

/**
 * THE EXPAND TOGGLE OF A TIMELINE: the whole timeline covers the content area (everything below the app header, right of the sidebar), and goes back where it was.
 *
 * Why a portal into the page's body and not `position: fixed` where it stands: the shell's page box and the project page are container-query boxes (`@container`), and a container is a containing
 * block for fixed children, so a fixed timeline would be laid out against the page box and not the screen. A box in the body is not inside any of them.
 *
 * Why the chart is MOVED and not drawn twice: the timeline is rendered once, into a box (`host`) that this component makes and carries between two places, the slot in the page and the cover. A
 * second mount would start a new controller, and with it lose a move that is still being saved, a conflict that is waiting for "Use mine / Keep theirs", the folded groups, the selection and the
 * open popover. Moving a node keeps React's tree as it is; the browser forgets scroll offsets and focus of what is moved, so this component writes both back (the scroll offsets of the chart, and
 * focus on the toggle).
 *
 * While expanded: Escape or the same button goes back (Escape is left alone when a popover or a dialog took it, or a drag is under way: both ask for it first); the page behind is `inert` and the
 * body does not scroll; the cover follows the content area when the window or a banner changes its size. Everything under the shell's header and sidebar stays usable.
 */

export interface ExpandApi {
  expanded: boolean
  toggle: () => void
  /** Put on the toggle button as its `ref`: focus goes back to it after every move. */
  attachButton: (element: HTMLButtonElement | null) => void
}

/** The title of the button says what pressing it does now; the word on it stays "Expand" and `aria-pressed` says which way it is. */
const TITLE_OFF = 'Cover the whole content area with the timeline. Escape goes back.'
const TITLE_ON = 'Give the page back. Escape does the same.'

export function ExpandButton({ api }: { api: ExpandApi }) {
  const { expanded, toggle, attachButton } = api
  const Icon = expanded ? Minimize2 : Maximize2
  return (
    <Button ref={attachButton} type="button" variant="outline" aria-pressed={expanded} title={expanded ? TITLE_ON : TITLE_OFF} onClick={toggle} className={cn(expanded && 'bg-accent')}>
      <Icon className="size-4" strokeWidth={1.5} aria-hidden="true" />
      Expand
    </Button>
  )
}

/** The box the timeline is drawn in, in the page and in the cover: a bounded column when the timeline fills its parent, a plain block when it does not. */
const boxClass = (fill: boolean) => (fill ? 'flex min-h-0 min-w-0 flex-1 flex-col' : 'min-w-0')

export function ExpandFrame({ fill, children }: { fill: boolean; children: (api: ExpandApi) => ReactNode }) {
  const [expanded, setExpanded] = useState(false)
  const slot = useRef<HTMLDivElement>(null)
  const [button, setButton] = useState<HTMLButtonElement | null>(null)
  const [host, setHost] = useState<HTMLDivElement | null>(null)
  const [cover, setCover] = useState<HTMLDivElement | null>(null)
  const [box, setBox] = useState<ContentBox | null>(null)
  // How many times the person has asked for a move, and how many of those the chart has been moved for (and focus put back): a move that is not theirs (the first placement) takes nothing back.
  const [asked, setAsked] = useState(0)
  const answered = useRef(0)
  // Where the chart's scroller was last seen. The browser forgets a scroll offset when a node is moved, and by the time the move is made the old offsets can no longer be read, so they are kept as they change.
  const lastScroll = useRef<{ left: number; top: number } | null>(null)

  const set = useCallback((next: boolean) => {
    setAsked((count) => count + 1)
    setExpanded(next)
  }, [])
  const toggle = useCallback(() => set(!expanded), [set, expanded])

  useEffect(() => {
    if (host === null) return
    const onScroll = (event: Event) => {
      const target = event.target
      if (target instanceof HTMLElement && target.hasAttribute('data-gantt-scroller')) lastScroll.current = { left: target.scrollLeft, top: target.scrollTop }
    }
    // A scroll does not bubble, but it can be heard on the way down.
    host.addEventListener('scroll', onScroll, true)
    return () => host.removeEventListener('scroll', onScroll, true)
  }, [host])

  // The box the timeline lives in is made in the browser, and put in its slot before anything is drawn into it: a chart that is first drawn out of the page would measure nothing.
  useEffect(() => {
    const element = document.createElement('div')
    element.className = boxClass(fill)
    element.setAttribute('data-gantt-host', '')
    slot.current?.appendChild(element)
    let live = true
    queueMicrotask(() => {
      if (live) setHost(element)
    })
    return () => {
      live = false
      element.remove()
      setHost(null)
    }
  }, [fill])

  // Where the box is: the slot, or the cover. Scroll offsets and focus are put back after the move.
  useLayoutEffect(() => {
    if (host === null) return
    const target = expanded ? cover : slot.current
    if (target === null) return
    if (host.parentElement !== target) {
      target.appendChild(host)
      if (answered.current !== asked) {
        answered.current = asked
        const element = host.querySelector<HTMLElement>('[data-gantt-scroller]')
        if (element !== null && lastScroll.current !== null) {
          element.scrollLeft = lastScroll.current.left
          element.scrollTop = lastScroll.current.top
        }
        button?.focus()
      }
    }
  })

  // The cover follows the content area.
  useLayoutEffect(() => {
    if (!expanded) return
    const root = contentRootOf(slot.current) ?? document.querySelector<HTMLElement>(CONTENT_ROOT)
    if (root === null) return
    const measure = () => setBox(contentBoxOf(root))
    measure()
    window.addEventListener('resize', measure)
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure)
    observer?.observe(root)
    return () => {
      window.removeEventListener('resize', measure)
      observer?.disconnect()
    }
  }, [expanded])

  // Escape, the page behind, and the body.
  useEffect(() => {
    if (!expanded) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== 'Escape' || event.defaultPrevented) return
      // A drag under way takes Escape for itself (it cancels the drag); a popover or a dialog has already taken it (defaultPrevented).
      if (document.querySelector('[data-gantt][data-dragging="true"]') !== null) return
      event.preventDefault()
      set(false)
    }
    document.addEventListener('keydown', onKey)
    const page = document.querySelector<HTMLElement>(CONTENT_ROOT)
    page?.setAttribute('inert', '')
    const overflow = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    return () => {
      document.removeEventListener('keydown', onKey)
      page?.removeAttribute('inert')
      document.body.style.overflow = overflow
    }
  }, [expanded, set])

  const api: ExpandApi = { expanded, toggle, attachButton: setButton }
  return (
    <>
      <div ref={slot} className={boxClass(fill)} />
      {host !== null && createPortal(children(api), host)}
      {expanded &&
        createPortal(
          <div
            role="region"
            aria-label="Timeline, expanded"
            data-gantt-cover
            className="fixed z-40 flex flex-col bg-background p-3"
            style={box === null ? { inset: 0 } : { top: box.top, left: box.left, width: box.width, height: box.height }}
          >
            <div ref={setCover} className="flex min-h-0 min-w-0 flex-1 flex-col" />
          </div>,
          document.body,
        )}
    </>
  )
}
