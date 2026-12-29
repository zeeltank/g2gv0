'use client'

/**
 * What the person can do with the open post, by its status and by who they are. Two parts: the "Next step" panel in the body (approve, send back, schedule, publish, move, give it
 * a date) and the footer that is always in reach (Edit, Duplicate, Delete). Every change goes through the drawer's `run`, so the server's answer is what comes back on screen.
 */
import { useState } from 'react'
import { Copy, Loader2, Pencil, Trash2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { checkMove } from '@/lib/social/calendar-model'
import { drawerOffer, nextStepSentence, sentMessage } from '@/lib/social/workspace-actions'
import type { LaravelContext } from '@/lib/laravel-context'
import { socialService, type SocialPost, type SocialViewer } from '@/services/social'
import type { DrawerState } from './social-drawer-state'
import { formatWhen, fromLocalInputValue, platformLabel, toLocalInputValue, zoneLabel } from './social-platform'

/** A question asked before something that cannot be taken back. */
export interface ConfirmSpec {
  title: string
  description: string
  label: string
  tone?: 'default' | 'destructive'
  run: () => void
}

interface PanelProps {
  post: SocialPost
  viewer: SocialViewer
  context: LaravelContext
  now: Date
  busy: boolean
  run: DrawerState['run']
  ask: (spec: ConfirmSpec) => void
}

function initialTime(post: SocialPost, now: Date): string {
  const candidate = post.status === 'scheduled' ? post.scheduled_for : post.planned_for
  if (!candidate || new Date(candidate).getTime() <= now.getTime()) return ''
  return toLocalInputValue(candidate)
}

function TimeField({ id, label, value, onChange, now, disabled }: { id: string; label: string; value: string; onChange: (next: string) => void; now: Date; disabled: boolean }) {
  const chosen = fromLocalInputValue(value)
  const check = checkMove(chosen ? new Date(chosen) : null, now)
  const wrong = chosen !== null && !check.ok
  return (
    <div className="space-y-1.5">
      <label htmlFor={id} className="block text-sm font-medium text-foreground">{label}</label>
      <Input id={id} type="datetime-local" min={toLocalInputValue(now)} value={value} disabled={disabled} aria-invalid={wrong} aria-describedby={`${id}-help`} onChange={(event) => onChange(event.target.value)} className="max-w-64 max-sm:h-11 max-sm:max-w-none" />
      <p id={`${id}-help`} className={wrong ? 'text-xs text-destructive' : 'text-xs text-muted-foreground'}>
        {wrong ? 'Pick a time in the future.' : chosen ? `${formatWhen(chosen, { zone: true })}` : `Times are in ${zoneLabel(now)}.`}
      </p>
    </div>
  )
}

/** The "Next step" panel. Remounted (by its key) whenever the post's status or time changes, so its fields always start from what the server holds. */
export function SocialDrawerNextStep({ post, viewer, context, now, busy, run, ask }: PanelProps) {
  const offer = drawerOffer(post, viewer)
  const [when, setWhen] = useState(() => initialTime(post, now))
  const [rejecting, setRejecting] = useState(false)
  const [note, setNote] = useState('')
  const iso = fromLocalInputValue(when)
  const future = checkMove(iso ? new Date(iso) : null, now).ok
  const names = post.targets.map((target) => `${platformLabel(target.platform)}${target.account_name ? ` ${target.account_name}` : ''}`)
  const timeField = Boolean(offer.schedule || offer.reschedule)
  const sendLabel = offer.reschedule ? 'Move it' : 'Schedule'

  const send = () => {
    if (!iso) return
    // The one-step release approves too: it carries the hash of the content that was read, which the server requires for a post that is waiting for approval.
    const via = offer.schedule === 'release' ? () => socialService.release(context, post.id, iso, post.content_hash) : () => socialService.act(context, post.id, 'schedule', { scheduled_for: iso })
    void run(via, `Scheduled for ${formatWhen(iso, { zone: true })}.`, 'The post could not be scheduled.')
  }
  const askPublish = () => ask({
    title: 'Publish now?',
    description: `It will be public straight away on: ${names.join(', ') || 'the chosen accounts'}.`,
    label: 'Publish now',
    tone: 'default',
    run: () => void run(offer.publishNow === 'release' ? () => socialService.release(context, post.id, 'now', post.content_hash) : () => socialService.act(context, post.id, 'publish'), (sent) => sentMessage(sent, 'Publishing started.'), 'The post could not be published.'),
  })

  return (
    <section aria-label="Next step" className="space-y-4">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">Next step</h3>
        <p className="text-sm text-muted-foreground">{nextStepSentence(post, offer, viewer, now)}</p>
      </div>

      {offer.submit && (
        <Button type="button" size="lg" className="max-sm:h-11" disabled={busy} onClick={() => void run(() => socialService.act(context, post.id, 'submit'), 'Sent for approval.', 'The post could not be sent for approval.')}>
          Submit for approval
        </Button>
      )}

      {(offer.approve || offer.reject) && (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-2">
            {offer.approve && (
              <Button type="button" size="lg" className="max-sm:h-11" disabled={busy || !post.content_hash} onClick={() => void run(() => socialService.act(context, post.id, 'approve', { content_hash: post.content_hash }), 'Approved.', 'The post could not be approved.')}>
                Approve
              </Button>
            )}
            {offer.reject && !rejecting && <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={() => setRejecting(true)}>Send back…</Button>}
          </div>
          {rejecting && (
            <div className="space-y-2">
              <label htmlFor="social-reject-note" className="block text-sm font-medium text-foreground">Why is it sent back?</label>
              <Input id="social-reject-note" value={note} placeholder="For example: the date is wrong" onChange={(event) => setNote(event.target.value)} className="max-sm:h-11" />
              <div className="flex flex-wrap gap-2">
                <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy || note.trim().length < 3} onClick={() => void run(() => socialService.act(context, post.id, 'reject', { note: note.trim() }), 'Sent back to the writer.', 'The post could not be sent back.')}>Send back</Button>
                <Button type="button" size="lg" variant="ghost" className="max-sm:h-11" disabled={busy} onClick={() => { setRejecting(false); setNote('') }}>Cancel</Button>
              </div>
            </div>
          )}
        </div>
      )}

      {timeField && (
        <div className="space-y-3">
          {offer.approve && <p className="text-xs text-muted-foreground">Or approve it and send it in one step:</p>}
          <TimeField id="social-send-at" label={offer.reschedule ? 'Move it to' : 'Send it at'} value={when} onChange={setWhen} now={now} disabled={busy} />
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" className="max-sm:h-11" disabled={busy || !iso || !future} onClick={send}>
              {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              {sendLabel}
            </Button>
            {offer.publishNow && <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={askPublish}>Publish now</Button>}
            {offer.unschedule && (
              <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={() => void run(() => socialService.act(context, post.id, 'unschedule'), 'The schedule was cancelled.', 'The schedule could not be cancelled.')}>
                Cancel schedule
              </Button>
            )}
          </div>
        </div>
      )}

      {!timeField && offer.publishNow && (
        <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={askPublish}>Publish now</Button>
      )}

      {offer.plan && !offer.schedule && (
        <div className="space-y-3">
          <TimeField id="social-plan-at" label="The date you want it out" value={when} onChange={setWhen} now={now} disabled={busy} />
          <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy || !iso || !future} onClick={() => void run(() => socialService.plan(context, post.id, iso), `Planned for ${formatWhen(iso, { zone: true })}.`, 'The date could not be saved.')}>
            Save the date
          </Button>
        </div>
      )}
    </section>
  )
}

