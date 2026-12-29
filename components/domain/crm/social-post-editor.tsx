'use client'

import { useEffect, useId, useState, type ReactNode } from 'react'
import { ExternalLink } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { ConfirmDialog } from '@/components/ui/confirm-dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import type { LaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { ApiError } from '@/services/core'
import { socialService, type SocialAccount, type SocialPost, type SocialPostInput } from '@/services/social'
import { errorText, PLATFORM, PlatformIcon, TARGET_STATUS, when } from './social-post-meta'
import { SocialPostPreview, type PreviewMedia } from './social-post-preview'

const EVENT: Record<string, string> = {
  created: 'Created', edited: 'Edited', submitted: 'Submitted for approval', approved: 'Approved', rejected: 'Rejected', scheduled: 'Scheduled',
  unscheduled: 'Unscheduled', publish_now: 'Publish now', publish_started: 'Publishing started', published: 'Published', failed: 'Failed',
  retry: 'Retried', retry_later: 'Will try again', needs_check: 'Needs checking', approval_invalidated: 'Approval withdrawn',
  confirmed_published: 'Confirmed as posted', confirmed_not_published: 'Confirmed as not posted',
}

export type EditorAction = 'saved' | 'submitted' | 'approved' | 'deleted' | 'other'

export interface Me {
  userId: number
  canDecide: boolean
  secondApprover: boolean
  maxVideoMb: number
}

/** `datetime-local` wants local time without a zone. */
const localInput = (value: string | null | undefined) => {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime()) || date.getTime() <= Date.now()) return ''
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000).toISOString().slice(0, 16)
}

const hasPassed = (iso: string) => new Date(iso).getTime() <= Date.now()

/** A local address for a chosen file, so it can be previewed before it is uploaded. */
function useObjectUrl(file: File | null) {
  const [made, setMade] = useState<{ file: File; url: string } | null>(null)
  useEffect(() => {
    if (!file) return
    let url = ''
    try { url = URL.createObjectURL(file) } catch { return }
    queueMicrotask(() => setMade({ file, url }))
    return () => URL.revokeObjectURL(url)
  }, [file])
  return made && made.file === file ? made.url : ''
}

const failure = (reason: unknown, fallback: string) =>
  reason instanceof ApiError && reason.status === 413 ? 'The server refused the upload because the file is too large.' : errorText(reason, fallback)

/**
 * Writing, approving and following one post. Used on the page for a new post and inside a dialog (`inDialog`) for a saved one.
 */
