'use client'

/**
 * The agent's screen: the person says what the post is about, the agent writes it and makes the picture (and a short video if asked), and the person reads it, changes what they like and
 * chooses what happens next. It is an inline view in the workspace's main area, like the composer, never a dialog.
 *
 * Left: the form (product, words, accounts, picture, video, when, review, repeat every day). Right: the agent at work, then the post it wrote. The pieces: the controller hook (the form,
 * the run and the calls), the form, the progress track, the draft editor, the media block, the previews (the composer's own) and the bar with the one big button.
 * The exported name and these props are the contract with the workspace; `docs/agentic-crm/briefs/SOCIAL-AGENT-CONTRACT.md` holds the shapes of a run.
 */
import { useEffect, useLayoutEffect, useRef } from 'react'
import { ArrowLeft } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import type { LaravelContext } from '@/lib/laravel-context'
import { sentenceList } from '@/lib/social/composer-state'
import { scrollMainToTop } from '@/lib/social/scroll-top'
import type { SocialAccount, SocialLimits, SocialPost, SocialViewer } from '@/services/social'
import type { AgentOptions, DailyAgent } from '@/services/social/agent'
import { useAgentController } from './social-agent-controller'
import { AgentForm } from './social-agent-form'
import { AgentResult } from './social-agent-result'

export interface SocialAgentPanelProps {
  context: LaravelContext
  accounts: SocialAccount[]
  viewer: SocialViewer
  limits: SocialLimits
  /** What the agent offers (read once by the workspace, which only offers the agent when `enabled`). */
  options: AgentOptions
  /** For a post started from the calendar: the time that was clicked. It starts as the picked time. */
  initialPlannedFor?: Date | null
  /** Accounts to tick in a new post (the account filter the person already chose). */
  initialConnectorIds?: number[]
  /** The server made a post from the run (a draft, one waiting for approval, a scheduled or a published one). `message` says what happened, in plain words; the workspace shows it and leaves this screen. */
  onAccepted: (post: SocialPost, message: string) => void
  /** "Open in composer": the post was saved as a draft; the workspace opens it in the composer. */
  onOpenInComposer: (post: SocialPost) => void
  /** A daily agent was started; the workspace says so and leaves this screen. */
  onDailyStarted: (agent: DailyAgent) => void
  /** Leave and go back to where the person came from (the workspace has already asked about unsaved work). */
  onClose: () => void
  /** How often a working run is asked about, in milliseconds (3000). Only a test changes it. */
  pollMs?: number
}

export function SocialAgentPanel(props: SocialAgentPanelProps) {
  const c = useAgentController(props)
  const result = useRef<HTMLElement>(null)
  const started = c.steps !== null

  // In a single column the result starts below the form: when the agent starts to work, bring it into view (with two columns it already is).
  useEffect(() => {
    const box = result.current?.getBoundingClientRect()
    if (!started || !box || box.top <= window.innerHeight - 120) return
    const calm = typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
    result.current?.scrollIntoView({ behavior: calm ? 'auto' : 'smooth', block: 'start' })
  }, [started])

  // The shell's one scrolling content area is shared with the calendar and the composer (lib/social/scroll-top.ts): this screen opens at its top, and when it goes (Back, an accepted post,
  // "Open in composer", a daily agent started) the screen that takes over starts at its top too, not where this one was scrolled to. Before paint; it moves no focus.
  useLayoutEffect(() => {
    scrollMainToTop(result.current)
  }, [])
  useLayoutEffect(() => () => scrollMainToTop(), [])

  return (
    <div className="@container animate-in fade-in-0 slide-in-from-bottom-2 duration-200 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:animate-none">
      <div className="mx-auto w-full max-w-[75rem]">
        <header className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <Button type="button" variant="ghost" className="-ml-2 h-9 px-3" disabled={c.busy !== null} onClick={(event) => { c.returnFocus.remember(event.currentTarget); c.leave() }}>
            <ArrowLeft aria-hidden="true" />
            Back
          </Button>
          <h2 className="text-xl font-semibold text-foreground">New post by the agent</h2>
        </header>

        <div className="mt-5 grid grid-cols-1 gap-x-8 gap-y-8 @3xl:grid-cols-[minmax(20rem,27.5rem)_minmax(22rem,1fr)] @3xl:items-start">
          <AgentForm c={c} />
          <section ref={result} aria-label="What the agent wrote" className="min-w-0">
            <AgentResult c={c} />
          </section>
        </div>
      </div>

      <ConfirmDialog
        open={c.dialog === 'leave'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Leave without saving?"
        description="The post the agent wrote is not saved yet. If you leave now, you lose it, with any changes you made." confirmLabel="Leave without saving"
        onConfirm={() => { c.setDialog(null); c.onClose() }} onCloseAutoFocus={c.returnFocus.onCloseAutoFocus}
      />
      <ConfirmDialog
        open={c.dialog === 'publish'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Publish now?" tone="default"
        description={`This goes live at once on ${sentenceList(c.names)}.`} confirmLabel="Publish now"
        onConfirm={() => { if (c.primary) void c.accept(c.primary, 'primary') }} onCloseAutoFocus={c.returnFocus.onCloseAutoFocus}
      />
      <ConfirmDialog
        open={c.dialog === 'again'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Write it again?"
        description="The post you have now is lost, with any changes you made." confirmLabel="Write it again"
        onConfirm={c.confirmAgain} onCloseAutoFocus={c.returnFocus.onCloseAutoFocus}
      />
      <ConfirmDialog
        open={c.dialog === 'daily'} onOpenChange={(open) => { if (!open) c.setDialog(null) }} title="Start an agent that publishes by itself?" tone="default"
        description={c.dailyQuestion} confirmLabel="Start daily agent"
        onConfirm={c.confirmDaily} onCloseAutoFocus={c.returnFocus.onCloseAutoFocus}
      />
    </div>
  )
}