/** Edit, Duplicate and Delete, always in reach at the bottom of the drawer. */
export function SocialDrawerFooter({ post, viewer, busy, onEdit, onDuplicate, onDelete }: {
  post: SocialPost
  viewer: SocialViewer
  busy: boolean
  onEdit: () => void
  onDuplicate: () => void
  onDelete: () => void
}) {
  const offer = drawerOffer(post, viewer)
  return (
    <div className="space-y-2 border-t border-border px-5 py-3">
      {offer.edit && offer.editWithdrawsApproval && <p className="text-xs text-muted-foreground">Editing this post withdraws its approval, so it needs approving again.</p>}
      <div className="flex flex-wrap items-center gap-2">
        {offer.remove && (
          <Button type="button" size="lg" variant="ghost" className="mr-auto text-[color-mix(in_oklab,var(--destructive)_60%,var(--foreground))] hover:text-destructive max-sm:h-11" disabled={busy} onClick={onDelete}>
            <Trash2 className="size-4" aria-hidden="true" />
            Delete
          </Button>
        )}
        <Button type="button" size="lg" variant="outline" className={offer.remove ? 'max-sm:h-11' : 'ml-auto max-sm:h-11'} disabled={busy} onClick={onDuplicate}>
          <Copy className="size-4" aria-hidden="true" />
          Duplicate
        </Button>
        {offer.edit && (
          <Button type="button" size="lg" variant="outline" className="max-sm:h-11" disabled={busy} onClick={onEdit}>
            <Pencil className="size-4" aria-hidden="true" />
            Edit
          </Button>
        )}
      </div>
    </div>
  )
}
