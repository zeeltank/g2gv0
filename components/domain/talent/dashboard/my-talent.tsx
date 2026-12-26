'use client'

/**
 * Talent Management -> Talent Dashboard, as an employee sees it: "My Talent".
 *
 * The HR dashboard is the organisation's hiring, onboarding and exit picture. This is one person's: where their own onboarding stands, whether they have an exit
 * in progress, how many internal jobs are open to them, and how many reviews and goals they have. Plain rows with a sentence each, not a wall of figures.
 *
 * A row offers a link only when the person can open the screen it names: the menu the server sent them is the list of what they may open (a hidden row is
 * absent from it), so a link is drawn only when its address is in that menu. A row with no link is still shown - the figure is theirs whether or not there is a
 * screen to go deeper into.
 */

import * as React from 'react'
import Link from 'next/link'

import { Progress } from '@/components/ui/progress'
import { useAuth } from '@/hooks/use-auth'
import { useMyOnboarding, useMySummary } from '@/hooks/use-my-talent'
import { usePerformanceGoals, usePerformanceReviews } from '@/hooks/use-performance'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import {
  getRouteByAccessLink,
  TALENT_MOBILITY_ACCESS_LINK,
  TALENT_MY_INTERVIEWS_ACCESS_LINK,
  TALENT_OFFBOARDING_ACCESS_LINK,
  TALENT_ONBOARDING_ACCESS_LINK,
  TALENT_PERFORMANCE_ACCESS_LINK,
} from '@/lib/gtg-navigation'
import { getLaravelContext } from '@/lib/laravel-context'
import type { MyOnboarding, MyOnboardingSummary, MyTask } from '@/types/my-talent'
import { isPermissionRefusal } from '../onboarding/screen-access'
import { MyError, MyLoading, MyScreenHeader, exitStatusWords, formatDay, sentenceCase } from '../my-talent-shared'
import { localIsoDate } from '../onboarding/date-value'
import { isTaskDone, splitTasks } from '../onboarding/my-onboarding'

/**
 * Only a count is wanted from the two lists, so a page of one row is enough: the total comes with it.
 *
 * `user_id_filter` is the person's OWN id, as the Performance screen's own "mine" views send it. The reviews list narrows an Employee to their own rows on the
 * server; the goals list does not (it answers the whole organisation unless it is asked for one person), so the filter is sent on both rather than trusting
 * either to be narrowed. The organisation-wide /performance/overview is not used at all: its totals are everybody's.
 */
function ownRows(userId: string) {
  return { per_page: 1, user_id_filter: userId }
}

/** The task the person should do next: their own, still open, soonest due (undated ones last). */
export function nextTask(onboarding: MyOnboarding | null | undefined): MyTask | null {
  if (!onboarding) return null
  return splitTasks(onboarding.tasks).mine.find((task) => !isTaskDone(task)) ?? null
}

const plural = (count: number, one: string, many: string) => `${count.toLocaleString('en-IN')} ${count === 1 ? one : many}`

/* ------------------------------------------------------------------ *
 * One row
 * ------------------------------------------------------------------ */

function Row({ title, link, children }: { title: string; link?: { href: string; label: string } | null; children: React.ReactNode }) {
  const headingId = React.useId()
  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-2 py-5 sm:flex-row sm:items-start sm:justify-between sm:gap-8">
      <div className="min-w-0 flex-1">
        <h2 id={headingId} className="text-base font-semibold text-foreground">
          {title}
        </h2>
        <div className="mt-1 space-y-1.5 text-sm text-muted-foreground">{children}</div>
      </div>
      {link ? (
        <Link
          href={link.href}
          className="inline-flex min-h-6 shrink-0 items-center rounded-sm text-sm font-medium text-primary underline-offset-4 hover:underline focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
        >
          {link.label}
        </Link>
      ) : null}
    </section>
  )
}

function OnboardingBody({ summary, detail }: { summary: MyOnboardingSummary; detail: MyOnboarding | null | undefined }) {
  const percent = summary.progress_percent === null || summary.progress_percent === undefined ? null : Math.max(0, Math.min(100, Math.round(summary.progress_percent)))
  const joining = formatDay(summary.joining_date)
  const joined = Boolean(summary.joining_date) && summary.joining_date!.slice(0, 10) <= localIsoDate(new Date())
  const next = nextTask(detail)
  const nextDue = formatDay(next?.due_date)
  const mineLeft = detail ? splitTasks(detail.tasks).mine.filter((task) => !isTaskDone(task)).length : null

  return (
    <>
      <p>
        {summary.stage ? `Stage: ${sentenceCase(summary.stage)}. ` : ''}
        {summary.tasks_total === 0
          ? 'No tasks have been set up yet.'
          : summary.tasks_open === 0
            ? `All ${summary.tasks_total} tasks are done.`
            : `${plural(summary.tasks_open, 'task is', 'tasks are')} still open out of ${summary.tasks_total}.`}
        {joining ? ` You ${joined ? 'joined' : 'join'} on ${joining}.` : ''}
      </p>
      {percent !== null ? (
        <div className="max-w-sm">
          <Progress value={percent} role="progressbar" aria-label="Onboarding progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent} />
          <p className="mt-1">{percent}% done</p>
        </div>
      ) : null}
      {next ? (
        <p className="text-foreground">
          Next for you: <span className="font-medium">{next.title}</span>
          {nextDue ? `, due ${nextDue}` : ''}.
        </p>
      ) : mineLeft === 0 ? (
        <p>Nothing is waiting on you right now.</p>
      ) : null}
    </>
  )
}

