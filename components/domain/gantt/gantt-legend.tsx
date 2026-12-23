'use client'

import type { ReactNode } from 'react'
import { CalendarDays, Flag, Keyboard, Lock, Ticket, TriangleAlert, UserRound } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { BAR_KEY_HELP } from '@/lib/gantt/keyboard'
import { StatusIcon } from './status-icon'

/**
 * THE LEGEND (the approved mock-up's, extended to the four states and the three kinds of line): every mark on the chart with the word it stands for, in the same words the accessible names use
 * (WCAG 1.4.1: the colour is never the only thing that says it). The "Keyboard" button opens the keys of a bar, from the same table the key handler is tested against.
 */

function Entry({ children, label }: { children: ReactNode; label: string }) {
  return (
    <li className="flex shrink-0 items-center gap-1.5 whitespace-nowrap">
      <span aria-hidden="true" className="flex h-4 min-w-5 items-center justify-center">
        {children}
      </span>
      {label}
    </li>
  )
}

function Swatch({ className }: { className: string }) {
  return <i className={`block h-2.5 w-5 rounded-[3px] ${className}`} />
}

function Line({ dotted, red }: { dotted?: boolean; red?: boolean }) {
  return (
    <svg width="20" height="8" viewBox="0 0 20 8" aria-hidden="true" focusable="false">
      <path d="M0 4 H14" fill="none" strokeWidth={red ? 2 : 1.5} strokeDasharray={dotted ? '2 3' : undefined} className={red ? 'stroke-destructive' : 'stroke-muted-foreground'} />
      <path d="M20 4 l-6 -3.5 v7 z" className={red ? 'fill-destructive' : 'fill-muted-foreground'} />
    </svg>
  )
}

export function GanttLegend() {
  return (
    <section aria-label="Legend" data-gantt-legend className="flex flex-wrap items-center justify-between gap-x-5 gap-y-2 text-xs text-muted-foreground max-sm:flex-nowrap max-sm:gap-x-3">
      {/* On a phone the sixteen marks are one line that scrolls sideways (focusable, so a keyboard can scroll it) instead of six lines that take the chart's height. */}
      <ul tabIndex={0} aria-label="Marks" className="flex min-w-0 flex-wrap items-center gap-x-5 gap-y-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring max-sm:flex-nowrap max-sm:overflow-x-auto max-sm:pb-1">
        <Entry label="Pending">
          <StatusIcon kind="pending" late={false} />
        </Entry>
        <Entry label="In progress">
          <StatusIcon kind="in-progress" late={false} />
        </Entry>
        <Entry label="Completed">
          <StatusIcon kind="completed" late={false} />
        </Entry>
        <Entry label="On hold">
          <StatusIcon kind="on-hold" late={false} />
        </Entry>
        <Entry label="Late">
          <Swatch className="border-2 border-destructive bg-card" />
        </Entry>
        <Entry label="Task">
          <Swatch className="border border-muted-foreground/80 bg-muted-foreground/15" />
        </Entry>
        <Entry label="Due date only">
          <i className="block size-2.5 rotate-45 rounded-[2px] bg-muted-foreground" />
        </Entry>
        <Entry label="Milestone">
          <Flag className="size-4" strokeWidth={1.5} />
        </Entry>
        <Entry label="Ticket task">
          <Ticket className="size-4" strokeWidth={1.5} />
        </Entry>
        <Entry label="Event">
          <span className="flex items-center gap-1">
            <Swatch className="border border-foreground/70 bg-card" />
            <CalendarDays className="size-4" strokeWidth={1.5} />
          </span>
        </Entry>
        <Entry label="Tasks of no project">
          <UserRound className="size-4" strokeWidth={1.5} />
        </Entry>
        <Entry label="Locked">
          <Lock className="size-4" strokeWidth={1.5} />
        </Entry>
        <Entry label="Follows">
          <Line />
        </Entry>
        <Entry label="Dates incomplete">
          <Line dotted />
        </Entry>
        <Entry label="Out of order">
          <span className="flex items-center gap-1">
            <Line red />
            <TriangleAlert className="size-3.5 text-destructive" strokeWidth={1.5} />
          </span>
        </Entry>
        <Entry label="Today">
          <i className="block h-3 w-0.5 bg-primary" />
        </Entry>
      </ul>
      <Popover>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="sm">
            <Keyboard className="size-4" strokeWidth={1.5} aria-hidden="true" />
            Keyboard
          </Button>
        </PopoverTrigger>
        <PopoverContent align="end" className="w-80 space-y-2 text-sm">
          <p className="font-medium">Keys on a bar</p>
          <dl className="space-y-1.5">
            {BAR_KEY_HELP.map((entry) => (
              <div key={entry.keys} className="flex gap-3">
                <dt className="w-40 shrink-0 font-mono text-xs leading-5 text-foreground">{entry.keys}</dt>
                <dd className="text-muted-foreground">{entry.does}</dd>
              </div>
            ))}
          </dl>
          <p className="text-muted-foreground">In the list, Left and Right open and close a group, Up and Down move between rows, Enter opens the task.</p>
        </PopoverContent>
      </Popover>
    </section>
  )
}
