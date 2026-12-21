'use client'

/**
 * Master setup: the one list of everything an organisation can set here.
 *
 * ONE grouped list, no side rail: the areas under their module's name, each a sentence row (area-row.tsx). Module chips narrow it and are drawn only when more than one module has
 * a finished area; on a module's own page (`?module=hrms`) the list is that module's alone and there is nothing to narrow. Only areas that are built appear. Under the list, a
 * quiet group says what is set up elsewhere, with a link to the real editor: the screens that already do that job stay where they are and are never copied here.
 *
 * States, each one written: a skeleton while the first read is out, a sentence and "Try again" (or "Sign in again") when it fails, the plain "no right" sentence on a refusal, and
 * a sentence with a way out when there is nothing for this person.
 */

import { useState } from 'react'
import Link from 'next/link'
import { ArrowUpRight, Check } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { Skeleton } from '@/components/ui/skeleton'
import { useAreas, type MasterSetupClient } from '@/hooks/use-master-setup'
import { groupAreas, hubsFor, moduleLabel, modulesWithAreas } from '@/lib/master-setup/modules'
import { cn } from '@/lib/utils'
import { COPY } from './copy'
import { AreaRow } from './area-row'
import { Notice, SignInAgain } from './notice'

const FILTER =
  'inline-flex min-h-10 items-center gap-1 rounded-full border px-3 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8'

export function AreaList({ client, moduleKey, onOpen }: {
  client: MasterSetupClient
  /** The module a page pins (`?module=hrms`), or null for the central list. */
  moduleKey: string | null
  onOpen: (areaKey: string) => void
}) {
  const areas = useAreas(client, moduleKey)
  const [chosen, setChosen] = useState<string | null>(null)

  if (areas.phase === 'loading' || areas.phase === 'idle') {
    return (
      <div role="status" aria-label={COPY.loadingList} className="space-y-3">
        {[0, 1, 2].map((index) => (
          <Skeleton key={index} className="h-20 rounded-lg motion-reduce:animate-none" />
        ))}
      </div>
    )
  }

  if (areas.phase === 'error' || !areas.value) {
    const failure = areas.failure

    return (
      <div className="space-y-3">
        <h2 className="sr-only">{COPY.loadFailedTitle}</h2>
        <Notice tone="error">
          <span className="min-w-0 break-words">{COPY.failure[failure === null || failure.kind === 'invalid' ? 'other' : failure.kind]}</span>
          {failure?.kind === 'signed_out' ? <SignInAgain /> : failure?.kind !== 'forbidden' && (
            <Button type="button" variant="outline" size="sm" className="h-10 sm:h-8" onClick={areas.reload}>{COPY.retry}</Button>
          )}
        </Notice>
      </div>
    )
  }

  const { today, areas: list, hubs } = areas.value
  const modules = modulesWithAreas(list)
  // A module chosen earlier that no longer has an area (the list was read again) shows everything.
  const only = moduleKey === null && chosen !== null && modules.includes(chosen) ? chosen : null
  const groups = groupAreas(list, only)
  const elsewhere = hubsFor(hubs, moduleKey === null ? only : null)

  if (list.length === 0 && hubs.length === 0) {
    return (
      <EmptyState
        className="py-10"
        title={COPY.noSettingsTitle}
        description={COPY.noSettings}
        action={
          <Link href="/platform-services" className="inline-flex min-h-10 items-center text-sm font-medium text-foreground underline underline-offset-4 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 sm:min-h-8">
            {COPY.toServices}
          </Link>
        }
      />
    )
  }

  return (
    <div className="space-y-6">
      {moduleKey === null && modules.length > 1 && (
        <div role="group" aria-label={COPY.moduleFilter} className="flex flex-wrap gap-2">
          {[null, ...modules].map((module) => {
            const on = module === only

            return (
              <button
                key={module ?? 'all'}
                type="button"
                aria-pressed={on}
                onClick={() => setChosen(module)}
                className={cn(FILTER, on ? 'border-foreground bg-muted text-foreground' : 'border-border bg-card text-muted-foreground hover:bg-muted hover:text-foreground')}
              >
                {on && <Check className="size-4" strokeWidth={1.5} aria-hidden="true" />}
                {module === null ? COPY.allModules : moduleLabel(module)}
              </button>
            )
          })}
        </div>
      )}

      {list.length === 0 && <p className="text-sm text-muted-foreground">{COPY.noAreasHere}</p>}

      {groups.map((group) => (
        <section key={group.module} aria-label={COPY.groupLabel(group.label)} className="space-y-2">
          {moduleKey === null && modules.length > 1 && <h2 className="text-sm font-semibold text-foreground">{group.label}</h2>}
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {group.areas.map((area) => (
              <AreaRow key={area.key} area={area} today={today} onOpen={onOpen} />
            ))}
          </ul>
        </section>
      ))}

      {elsewhere.length > 0 && (
        <section aria-labelledby="master-setup-elsewhere" className="space-y-2">
          <h2 id="master-setup-elsewhere" className="text-sm font-semibold text-muted-foreground">{COPY.alsoElsewhere}</h2>
          <ul className="divide-y divide-border overflow-hidden rounded-lg border border-border bg-card">
            {elsewhere.map((hub) => (
              <li key={hub.key}>
                <Link
                  href={hub.href}
                  className="flex min-h-14 items-center justify-between gap-3 px-4 py-3 transition-colors hover:bg-muted/50 focus-visible:bg-muted/50 focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-inset focus-visible:ring-ring/50"
                >
                  <span className="min-w-0">
                    <span className="block break-words text-sm font-medium text-foreground">{hub.title}</span>
                    <span className="block break-words text-sm text-muted-foreground">{hub.purpose}</span>
                  </span>
                  <ArrowUpRight className="size-4 shrink-0 text-muted-foreground" strokeWidth={1.5} aria-hidden="true" />
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  )
}
