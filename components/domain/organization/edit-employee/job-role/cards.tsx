'use client'

/**
 * The few pieces the Job role tab is drawn from, so one idea looks one way on both inner tabs: a card that folds open (closed until a person opens it), a small number card, a
 * thin bar, the seven-step level meter, and the info button that holds an explanation so it is not written on the card.
 *
 * Motion is small and always switched off for a person who asks for less of it: a card's body fades in, a chevron turns, a bar grows once. Each carries `motion-reduce:`.
 */

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { ChevronRight, Info } from 'lucide-react'
import { Popover, PopoverContainerContext, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'

/** True a moment after the piece first appears, so a bar or a meter can grow from empty to its value instead of being drawn full. */
export function useGrown(): boolean {
  const [grown, setGrown] = useState(false)
  useEffect(() => {
    const timer = setTimeout(() => setGrown(true), 60)
    return () => clearTimeout(timer)
  }, [])
  return grown
}

/**
 * A small info button; its text opens on a press or the keyboard and is not on the card until then. The popover is drawn inside the drawer's own dialog element (found from the
 * button), because a popover outside it fights the drawer's focus trap; focus stays on the button, since the text has nothing to type in.
 */
export function InfoTip({ label, children, className }: { label: string; children: ReactNode; className?: string }) {
  const button = useRef<HTMLButtonElement | null>(null)
  const [container, setContainer] = useState<HTMLElement | null>(null)

  useEffect(() => {
    setContainer((button.current?.closest('[role="dialog"]') as HTMLElement | null) ?? null)
  }, [])

  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          ref={button}
          type="button"
          aria-label={label}
          className={cn('inline-flex size-8 shrink-0 items-center justify-center rounded-full text-muted-foreground outline-none transition-colors hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring', className)}
        >
          <Info aria-hidden="true" className="size-4" />
        </button>
      </PopoverTrigger>
      <PopoverContainerContext.Provider value={container}>
        <PopoverContent align="end" className="w-72 space-y-2 text-xs text-foreground motion-reduce:animate-none" onOpenAutoFocus={(event) => event.preventDefault()}>
          {children}
        </PopoverContent>
      </PopoverContainerContext.Provider>
    </Popover>
  )
}

/**
 * A card that is closed until it is opened. The whole header is the button (name `title`, a short `summary` on the right, and anything `below` the name, such as a bar); an
 * `action` sits beside it, outside the button, so it stays a control of its own. The body is not built while the card is closed.
 */
export function Fold({ title, summary, below, action, open, onOpenChange, children, className }: {
  title: ReactNode
  summary?: ReactNode
  below?: ReactNode
  action?: ReactNode
  open: boolean
  onOpenChange: (open: boolean) => void
  children: ReactNode
  className?: string
}) {
  const panel = useId()

  return (
    <div className={cn('rounded-xl border border-border bg-card', className)}>
      <div className="flex items-start">
        <button
          type="button"
          aria-expanded={open}
          aria-controls={panel}
          onClick={() => onOpenChange(!open)}
          className="flex min-w-0 flex-1 items-start gap-3 rounded-xl px-4 py-3 text-left outline-none transition-colors hover:bg-muted/50 focus-visible:ring-2 focus-visible:ring-ring"
        >
          <ChevronRight
            aria-hidden="true"
            className={cn('mt-0.5 size-4 shrink-0 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-90')}
          />
          <span className="block min-w-0 flex-1 space-y-2">
            <span className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1">
              <span className="min-w-0 break-words text-sm font-medium text-foreground">{title}</span>
              {summary && <>{' '}<span className="text-xs text-muted-foreground">{summary}</span></>}
            </span>
            {below}
          </span>
        </button>
        {action && <div className="flex shrink-0 items-center py-2 pr-3">{action}</div>}
      </div>
      <div id={panel}>
        {open && <div className="animate-in fade-in-0 slide-in-from-top-1 border-t border-border px-4 py-3 duration-200 motion-reduce:animate-none">{children}</div>}
      </div>
    </div>
  )
}

/** One number with its name: a small card of the grid at the top of a part. */
export function Figure({ label, value, children, className }: { label: string; value: ReactNode; children?: ReactNode; className?: string }) {
  return (
    <div className={cn('min-w-0 rounded-lg border border-border bg-muted/30 p-3', className)}>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-1">
        <span className="block text-2xl font-medium tabular-nums text-foreground">{value}</span>
        {children && <div className="mt-2 text-xs text-muted-foreground">{children}</div>}
      </dd>
    </div>
  )
}

/** A thin bar for a share from 0 to 100. It grows from empty once, and says nothing to a screen reader: the words beside it carry the numbers. */
export function ShareBar({ percent }: { percent: number }) {
  const grown = useGrown()
  const width = Math.min(100, Math.max(0, percent))
  return (
    <span aria-hidden="true" className="block h-1.5 w-full overflow-hidden rounded-full bg-muted">
      <span
        data-percent={width}
        className="block h-full rounded-full bg-primary transition-[width] duration-700 ease-out motion-reduce:transition-none"
        style={{ width: `${grown ? width : 0}%` }}
      />
    </span>
  )
}

/** Seven steps, filled up to the person's level. It fills step by step once; its name for a screen reader is the level. */
export function LevelMeter({ level, steps = 7 }: { level: number | null; steps?: number }) {
  const grown = useGrown()
  return (
    <div role="img" aria-label={level === null ? 'No level set' : `Level ${level} of ${steps}`} className="flex gap-1.5">
      {Array.from({ length: steps }, (_, index) => (
        <span
          key={index}
          data-filled={level !== null && index < level ? 'true' : 'false'}
          className={cn(
            'h-2 flex-1 rounded-full bg-muted transition-colors duration-500 motion-reduce:transition-none',
            grown && level !== null && index < level && 'bg-primary',
          )}
          style={{ transitionDelay: `${index * 70}ms` }}
        />
      ))}
    </div>
  )
}