/* ------------------------------------------------------------------ *
 * The screen
 * ------------------------------------------------------------------ */

export function MyTalent() {
  const summary = useMySummary()
  // The detail is only for "next task"; a journey that does not exist is not asked about, and a failure here costs the row its next-task line, not the page.
  const hasJourney = summary.data?.onboarding?.has_journey === true
  const detail = useMyOnboarding(0, hasJourney)

  const { user } = useAuth()
  const userId = React.useMemo(() => getLaravelContext(user).userId, [user])
  const own = React.useMemo(() => ownRows(userId), [userId])
  const reviews = usePerformanceReviews(own, 0)
  // Without an id there is nobody to count for, and an unfiltered goals list is the organisation's.
  const goals = usePerformanceGoals(own, userId !== '', 0)

  const { modules, loaded } = useSidebarNavigation()
  /** A link to a screen, only if that screen is in this person's menu. */
  const linkTo = React.useCallback(
    (accessLink: string, label: string) => {
      const href = loaded ? getRouteByAccessLink(modules, accessLink) : undefined
      return href ? { href, label } : null
    },
    [modules, loaded],
  )

  const { retry: retryReviews } = reviews
  const { retry: retryGoals } = goals
  const retryPerformance = React.useCallback(() => {
    void retryReviews()
    void retryGoals()
  }, [retryReviews, retryGoals])

  const performanceLoading = reviews.loading || goals.loading
  const performanceError = reviews.error ?? goals.error
  // A profile with no right to the performance screens is simply not shown that row: there is nothing it could do about being told.
  const performanceRefused = isPermissionRefusal(performanceError)

  const header = <MyScreenHeader title="My Talent" description="Your onboarding, your exit, the jobs open inside the organisation, and your reviews and goals." />

  if (summary.loading) {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <MyLoading label="Loading your talent summary" rows={6} />
      </div>
    )
  }

  if (summary.failure && summary.data === undefined) {
    return (
      <div className="w-full max-w-3xl pb-12">
        {header}
        <MyError failure={summary.failure} what="your talent summary" onRetry={summary.retry} />
      </div>
    )
  }

  const data = summary.data
  const exit = data?.exit?.has_case ? data.exit : null
  const exitWords = exit ? exitStatusWords(exit.status) : null
  const lastDay = formatDay(exit?.last_working_day)
  const jobs = data?.internal_jobs_open ?? 0
  const upcomingInterviews = data?.interviews?.upcoming ?? 0
  // wave 2: the scorecards the person still owes (their interview is over and nothing of theirs is in). Absent from a server that cannot say.
  const scorecardsDue = data?.interviews?.feedback_due ?? 0

  return (
    <div className="w-full max-w-3xl pb-12">
      {header}
      <div className="divide-y divide-border border-y border-border">
        {upcomingInterviews > 0 || scorecardsDue > 0 ? (
          <Row title="My interviews" link={linkTo(TALENT_MY_INTERVIEWS_ACCESS_LINK, 'Open my interviews')}>
            {upcomingInterviews > 0 ? <p className="text-foreground">{upcomingInterviews} upcoming</p> : null}
            {scorecardsDue > 0 ? <p className="text-foreground">{scorecardsDue === 1 ? '1 scorecard due' : `${scorecardsDue} scorecards due`}</p> : null}
            <p>Open one to read about the candidate before you meet them{scorecardsDue > 0 ? ' or to give your scorecard' : ''}.</p>
          </Row>
        ) : null}

        <Row title="Your onboarding" link={data?.onboarding?.has_journey ? linkTo(TALENT_ONBOARDING_ACCESS_LINK, 'Open my onboarding') : null}>
          {data?.onboarding?.has_journey ? (
            <OnboardingBody summary={data.onboarding} detail={detail.data} />
          ) : (
            <p>HR has not started your onboarding yet.</p>
          )}
        </Row>

        <Row title="Your exit" link={exit ? linkTo(TALENT_OFFBOARDING_ACCESS_LINK, 'Open my exit') : null}>
          {exit && exitWords ? (
            <p>
              {exitWords.label}.{exitWords.sentence ? ` ${exitWords.sentence}` : ''}
              {lastDay ? ` Your last working day is ${lastDay}.` : ''}
            </p>
          ) : (
            <p>You have no exit in progress.</p>
          )}
        </Row>

        <Row title="Internal jobs" link={linkTo(TALENT_MOBILITY_ACCESS_LINK, 'See internal jobs')}>
          <p>{jobs > 0 ? `${plural(jobs, 'internal job is', 'internal jobs are')} open for applications.` : 'No internal jobs are open right now.'}</p>
        </Row>

        {performanceRefused ? null : (
          <Row title="Your performance" link={linkTo(TALENT_PERFORMANCE_ACCESS_LINK, 'Open my performance')}>
            {performanceLoading ? (
              <MyLoading label="Loading your reviews and goals" rows={1} />
            ) : performanceError ? (
              <MyError failure={{ kind: 'fault', message: performanceError, fields: {} }} what="your reviews and goals" onRetry={retryPerformance} />
            ) : reviews.pagination.total === 0 && goals.pagination.total === 0 ? (
              <p>You have no reviews or goals yet.</p>
            ) : (
              <p>
                You have {plural(reviews.pagination.total, 'review', 'reviews')} and {plural(goals.pagination.total, 'goal', 'goals')}.
              </p>
            )}
          </Row>
        )}
      </div>
      {summary.failure ? <MyError failure={summary.failure} what="your talent summary" onRetry={summary.retry} className="mt-4" /> : null}
    </div>
  )
}
