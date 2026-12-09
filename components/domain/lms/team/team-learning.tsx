'use client'

import React, { useCallback, useMemo, useState } from 'react'
import { useRouter } from 'next/navigation'
import { Lock, UsersRound } from 'lucide-react'

import { Button } from '@/components/ui/button'
import { EmptyState } from '@/components/ui/empty-state'
import { ErrorState } from '@/components/ui/error-state'
import { Select } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { PageTabs, TabPanel, type PageTab } from '@/components/shared/scaffolds/page-tabs'
import { useAuth } from '@/hooks/use-auth'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import {
  useReminderLedger,
  useTeamActions,
  useTeamDepartments,
  useTeamPeople,
  useTeamSummary,
  useToday,
} from '@/hooks/use-team-learning'
import { LMS_MY_LEARNING_ACCESS_LINK } from '@/lib/gtg-navigation'
import { departmentOptions, reminderSentSentence, scopeDescription, type TeamFilterId } from '@/lib/lms/team-learning'
import { isHrAdmin } from '@/types/role'
import type { TeamPersonRow } from '@/services/lms'
import { PersonDrawer, type RequestTarget } from './person-drawer'
import { RequestCourseDialog } from './request-course-dialog'
import { TeamAttention, useAttention } from './team-attention'
import { TeamOverview } from './team-overview'
import { TeamPeople } from './team-people'

/**
 * TEAM LEARNING (S5, owner decision D6): what a manager, a department head or HR sees of their people's learning, and the two things they can do about it.
 *
 * Three tabs. Overview says the state of the team in a sentence and shows the figures behind it. People is the searchable, filterable list; a row opens the
 * person's courses in a drawer, where a reminder is sent or a course is requested. Needs attention lists who is overdue or due within the week, one click to
 * remind each. Who is in scope is the server's decision from the signed-in role: a manager sees direct reports, a department head the department, HR and
 * administrators the whole organization (with a department filter here). An executive sees the totals only.
 *
 * Reminders are in-app notifications; nothing here sends e-mail or SMS. A request for a course goes to HR for approval, except that HR and administrators may
 * assign directly.
 *
 * Every state is drawn: loading (skeletons shaped like what is coming), an empty team, a filter that matches nobody, an error with a retry, the refusal for a
 * role that manages nobody (403), the daily reminder limit (429), a duplicate request (409), and a person who left the team (404).
 */

type TabId = 'overview' | 'people' | 'attention'

