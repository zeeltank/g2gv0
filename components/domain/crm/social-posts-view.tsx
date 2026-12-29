'use client'

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ExternalLink, Loader2, Plus } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import { getLaravelContext, isLaravelContextReady } from '@/lib/laravel-context'
import { ApiError } from '@/services/core'
import { socialService, type SocialAccount, type SocialPost, type SocialPostInput, type SocialStatus, type SocialTarget } from '@/services/social'

const STATUS: Record<SocialStatus, { label: string; variant: 'default' | 'active' | 'success' | 'inactive' }> = {
  draft: { label: 'Draft', variant: 'default' },
  pending_approval: { label: 'Waiting for approval', variant: 'active' },
  approved: { label: 'Approved', variant: 'active' },
  scheduled: { label: 'Scheduled', variant: 'active' },
  publishing: { label: 'Publishing', variant: 'active' },
  published: { label: 'Published', variant: 'success' },
  failed: { label: 'Failed', variant: 'inactive' },
  needs_check: { label: 'Needs checking', variant: 'inactive' },
}

const TARGET_STATUS: Record<SocialTarget['status'], string> = {
  pending: 'Not posted yet', publishing: 'Publishing', published: 'Published', failed: 'Failed', needs_check: 'Needs checking',
}

const PLATFORM = { facebook_page: 'Facebook', instagram_business: 'Instagram', linkedin: 'LinkedIn' } as const

const EVENT: Record<string, string> = {
  created: 'Created', edited: 'Edited', submitted: 'Submitted for approval', approved: 'Approved', rejected: 'Rejected', scheduled: 'Scheduled',
  unscheduled: 'Unscheduled', publish_now: 'Publish now', publish_started: 'Publishing started', published: 'Published', failed: 'Failed',
  retry: 'Retried', retry_later: 'Will try again', needs_check: 'Needs checking', approval_invalidated: 'Approval withdrawn',
  confirmed_published: 'Confirmed as posted', confirmed_not_published: 'Confirmed as not posted',
}

const when = (value: string | null) => (value ? new Date(value).toLocaleString() : '')

const errorText = (reason: unknown, fallback: string) => (reason instanceof Error && reason.message ? reason.message : fallback)

