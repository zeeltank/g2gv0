'use client'

/**
 * The workspace's controls above the calendar and the list: the two-way switches (Calendar | Posts, Month | Week), the network toggles, the status filter and the period arrows.
 * Every control has a hover, a focus ring and a pressed state that is more than a colour, and is 44 px high on a phone.
 */
import type { ComponentType } from 'react'
import { ChevronLeft, ChevronRight, ListFilter, Loader2 } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import type { CalendarView } from '@/lib/social/calendar-model'
import type { SocialPlatform, SocialStatus } from '@/services/social'
import { PLATFORM_META, PLATFORM_ORDER, STATUS_META, STATUS_ORDER, StatusChip } from './social-platform'

type IconComponent = ComponentType<{ className?: string }>

export interface SegmentOption<T extends string> {
  value: T
  label: string
  Icon?: IconComponent
}

/** A small switch between a few views, all visible at once (one click to change, not two). */
export function SegmentedControl<T extends string>({ value, onChange, options, label, iconOnlyOnPhone = false }: {
  value: T
  onChange: (next: T) => void
  options: SegmentOption<T>[]
  label: string
  iconOnlyOnPhone?: boolean
}) {
  return (
    <div className="inline-flex rounded-lg border border-border bg-muted/50 p-0.5" role="group" aria-label={label}>
      {options.map(({ value: option, label: text, Icon }) => (
        <button
          key={option}
          type="button"
          onClick={() => onChange(option)}
          aria-pressed={value === option}
          className={cn(
            'inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-sm font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-sm:h-10 max-sm:min-w-11 max-sm:justify-center',
            value === option ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground',
          )}
        >
          {Icon && <Icon className="size-4" />}
          <span className={cn(iconOnlyOnPhone && Icon && 'max-sm:sr-only')}>{text}</span>
        </button>
      ))}
    </div>
  )
}

/** Show only the posts that go to a network. Nothing pressed means every network. */
export function PlatformToggles({ available, selected, onToggle }: { available: readonly SocialPlatform[]; selected: readonly SocialPlatform[]; onToggle: (platform: SocialPlatform) => void }) {
  const shown = PLATFORM_ORDER.filter((platform) => available.includes(platform))
  if (shown.length < 2) return null
  return (
    <div className="flex items-center gap-1" role="group" aria-label="Show only one network">
      {shown.map((platform) => {
        const meta = PLATFORM_META[platform]
        const pressed = selected.includes(platform)
        return (
          <button
            key={platform}
            type="button"
            aria-pressed={pressed}
            title={pressed ? `Showing only ${meta.label}. Click to include everything again.` : `Show only ${meta.label}`}
            onClick={() => onToggle(platform)}
            className={cn(
              'inline-flex h-9 items-center gap-1.5 rounded-lg border px-2.5 text-sm font-medium transition-colors duration-150 ease-[cubic-bezier(0.22,1,0.36,1)] focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50 max-2xl:size-9 max-2xl:justify-center max-2xl:px-0 max-sm:size-11',
              pressed ? 'border-primary bg-primary/10 text-foreground' : 'border-border bg-background text-muted-foreground hover:bg-accent hover:text-foreground',
            )}
          >
            <meta.Icon className={cn('size-4', meta.tone)} />
            <span className="max-2xl:sr-only">{meta.label}</span>
          </button>
        )
      })}
    </div>
  )
}

/** The calendar's status filter: which kinds of post are drawn. */
export function StatusFilter({ selected, onToggle, onClear }: { selected: readonly SocialStatus[]; onToggle: (status: SocialStatus) => void; onClear: () => void }) {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button type="button" variant="outline" size="lg" className="max-sm:h-11" aria-label={selected.length > 0 ? `Status filter, ${selected.length} chosen` : 'Status filter, all statuses'}>
          <ListFilter className="size-4" />
          <span>Status</span>
          {selected.length > 0 && <span className="inline-flex min-w-5 items-center justify-center rounded-full bg-primary px-1.5 text-xs font-medium text-primary-foreground">{selected.length}</span>}
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-2">
        <p className="px-2 pb-1 pt-1 text-xs text-muted-foreground">{selected.length === 0 ? 'Showing every status' : 'Showing only the ticked statuses'}</p>
        <ul className="space-y-0.5">
          {STATUS_ORDER.map((status) => (
            <li key={status}>
              <label className="flex min-h-9 cursor-pointer items-center gap-2.5 rounded-md px-2 py-1 text-sm transition-colors hover:bg-accent has-[:focus-visible]:bg-accent max-sm:min-h-11">
                <Checkbox size="sm" checked={selected.includes(status)} onCheckedChange={() => onToggle(status)} aria-label={STATUS_META[status].label} />
                <StatusChip status={status} size="sm" />
              </label>
            </li>
          ))}
        </ul>
        <div className="mt-1 border-t border-border pt-1.5">
          <Button type="button" variant="ghost" size="sm" className="w-full justify-start max-sm:h-10" disabled={selected.length === 0} onClick={onClear}>Show every status</Button>
        </div>
      </PopoverContent>
    </Popover>
  )
}

/** Back, Today, forward, and the name of the period on screen. */
export function PeriodNav({ view, label, busy, onStep, onToday }: { view: CalendarView; label: string; busy: boolean; onStep: (direction: -1 | 1) => void; onToday: () => void }) {
  const unit = view === 'month' ? 'month' : 'week'
  return (
    <div className="flex items-center gap-1.5">
      <Button type="button" variant="outline" size="icon-lg" className="max-sm:size-11" aria-label={`Previous ${unit}`} onClick={() => onStep(-1)}><ChevronLeft className="size-4" /></Button>
      <Button type="button" variant="outline" size="lg" className="max-sm:h-11" onClick={onToday}>Today</Button>
      <Button type="button" variant="outline" size="icon-lg" className="max-sm:size-11" aria-label={`Next ${unit}`} onClick={() => onStep(1)}><ChevronRight className="size-4" /></Button>
      <h2 className="ml-2 min-w-0 text-base font-semibold text-foreground sm:text-lg" aria-live="polite">{label}</h2>
      {busy && <Loader2 className="size-4 animate-spin text-muted-foreground motion-reduce:animate-none" aria-label="Updating" />}
    </div>
  )
}
