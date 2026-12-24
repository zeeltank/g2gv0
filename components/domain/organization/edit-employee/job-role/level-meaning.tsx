'use client'

import { useId, useMemo, useState } from 'react'
import { ChevronRight } from 'lucide-react'
import { getLaravelContext } from '@/lib/laravel-context'
import { cn } from '@/lib/utils'
import { competencyLibrariesService, type ResponsibilityLevel as LibraryLevel } from '@/services/competency/libraries'
import { Loading, PlainState } from '../profile/parts'
import { readProblem, statusOf } from '../profile/shared'
import { useLoaded } from '../profile/use-loaded'
import { meaningOf } from './role-model'

export const LEVEL_MEANING_REFUSED = 'You do not have access to the level descriptions.'

/**
 * "What this level means": the organisation's own wording for one level of the scale, read from the Library. It is read only. The seven levels are the same for every person and
 * are not edited from an employee's record (decision D3).
 */
export function LevelMeaning({ number }: { number: number }) {
  const [open, setOpen] = useState(false)
  const panel = useId()

  return (
    <div className="space-y-3 border-t border-border pt-3">
      <button
        type="button"
        aria-expanded={open}
        aria-controls={panel}
        onClick={() => setOpen((value) => !value)}
        className="flex min-h-8 items-center gap-2 rounded-md text-sm font-medium text-foreground outline-none transition-colors hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
      >
        <ChevronRight aria-hidden="true" className={cn('size-4 text-muted-foreground transition-transform duration-200 motion-reduce:transition-none', open && 'rotate-90')} />
        What this level means
      </button>
      <div id={panel}>{open && <MeaningBody number={number} />}</div>
    </div>
  )
}

function MeaningBody({ number }: { number: number }) {
  const context = useMemo(() => getLaravelContext(), [])
  const { state, reload } = useLoaded<LibraryLevel[]>('levels-of-responsibility', async () => (await competencyLibrariesService.levelsOfResponsibility(context)).data ?? [])

  if (state.status === 'loading') return <Loading rows={2}>Loading the level descriptions…</Loading>
  if (state.status === 'failed') {
    return (
      <PlainState tone="error" action={<button type="button" className="text-sm underline underline-offset-4" onClick={reload}>Try again</button>}>
        {statusOf(state.cause) === 403 ? LEVEL_MEANING_REFUSED : readProblem(state.cause, 'The level descriptions could not be loaded.')}
      </PlainState>
    )
  }

  const meaning = meaningOf(state.value, number)
  if (!meaning || (!meaning.phrase && !meaning.essence && meaning.groups.length === 0)) return <PlainState>The library has no description for this level yet.</PlainState>

  return (
    <div className="animate-in fade-in-0 slide-in-from-top-1 space-y-4 rounded-lg bg-muted/40 p-3 duration-200 motion-reduce:animate-none sm:p-4">
      {(meaning.phrase || meaning.essence) && (
        <div className="space-y-1">
          {meaning.phrase && <p className="text-sm font-medium text-foreground">{meaning.phrase}</p>}
          {meaning.essence && <p className="text-sm text-muted-foreground">{meaning.essence}</p>}
        </div>
      )}
      {meaning.groups.map((group) => (
        <section key={group.name} className="space-y-2">
          {group.name && <h5 className="text-sm font-medium text-foreground">{group.name}</h5>}
          <ul className="space-y-2">
            {group.attributes.map((attribute) => (
              <li key={`${attribute.name}-${attribute.description}`} className="text-sm text-muted-foreground">
                {attribute.name && <span className="font-medium text-foreground">{attribute.name}: </span>}
                {attribute.description}
              </li>
            ))}
          </ul>
        </section>
      ))}
    </div>
  )
}
