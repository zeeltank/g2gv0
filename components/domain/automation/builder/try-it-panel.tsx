'use client'

/**
 * The server's reading of the form: the whole workflow as one sentence at the top, and a short check at the bottom of what is still missing.
 *
 * Both come from "Try it", which asks the server after every change and writes nothing. The sentence is the server's, word for word; it is never worked out in the browser, so it
 * can never say something the workflow does not do. While a new answer is on its way the last one stays on the page, dimmed: the screen is never empty between two answers, and a
 * request that fails is said once, plainly, with a way to ask again, and never stops her editing.
 *
 * At the bottom, "Try it" lists what is still to do as sentences she can press to be taken to the box they are about. For an event workflow about a person it can also ask the server
 * how many people each step would reach if the event happened to one particular person.
 */
import { useEffect, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { paramRankOf } from '@/lib/automation/builder/draft'
import { sortKeys } from '@/lib/automation/builder/errors'
import { personIdOf } from '@/lib/automation/builder/targets'
import { triggerOf } from '@/lib/automation/builder/offers'
import { cn } from '@/lib/utils'
import { Section } from './fields'
import { useForm } from './form-context'
import { PersonPicker } from './target-field'

export function SentenceBox() {
  const { preview } = useForm()

  let body: React.ReactNode
  if (preview.blocked) body = <p className="text-sm text-muted-foreground">{preview.blocked}</p>
  else if (preview.data) body = <p className={cn('break-words text-base leading-7 text-foreground transition-opacity', preview.stale && 'opacity-60')}>{preview.data.sentence}</p>
  else if (preview.failure) body = <p className="text-sm text-muted-foreground">The summary is not available right now. You can keep editing.</p>
  else if (preview.first) {
    body = (
      <div className="space-y-2" aria-hidden="true">
        <Skeleton className="h-5 w-full animate-none" />
        <Skeleton className="h-5 w-2/3 animate-none" />
      </div>
    )
  } else body = <p className="text-sm text-muted-foreground">Fill in the parts below and the whole workflow will be read back here as one sentence.</p>

  return (
    <div id="wfb-sentence" className="rounded-lg border border-border bg-muted p-4" aria-live="polite" aria-busy={preview.stale}>
      {body}
    </div>
  )
}

export function TryItPanel() {
  const { preview, problems, draft, registry, lookups, sampleUserId, setSampleUserId, retryPreview, focusProblem, readOnly } = useForm()
  const trigger = draft.trigger.kind === 'event' ? triggerOf(registry, draft.trigger.event) : null
  const aboutAPerson = trigger?.has_subject === true
  const [choosing, setChoosing] = useState(sampleUserId !== null)
  const { ensure } = lookups
  const problemKeys = sortKeys(Object.keys(problems), paramRankOf(draft, registry))
  const answered = preview.data !== null && !preview.stale

  // The list of people is asked for only when the person to pretend about is about to be chosen.
  useEffect(() => {
    if (aboutAPerson && choosing) ensure()
  }, [aboutAPerson, choosing, ensure])

  // A person who may only look has nothing to check: the sentence above and the times are what the server said when the workflow was last saved.
  if (readOnly) return null

  let status: React.ReactNode
  if (problemKeys.length > 0) {
    status = (
      <div className="space-y-2">
        <p className="text-sm font-medium text-foreground">{problemKeys.length === 1 ? '1 thing is still to do' : `${problemKeys.length} things are still to do`}</p>
        <ul className="space-y-1">
          {problemKeys.map((key) => (
            <li key={key}>
              <button type="button" onClick={() => focusProblem(key)} className="min-h-10 text-left text-sm text-foreground underline underline-offset-4 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-6">
                {problems[key]}
              </button>
            </li>
          ))}
        </ul>
      </div>
    )
  } else if (preview.blocked) status = <p className="text-sm text-muted-foreground">{preview.blocked}</p>
  else if (answered) status = <p className="text-sm text-foreground">Nothing is missing. It is ready to be switched on.</p>
  else if (preview.failure) status = null
  else status = <p className="text-sm text-muted-foreground">Checking…</p>

  return (
    <Section id="wfb-try" title="Try it" help="Nothing is saved or sent while you look.">
      <div aria-live="polite" className={cn('space-y-3 transition-opacity', preview.stale && problemKeys.length > 0 && 'opacity-60')}>{status}</div>
      {preview.failure && (
        <div role="status" className="space-y-2">
          <p className="break-words text-sm text-foreground">{preview.failure}</p>
          <Button type="button" variant="outline" onClick={retryPreview} className="min-h-10 sm:min-h-8">Check again</Button>
        </div>
      )}
      {aboutAPerson && (
        <div className="space-y-2">
          {!choosing && <Button type="button" variant="outline" onClick={() => setChoosing(true)} className="min-h-10 sm:min-h-8">See who it reaches for one person</Button>}
          {choosing && (
            <>
              <p className="text-sm text-muted-foreground">This is only for looking. Pick a person and each step shows how many people it would reach if this happened to them.</p>
              <PersonPicker
                id="wfb-sample-person"
                label="If it happened to"
                required={false}
                value={sampleUserId === null ? '' : `user:${sampleUserId}`}
                onChange={(value) => setSampleUserId(personIdOf(value))}
              />
              {sampleUserId !== null && <Button type="button" variant="ghost" onClick={() => setSampleUserId(null)} className="min-h-10 sm:min-h-8">Clear the person</Button>}
            </>
          )}
        </div>
      )}
    </Section>
  )
}