export function SocialPostEditor({ post, accounts, me, context, inDialog, initialError = '', initialScheduleAt = '', onChanged, onStale, onBusy }: {
  post: SocialPost | null
  accounts: SocialAccount[]
  me: Me
  context: LaravelContext
  inDialog?: boolean
  initialError?: string
  /** A time typed before the post was saved, kept when the saved post opens. */
  initialScheduleAt?: string
  onChanged: (post: SocialPost | null, action: EditorAction) => void
  /** After a refused or failed action: show what the server holds now. */
  onStale: (post: SocialPost | null, error: string, scheduleAt?: string) => void
  onBusy?: (busy: boolean) => void
}) {
  const id = useId()
  // An account whose connector was removed has no checkbox, so it must not be sent either.
  const stillThere = (ids: number[]) => ids.filter((target) => accounts.some((account) => account.id === target))
  const removed = post?.targets.filter((t) => !accounts.some((account) => account.id === t.connector_id)) ?? []
  const [input, setInput] = useState<SocialPostInput>({
    message: post?.message ?? '', linkUrl: post?.link_url ?? '', connectorIds: stillThere(post?.targets.map((t) => t.connector_id) ?? []),
    image: null, video: null, removeImage: false, title: post?.title ?? '', madeForKids: !!Number(post?.made_for_kids ?? 0),
  })
  const [fileKey, setFileKey] = useState(0)
  const [dirty, setDirty] = useState(removed.length > 0 && !!post && !post.targets.some((t) => ['publishing', 'published', 'needs_check'].includes(t.status)))
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState(initialError)
  const [scheduleAt, setScheduleAt] = useState(() => (post?.status === 'scheduled' ? localInput(post.scheduled_for) : initialScheduleAt))
  const [note, setNote] = useState('')
  const [links, setLinks] = useState<Record<number, string>>({})
  const [confirm, setConfirm] = useState<{ title: string; description: string; label: string; tone?: 'default'; run: () => void } | null>(null)

  const locked = !!post && (post.status === 'publishing' || post.targets.some((t) => ['publishing', 'published', 'needs_check'].includes(t.status)))
  const change = (patch: Partial<SocialPostInput>) => { setInput((current) => ({ ...current, ...patch })); setDirty(true) }
  const ownPost = me.secondApprover && (post ? post.created_by === me.userId : true)
  const frozen = locked || busy

  const chosen = accounts.filter((account) => input.connectorIds.includes(account.id))
  const uses = (platform: SocialAccount['platform']) => chosen.some((account) => account.platform === platform)
  const youtube = uses('youtube')

  const savedType = post ? post.media_type ?? (post.image_url ? 'image' : null) : null
  const keptType = input.removeImage || input.image || input.video ? null : savedType
  const newUrl = useObjectUrl(input.video ?? input.image)
  const media: PreviewMedia | null = input.video ? { type: 'video', url: newUrl }
    : input.image ? (newUrl ? { type: 'image', url: newUrl } : null)
      : keptType === 'video' ? { type: 'video', url: post?.video_url ?? '' }
        : keptType === 'image' && post?.image_url ? { type: 'image', url: post.image_url } : null
  const hasVideo = !!input.video || keptType === 'video'

  // What the server would refuse even as a draft, and what stops it being published.
  const unsavable: string[] = []
  if (youtube && /[<>]/.test(input.title)) unsavable.push('The title cannot contain < or >.')
  if (input.video && me.maxVideoMb > 0 && input.video.size > me.maxVideoMb * 1024 * 1024) unsavable.push(`The video is larger than the ${me.maxVideoMb} MB that is accepted.`)
  const problems = [...unsavable]
  if (hasVideo && chosen.some((account) => account.platform !== 'youtube')) problems.push('A video can only be posted to YouTube. Untick the other accounts.')
  if (youtube && !hasVideo) problems.push('YouTube needs a video.')
  if (youtube && !input.title.trim()) problems.push('YouTube needs a title.')
  if (uses('instagram_business') && input.image?.type === 'image/png') problems.push('Instagram needs a JPEG image.')

  const payload = (): SocialPostInput => ({
    ...input, connectorIds: stillThere(input.connectorIds), title: youtube ? input.title : '', madeForKids: youtube && input.madeForKids,
  })

  const working = (value: boolean) => { setBusy(value); onBusy?.(value) }

  const settled = (data: SocialPost) => {
    setDirty(false)
    setInput((current) => ({ ...current, image: null, video: null, removeImage: false, connectorIds: stillThere(data.targets.map((t) => t.connector_id)) }))
    setFileKey((key) => key + 1)
  }

  const run = async (work: () => Promise<{ data: SocialPost } | { status: number }>, fallback: string) => {
    working(true)
    setError('')
    try {
      const response = await work()
      setConfirm(null)
      setDirty(false)
      if ('data' in response) { settled(response.data); onChanged(response.data, 'other') }
      else onChanged(null, 'deleted')
    } catch (reason) {
      setConfirm(null)
      const message = failure(reason, fallback)
      setError(message)
      // Somebody else may have acted, or the request timed out while the server carried on. Typed changes stay in the form.
      if (post) onStale(await socialService.post(context, post.id).then((r) => r.data).catch(() => null), message)
    } finally {
      working(false)
    }
  }

  /** Saves a new or changed post first, then (optionally) acts on exactly what the server saved. */
  const saveThen = async (action: EditorAction, fallback: string, follow?: (saved: SocialPost) => Promise<{ data: SocialPost }>) => {
    working(true)
    setError('')
    let saved = post
    try {
      if (!saved || dirty) {
        const body = payload()
        saved = (saved ? await socialService.update(context, saved.id, body) : await socialService.create(context, body)).data
        settled(saved)
      }
      const result = follow ? (await follow(saved)).data : saved
      setConfirm(null)
      onChanged(result, action)
    } catch (reason) {
      setConfirm(null)
      // With no answer to a first save, the server may have stored it all the same.
      const unsure = !saved && (!(reason instanceof ApiError) || reason.status >= 500)
      const message = failure(reason, fallback) + (unsure ? ' It may have been saved: check “Your posts” before trying again.' : '')
      setError(message)
      // A post that was saved before the next step failed is handed on, so trying again cannot create it twice.
      const fresh = saved ? await socialService.post(context, saved.id).then((r) => r.data).catch(() => null) : null
      onStale(fresh ?? (post ? null : saved), message, scheduleAt)
    } finally {
      working(false)
    }
  }

  const save = () => saveThen('saved', 'Could not save the post.')
  const submit = () => saveThen('submitted', 'Could not submit.', (saved) => socialService.act(context, saved.id, 'submit'))
  const approveAndSchedule = () => {
    const at = scheduleAt ? new Date(scheduleAt).toISOString() : null
    // Checked before saving: a time that has passed must not leave a saved post behind.
    if (at && hasPassed(at)) return setError('Choose a time in the future.')
    const go = () => void saveThen('approved', at ? 'Could not approve and schedule.' : 'Could not approve and publish.',
      (saved) => socialService.approveSchedule(context, saved.id, saved.content_hash, at))
    if (at) return go()
    setConfirm({
      title: 'Approve and publish now?', tone: 'default', label: 'Publish now',
      description: `This will be public at once on: ${chosen.map((a) => `${PLATFORM[a.platform]} ${a.account_name || a.name}`).join(', ')}.`,
      run: go,
    })
  }

  const canApproveSchedule = me.canDecide && !ownPost && !locked && (!post || dirty || post.status === 'draft' || post.status === 'pending_approval')
  const canReschedule = me.canDecide && !!post && ['approved', 'scheduled'].includes(post.status) && !dirty
  const canSubmit = post ? post.status === 'draft' : !me.canDecide || ownPost
  const empty = !input.message.trim()
  const sizeLimit = me.maxVideoMb > 0 ? `, up to ${me.maxVideoMb} MB` : ''

  const fields: ReactNode = (
    <div className="min-w-0 space-y-4">
      <fieldset className="space-y-2">
        <legend className="text-sm font-medium text-foreground">Post to</legend>
        {accounts.length === 0 && <p className="text-sm text-muted-foreground">No Facebook Page, Instagram, LinkedIn or YouTube account is connected.</p>}
        <div className="flex flex-wrap gap-2">
          {accounts.map((account) => (
            <label key={account.id} className={cn('flex cursor-pointer items-center gap-2 rounded-lg border border-border px-3 py-2 text-sm text-foreground',
              input.connectorIds.includes(account.id) && 'border-primary bg-primary/10', frozen && 'cursor-not-allowed opacity-60')}>
              <Checkbox size="sm" disabled={frozen} checked={input.connectorIds.includes(account.id)}
                onCheckedChange={(checked) => change({ connectorIds: checked ? [...input.connectorIds, account.id] : input.connectorIds.filter((other) => other !== account.id) })} />
              <PlatformIcon platform={account.platform} />
              <span className="break-all">{PLATFORM[account.platform]}: {account.account_name || account.name}</span>
              {!account.ready && <span className="text-xs text-muted-foreground">(publishing not enabled)</span>}
            </label>
          ))}
        </div>
      </fieldset>

      <div className="space-y-1.5">
        <label htmlFor={`${id}-text`} className="text-sm font-medium text-foreground">Text</label>
        <Textarea id={`${id}-text`} rows={6} maxLength={2200} disabled={frozen} aria-describedby={`${id}-count`} value={input.message} onChange={(e) => change({ message: e.target.value })} />
        <p id={`${id}-count`} className="text-right text-xs text-muted-foreground">{input.message.length} / 2200 characters</p>
      </div>

      {youtube && (
        <div className="space-y-3 rounded-lg border border-border bg-muted/40 p-3">
          <div className="space-y-1.5">
            <label htmlFor={`${id}-title`} className="text-sm font-medium text-foreground">YouTube title</label>
            <Input id={`${id}-title`} maxLength={100} disabled={frozen} value={input.title} onChange={(e) => change({ title: e.target.value })} />
          </div>
          <label className="flex items-center gap-2 text-sm text-foreground">
            <Checkbox size="sm" disabled={frozen} checked={input.madeForKids} onCheckedChange={(checked) => change({ madeForKids: checked })} />
            This video is made for kids
          </label>
          <p className="text-xs text-muted-foreground">Check the video on YouTube after upload: channel or app settings can keep it private.</p>
        </div>
      )}

      <div className="space-y-1.5">
        <label htmlFor={`${id}-link`} className="text-sm font-medium text-foreground">Link (optional)</label>
        <Input id={`${id}-link`} type="url" placeholder="https://" disabled={frozen} value={input.linkUrl} onChange={(e) => change({ linkUrl: e.target.value })} />
      </div>

      <div className="space-y-1.5 text-sm">
        <p className="font-medium text-foreground">Image or video</p>
        <p className="text-xs text-muted-foreground">JPEG or PNG image (Instagram needs a JPEG), or an MP4 video for YouTube{sizeLimit}.</p>
        {post?.image_url && !input.removeImage && !input.image && !input.video && (
          <img src={post.image_url} alt="Image of this post" className="max-h-24 rounded-lg border border-border" />
        )}
        {keptType === 'video' && post?.video_url && (
          <a href={post.video_url} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-primary underline">
            Video of this post <ExternalLink className="size-3" />
          </a>
        )}
        {!locked && (
          <Input key={fileKey} disabled={busy} type="file" accept="image/jpeg,image/png,video/mp4" aria-label="Choose an image or video"
            onChange={(e) => {
              const file = e.target.files?.[0] ?? null
              const video = !!file && (file.type.startsWith('video/') || /\.mp4$/i.test(file.name))
              change({ image: video ? null : file, video: video ? file : null, removeImage: false })
            }} />
        )}
        {!locked && (input.image || input.video) && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { change({ image: null, video: null }); setFileKey((key) => key + 1) }}>Clear chosen file</Button>
        )}
        {!locked && savedType && !input.removeImage && !input.image && !input.video && (
          <Button type="button" size="sm" variant="outline" disabled={busy} onClick={() => { change({ removeImage: true }); setFileKey((key) => key + 1) }}>
            Remove {savedType}
          </Button>
        )}
      </div>

      {me.canDecide && !locked && (
        <div className="space-y-1.5">
          <label htmlFor={`${id}-when`} className="text-sm font-medium text-foreground">Publish at</label>
          <Input id={`${id}-when`} className="sm:w-64" type="datetime-local" disabled={busy} value={scheduleAt} onChange={(e) => setScheduleAt(e.target.value)} />
          <p className="text-xs text-muted-foreground">Leave empty to publish as soon as you approve.</p>
        </div>
      )}
    </div>
  )

  const preview = (
    <section aria-label="Preview" className="min-w-0 space-y-3">
      <h3 className="text-sm font-medium text-foreground">Preview</h3>
      {chosen.length === 0 && <p className="rounded-xl border border-dashed border-border p-4 text-sm text-muted-foreground">Choose an account to see how the post will look.</p>}
      {chosen.map((account) => (
        <SocialPostPreview key={account.id} account={account} message={input.message} linkUrl={input.linkUrl} title={input.title} media={media} />
      ))}
    </section>
  )

  const body = (
    <>
      {post?.decision_note && post.status === 'draft' && <p className="rounded-lg border border-border bg-muted/40 p-2 text-sm">Rejected: {post.decision_note}</p>}

      {post?.scheduled_for && <p className="text-sm">Scheduled for {when(post.scheduled_for)}</p>}
      {removed.length > 0 && (
        <p className="text-sm text-destructive">No longer connected: {removed.map((t) => `${PLATFORM[t.platform]} ${t.account_name ?? ''}`).join(', ')}. Choose an account and save.</p>
      )}

      <div className="grid gap-6 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        {fields}
        {preview}
      </div>

      {post && (
        <div className="space-y-2">
          <p className="text-sm font-medium">Accounts</p>
          {post.targets.map((target) => (
            <div key={target.id} className="space-y-2 rounded-lg border border-border p-3 text-sm">
              <p className="flex flex-wrap items-center justify-between gap-2">
                <span className="flex items-center gap-2"><PlatformIcon platform={target.platform} />{PLATFORM[target.platform]}: {target.account_name}</span>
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
    </>
  )

  const actions = (
    <>
      {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
      {!locked && problems.length > 0 && chosen.length > 0 && (
        <ul className="space-y-0.5 text-xs text-muted-foreground" aria-label="Before this can be published">
          {problems.map((problem) => <li key={problem}>{problem}</li>)}
        </ul>
      )}
      {me.canDecide && ownPost && !locked && (!post || post.status === 'draft' || post.status === 'pending_approval') && (
        <p className="text-xs text-muted-foreground">Another administrator must approve a post you wrote.</p>
      )}
      {post && dirty && <p className="text-xs text-muted-foreground">Save your changes before doing anything else with this post.</p>}
      {busy && input.video && <p role="status" className="text-xs text-muted-foreground">Uploading the video. Keep this page open.</p>}

      {me.canDecide && post?.status === 'pending_approval' && !dirty && (
        <div className="flex flex-wrap gap-2">
          <Input className="min-w-48 flex-1" placeholder="Reason, if rejecting" aria-label="Reason for rejecting" value={note} onChange={(e) => setNote(e.target.value)} />
          <Button variant="outline" disabled={busy || note.trim().length < 3} onClick={() => void run(() => socialService.act(context, post.id, 'reject', { note }), 'Could not reject.')}>Reject</Button>
          <Button variant="outline" disabled={busy || ownPost}
            onClick={() => void run(() => socialService.act(context, post.id, 'approve', { content_hash: post.content_hash }), 'Could not approve.')}>
            Approve
          </Button>
        </div>
      )}

      {canReschedule && post && (
        <div className="flex flex-wrap items-center gap-2">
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
        {!locked && (
          <Button variant="outline" disabled={busy || empty || unsavable.length > 0 || (!!post && !dirty)} onClick={() => void save()}>
            {busy ? 'Working…' : 'Save draft'}
          </Button>
        )}
        {!locked && canSubmit && (
          <Button variant={canApproveSchedule ? 'outline' : 'default'}
            disabled={busy || (post ? dirty : empty || chosen.length === 0 || problems.length > 0)} onClick={() => void submit()}>
            Submit for approval
          </Button>
        )}
        {canApproveSchedule && (
          <Button disabled={busy || empty || chosen.length === 0 || problems.length > 0} onClick={approveAndSchedule}>
            {scheduleAt ? 'Approve & Schedule' : 'Approve & Publish now'}
          </Button>
        )}
      </div>

      {confirm && (
        <ConfirmDialog open onOpenChange={(next) => { if (!next && !busy) setConfirm(null) }} title={confirm.title} description={confirm.description}
          confirmLabel={confirm.label} tone={confirm.tone} busy={busy} onConfirm={confirm.run} />
      )}
    </>
  )

  return (
    <>
      <div className={cn('space-y-4', inDialog && 'min-h-0 flex-1 overflow-y-auto px-1')}>{body}</div>
      <div className={cn('space-y-2 border-t border-border pt-3', inDialog ? 'shrink-0' : 'mt-4')}>{actions}</div>
    </>
  )
}
