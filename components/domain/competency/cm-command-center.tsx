'use client'

import React from 'react'
import { useRouter } from 'next/navigation'
import { useSidebarNavigation } from '@/hooks/use-sidebar-navigation'
import { useCommandCenterAnalytics, useCommandCenterCalendar, useCompetencyCommandCenter } from '@/hooks/use-competency'
import { useAuth } from '@/hooks/use-auth'
import { useProficiencyNames } from '@/hooks/use-proficiency-names'
import { startOfDay } from '@/components/shared/dashboard'
import { isHrAdmin } from '@/types/role'
import { useRecordReadersGate } from '@/hooks/use-record-readers-gate'
import { getLaravelContext } from '@/lib/laravel-context'
import { MY_CAPABILITY_LINK } from '@/lib/competency/record-readers'
import { competencyApprovalService, competencyRequestsToDecide, type CompetencyFilters, type DashboardView } from '@/services/competency'
import { CommandCenterView, type DashboardDecisionsProps } from './cm-command-center-view'
import { RecordReadersOnly } from './record-readers-only'
import { CapabilityWorkflowsPanel } from './capability-workflows-panel'
import { ConnectedCourselessTop } from './cm-courseless-top'

const ALL = 'all'

/**
 * How many competency and framework requests wait for THIS person to decide (the Dashboard's "Waiting for your decision").
 *
 * One small read of the approvals queue, made once, and only when `enabled` - that is, only for the people who decide there (administrator, HR manager, HR executive; the other record readers
 * may see the queue but the server refuses their decision, so a figure for them would count what they cannot act on). Nobody else is asked, so nobody is refused. It does not follow the
 * Center / Department / Job role filters: a request is about a competency, not about a person. It fails quietly into `error` (the figure then says it counted plan approvals only) and is
 * never retried or polled.
 */
function useWaitingCompetencyRequests(enabled: boolean): DashboardDecisionsProps {
  const { user } = useAuth()
  const [state, setState] = React.useState<DashboardDecisionsProps>({ status: 'loading', competency: 0, capped: false })

  React.useEffect(() => {
    if (!enabled) return
    let cancelled = false
    queueMicrotask(async () => {
      try {
        const response = await competencyApprovalService.list(getLaravelContext(user), { status: 'pending' })
        const found = competencyRequestsToDecide(response.data ?? [])
        if (!cancelled) setState({ status: 'ready', competency: found.count, capped: found.capped })
      } catch {
        if (!cancelled) setState({ status: 'error', competency: 0, capped: false })
      }
    })
    return () => {
      cancelled = true
    }
  }, [enabled, user])

  return enabled ? state : { status: 'off', competency: 0, capped: false }
}

/**
 * Capability Intelligence > Dashboard.
 *
 * Owns the three things that need the app around it: the filter state, the data hook and the navigation. Everything that is drawn lives in
 * CommandCenterView, which takes all of it as props so it can be rendered and clicked in a test.
 */
function CommandCenterScreen() {
  const [filters, setFilters] = React.useState<CompetencyFilters>({})
  const [notice, setNotice] = React.useState<string | null>(null)
  // DA4: whose figures. Kept apart from `filters` on purpose: it composes with the Center filter (a Center chosen while the team is shown means "my reports in that Center"), and
  // Reset clears the filters but not the view. The default is the whole organisation, so nothing changes for anyone until a manager picks their team.
  const [view, setView] = React.useState<DashboardView>('organisation')

  const { loading, error, data, filterOptions, retry } = useCompetencyCommandCenter(filters, view)

  // The calendar is its own request too (it never blanks the figures), narrowed by the same filters and team view. `today` is read once per visit; the month starts on the current one.
  const today = React.useMemo(() => startOfDay(new Date()), [])
  const [month, setMonth] = React.useState<Date>(() => new Date(today.getFullYear(), today.getMonth(), 1))
  const [selectedDay, setSelectedDay] = React.useState<Date | undefined>(undefined)
  const feed = useCommandCenterCalendar(filters, view, month, today)
  // The charts are their own request (a slow or missing chart feed never blanks the figures), narrowed by the same filters and team view.
  const charts = useCommandCenterAnalytics(filters, view)

  const router = useRouter()
  const { user } = useAuth()
  const { resolveAccessLink } = useSidebarNavigation()
  // The five level words of this organisation, so a level on the page is always "Level 3 · Applied Expertise" (the defaults until the scale has been read).
  const levelWords = useProficiencyNames()
  // The approvals waiting for this person: asked only of the people who decide them (see useWaitingCompetencyRequests).
  const decisions = useWaitingCompetencyRequests(isHrAdmin(user?.role))

  const onFilterChange = (key: keyof CompetencyFilters, value: string) => {
    setFilters((prev) => {
      const next = { ...prev }
      if (value === ALL || value === '') delete next[key]
      else next[key] = value
      return next
    })
  }

  // resolveAccessLink falls back to '/dashboard' when this profile cannot see the target. Landing there silently looks like a broken link, so say it.
  const onOpen = (link: string, query = '', name = 'that screen') => {
    const path = resolveAccessLink(link)
    if (path === '/dashboard') {
      setNotice(`You do not have access to ${name}. Ask an administrator to grant it under Role & Permissions.`)
      return
    }
    setNotice(null)
    router.push(`${path}${query}`)
  }

  return (
    <CommandCenterView
      filters={filters}
      onFilterChange={onFilterChange}
      onReset={() => setFilters({})}
      loading={loading}
      error={error}
      onRetry={retry}
      data={data}
      filterOptions={filterOptions}
      notice={notice}
      onDismissNotice={() => setNotice(null)}
      onOpen={onOpen}
      canRateOthers={isHrAdmin(user?.role)}
      view={view}
      onViewChange={setView}
      today={today}
      analytics={{ status: charts.status, data: charts.data, onRetry: charts.retry }}
      calendar={{
        status: feed.status,
        events: feed.events,
        month,
        onMonthChange: (next) => { setMonth(next); setSelectedDay(undefined) },
        selected: selectedDay,
        onSelect: setSelectedDay,
        onRetry: feed.retry,
      }}
      decisions={decisions}
      levelWords={levelWords}
      courseless={<ConnectedCourselessTop onAdded={retry} />}
    />
  )
}

/**
 * The Dashboard is the organisation's numbers, so the server answers it only to the people who read people records (QF24). An employee is sent to My Capability instead of opening a screen whose
 * every request would be refused: the gate keeps CommandCenterScreen from mounting until we know who is looking, so for a refused person none of its requests are ever made.
 */
export function CmCommandCenter() {
  const { allowed, openOwn } = useRecordReadersGate(MY_CAPABILITY_LINK, { redirect: true })

  return (
    <RecordReadersOnly allowed={allowed} screen="The Dashboard" own={{ label: 'My Capability', holds: 'your own capability', onOpen: openOwn }}>
      <CommandCenterScreen />
      <CapabilityWorkflowsPanel />
    </RecordReadersOnly>
  )
}
