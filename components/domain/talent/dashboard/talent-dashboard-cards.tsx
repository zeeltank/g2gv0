'use client'

import * as React from 'react'
import { AlertCircle, ArrowRight, CheckCircle2 } from 'lucide-react'
import { ActionList, ActivityList, DASHBOARD_GRID, Panel, RowShell, type ActionItem, type ActivityRow } from '@/components/shared/dashboard'
import {
  ACTION_EMPTY_TEXT,
  ACTIVITY_EMPTY_TEXT,
  QUICK_LINKS_EMPTY_TEXT,
  buildActionList,
  buildActivityRows,
  visibleQuickLinks,
  type ActionRowModel,
  type ActivityRowModel,
  type DashboardTarget,
} from '@/lib/talent/dashboard-cards'
import type { TalentActionItem, TalentActivityEntry } from '@/types/talent-dashboard'

/**
 * The three cards at the foot of the Talent dashboard (UI rework of 25 Dec 2026): "My action items", "Recent activity" and "Quick links", built from the dashboard kit.
 *
 * Props only: no hook, no router, no request. The page hands them the server's rows, says where a click goes (`onOpen`) and which screens the person may open (`canOpen`), and
 * every sentence, every sort and the permission rule come from `lib/talent/dashboard-cards.ts`. Each card is a Panel and fails on its own: its own loading, error (with
 * "Try again") and empty state, so a list that could not be built never blanks the figures above it.
 */

export type CardsOpen = (target: DashboardTarget, query?: string) => void

const MARKS = {
  success: <CheckCircle2 aria-hidden="true" className="mr-1.5 inline size-3.5 align-text-bottom text-success" />,
  danger: <AlertCircle aria-hidden="true" className="mr-1.5 inline size-3.5 align-text-bottom text-destructive" />,
} as const

/** The row's mark: an icon and a visually hidden word, only for a row whose tone says "done" or "look at this". The word is what a screen reader hears; the icon is what the rest see. */
function markFor(row: ActivityRowModel): React.ReactNode {
  if (row.tone !== 'success' && row.tone !== 'danger') return undefined

  return (
    <>
      {MARKS[row.tone]}
      <span className="sr-only">{row.srText} </span>
    </>
  )
}

export interface ActionItemsCardProps {
  items: readonly TalentActionItem[]
  /** The chosen center's name, or null for the whole organisation (the rows about hiring then say "All centers"). */
  centerName: string | null
  loading?: boolean
  /** The server's sentence when this list could not be built. */
  error?: string | null
  onRetry: () => void
  onOpen: CardsOpen
  className?: string
}

export function ActionItemsCard({ items, centerName, loading = false, error = null, onRetry, onOpen, className }: ActionItemsCardProps) {
  const list = React.useMemo(() => buildActionList(items, centerName), [items, centerName])
  const empty = list.top.length === 0 && list.more.length === 0

  const toItem = React.useCallback(
    (row: ActionRowModel): ActionItem => ({ key: row.key, title: row.title, detail: row.detail || undefined, onSelect: () => onOpen(row.menu, row.query) }),
    [onOpen],
  )

  return (
    <Panel
      title="My action items"
      testId="talent-action-items"
      className={className}
      state={loading ? 'loading' : error ? 'error' : empty ? 'empty' : 'ready'}
      errorText={error ?? undefined}
      onRetry={onRetry}
      emptyText={ACTION_EMPTY_TEXT}
    >
      <ActionList items={list.top.map(toItem)} more={list.more.map(toItem)} emptyText={ACTION_EMPTY_TEXT} />
    </Panel>
  )
}

export interface RecentActivityCardProps {
  entries: readonly TalentActivityEntry[]
  centerName: string | null
  loading?: boolean
  error?: string | null
  onRefresh: () => void
  onOpen: CardsOpen
  /** The time "now" is for the "2h ago" words: a parameter so a test can fix it. */
  now?: number
  className?: string
}

