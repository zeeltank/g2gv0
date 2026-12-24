'use client'

/**
 * Master setup: "What this does", the one place on the screen that is allowed to be rich.
 *
 * It is the test. There is no separate box to try a rule in: the panel shows the server's own sentences for the rules as they stand now, the year strip for one person (a typical
 * person until somebody is searched by name), the balance now next to the balance after, and the arithmetic ("124 people × 21 days a year"). It asks the server on every change, a
 * moment after the last one, and drops the answer to a question that is already out of date (hooks/use-master-setup.ts); nothing is saved.
 *
 * `aria-live="polite"` is on the sentences only, never on the picture, so a screen reader says what changed and not the whole panel again. On a phone the panel is one row that
 * opens in place.
 */

import { useId, useState, type ComponentType } from 'react'
import { ChevronDown } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useWhy, type MasterSetupClient, type RequestState } from '@/hooks/use-master-setup'
import { balanceChange, leaveTypeOf, stripModel } from '@/lib/master-setup/preview-model'
import { firstSentences } from '@/lib/master-setup/sentences'
import type { PersonHit, PreviewResult } from '@/types/master-setup'
import type { PolicyFocus, PolicyPreviewProps } from './policy-kind'
import { cn } from '@/lib/utils'
import { COPY } from './copy'
import { PersonPicker } from './person-picker'
import { YearStrip } from './year-strip'

/** Sentences shown before "Show more". */
const SENTENCES_SHOWN = 5

export function PreviewPanel({ client, areaKey, focus, Result, byPerson = true, preview, now, inForce, person, onPerson, people, today, expanded, onExpanded }: {
  client: MasterSetupClient
  areaKey: string
  focus: PolicyFocus
  /** The area's own body under the sentences. Left out, the panel draws the leave year. */
  Result?: ComponentType<PolicyPreviewProps>
  /** The preview can be shown for a named person. False for a rule that is the same for everybody (a score scale), where "Show for" would change nothing. */
  byPerson?: boolean
  preview: RequestState<PreviewResult>
  /** The rule in force today, read the same way, to put next to the new one. Null when there is none. */
  now: RequestState<PreviewResult> | null
  inForce: boolean
  person: PersonHit | null
  onPerson: (person: PersonHit | null) => void
  /** How many people the rule reaches, when known. */
  people: number | null
  today: string
  /** The phone's row is open. Ignored from the large breakpoint up, where the panel is always open. */
  expanded: boolean
  onExpanded: (open: boolean) => void
}) {
  const base = useId()
  const titleId = `${base}-title`
  const bodyId = `${base}-body`
  const [showAll, setShowAll] = useState(false)
  const why = useWhy(client, areaKey, person ? person.id : null)

  const result = preview.value
  const sentences = result ? firstSentences(result.sentences, showAll ? Number.MAX_SAFE_INTEGER : SENTENCES_SHOWN) : { shown: [], rest: 0 }
  const type = Result ? null : leaveTypeOf(result, focus.id)
  const model = type && result ? stripModel(type, result.person.as_of) : null
  const change = Result ? null : balanceChange(now?.value ?? null, result, focus.id)
  const who = result?.person.person?.name ?? COPY.typicalPerson
  const summary = result && result.sentences[0] ? COPY.previewSummary(who, result.sentences[0].sentence) : ''
  const invalid = preview.phase === 'error' && preview.failure?.kind === 'invalid'

  return (
    <section aria-labelledby={titleId} className="min-w-0 space-y-4 border-t border-border pt-4 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0">
      <div className="flex items-center justify-between gap-3">
        <h3 id={titleId} className="text-sm font-semibold text-foreground">{COPY.previewTitle}</h3>
        <button
          type="button"
          aria-expanded={expanded}
          aria-controls={bodyId}
          onClick={() => onExpanded(!expanded)}
          className="inline-flex min-h-10 items-center gap-1 rounded-lg px-2 text-sm font-medium text-foreground transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 lg:hidden"
        >
          {expanded ? COPY.previewHide : COPY.previewShow}
          <ChevronDown className={cn('size-4 transition-transform motion-reduce:transition-none', expanded && 'rotate-180')} strokeWidth={1.5} aria-hidden="true" />
        </button>
      </div>

      {!expanded && summary !== '' && <p className="text-sm text-muted-foreground lg:hidden">{summary}</p>}

      <div id={bodyId} className={cn('space-y-4', !expanded && 'hidden lg:block lg:space-y-4')}>
        {byPerson && (
          <div className="space-y-1.5">
            <span className="text-sm font-medium text-foreground">{COPY.showFor}</span>
            <PersonPicker client={client} label={COPY.showFor} person={person} onPick={onPerson} allowTypical />
            {person && why.value && (
              <p className="text-sm text-muted-foreground">{why.value.has_policy ? COPY.whyFollows(person.name, why.value.applies_to ?? '') : COPY.whyNone(person.name)}</p>
            )}
          </div>
        )}

        {!focus.hasRule && <p className="text-sm text-muted-foreground">{COPY.previewPickRule}</p>}

        {focus.hasRule && preview.phase === 'loading' && result === null && (
          <div role="status" aria-label={COPY.previewChecking} className="space-y-3">
            <Skeleton className="h-12 motion-reduce:animate-none" />
            <Skeleton className="h-28 motion-reduce:animate-none" />
          </div>
        )}

        {focus.hasRule && invalid && <p className="text-sm text-foreground">{COPY.previewInvalid}</p>}

        {focus.hasRule && preview.phase === 'error' && !invalid && preview.failure && (
          <div className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-foreground">
            <span>{COPY.previewFailed} {COPY.failure[preview.failure.kind]}</span>
            <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={preview.reload}>{COPY.retry}</Button>
          </div>
        )}

        {focus.hasRule && result && !invalid && (
          <div aria-busy={preview.stale || undefined} className={cn('space-y-4', preview.stale && 'opacity-70')}>
            <div aria-live="polite" aria-atomic="true">
              <ul className="space-y-1.5 text-sm text-foreground">
                {sentences.shown.map((sentence) => (
                  <li key={sentence.key}>{sentence.sentence}</li>
                ))}
              </ul>
            </div>
            {(sentences.rest > 0 || showAll) && result.sentences.length > SENTENCES_SHOWN && (
              <button
                type="button"
                aria-expanded={showAll}
                onClick={() => setShowAll((value) => !value)}
                className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8"
              >
                {showAll ? COPY.showFewerLines : COPY.showMoreLines(sentences.rest)}
              </button>
            )}

            {Result ? (
              <Result result={result} today={today} />
            ) : (
              <>
                <YearStrip model={model} today={today} size="large" label={focus.name ? `${COPY.stripTitle}: ${focus.name}` : COPY.stripTitle} />

                <div className="space-y-1 text-sm text-foreground">
                  {inForce && change && <p className="tabular-nums">{change.now === null ? COPY.newBalance(change.next) : COPY.nowNew(change.now, change.next)}</p>}
                  {people !== null && focus.daysPerYear !== null && focus.daysPerYear > 0 && <p className="tabular-nums">{COPY.peopleTimes(people, focus.daysPerYear)}</p>}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </section>
  )
}
