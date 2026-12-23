'use client'

import { useId, useState } from 'react'

import { Button } from '@/components/ui/button'
import { barShare, personNextText, progressFraction } from '@/lib/onboarding-guide/guide'
import { fetchPeople } from '@/services/onboarding-guide/api'
import type { JourneySummary, OnboardingModule } from '@/services/onboarding-guide/types'
import { LoadingRows, Notice } from './guide-parts'
import { useLoaded } from './use-guide-data'

const COUNT = new Intl.NumberFormat('en-IN')

/**
 * Who in the organisation has done what: a compact table in a card (a small bar beside each "n of m"), 50 people at most per page, for the people the server lets see it.
 *
 * It asks for nothing the person did not ask for: the page is the server's, the module filter is the server's, and a refusal is shown as one sentence (the tab is only drawn
 * for someone the server said may manage, so a refusal here means their right changed while the page was open).
 */
export function PeopleTab({ pinned, journeys, refresh }: {
  /** The module the page is pinned to with `?module=`, or undefined on the central page. */
  pinned?: OnboardingModule
  journeys: readonly JourneySummary[]
  refresh: number
}) {
  const filterId = useId()
  const [filter, setFilter] = useState<OnboardingModule | ''>('')
  const [page, setPage] = useState(1)
  const only = pinned ?? (filter || undefined)
  const people = useLoaded(() => fetchPeople({ module: only, page }), 'The list of people could not be loaded.', `${only ?? 'all'}:${page}`, refresh, only ?? 'all')
  const data = people.data

  return (
    <div className="mt-6 flex flex-col gap-4">
      {!pinned && journeys.length > 1 && (
        <div className="flex flex-col gap-1 sm:max-w-xs">
          <label htmlFor={filterId} className="text-sm font-medium text-foreground">Module</label>
          <select
            id={filterId}
            name="module"
            value={filter}
            onChange={(event) => { setFilter(event.target.value as OnboardingModule | ''); setPage(1) }}
            className="h-10 w-full rounded-lg border border-input bg-background px-3 text-sm text-foreground focus-visible:border-ring focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/20"
          >
            <option value="">All modules</option>
            {journeys.map((journey) => <option key={journey.module} value={journey.module}>{journey.title}</option>)}
          </select>
        </div>
      )}

      {people.loading && data === null && <LoadingRows rows={6} label="Loading people…" />}

      {!people.loading && data === null && (
        <Notice
          tone="error"
          message={people.denied ? 'You do not have access to this list.' : (people.error ?? 'The list of people could not be loaded.')}
          action={people.denied ? undefined : { label: 'Try again', onClick: people.reload }}
        />
      )}

      {data !== null && (
        <>
          {people.error && <Notice tone="error" message={`The list could not be refreshed. ${people.error}`} action={{ label: 'Try again', onClick: people.reload }} />}

          {data.people.length === 0 ? (
            <p className="text-sm text-muted-foreground">There are no people to show.</p>
          ) : (
            <div role="region" aria-label="People and their progress" aria-busy={people.loading} tabIndex={0} className="overflow-x-auto rounded-2xl border border-border bg-card shadow-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
              <table className="w-full text-sm">
                <caption className="sr-only">People and their progress</caption>
                <thead>
                  <tr className="bg-muted/60 text-left">
                    <th scope="col" className="px-3 py-2.5 text-xs font-medium text-muted-foreground">Person</th>
                    <th scope="col" className="px-3 py-2.5 text-xs font-medium text-muted-foreground">Progress</th>
                    <th scope="col" className="px-3 py-2.5 text-xs font-medium text-muted-foreground">Next step</th>
                  </tr>
                </thead>
                <tbody>
                  {data.people.map((person) => (
                    <tr key={person.id} data-person={person.id} className="border-t border-border">
                      <th scope="row" className="px-3 py-2.5 text-left align-top font-normal">
                        <span className="block break-words text-foreground">{person.name}</span>
                        {person.roleLabel && <span className="block break-words text-xs text-muted-foreground">{person.roleLabel}</span>}
                      </th>
                      <td className="px-3 py-2.5 align-top whitespace-nowrap text-foreground tabular-nums">
                        <span className="inline-flex items-center gap-2">
                          <span>{progressFraction(person)}</span>
                          <span className="hidden h-1.5 w-16 overflow-hidden rounded-full bg-muted sm:block" aria-hidden="true">
                            <span className="block h-full rounded-full bg-primary" style={{ width: `${Math.round(barShare({ done: person.done, total: person.total, skipped: 0 }) * 100)}%` }} />
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-2.5 align-top break-words text-muted-foreground">{personNextText(person)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <p aria-live="polite" className="text-sm text-muted-foreground tabular-nums">
              {`Page ${data.page} of ${data.pages}, ${COUNT.format(data.total)} ${data.total === 1 ? 'person' : 'people'}`}
            </p>
            <div className="flex gap-2">
              <Button type="button" variant="outline" size="lg" aria-label="Previous page" className="min-h-10 touch-manipulation" disabled={data.page <= 1 || people.loading} onClick={() => setPage(data.page - 1)}>Previous</Button>
              <Button type="button" variant="outline" size="lg" aria-label="Next page" className="min-h-10 touch-manipulation" disabled={data.page >= data.pages || people.loading} onClick={() => setPage(data.page + 1)}>Next</Button>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
