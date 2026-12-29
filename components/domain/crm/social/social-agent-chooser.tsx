'use client'

/**
 * The question "New post" asks once the agent is switched on: write it yourself (today's composer) or let the agent write it. A small popover that hangs from the New post button, not a
 * dialog: nothing in it needs the rest of the screen to stop. The two choices carry the same weight. Escape, or a click anywhere else, closes it and gives focus back to the button.
 *
 * The workspace owns what a choice does (it opens the composer or the agent screen); this file only asks.
 */
import { useEffect, useRef, type ReactNode } from 'react'
import { ImagePlus, PenLine } from 'lucide-react'
import { Popover, PopoverAnchor, PopoverContent } from '@/components/ui/popover'
import { useReturnFocus } from '@/hooks/use-return-focus'
import { cn } from '@/lib/utils'
import { EASE, FOCUS_RING } from './social-composer-tones'
import { formatWhen } from './social-platform'

export interface SocialAgentChooserProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** A day that was clicked on the calendar: it travels with either choice, and the question says so. */
  plannedFor: Date | null
  /** "Write it myself": the workspace opens the composer. */
  onWriteMyself: () => void
  /** "Let the agent write it": the workspace opens the agent screen. */
  onLetAgent: () => void
  /** The New post button the question hangs from. */
  children: ReactNode
}

const CHOICES = [
  { id: 'myself', Icon: PenLine, title: 'Write it myself', body: 'Open the composer and write the words yourself.' },
  { id: 'agent', Icon: ImagePlus, title: 'Let the agent write it', body: 'Say what the post is about. The agent writes it and makes the picture. You read it before it goes out.' },
] as const

export function SocialAgentChooser({ open, onOpenChange, plannedFor, onWriteMyself, onLetAgent, children }: SocialAgentChooserProps) {
  const anchor = useRef<HTMLSpanElement>(null)
  const { remember, onCloseAutoFocus } = useReturnFocus()

  // The button the question hangs from is where focus goes back to, however the question is closed.
  useEffect(() => {
    if (open) remember(anchor.current?.querySelector('button'))
  }, [open, remember])

  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverAnchor asChild>
        <span ref={anchor} className="inline-flex">{children}</span>
      </PopoverAnchor>
      <PopoverContent
        align="end"
        sideOffset={6}
        className="w-[22rem] p-1.5"
        aria-label="How do you want to write the post?"
        onCloseAutoFocus={onCloseAutoFocus}
        // A second press on the New post button closes the question; it must not close and open it again.
        onInteractOutside={(event) => { if (anchor.current?.contains(event.target as Node)) event.preventDefault() }}
      >
        {plannedFor && <p className="px-3 pb-1 pt-2 text-xs text-muted-foreground">{`The time you clicked, ${formatWhen(plannedFor)}, goes with either choice.`}</p>}
        <div role="group" aria-label="New post" className="space-y-0.5">
          {CHOICES.map(({ id, Icon, title, body }) => (
            <button
              key={id}
              type="button"
              onClick={id === 'myself' ? onWriteMyself : onLetAgent}
              className={cn('flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left hover:bg-accent', EASE, FOCUS_RING)}
            >
              <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <span className="min-w-0">
                <span className="block text-sm font-medium text-foreground">{title}</span>
                <span className="block text-xs text-muted-foreground">{body}</span>
              </span>
            </button>
          ))}
        </div>
      </PopoverContent>
    </Popover>
  )
}
