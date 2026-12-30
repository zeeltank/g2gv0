'use client'

/**
 * The post drawer: where "what happened to my post" is answered. It slides in from the right over the calendar or the list, so nothing the person was looking at is lost, and shows the
 * words, where each account stands (the delivery tracks), what is possible next, and the history. It is opened by clicking a post anywhere, and the post is always read fresh from the
 * server first: an approval covers exactly the words that were read, so the screen must not act on a copy that may be old.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { Lock } from 'lucide-react'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { Skeleton } from '@/components/ui/skeleton'
import { ErrorState } from '@/components/ui/error-state'
import { useReturnFocus } from '@/hooks/use-return-focus'
import type { LaravelContext } from '@/lib/laravel-context'
import { timeSentence } from '@/lib/social/calendar-model'
import { removeConfirm, removedMessage } from '@/lib/social/remote-actions'
import { drawerOffer, sentMessage } from '@/lib/social/workspace-actions'
import { socialService, type SocialAccount, type SocialCalendarItem, type SocialPost, type SocialTarget, type SocialViewer } from '@/services/social'
import { SocialDrawerFooter, SocialDrawerNextStep, type ConfirmSpec } from './social-drawer-actions'
import { SocialDrawerContent } from './social-drawer-content'
import { SocialDrawerHistory } from './social-drawer-history'
import { SocialDrawerLiveEdit } from './social-drawer-live'
import { useDrawerPost } from './social-drawer-state'
import { SocialDrawerTrack } from './social-drawer-track'
import { StatusChip, formatWhen, postTime } from './social-platform'

/** The sheet, re-timed to the module's one curve and 240 ms; with reduced motion it simply appears. */
const SHEET_CLASS = 'flex w-full flex-col gap-0 p-0 sm:max-w-xl data-[state=open]:duration-[240ms] data-[state=closed]:duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:data-[state=open]:animate-none motion-reduce:data-[state=closed]:animate-none'

interface Props {
  postId: number | null
  /** What the list or the calendar already knows: shown straight away while the full post is read. */
  preview: SocialPost | SocialCalendarItem | null
  context: LaravelContext
  viewer: SocialViewer
  accounts: readonly SocialAccount[]
  now: Date
  onClose: () => void
  /** The server accepted a change, or the post was read again: the lists should look again. `null` after a delete. */
  onChanged: (post: SocialPost | null) => void
  onEdit: (post: SocialPost) => void
  onDuplicate: (post: SocialPost) => void
  onNotify: (message: string, tone?: 'success' | 'error') => void
  /** The element that should get focus back when the drawer closes (the chip or the row that opened it). */
  restoreFocus: () => HTMLElement | null
}

function asPost(preview: Props['preview']): SocialPost | null {
  if (!preview) return null
  return { ...preview, events: undefined, content_hash: null }
}

