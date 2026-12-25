'use client'

import Link from 'next/link'
import { useEffect, useId, useState } from 'react'
import { Button, buttonVariants } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { useAuth } from '@/hooks/use-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { TALENT_ADMINISTRATION_ACCESS_LINK } from '@/lib/gtg-navigation'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { isHrAdmin } from '@/types/role'
import {
  ADD_LINK, COULD_NOT_LOAD, failureOf, firstNameOf, HEADING, hiringTeamHref, hiringTeamView, LOADING, NOT_ON_THE_TEAM, OPEN_LINK, TRY_AGAIN,
} from './employee-hiring-team-model'

/** What one read came to: the answer's data, a failure worth a "Try again", or nothing to say (a refusal, a person or route not found). */
type Result = { kind: 'answer'; data: unknown } | { kind: 'failed' } | { kind: 'hidden' }

/**
 * The hiring team, as the person sees it in the employee drawer: whether this person is on it, the role they hold there, whether they are switched on, the department they were added for, the day they
 * were added, their own system role, and one sentence when that system role cannot open Recruitment (Talent round 2, 25 Dec 2026). Read only: it changes nothing; the team is managed on Talent >
 * Administration, where the link goes (drawn only when this person's menu holds that screen).
 *
 * It is made of what `GET /employees-management/{id}/hiring-team` says, which is built by the same reader as the roster there, so the two cannot disagree.
 *
 * Who is asked: HR only (administrator, hr_manager, hr_executive, the tier the server holds the route to). For anybody else it makes no request and draws nothing.
 * What it draws: a quiet line while the read runs; for a person who is not on the team one quiet line (with a way to add them); for a member the lines and a way to open the team; a visible
 * "Try again" ONLY when the server failed or did not answer; and NOTHING (no heading, no box, no error) for a refusal (403), a person or route not found (404) and an answer that is not an answer.
 */
export function EmployeeHiringTeam({ employeeId, firstName, fullName }: {
  employeeId: number | string
  /** The person's first name as the drawer holds it; the sentence about their system role speaks of them by it. */
  firstName?: string | null
  /** Used for the first name only when the drawer holds no separate first name. */
  fullName?: string | null
}) {
  const { user } = useAuth()

  // Role only gates what is DRAWN and ASKED; the server decides what is allowed.
  if (!isHrAdmin(user?.role)) return null

  return <HiringTeamRead employeeId={employeeId} first={firstNameOf(firstName, fullName)} />
}

function HiringTeamRead({ employeeId, first }: { employeeId: number | string; first: string }) {
  const id = Number(employeeId)
  const headingId = useId()
  const { resolveAccessLink } = useSidebarNavigation()
  const [attempt, setAttempt] = useState(0)

  // The answer is kept with the person and the try it was read for, so a new person (or a new try) is never shown the last answer while its own is on its way.
  const [read, setRead] = useState<{ id: number; attempt: number; result: Result } | null>(null)

  useEffect(() => {
    if (!Number.isInteger(id) || id <= 0) return
    let live = true
    employeeDirectoryService.hiringTeam(id).then(
      (answer) => {
        if (live) setRead({ id, attempt, result: { kind: 'answer', data: answer?.data } })
      },
      (error: unknown) => {
        if (live) setRead({ id, attempt, result: { kind: failureOf(error) === 'retry' ? 'failed' : 'hidden' } })
      },
    )
    return () => { live = false }
  }, [id, attempt])

  if (!Number.isInteger(id) || id <= 0) return null

  const result = read && read.id === id && read.attempt === attempt ? read.result : null

  if (result === null) {
    return (
      <div role="status" aria-busy="true">
        <span className="sr-only">{LOADING}</span>
        <Skeleton className="h-4 w-48" />
      </div>
    )
  }

  if (result.kind === 'hidden') return null

  // The first name is only words in a sentence: it is applied here, so a name that arrives after the read never makes a second one.
  const view = result.kind === 'answer' ? hiringTeamView(result.data, id, first) : null
  if (result.kind === 'answer' && view === null) return null

  const address = hiringTeamHref(resolveAccessLink(TALENT_ADMINISTRATION_ACCESS_LINK), TALENT_ADMINISTRATION_ACCESS_LINK)

  return (
    <section aria-labelledby={headingId} className="space-y-4">
      <h3 id={headingId} className="text-base font-medium text-foreground">{HEADING}</h3>

      {result.kind === 'failed' && (
        <div role="alert" className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-destructive">
          <p>{COULD_NOT_LOAD}</p>
          <Button type="button" variant="outline" size="sm" onClick={() => setAttempt((count) => count + 1)}>{TRY_AGAIN}</Button>
        </div>
      )}

      {view?.kind === 'none' && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="text-sm text-muted-foreground">{NOT_ON_THE_TEAM}</p>
          {address && <Link href={address} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{ADD_LINK}</Link>}
        </div>
      )}

      {view?.kind === 'member' && (
        <div className="space-y-4">
          <dl className="grid gap-x-6 gap-y-4 sm:grid-cols-2">
            {view.lines.map((line) => (
              <div key={line.key} className="min-w-0">
                <dt className="text-sm text-muted-foreground">{line.label}</dt>
                <dd className="text-sm text-foreground"><span className="block break-words">{line.value}</span></dd>
              </div>
            ))}
          </dl>
          {view.recruitmentSentence && <p className="text-sm text-foreground">{view.recruitmentSentence}</p>}
          {address && <Link href={address} className={buttonVariants({ variant: 'outline', size: 'sm' })}>{OPEN_LINK}</Link>}
        </div>
      )}
    </section>
  )
}
