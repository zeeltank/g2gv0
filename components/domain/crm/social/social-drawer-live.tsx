'use client'

/**
 * "Edit published text": change the words of a post that is already live. One text for the whole post, sent to every live account whose network allows it (LinkedIn and Facebook);
 * the picture or video never changes. The server answers one line per live account, and that list is what the person reads afterwards: updated, not updated and why, or skipped
 * and why. The change runs through the drawer's `run`, so the post on screen is the one the server returned.
 */
import { useId, useRef, useState } from 'react'
import { Loader2, Pencil } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Label } from '@/components/ui/label'
import { StatusBadge } from '@/components/ui/status-badge'
import { Textarea } from '@/components/ui/textarea'
import { cn } from '@/lib/utils'
import type { LaravelContext } from '@/lib/laravel-context'
import { numberFormat } from '@/lib/social/content-rules'
import { editBlock, editReadings, editResultRows, editSummary, editTone, editableTargets, networkNames, updateLabel } from '@/lib/social/remote-actions'
import { socialService, type SocialAccount, type SocialEditOutcome, type SocialEditResult, type SocialPost } from '@/services/social'
import { TONE_BOX, TONE_TEXT } from './social-composer-tones'
import type { DrawerState } from './social-drawer-state'
import { PlatformIcon } from './social-platform'

const OUTCOME_VARIANT: Record<SocialEditOutcome, 'success' | 'error' | 'inactive'> = { updated: 'success', failed: 'error', skipped: 'inactive' }

/** What the server said about each account, under one sentence that says where the new words are now. */
function EditResults({ results, onClose }: { results: readonly SocialEditResult[]; onClose: () => void }) {
  const rows = editResultRows(results)
  return (
    <div className={cn('space-y-3 rounded-lg border p-3', TONE_BOX[editTone(results)])}>
      <p className="text-sm font-medium text-foreground">{editSummary(results)}</p>
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.key} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
            <PlatformIcon platform={row.platform} />
            <span className="min-w-0 break-words font-medium text-foreground">{row.name}</span>
            <StatusBadge variant={OUTCOME_VARIANT[row.outcome]} size="sm">{row.word}</StatusBadge>
            {row.reason && <span className="basis-full break-words text-foreground">{row.reason}</span>}
          </li>
        ))}
      </ul>
      <Button type="button" size="sm" variant="ghost" className="max-sm:h-10" onClick={onClose}>Close</Button>
    </div>
  )
}

interface Props {
  post: SocialPost
  accounts: readonly SocialAccount[]
  context: LaravelContext
  busy: boolean
  run: DrawerState['run']
}

export function SocialDrawerLiveEdit({ post, accounts, context, busy, run }: Props) {
  const base = useId()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [results, setResults] = useState<SocialEditResult[] | null>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const field = useRef<HTMLTextAreaElement>(null)
  const readings = editReadings(text, post, accounts)
  const block = editBlock(text, post.message, readings)

  const start = () => {
    setText(post.message)
    setResults(null)
    setOpen(true)
  }
  const stop = () => {
    setOpen(false)
    trigger.current?.focus()
  }
  // The text box stays readable and focusable while the change is sent (read-only, not disabled) and so does the toggle, so focus can move the moment the answer is in.
  const send = async () => {
    let answered: SocialEditResult[] = []
    const done = await run(
      async () => {
        const answer = await socialService.editPublished(context, post.id, text)
        answered = answer.results ?? []
        return answer
      },
      () => editSummary(answered),
      'The words could not be changed.',
    )
    if (done) {
      setResults(answered.length > 0 ? answered : null)
      setOpen(false)
      trigger.current?.focus()
    } else {
      field.current?.focus({ preventScroll: true })
    }
  }

  return (
    <section aria-label="Published words" className="space-y-3">
      <div className="space-y-1">
        <h3 className="text-sm font-semibold text-foreground">Published words</h3>
        <p className="text-sm text-muted-foreground">You can change the words on {networkNames(editableTargets(post))}. A picture or video stays as it is.</p>
      </div>

      <Button ref={trigger} type="button" size="lg" variant="outline" className="max-sm:h-11" aria-expanded={open} aria-controls={`${base}-panel`} onClick={open ? stop : start}>
        <Pencil className="size-4" aria-hidden="true" />
        Edit published text
      </Button>

      {open && (
        <div id={`${base}-panel`} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor={`${base}-text`}>The new words</Label>
            <Textarea
              id={`${base}-text`}
              ref={field}
              autoFocus
              rows={6}
              value={text}
              readOnly={busy}
              aria-invalid={block?.kind === 'over' || undefined}
              aria-describedby={`${base}-count ${base}-block`}
              onChange={(event) => setText(event.target.value)}
              className="min-h-32 resize-y text-[15px] leading-relaxed max-sm:text-base"
            />
            <div id={`${base}-count`} className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
              {readings.map((reading) => (
                <span key={reading.platform} className={cn('inline-flex items-center gap-1.5 rounded-md px-2 py-1 tabular-nums', reading.state === 'over' ? TONE_TEXT.error : reading.state === 'near' ? TONE_TEXT.warning : 'text-muted-foreground')}>
                  <PlatformIcon platform={reading.platform} />
                  <span className="sr-only">{reading.label}: </span>
                  {numberFormat(reading.length)} / {numberFormat(reading.limit)}
                </span>
              ))}
            </div>
            <div id={`${base}-block`} aria-live="polite">
              {block && <p className={cn('text-sm', block.kind === 'over' ? TONE_TEXT.error : 'text-muted-foreground')}>{block.sentence}</p>}
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button type="button" size="lg" className="max-sm:h-11" disabled={busy || block !== null} onClick={() => void send()}>
              {busy ? <Loader2 className="size-4 animate-spin motion-reduce:animate-none" aria-hidden="true" /> : null}
              {updateLabel(post)}
            </Button>
            <Button type="button" size="lg" variant="ghost" className="max-sm:h-11" disabled={busy} onClick={stop}>Cancel</Button>
          </div>
        </div>
      )}

      <div role="status">{results && <EditResults results={results} onClose={() => { setResults(null); trigger.current?.focus() }} />}</div>
    </section>
  )
}
