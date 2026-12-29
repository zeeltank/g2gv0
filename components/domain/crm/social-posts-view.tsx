'use client'

import Link from 'next/link'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CalendarDays, List, Loader2, Plug } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { StatusBadge } from '@/components/ui/status-badge'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/core'
import { socialService, type SocialAccount, type SocialPost, type SocialStatus } from '@/services/social'
import { SocialPostCalendar } from './social-post-calendar'
import { SocialPostEditor, type EditorAction, type Me } from './social-post-editor'
import { errorText, PLATFORM, PlatformIcon, STATUS, when } from './social-post-meta'

const CONNECTORS_ROUTE = '/ingestion'

export function SocialPostsView() {
  const context = useMemo(() => getLaravelContext(), [])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [me, setMe] = useState<Me>({ userId: 0, canDecide: false, secondApprover: false, maxVideoMb: 0 })
  const [status, setStatus] = useState<SocialStatus | ''>('')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [denied, setDenied] = useState(false)
  const [open, setOpen] = useState<SocialPost | null>(null)
  const [openError, setOpenError] = useState('')
  const [dialogBusy, setDialogBusy] = useState(false)
  const [composerBusy, setComposerBusy] = useState(false)
  const [composerKey, setComposerKey] = useState(0)
  const [notice, setNotice] = useState<{ text: string; id: number } | null>(null)
  const [view, setView] = useState<'list' | 'calendar'>('list')
  const [version, setVersion] = useState(0)
  const [loaded, setLoaded] = useState(false)
  // Only the newest request may fill the list: an older answer arriving late would show another filter's posts.
  const request = useRef(0)
  const [openScheduleAt, setOpenScheduleAt] = useState('')

  const load = useCallback(async () => {
    if (!isLaravelContextReady(context)) { setError('Your ERP session is unavailable. Please sign in again.'); setLoading(false); return }
    const mineRequest = ++request.current
    setError('')
    try {
      const [list, mine] = await Promise.all([socialService.posts(context, status, page), socialService.accounts(context)])
      if (mineRequest !== request.current) return
      if (list.data.last_page >= 1 && page > list.data.last_page) { setPage(list.data.last_page); return }
      setLoaded(true)
      setPosts(list.data.items)
      setLastPage(list.data.last_page)
      setAccounts(mine.data)
      setMe({ userId: mine.user_id, canDecide: mine.can_decide, secondApprover: mine.require_second_approver, maxVideoMb: mine.max_video_mb ?? 0 })
      setDenied(false)
    } catch (reason) {
      if (mineRequest !== request.current) return
      if (reason instanceof ApiError && reason.status === 403) setDenied(true)
      else setError(errorText(reason, 'Unable to load social posts.'))
    } finally {
      setLoading(false)
    }
  }, [context, status, page])

  // `version` reloads with whatever filter is chosen when the action finishes, not when it began.
  useEffect(() => {
    queueMicrotask(() => { void load() })
  }, [load, version])

  const reload = () => setVersion((v) => v + 1)

  const show = (post: SocialPost, message = '', scheduleAt = '') => { setOpen(post); setOpenError(message); setOpenScheduleAt(scheduleAt) }

  const openPost = async (id: number) => {
    try {
      show((await socialService.post(context, id)).data)
    } catch (reason) {
      setError(errorText(reason, 'Unable to open the post.'))
    }
  }

  const composed = (post: SocialPost | null, action: EditorAction) => {
    setComposerKey((key) => key + 1)
    reload()
    if (!post) return
    // A saved draft, or one that did not get through, is opened so it can be followed up.
    if (action === 'saved' || post.status === 'failed' || post.status === 'needs_check') { setNotice(null); show(post); return }
    setNotice({
      id: post.id,
      text: action === 'submitted' ? 'Submitted for approval.'
        : post.media_type === 'video' && post.status === 'scheduled' && post.scheduled_for && new Date(post.scheduled_for).getTime() <= Date.now()
          ? 'The video will be uploaded to YouTube within a few minutes. Refresh the page to see the result.'
        : post.status === 'scheduled' && post.scheduled_for ? `Scheduled for ${when(post.scheduled_for)}.`
          : `Post is now: ${STATUS[post.status].label}.`,
    })
  }

  const composerFailed = (post: SocialPost | null, message: string, scheduleAt?: string) => {
    reload()
    if (!post) return
    setComposerKey((key) => key + 1)
    setNotice(null)
    show(post, message, scheduleAt)
  }

  if (denied) return <p className="p-6 text-sm text-muted-foreground">Your role does not have access to Social Posts.</p>

  const notReady = accounts.filter((account) => !account.ready)
  const locked = open && (open.status === 'publishing' || open.targets.some((t) => ['publishing', 'published', 'needs_check'].includes(t.status)))

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-foreground">Social Posts</h1>
        <p className="text-sm text-muted-foreground">Write once, post to Facebook, Instagram, LinkedIn and YouTube. Nothing is published without approval.</p>
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}

      <section aria-label="Connected accounts" className="space-y-2">
        <div className="flex flex-wrap items-center gap-2">
          <ul className="contents">
            {accounts.map((account) => (
              <li key={account.id} title={account.publish_error ?? undefined} className="flex items-center gap-2 rounded-full border border-border bg-card py-1 pl-3 pr-1 text-sm text-foreground">
                <PlatformIcon platform={account.platform} label />
                <span className="break-all">{account.account_name || account.name}</span>
                <StatusBadge size="sm" variant={account.ready ? 'success' : 'inactive'}>{account.ready ? 'Ready' : 'Not enabled'}</StatusBadge>
              </li>
            ))}
          </ul>
          <Button asChild size="sm" variant="outline">
            <Link href={CONNECTORS_ROUTE}><Plug /> {accounts.length === 0 ? 'Connect accounts' : 'Manage connections'}</Link>
          </Button>
        </div>
        {loaded && accounts.every((account) => !account.ready) && (
          <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
            No account can publish yet. An administrator connects a Facebook Page, Instagram, LinkedIn or YouTube account on the Connectors screen, then chooses “Enable publishing”.
          </p>
        )}
        {notReady.length > 0 && notReady.length < accounts.length && (
          <p className="text-xs text-muted-foreground">Publishing is not enabled for: {notReady.map((a) => `${PLATFORM[a.platform]} ${a.account_name || a.name}`).join(', ')}.</p>
        )}
      </section>

      <section aria-labelledby="social-compose" className="rounded-xl border border-border bg-card p-4 sm:p-5">
        <h2 id="social-compose" className="mb-3 text-base font-semibold text-foreground">Write a post</h2>
        {notice && (
          <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-muted/40 p-2 text-sm">
            <span>{notice.text}</span>
            <Button size="sm" variant="outline" disabled={composerBusy} onClick={() => void openPost(notice.id)}>View post</Button>
          </div>
        )}
        {loaded && (
          <SocialPostEditor key={composerKey} post={null} accounts={accounts} me={me} context={context}
            onChanged={composed} onStale={composerFailed} onBusy={setComposerBusy} />
        )}
        {!loaded && loading && <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />}
      </section>

      <section aria-labelledby="social-list" className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 id="social-list" className="text-base font-semibold text-foreground">Your posts</h2>
          <div className="flex gap-1" role="group" aria-label="View">
            <Button size="sm" variant={view === 'list' ? 'secondary' : 'ghost'} aria-pressed={view === 'list'} onClick={() => setView('list')}><List /> List</Button>
            <Button size="sm" variant={view === 'calendar' ? 'secondary' : 'ghost'} aria-pressed={view === 'calendar'} onClick={() => setView('calendar')}><CalendarDays /> Calendar</Button>
          </div>
        </div>

        {view === 'list' && (
          <div className="flex gap-1 overflow-x-auto border-b border-border" role="group" aria-label="Filter by status">
            {(['', ...Object.keys(STATUS)] as (SocialStatus | '')[]).map((key) => (
              <button key={key || 'all'} type="button" aria-pressed={status === key} onClick={() => { setStatus(key); setPage(1) }}
                className={cn('-mb-px shrink-0 border-b-2 px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50',
                  status === key ? 'border-primary font-medium text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                {key ? STATUS[key].label : 'All'}
              </button>
            ))}
          </div>
        )}

        {view === 'calendar' ? (
          <SocialPostCalendar context={context} version={version} disabled={composerBusy} onOpen={(id) => void openPost(id)} />
        ) : loading ? (
          <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
        ) : posts.length === 0 ? (loaded &&
          <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-muted-foreground">No posts here yet.</p>
        ) : (
          <ul className="divide-y divide-border overflow-hidden rounded-xl border border-border bg-card">
            {posts.map((post) => (
              <li key={post.id}>
                <button type="button" disabled={composerBusy} onClick={() => void openPost(post.id)}
                  className="flex w-full flex-wrap items-start justify-between gap-3 p-4 text-left hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50 disabled:opacity-50">
                  <span className="min-w-0 flex-1 basis-48">
                    <span className="line-clamp-2 break-words text-sm text-foreground">{post.message}</span>
                    <span className="mt-1 block text-xs text-muted-foreground">
                      {post.targets.map((t) => `${PLATFORM[t.platform]}: ${t.account_name ?? ''}`).join(' · ') || 'No account chosen'}
                      {post.scheduled_for ? ` · ${when(post.scheduled_for)}` : ''}
                    </span>
                  </span>
                  <StatusBadge variant={STATUS[post.status].variant}>{STATUS[post.status].label}</StatusBadge>
                </button>
              </li>
            ))}
          </ul>
        )}
        {view === 'list' && lastPage > 1 && (
          <div className="flex items-center justify-end gap-2 text-sm">
            <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
            <span>Page {page} of {lastPage}</span>
            <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
          </div>
        )}
      </section>

      {open && (
        <Dialog open onOpenChange={(next) => { if (!next && !dialogBusy) setOpen(null) }}>
          <DialogContent className="flex max-h-[90vh] w-[calc(100%-1rem)] flex-col overflow-hidden sm:max-w-4xl">
            <DialogHeader className="shrink-0">
              <DialogTitle>{STATUS[open.status].label}</DialogTitle>
              <DialogDescription>
                {locked ? 'This post has reached an account, so it can no longer be changed.'
                  : ['approved', 'scheduled'].includes(open.status) ? 'Saving a change withdraws the approval.'
                    : 'Change it, then save, submit or approve it.'}
              </DialogDescription>
            </DialogHeader>
            <SocialPostEditor
              key={open.id}
              inDialog
              post={open}
              accounts={accounts}
              me={me}
              context={context}
              initialError={openError} initialScheduleAt={openScheduleAt}
              onBusy={setDialogBusy}
              onChanged={(post) => { setOpen(post); setNotice(null); reload() }}
              onStale={(post) => { if (post) setOpen(post); reload() }}
            />
          </DialogContent>
        </Dialog>
      )}
    </div>
  )
}
