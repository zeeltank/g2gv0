'use client'

/**
 * The Daily agents drawer: the agents that write and prepare a post every day for chosen products, with their latest result and a history. It slides in from the right over the
 * calendar or the list, like the post drawer, so nothing the person was looking at is lost. By default what an agent writes waits for a person to approve it; the one that does
 * not says so in its row. Nothing here creates an agent: that is done from the agent panel, with "Repeat every day".
 *
 * Mounted open; it asks the workspace to close it (`onClose`) after the sheet has slid away.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import { DRAWER_INTRO, DRAWER_TITLE, EMPTY_TEXT, EMPTY_TITLE, LIST_FAILED, NO_ACCESS, REFRESH_FAILED } from '@/lib/social/agent-daily-model'
import { cn } from '@/lib/utils'
import type { SocialAccount, SocialViewer } from '@/services/social'
import { SocialAgentDailyRow } from './social-agent-daily-row'
import { TONE_BOX } from './social-composer-tones'
import { SocialWorkspaceToast, useWorkspaceToast } from './social-workspace-toast'
import { useDailyAgents, useProductLabels } from './use-daily-agents'

export interface SocialAgentDailyProps {
  context: LaravelContext
  accounts: SocialAccount[]
  viewer: SocialViewer
  onClose: () => void
  /** Open a post the agent made (the workspace opens its drawer). */
  onOpenPost?: (postId: number) => void
}

/** The sheet, re-timed to the module's one curve and 240 ms (150 ms out); with reduced motion it simply appears. About 560 px wide. */
const SHEET_CLASS = 'flex w-full flex-col gap-0 p-0 sm:max-w-[35rem] data-[state=open]:duration-[240ms] data-[state=closed]:duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none'
/** The sheet takes 150 ms to slide away: the workspace is told after that, so the slide is seen. */
const CLOSE_MS = 160
const ALERT_BOX = cn('rounded-lg border text-sm text-foreground', TONE_BOX.error)

function LoadingRows() {
  return (
    <div aria-busy="true">
      <p role="status" className="sr-only">Reading the daily agents…</p>
      <div className="space-y-6" aria-hidden="true">
        {[0, 1].map((row) => (
          <div key={row} className="space-y-2.5">
            <Skeleton className="h-4 w-1/2 motion-reduce:animate-none" />
            <Skeleton className="h-3 w-full motion-reduce:animate-none" />
            <Skeleton className="h-3 w-3/4 motion-reduce:animate-none" />
            <Skeleton className="h-8 w-2/3 motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    </div>
  )
}

export default function SocialAgentDaily({ context, accounts, onClose, onOpenPost }: SocialAgentDailyProps) {
  const [open, setOpen] = useState(true)
  const list = useDailyAgents(context)
  const labels = useProductLabels(context)
  const { toast, notify, dismiss } = useWorkspaceToast()
  const body = useRef<HTMLDivElement>(null)
  const closeTimer = useRef<number | undefined>(undefined)
  const [removals, setRemovals] = useState(0)
  const { remember, onCloseAutoFocus } = useReturnFocus()
  /** A post is being opened over this drawer: the post drawer has the focus now, and the one close that follows must not take it back to the opening button. */
  const handedOver = useRef(false)

  // Whatever has focus when the drawer opens is what opened it (the workspace's button): it gets focus back when the drawer closes. Runs before the sheet moves focus inside.
  useEffect(() => {
    remember()
  }, [remember])
  useEffect(() => () => window.clearTimeout(closeTimer.current), [])
  // The row that had focus is gone with the agent it showed: focus goes to the drawer's own body, not to the top of the page.
  useEffect(() => {
    if (removals > 0) body.current?.focus()
  }, [removals])

  const close = useCallback(() => {
    setOpen(false)
    window.clearTimeout(closeTimer.current)
    closeTimer.current = window.setTimeout(onClose, CLOSE_MS)
  }, [onClose])
  const removed = useCallback(() => setRemovals((count) => count + 1), [])
  const openPost = useCallback((postId: number) => {
    handedOver.current = true
    onOpenPost?.(postId)
  }, [onOpenPost])
  const giveFocusBack = useCallback((event: Event) => {
    if (handedOver.current) {
      handedOver.current = false
      return
    }
    onCloseAutoFocus(event)
  }, [onCloseAutoFocus])

  const agents = list.agents
  return (
    <Sheet open={open} onOpenChange={(next) => { if (!next) close() }}>
      <SheetContent
        side="right"
        className={SHEET_CLASS}
        // Focus starts inside the drawer but on nothing in particular: the close button is not a good first stop and a ring on it looks like an error.
        onOpenAutoFocus={(event) => { event.preventDefault(); body.current?.focus() }}
        onCloseAutoFocus={giveFocusBack}
      >
        <SheetHeader className="mb-0 gap-2 border-b border-border px-5 pb-4 pr-14 pt-5">
          <SheetTitle className="text-base leading-snug">{DRAWER_TITLE}</SheetTitle>
          <SheetDescription>{DRAWER_INTRO}</SheetDescription>
        </SheetHeader>

        <div ref={body} tabIndex={-1} aria-busy={list.phase === 'loading'} className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-5 focus:outline-none">
          {list.phase === 'loading' && <LoadingRows />}

          {list.phase === 'denied' && <p role="alert" className={`${ALERT_BOX} px-3 py-2`}>{NO_ACCESS}</p>}

          {list.phase === 'error' && (
            <div role="alert" className={`${ALERT_BOX} space-y-3 p-4`}>
              <p className="font-medium">{LIST_FAILED}</p>
              {list.error && list.error !== LIST_FAILED && <p className="text-muted-foreground">{list.error}</p>}
              <Button type="button" size="lg" variant="outline" onClick={() => void list.retry()}>Try again</Button>
            </div>
          )}

          {list.phase === 'ready' && agents && (
            <>
              {list.error && (
                <div role="alert" className={`${ALERT_BOX} mb-5 flex flex-wrap items-center justify-between gap-2 px-3 py-2`}>
                  <span className="min-w-0 break-words">{`${REFRESH_FAILED} ${list.error}`}</span>
                  <Button type="button" size="sm" variant="outline" onClick={() => void list.retry()}>Try again</Button>
                </div>
              )}
              {agents.length === 0 ? (
                <div className="space-y-1.5">
                  <h3 className="text-sm font-semibold text-foreground">{EMPTY_TITLE}</h3>
                  <p className="text-sm text-muted-foreground">{EMPTY_TEXT}</p>
                </div>
              ) : (
                <ul aria-label="Agents" className="divide-y divide-border">
                  {agents.map((agent) => (
                    <SocialAgentDailyRow
                      key={agent.id}
                      agent={agent}
                      context={context}
                      accounts={accounts}
                      labels={labels}
                      list={list}
                      now={list.readAt ?? new Date(0)}
                      notify={notify}
                      onRemoved={removed}
                      onOpenPost={onOpenPost ? openPost : undefined}
                    />
                  ))}
                </ul>
              )}
            </>
          )}
        </div>

        <SocialWorkspaceToast toast={toast} onDismiss={dismiss} />
      </SheetContent>
    </Sheet>
  )
}