export function SocialPostsView() {
  const context = useMemo(() => getLaravelContext(), [])
  const [posts, setPosts] = useState<SocialPost[]>([])
  const [accounts, setAccounts] = useState<SocialAccount[]>([])
  const [me, setMe] = useState({ userId: 0, canDecide: false, secondApprover: false })
  const [status, setStatus] = useState<SocialStatus | ''>('')
  const [page, setPage] = useState(1)
  const [lastPage, setLastPage] = useState(1)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [denied, setDenied] = useState(false)
  const [open, setOpen] = useState<SocialPost | 'new' | null>(null)
  const [loaded, setLoaded] = useState(false)
  // Only the newest request may fill the list: an older answer arriving late would show another filter's posts.
  const request = useRef(0)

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
      setMe({ userId: mine.user_id, canDecide: mine.can_decide, secondApprover: mine.require_second_approver })
      setDenied(false)
    } catch (reason) {
      if (mineRequest !== request.current) return
      if (reason instanceof ApiError && reason.status === 403) setDenied(true)
      else setError(errorText(reason, 'Unable to load social posts.'))
    } finally {
      setLoading(false)
    }
  }, [context, status, page])

  useEffect(() => {
    queueMicrotask(() => { void load() })
  }, [load])

  const view = async (id: number) => {
    try {
      setOpen((await socialService.post(context, id)).data)
    } catch (reason) {
      setError(errorText(reason, 'Unable to open the post.'))
    }
  }

  if (denied) return <p className="p-6 text-sm text-muted-foreground">Your role does not have access to Social Posts.</p>

  const notReady = accounts.filter((account) => !account.ready)

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground">Social Posts</h1>
          <p className="text-sm text-muted-foreground">Facebook Page, Instagram and LinkedIn Page. Nothing is published without approval.</p>
        </div>
        <Button onClick={() => setOpen('new')}><Plus className="size-4" /> New post</Button>
      </div>

      {loaded && accounts.every((account) => !account.ready) && (
        <p className="rounded-lg border border-border bg-muted/40 p-3 text-sm">
          No account can publish yet. An administrator connects a Facebook Page, Instagram or LinkedIn account on the Connectors screen, then chooses “Enable publishing”.
        </p>
      )}
      {notReady.length > 0 && notReady.length < accounts.length && (
        <p className="text-xs text-muted-foreground">Publishing is not enabled for: {notReady.map((a) => a.account_name || a.name).join(', ')}.</p>
      )}

      <div className="flex flex-wrap gap-2" role="group" aria-label="Filter by status">
        {(['', ...Object.keys(STATUS)] as (SocialStatus | '')[]).map((key) => (
          <Button key={key || 'all'} size="sm" variant={status === key ? 'default' : 'outline'} aria-pressed={status === key}
            onClick={() => { setStatus(key); setPage(1) }}>
            {key ? STATUS[key].label : 'All'}
          </Button>
        ))}
      </div>

      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {loading ? (
        <Loader2 className="size-5 animate-spin text-muted-foreground" aria-label="Loading" />
      ) : posts.length === 0 ? (loaded && 
        <p className="text-sm text-muted-foreground">No posts here yet.</p>
      ) : (
        <ul className="divide-y divide-border rounded-xl border border-border">
          {posts.map((post) => (
            <li key={post.id}>
              <button type="button" onClick={() => void view(post.id)} className="flex w-full items-start justify-between gap-3 p-4 text-left hover:bg-muted/40">
                <span className="min-w-0">
                  <span className="line-clamp-2 text-sm text-foreground">{post.message}</span>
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
      {lastPage > 1 && (
        <div className="flex items-center justify-end gap-2 text-sm">
          <Button size="sm" variant="outline" disabled={page <= 1} onClick={() => setPage(page - 1)}>Previous</Button>
          <span>Page {page} of {lastPage}</span>
          <Button size="sm" variant="outline" disabled={page >= lastPage} onClick={() => setPage(page + 1)}>Next</Button>
        </div>
      )}

      {open && (
        <PostDialog
          key={open === 'new' ? 'new' : open.id}
          post={open === 'new' ? null : open}
          accounts={accounts}
          me={me}
          context={context}
          onClose={() => setOpen(null)}
          onChanged={(post) => { setOpen(post); void load() }}
          onStale={(post) => { if (post) setOpen(post); void load() }}
        />
      )}
    </div>
  )
}

function PostDialog({ post, accounts, me, context, onClose, onChanged, onStale }: {
  post: SocialPost | null
  accounts: SocialAccount[]
  me: { userId: number; canDecide: boolean; secondApprover: boolean }
  context: ReturnType<typeof getLaravelContext>
  onClose: () => void
  onChanged: (post: SocialPost | null) => void
  /** After a refused or failed action: show what the server holds now. */
  onStale: (post: SocialPost | null) => void
}) {
  // An account whose connector was removed has no checkbox, so it must not be sent either.
  const stillThere = (ids: number[]) => ids.filter((id) => accounts.some((account) => account.id === id))
  const removed = post?.targets.filter((t) => !accounts.some((account) => account.id === t.connector_id)) ?? []
  const [input, setInput] = useState<SocialPostInput>({
    message: post?.message ?? '', linkUrl: post?.link_url ?? '', connectorIds: stillThere(post?.targets.map((t) => t.connector_id) ?? []), image: null, removeImage: false,
  })
  const [fileKey, setFileKey] = useState(0)
  const [dirty, setDirty] = useState(removed.length > 0 && !!post && !post.targets.some((t) => ['publishing', 'published', 'needs_check'].includes(t.status)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [scheduleAt, setScheduleAt] = useState('')
  const [note, setNote] = useState('')
  const [links, setLinks] = useState<Record<number, string>>({})
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; run: () => void } | null>(null)

  const locked = !!post && (post.status === 'publishing' || post.targets.some((t) => ['publishing', 'published', 'needs_check'].includes(t.status)))
  const change = (patch: Partial<SocialPostInput>) => { setInput((current) => ({ ...current, ...patch })); setDirty(true) }
  const ownPost = me.secondApprover && post?.created_by === me.userId
  const frozen = locked || busy

  const run = async (work: () => Promise<{ data: SocialPost } | { status: number }>, fallback: string) => {
    setBusy(true)
    setError('')
    try {
      const response = await work()
      setConfirm(null)
      setDirty(false)
      onChanged('data' in response ? response.data : null)
      if ('data' in response) {
        setInput((current) => ({ ...current, image: null, removeImage: false, connectorIds: stillThere(response.data.targets.map((t) => t.connector_id)) }))
        setFileKey((key) => key + 1)
      }
    } catch (reason) {
      setConfirm(null)
      setError(errorText(reason, fallback))
      // Somebody else may have acted, or the request timed out while the server carried on. Typed changes stay in the form.
      if (post) onStale(await socialService.post(context, post.id).then((r) => r.data).catch(() => null))
    } finally {
      setBusy(false)
    }
  }

  const save = () => run(() => (post ? socialService.update(context, post.id, input) : socialService.create(context, input)), 'Could not save the post.')

  return (
    <Dialog open onOpenChange={(next) => { if (!next && !busy) onClose() }}>
      <DialogContent className="flex max-h-[90vh] flex-col overflow-hidden sm:max-w-2xl">
        <DialogHeader className="shrink-0">
          <DialogTitle>{post ? STATUS[post.status].label : 'New post'}</DialogTitle>
          <DialogDescription>
            {locked ? 'This post has reached an account, so it can no longer be changed.'
              : post && ['approved', 'scheduled'].includes(post.status) ? 'Saving a change withdraws the approval.'
                : 'Save a draft, then submit it for approval.'}
          </DialogDescription>
        </DialogHeader>

        <div className="min-h-0 flex-1 space-y-4 overflow-y-auto px-1">
          {post?.decision_note && post.status === 'draft' && <p className="rounded-lg border border-border bg-muted/40 p-2 text-sm">Rejected: {post.decision_note}</p>}

          {post?.scheduled_for && <p className="text-sm">Scheduled for {when(post.scheduled_for)}</p>}
          {removed.length > 0 && (
            <p className="text-sm text-destructive">No longer connected: {removed.map((t) => `${PLATFORM[t.platform]} ${t.account_name ?? ''}`).join(', ')}. Choose an account and save.</p>
          )}

          <fieldset className="space-y-1">
            <legend className="text-sm font-medium">Post to</legend>
            {accounts.length === 0 && <p className="text-sm text-muted-foreground">No Facebook Page, Instagram or LinkedIn account is connected.</p>}
            {accounts.map((account) => (
              <label key={account.id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" disabled={frozen} checked={input.connectorIds.includes(account.id)}
                  onChange={(e) => change({ connectorIds: e.target.checked ? [...input.connectorIds, account.id] : input.connectorIds.filter((id) => id !== account.id) })} />
                {PLATFORM[account.platform]}: {account.account_name || account.name}
                {!account.ready && <span className="text-xs text-muted-foreground">(publishing not enabled)</span>}
              </label>
            ))}
          </fieldset>

          <label className="block space-y-1.5 text-sm font-medium">
            Text
            <Textarea rows={6} maxLength={2200} disabled={frozen} value={input.message} onChange={(e) => change({ message: e.target.value })} />
          </label>
          <label className="block space-y-1.5 text-sm font-medium">
            Link (optional)
            <Input type="url" placeholder="https://" disabled={frozen} value={input.linkUrl} onChange={(e) => change({ linkUrl: e.target.value })} />
          </label>
          <div className="space-y-1.5 text-sm">
            <p className="font-medium">Image (JPEG or PNG; Instagram needs a JPEG)</p>
            {post?.image_url && !input.removeImage && !input.image && (
              <img src={post.image_url} alt="Image of this post" className="max-h-48 rounded-lg border border-border" />
            )}
            {!locked && <Input key={fileKey} disabled={busy} type="file" accept="image/jpeg,image/png" aria-label="Choose an image" onChange={(e) => change({ image: e.target.files?.[0] ?? null, removeImage: false })} />}
            {!locked && post?.image_url && !input.removeImage && (
              <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { change({ removeImage: true, image: null }); setFileKey((key) => key + 1) }}>Remove image</Button>
            )}
          </div>

          {post && (
            <div className="space-y-2">
              <p className="text-sm font-medium">Accounts</p>
              {post.targets.map((target) => (
                <div key={target.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
                  <p className="flex flex-wrap items-center justify-between gap-2">
                    <span>{PLATFORM[target.platform]}: {target.account_name}</span>
                    <span className="text-muted-foreground">{TARGET_STATUS[target.status]}{target.published_at ? ` · ${when(target.published_at)}` : ''}</span>
                  </p>
                  {target.permalink && (
                    <a href={target.permalink} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">
                      View post <ExternalLink className="size-3" />
                    </a>
                  )}
                  {target.error && <p className="text-destructive">{target.error}</p>}
                  {me.canDecide && target.status === 'failed' && (
                    <Button size="sm" variant="outline" disabled={busy || dirty} onClick={() => void run(() => socialService.retry(context, post.id, target.id), 'Retry failed.')}>Retry</Button>
                  )}
                  {me.canDecide && target.status === 'needs_check' && (
                    <div className="space-y-2">
                      <p>Open the account and look. Is this post there?</p>
                      <div className="flex flex-wrap gap-2">
                        <Input className="min-w-48 flex-1" type="url" placeholder="Link of the post" aria-label="Link of the post" value={links[target.id] ?? ''}
                          onChange={(e) => setLinks((current) => ({ ...current, [target.id]: e.target.value }))} />
                        <Button size="sm" disabled={busy || !links[target.id]}
                          onClick={() => void run(() => socialService.resolve(context, post.id, target.id, { result: 'published', permalink: links[target.id] }), 'Could not save that.')}>
                          Yes, it is there
                        </Button>
                        <Button size="sm" variant="outline" disabled={busy}
                          onClick={() => setConfirm({
                            title: 'It is not on the account?',
                            description: 'If it is in fact there, retrying will post it a second time.',
                            label: 'I checked, it is not there',
                            run: () => void run(() => socialService.resolve(context, post.id, target.id, { result: 'not_published', confirm: true }), 'Could not save that.'),
                          })}>
                          No
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}

          {post?.events && post.events.length > 0 && (
            <div className="space-y-1">
              <p className="text-sm font-medium">History</p>
              <ul className="space-y-1 text-xs text-muted-foreground">
                {post.events.map((event, index) => (
                  <li key={index} className="break-words">
                    {when(event.at)} · {EVENT[event.action] ?? event.action}{event.by ? ` by ${event.by}` : ''}{event.detail ? ` — ${event.action === 'scheduled' ? when(event.detail) : event.detail}` : ''}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        <div className="shrink-0 space-y-2 border-t border-border pt-3">
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          {me.canDecide && ownPost && post?.status === 'pending_approval' && <p className="text-xs text-muted-foreground">Another administrator must approve a post you wrote.</p>}
          {post && dirty && <p className="text-xs text-muted-foreground">Save your changes before doing anything else with this post.</p>}

          {me.canDecide && post?.status === 'pending_approval' && !dirty && (
            <div className="flex flex-wrap gap-2">
              <Input className="min-w-48 flex-1" placeholder="Reason, if rejecting" aria-label="Reason for rejecting" value={note} onChange={(e) => setNote(e.target.value)} />
              <Button variant="outline" disabled={busy || note.trim().length < 3} onClick={() => void run(() => socialService.act(context, post.id, 'reject', { note }), 'Could not reject.')}>Reject</Button>
              <Button disabled={busy || ownPost}
                onClick={() => void run(() => socialService.act(context, post.id, 'approve', { content_hash: post.content_hash }), 'Could not approve.')}>
                Approve
              </Button>
            </div>
          )}

          {me.canDecide && post && ['approved', 'scheduled'].includes(post.status) && !dirty && (
            <div className="flex flex-wrap items-center gap-2">
              <Input className="w-auto" type="datetime-local" aria-label="Publish at" value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
              <Button variant="outline" disabled={busy || !scheduleAt}
                onClick={() => void run(() => socialService.act(context, post.id, 'schedule', { scheduled_for: new Date(scheduleAt).toISOString() }), 'Could not schedule.')}>
                Schedule
              </Button>
              {post.status === 'scheduled' && (
                <Button variant="outline" disabled={busy} onClick={() => void run(() => socialService.act(context, post.id, 'unschedule'), 'Could not unschedule.')}>Unschedule</Button>
              )}
              <Button disabled={busy}
                onClick={() => setConfirm({
                  title: 'Publish now?',
                  description: `This will be public at once on: ${post.targets.map((t) => `${PLATFORM[t.platform]} ${t.account_name ?? ''}`).join(', ')}.`,
                  label: 'Publish',
                  run: () => void run(() => socialService.act(context, post.id, 'publish'), 'Could not publish.'),
                })}>
                Publish now
              </Button>
            </div>
          )}

          <div className="flex flex-wrap justify-end gap-2">
            {post?.deletable && !locked && (
              <Button variant="outline" className="mr-auto text-destructive" disabled={busy}
                onClick={() => setConfirm({
                  title: 'Delete this post?', description: 'It and its history are removed for good.', label: 'Delete',
                  run: () => void run(() => socialService.remove(context, post.id), 'Could not delete.'),
                })}>
                Delete
              </Button>
            )}
            {!locked && <Button variant="outline" disabled={busy || !input.message.trim() || (!!post && !dirty)} onClick={() => void save()}>{busy ? 'Working…' : 'Save'}</Button>}
            {post?.status === 'draft' && (
              <Button disabled={busy || dirty} onClick={() => void run(() => socialService.act(context, post.id, 'submit'), 'Could not submit.')}>Submit for approval</Button>
            )}
          </div>
        </div>

        {confirm && (
          <ConfirmDialog open onOpenChange={(next) => { if (!next) setConfirm(null) }} title={confirm.title} description={confirm.description}
            confirmLabel={confirm.label} busy={busy} onConfirm={confirm.run} />
        )}
      </DialogContent>
    </Dialog>
  )
}