export function RecentActivityCard({ entries, centerName, loading = false, error = null, onRefresh, onOpen, now, className }: RecentActivityCardProps) {
  const rows = React.useMemo(() => buildActivityRows(entries, { centerChosen: centerName !== null, now }), [entries, centerName, now])

  const listRows: ActivityRow[] = React.useMemo(
    () =>
      rows.map((row) => ({
        id: row.id,
        actor: row.sentence,
        action: row.line2,
        time: row.time,
        timeTitle: row.timeTitle || undefined,
        meta: markFor(row),
        onSelect: () => onOpen(row.target),
      })),
    [rows, onOpen],
  )

  return (
    <Panel
      title="Recent activity"
      description={centerName ? `People at ${centerName}. Hiring is not shown here.` : undefined}
      testId="talent-recent-activity"
      className={className}
      action={{ label: 'Refresh', onSelect: onRefresh, ariaLabel: 'Refresh recent activity' }}
      state={loading ? 'loading' : error ? 'error' : rows.length === 0 ? 'empty' : 'ready'}
      errorText={error ?? undefined}
      onRetry={onRefresh}
      emptyText={ACTIVITY_EMPTY_TEXT}
    >
      <ActivityList rows={listRows} ariaLabel="Recent activity" emptyText={ACTIVITY_EMPTY_TEXT} />
    </Panel>
  )
}

export interface QuickLinksCardProps {
  /** The person may open this screen: the screen is in their menu (`resolveAccessLink(link) !== '/dashboard'`). */
  canOpen: (target: DashboardTarget) => boolean
  /** An HR administrator gets the shortcuts that create something; everyone else gets "Open <screen>". */
  isHrAdmin: boolean
  onOpen: CardsOpen
  className?: string
}

export function QuickLinksCard({ canOpen, isHrAdmin, onOpen, className }: QuickLinksCardProps) {
  const groups = visibleQuickLinks({ canOpen, isHrAdmin })

  return (
    <Panel title="Quick links" testId="talent-quick-links" className={className} state={groups.length === 0 ? 'empty' : 'ready'} emptyText={QUICK_LINKS_EMPTY_TEXT}>
      <div className="flex flex-col gap-4">
        {groups.map((group) => (
          <div key={group.group} className="flex flex-col gap-1">
            <h3 className="text-xs text-muted-foreground">{group.group}</h3>
            <ul className="-mx-3 flex flex-col">
              {group.rows.map((row) => (
                <li key={row.key} data-link={row.key}>
                  <RowShell onSelect={() => onOpen(row.target, row.query)} className="flex items-center gap-3 py-1.5">
                    <span className="min-w-0 flex-1 break-words text-sm text-foreground">{row.label}</span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  </RowShell>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </div>
    </Panel>
  )
}

export interface TalentDashboardCardsProps {
  actionItems: readonly TalentActionItem[]
  activity: readonly TalentActivityEntry[]
  /** The sentence the server gave for a list it could not build (`section_errors`). */
  errors?: { action_items?: string; activity?: string }
  centerName: string | null
  canOpen: (target: DashboardTarget) => boolean
  isHrAdmin: boolean
  onOpen: CardsOpen
  onRefresh: () => void
  now?: number
}

/** The row of three cards: action items (5 of 12 columns), recent activity (4) and quick links (3), each as tall as its own content. */
export function TalentDashboardCards({ actionItems, activity, errors, centerName, canOpen, isHrAdmin, onOpen, onRefresh, now }: TalentDashboardCardsProps) {
  return (
    <div className={DASHBOARD_GRID} data-testid="talent-dashboard-cards">
      <ActionItemsCard className="lg:col-span-5" items={actionItems} centerName={centerName} error={errors?.action_items} onRetry={onRefresh} onOpen={onOpen} />
      <RecentActivityCard className="lg:col-span-4" entries={activity} centerName={centerName} error={errors?.activity} onRefresh={onRefresh} onOpen={onOpen} now={now} />
      <QuickLinksCard className="lg:col-span-3" canOpen={canOpen} isHrAdmin={isHrAdmin} onOpen={onOpen} />
    </div>
  )
}