export function TeamLearning() {
  const { user } = useAuth()
  const router = useRouter()
  const { resolveAccessLink } = useSidebarNavigation()
  const today = useToday()

  const [tab, setTab] = useState<TabId>('overview')
  const [departmentId, setDepartmentId] = useState<number | null>(null)

  // The People tab's own query: kept here so a cell of the Overview can open it already filtered.
  const [filter, setFilter] = useState<TeamFilterId>('all')
  const [search, setSearch] = useState('')
  const [page, setPage] = useState(1)

  const [selected, setSelected] = useState<TeamPersonRow | null>(null)
  const [drawerOpen, setDrawerOpen] = useState(false)

  const [requestTarget, setRequestTarget] = useState<RequestTarget | null>(null)
  const [requestOpen, setRequestOpen] = useState(false)
  // A new session per opening: the dialog's form starts empty every time instead of showing the last person's draft.
  const [requestSession, setRequestSession] = useState(0)

  const summaryState = useTeamSummary(departmentId)
  const summary = summaryState.summary

  const canSeePeople = summary?.can_see_people !== false
  const canAssignDirectly = summary?.can_assign_directly ?? isHrAdmin(user?.role)

  const departments = useTeamDepartments(summary?.scope === 'organization')
  const departmentChoices = useMemo(() => departmentOptions(departments), [departments])

  const hasTeam = (summary?.people ?? 0) > 0
  const peopleState = useTeamPeople({ filter, search, page, departmentId }, tab === 'people' && canSeePeople && hasTeam)
  const attention = useAttention(departmentId, today, canSeePeople && hasTeam && tab !== 'people')

  const actions = useTeamActions()
  const sentLine = useCallback((name: string) => reminderSentSentence(name), [])
  const reminders = useReminderLedger(actions.remind, sentLine)

  const openPerson = useCallback((row: TeamPersonRow) => {
    setSelected(row)
    setDrawerOpen(true)
  }, [])

  const showPeople = useCallback((next: TeamFilterId) => {
    setFilter(next)
    setSearch('')
    setPage(1)
    setTab('people')
  }, [])

  const changeFilter = useCallback((next: TeamFilterId) => {
    setFilter(next)
    setPage(1)
  }, [])

  const changeSearch = useCallback((next: string) => {
    setSearch(next)
    setPage(1)
  }, [])

  const changeDepartment = (value: string) => {
    setDepartmentId(value ? Number(value) : null)
    setPage(1)
  }

  const askForCourse = (target: RequestTarget) => {
    setRequestTarget(target)
    setRequestSession((current) => current + 1)
    setRequestOpen(true)
  }

  /* ─── The page around the tabs ───────────────────────────────────────────── */

  const header = (
    <div className="flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0">
        <h1 className="text-2xl font-semibold tracking-tight text-foreground">Team Learning</h1>
        <p className="mt-1 text-sm text-muted-foreground">{summary ? scopeDescription(summary.scope) : 'The people you manage'}</p>
      </div>

      {departmentChoices.length > 0 && (
        <div className="w-full sm:w-64">
          <Select
            aria-label="Department"
            value={departmentId === null ? '' : String(departmentId)}
            onChange={changeDepartment}
            options={[{ label: 'All departments', value: '' }, ...departmentChoices]}
          />
        </div>
      )}
    </div>
  )

  if (summaryState.loading) {
    return (
      <div className="flex flex-col gap-6 p-4 sm:p-6" role="status" aria-busy="true" aria-label="Loading Team Learning">
        <div className="space-y-2">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Team Learning</h1>
          <Skeleton className="h-4 w-48" />
        </div>
        <Skeleton className="h-9 w-72 max-w-full" />
        <div className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border border-border bg-border sm:grid-cols-3 lg:grid-cols-6" aria-hidden="true">
          {Array.from({ length: 6 }).map((_, index) => (
            <div key={index} className="space-y-2 bg-card px-4 py-3">
              <Skeleton className="h-4 w-20" />
              <Skeleton className="h-7 w-10" />
              <Skeleton className="h-3 w-14" />
            </div>
          ))}
        </div>
      </div>
    )
  }

  if (summaryState.error) {
    // 403 is the answer for a role that manages nobody: not a fault, so it is not drawn as one.
    if (summaryState.error.status === 403) {
      return (
        <div className="flex flex-col gap-6 p-4 sm:p-6">
          <h1 className="text-2xl font-semibold tracking-tight text-foreground">Team Learning</h1>
          <EmptyState
            icon={<Lock className="size-8" aria-hidden="true" />}
            title="Team Learning is for people who manage others"
            description={summaryState.error.message}
            action={
              <Button type="button" variant="outline" size="sm" onClick={() => router.push(resolveAccessLink(LMS_MY_LEARNING_ACCESS_LINK))}>
                Open My Learning
              </Button>
            }
          />
        </div>
      )
    }

    return (
      <div className="p-4 sm:p-6">
        <ErrorState title="Couldn't load Team Learning" description={summaryState.error.message} retry={summaryState.retry} />
      </div>
    )
  }

  if (!summary) return null

  /* ─── An empty team ──────────────────────────────────────────────────────── */

  if (!hasTeam) {
    const narrowed = departmentId !== null

    return (
      <div className="flex flex-col gap-6 p-4 sm:p-6">
        {header}
        <EmptyState
          icon={<UsersRound className="size-8" aria-hidden="true" />}
          title={narrowed ? 'No one in this department' : 'No one on your team yet'}
          description={
            narrowed
              ? 'There are no other active people in the department you chose.'
              : summary.scope === 'department'
                ? 'No other active people are in your department. They appear here as they are added.'
                : summary.scope === 'organization'
                  ? 'There are no other active people in the organization yet.'
                  : 'People appear here when they have you as their reporting manager. If you expected to see someone, ask HR to check their reporting manager.'
          }
          action={
            narrowed ? (
              <Button type="button" variant="outline" size="sm" onClick={() => changeDepartment('')}>
                Show all departments
              </Button>
            ) : undefined
          }
        />
      </div>
    )
  }

  /* ─── The screen ─────────────────────────────────────────────────────────── */

  const overview = (
    <TeamOverview
      summary={summary}
      refreshing={summaryState.refreshing}
      attention={attention}
      today={today}
      reminders={reminders}
      canSeePeople={canSeePeople}
      onOpenPerson={openPerson}
      onShowPeople={showPeople}
      onShowAttention={() => setTab('attention')}
    />
  )

  const tabs: PageTab[] = [
    { id: 'overview', label: 'Overview' },
    { id: 'people', label: 'People', count: summary.people },
    { id: 'attention', label: 'Needs attention', count: summary.overdue > 0 ? summary.overdue : null },
  ]

  return (
    <div className="flex flex-col gap-6 p-4 sm:p-6">
      {header}

      {/* Spoken, not shown: what a click on a reminder did. */}
      <div role="status" aria-live="polite" className="sr-only">
        {reminders.announcement}
      </div>

      {canSeePeople ? (
        <div className="flex flex-col gap-5">
          <PageTabs tabs={tabs} active={tab} onChange={(id) => setTab(id as TabId)} label="Team Learning sections" idPrefix="team-learning" />

          <TabPanel id="overview" active={tab} idPrefix="team-learning">
            {overview}
          </TabPanel>

          <TabPanel id="people" active={tab} idPrefix="team-learning">
            <TeamPeople
              state={peopleState}
              filter={filter}
              search={search}
              page={page}
              today={today}
              onFilterChange={changeFilter}
              onSearchChange={changeSearch}
              onPageChange={setPage}
              onOpen={openPerson}
            />
          </TabPanel>

          <TabPanel id="attention" active={tab} idPrefix="team-learning">
            <TeamAttention
              data={attention}
              today={today}
              reminders={reminders}
              onOpen={openPerson}
              onShowPeople={(next) => showPeople(next)}
            />
          </TabPanel>
        </div>
      ) : (
        // An executive reads the totals only: one view, no tabs to hide the rest behind.
        overview
      )}

      <PersonDrawer
        open={drawerOpen}
        row={selected}
        today={today}
        reminders={reminders}
        onClose={() => setDrawerOpen(false)}
        onRequestCourse={askForCourse}
      />

      <RequestCourseDialog
        key={requestSession}
        open={requestOpen}
        target={requestTarget}
        canAssignDirectly={canAssignDirectly}
        today={today}
        onClose={() => setRequestOpen(false)}
      />
    </div>
  )
}
