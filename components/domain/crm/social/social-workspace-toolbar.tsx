'use client'

/** The row of controls between the account strip and the calendar or the list: which view, which period, which networks and statuses, and the posts that have no date yet. */
import { CalendarDays, List } from 'lucide-react'
import type { CalendarView } from '@/lib/social/calendar-model'
import { togglePlatform, toggleStatus, type WorkspaceFilters } from '@/lib/social/workspace-filters'
import type { SocialPlatform } from '@/services/social'
import { SocialCalendarTray } from './social-calendar-tray'
import { PeriodNav, PlatformToggles, SegmentedControl, StatusFilter } from './social-filters'

type TrayProps = Parameters<typeof SocialCalendarTray>[0]

interface Props {
  mode: 'calendar' | 'posts'
  onMode: (mode: 'calendar' | 'posts') => void
  view: CalendarView
  /** The chosen size of the calendar (on a phone the view is always the month, whatever was chosen). */
  viewChoice: CalendarView
  onViewChoice: (view: CalendarView) => void
  phone: boolean
  periodLabel: string
  busy: boolean
  onStep: (direction: -1 | 1) => void
  onToday: () => void
  available: readonly SocialPlatform[]
  filters: WorkspaceFilters
  onFilters: (next: WorkspaceFilters) => void
  tray: TrayProps
}

export function SocialWorkspaceToolbar({ mode, onMode, view, viewChoice, onViewChoice, phone, periodLabel, busy, onStep, onToday, available, filters, onFilters, tray }: Props) {
  const calendar = mode === 'calendar'
  return (
    <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
      <SegmentedControl
        label="View"
        value={mode}
        onChange={onMode}
        options={[{ value: 'calendar', label: 'Calendar', Icon: CalendarDays }, { value: 'posts', label: 'Posts', Icon: List }]}
      />
      {calendar && <PeriodNav view={view} label={periodLabel} busy={busy} onStep={onStep} onToday={onToday} />}
      <div className="ml-auto flex flex-wrap items-center gap-2">
        {calendar && !phone && (
          <SegmentedControl label="Calendar size" value={viewChoice} onChange={onViewChoice} options={[{ value: 'month', label: 'Month' }, { value: 'week', label: 'Week' }]} />
        )}
        <PlatformToggles available={available} selected={filters.platforms} onToggle={(platform) => onFilters(togglePlatform(filters, platform))} />
        {calendar && <StatusFilter selected={filters.statuses} onToggle={(status) => onFilters(toggleStatus(filters, status))} onClear={() => onFilters({ ...filters, statuses: [] })} />}
        {calendar && <SocialCalendarTray {...tray} />}
      </div>
    </div>
  )
}