export function SocialPostDrawer({ postId, preview, context, viewer, accounts, now, onClose, onChanged, onEdit, onDuplicate, onNotify, restoreFocus }: Props) {
  const [confirm, setConfirm] = useState<ConfirmSpec | null>(null)
  const body = useRef<HTMLDivElement>(null)
  const problem = useRef<HTMLParagraphElement>(null)
  const returnFocus = useReturnFocus()
  const notify = useCallback((message: string) => onNotify(message, 'success'), [onNotify])
  const gone = useCallback(() => {
    onNotify('That post no longer exists.', 'error')
    onClose()
  }, [onClose, onNotify])
  const state = useDrawerPost(context, postId, { onChanged, onNotify: notify, onGone: gone })
  const fresh = state.post !== null && state.post.id === postId
  const post = fresh ? state.post : asPost(preview)
  const { busy, run } = state

  // A refusal is shown at the top of the body: bring it into view, whichever account's button the person pressed further down.
  useEffect(() => {
    if (state.actionError) problem.current?.scrollIntoView?.({ block: 'nearest' })
  }, [state.actionError])

  // Every question remembers the button that asked it (the one with focus when no button is given), so Cancel and Escape put focus back there.
  const ask = (spec: ConfirmSpec, opener?: Element | null) => {
    returnFocus.remember(opener)
    setConfirm(spec)
  }
  const retry = (target: SocialTarget) => {
    if (post) void run(() => socialService.retry(context, post.id, target.id), (sent) => sentMessage(sent, 'Trying again.'), 'The account could not be tried again.')
  }
  const resolve = (target: SocialTarget, result: { result: 'published'; permalink: string } | { result: 'not_published' }) => {
    if (!post) return
    if (result.result === 'published') {
      void run(() => socialService.resolve(context, post.id, target.id, result), 'Marked as live.', 'That could not be saved.')
      return
    }
    ask({
      title: 'It is not on the account?',
      description: 'If it is in fact there, trying again will post it a second time. Only say no after you have looked.',
      label: 'I checked, it is not there',
      run: () => void run(() => socialService.resolve(context, post.id, target.id, { result: 'not_published', confirm: true }), 'Marked as not posted. You can try again.', 'That could not be saved.'),
    })
  }
  const askRemove = (target: SocialTarget, opener: Element | null) => {
    if (!post) return
    // The account's button goes away once the post is deleted from it, so on success focus moves to the drawer's body instead of being lost.
    ask({
      ...removeConfirm(target),
      tone: 'destructive',
      run: () => void run(() => socialService.removeTarget(context, post.id, target.id), removedMessage(target), 'The post could not be deleted from the account.').then((done) => { if (done) body.current?.focus() }),
    }, opener)
  }
  const askDelete = () => {
    if (!post) return
    ask({
      title: 'Delete this post?',
      description: 'It and its history are removed for good.',
      label: 'Delete',
      run: () => void run(() => socialService.remove(context, post.id), 'Post deleted.', 'The post could not be deleted.').then((done) => { if (done) onClose() }),
    })
  }

  const offer = post ? drawerOffer(post, viewer) : null
  const { at, kind } = post ? postTime(post) : { at: null, kind: 'none' as const }
  const title = post ? timeSentence(post.status, kind, at) : 'Opening the post…'

  return (
    <Sheet open={postId !== null} onOpenChange={(next) => { if (!next) onClose() }}>
      <SheetContent
        side="right"
        className={SHEET_CLASS}
        onInteractOutside={(event) => { if (busy) event.preventDefault() }}
        // Focus starts inside the drawer but on nothing in particular: the close button is not a good first stop and a ring on it looks like an error.
        onOpenAutoFocus={(event) => { event.preventDefault(); body.current?.focus() }}
        onCloseAutoFocus={(event) => {
          const target = restoreFocus()
          if (target) { event.preventDefault(); target.focus() }
        }}
      >
        <SheetHeader className="mb-0 gap-2 border-b border-border px-5 pb-4 pr-14 pt-5">
          {post ? (
            <div className="flex flex-wrap items-center gap-2">
              <StatusChip status={post.status} size="lg" />
              {post.locked && post.status !== 'publishing' && (
                <span className="inline-flex items-center gap-1 text-xs text-muted-foreground"><Lock className="size-3.5" aria-hidden="true" />It has reached an account, so it cannot be changed</span>
              )}
            </div>
          ) : (
            <Skeleton className="h-7 w-32" />
          )}
          <SheetTitle className="text-base leading-snug">{title}</SheetTitle>
          <SheetDescription>
            {post
              ? <>Written by {post.created_by_name ?? 'someone'}{post.approved_by_name ? ` · Approved by ${post.approved_by_name}${post.approved_at ? ` on ${formatWhen(post.approved_at, { zone: true })}` : ''}` : ''}</>
              : 'One moment.'}
          </SheetDescription>
        </SheetHeader>

        <div ref={body} tabIndex={-1} className="min-h-0 flex-1 space-y-7 overflow-y-auto px-5 py-5 focus:outline-none">
          {state.loadError && !post && <ErrorState title="The post could not be opened" description={state.loadError} />}
          {!post && !state.loadError && (
            <div className="space-y-3" aria-hidden="true">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-5/6" />
              <Skeleton className="h-24 w-full" />
            </div>
          )}
          {post && (
            <>
              <SocialDrawerContent post={post} />

              {state.actionError && (
                <p ref={problem} role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-foreground">{state.actionError}</p>
              )}

              {fresh ? (
                <SocialDrawerNextStep key={`${post.id}-${post.status}-${post.scheduled_for}-${post.planned_for}`} post={post} viewer={viewer} context={context} now={now} busy={busy} run={run} ask={ask} />
              ) : (
                <div className="space-y-2" aria-hidden="true"><Skeleton className="h-4 w-40" /><Skeleton className="h-9 w-56" /></div>
              )}

              {fresh && offer?.editLive && <SocialDrawerLiveEdit key={post.id} post={post} accounts={accounts} context={context} busy={busy} run={run} />}

              <section aria-label="Where it goes" className="space-y-3">
                <h3 className="text-sm font-semibold text-foreground">Where it goes</h3>
                {post.targets.length === 0 ? (
                  <p className="text-sm text-muted-foreground">No account is chosen yet. Edit the post to choose where it goes.</p>
                ) : (
                  <ul className="space-y-3">
                    {post.targets.map((target) => (
                      <SocialDrawerTrack
                        key={target.id}
                        post={post}
                        target={target}
                        accounts={accounts}
                        canDecide={viewer.canDecide}
                        busy={busy}
                        now={now}
                        onEdit={offer?.edit ? () => onEdit(post) : null}
                        onRetry={retry}
                        onRemove={askRemove}
                        onResolve={resolve}
                      />
                    ))}
                  </ul>
                )}
              </section>

              <section aria-label="History" className="space-y-3">
                <h3 className="text-sm font-semibold text-foreground">History</h3>
                <SocialDrawerHistory post={post} loading={!fresh} />
              </section>
            </>
          )}
        </div>

        {post && fresh && (
          <SocialDrawerFooter post={post} viewer={viewer} busy={busy} onEdit={() => onEdit(post)} onDuplicate={() => onDuplicate(post)} onDelete={askDelete} />
        )}

        {confirm && (
          <ConfirmDialog
            open
            onOpenChange={(next) => { if (!next) setConfirm(null) }}
            title={confirm.title}
            description={confirm.description}
            confirmLabel={confirm.label}
            tone={confirm.tone}
            busy={busy}
            onCloseAutoFocus={returnFocus.onCloseAutoFocus}
            onConfirm={() => { const spec = confirm; setConfirm(null); spec.run() }}
          />
        )}
      </SheetContent>
    </Sheet>
  )
}
