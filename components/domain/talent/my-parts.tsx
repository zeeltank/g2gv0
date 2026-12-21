'use client'

/**
 * The small pieces the employee Talent screens share: tabs, a section with a heading, the loading / failed / empty states of one list, and a status badge.
 *
 * Every list on these screens passes through `MyState`, so every list has the same three answers to "what if it is slow, what if it fails, what if it is empty":
 * a skeleton, the product's own load-error strip with its "Try again", and a sentence that says why there is nothing and what happens next.
 */

import * as React from 'react'

import { Skeleton } from '@/components/ui/skeleton'
import { StatusBadge } from '@/components/ui/status-badge'
import { cn } from '@/lib/utils'
import type { MyLoad } from '@/hooks/use-my-load'
import type { MyWords } from '@/lib/talent/my-format'
import { ScreenLoadError, isPermissionRefusal } from './onboarding/screen-access'

/* ------------------------------------------------------------------ *
 * Tabs
 * ------------------------------------------------------------------ */

export interface MyTabSpec<T extends string> {
  id: T
  label: string
  /** The number beside the label once it is known; nothing while it is loading or failed. */
  count?: number | null
}

const tabId = (prefix: string, id: string) => `${prefix}-tab-${id}`
const panelId = (prefix: string, id: string) => `${prefix}-panel-${id}`

/** A row of tabs the way the keyboard expects them: one tab stop, the arrow keys move between them, Home and End jump. */
export function MyTabs<T extends string>({
  label,
  prefix,
  tabs,
  active,
  onChange,
}: {
  label: string
  prefix: string
  tabs: Array<MyTabSpec<T>>
  active: T
  onChange: (id: T) => void
}) {
  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active)
    let next = index
    if (event.key === 'ArrowRight') next = (index + 1) % tabs.length
    else if (event.key === 'ArrowLeft') next = (index - 1 + tabs.length) % tabs.length
    else if (event.key === 'Home') next = 0
    else if (event.key === 'End') next = tabs.length - 1
    else return
    event.preventDefault()
    onChange(tabs[next].id)
    const buttons = event.currentTarget.querySelectorAll<HTMLElement>('[role="tab"]')
    buttons[next]?.focus()
  }

  return (
    <div role="tablist" aria-label={label} onKeyDown={onKeyDown} className="flex flex-wrap gap-1 border-b border-border">
      {tabs.map((tab) => {
        const selected = tab.id === active
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={tabId(prefix, tab.id)}
            aria-selected={selected}
            aria-controls={panelId(prefix, tab.id)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              '-mb-px inline-flex min-h-9 items-center border-b-2 px-3 text-sm font-medium focus-visible:outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              selected ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {typeof tab.count === 'number' ? <span className="ml-1.5 text-muted-foreground">({tab.count})</span> : null}
          </button>
        )
      })}
    </div>
  )
}

export function MyTabPanel({ prefix, id, children }: { prefix: string; id: string; children: React.ReactNode }) {
  return (
    <div role="tabpanel" id={panelId(prefix, id)} aria-labelledby={tabId(prefix, id)} className="flex flex-col gap-6 pt-4">
      {children}
    </div>
  )
}

/* ------------------------------------------------------------------ *
 * A section, and the three states of the list inside it
 * ------------------------------------------------------------------ */

export function MySection({ id, title, hint, children }: { id: string; title: string; hint?: string; children: React.ReactNode }) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-3">
      <div className="flex flex-col gap-0.5">
        <h2 id={id} className="text-base font-semibold text-foreground">{title}</h2>
        {hint ? <p className="text-sm text-muted-foreground">{hint}</p> : null}
      </div>
      {children}
    </section>
  )
}

export function MySkeleton({ what, rows = 3 }: { what: string; rows?: number }) {
  return (
    <div role="status" aria-busy="true" className="flex flex-col gap-2">
      <span className="sr-only">Loading {what}</span>
      {Array.from({ length: rows }).map((_, index) => (
        <Skeleton key={index} className="h-16 w-full" />
      ))}
    </div>
  )
}

export function MyEmpty({ title, children, action }: { title: string; children?: React.ReactNode; action?: React.ReactNode }) {
  return (
    <div className="flex flex-col items-start gap-1 rounded-lg border border-dashed border-border px-4 py-5">
      <p className="text-sm font-medium text-foreground">{title}</p>
      {children ? <p className="max-w-prose text-sm text-muted-foreground">{children}</p> : null}
      {action ? <div className="mt-2">{action}</div> : null}
    </div>
  )
}

/**
 * Draws a list's own answer: the skeleton while it loads, the load-error strip (a refusal explains itself and offers nothing to press; a fault offers "Try again")
 * when it failed, otherwise what the screen drew for it. `what` is lower case and reads inside a sentence: "your applications".
 */
export function MyState({
  what,
  load,
  rows,
  children,
}: {
  what: string
  load: Pick<MyLoad<unknown>, 'loading' | 'error' | 'retry'>
  rows?: number
  children: React.ReactNode
}) {
  if (load.loading) return <MySkeleton what={what} rows={rows} />
  if (load.error) {
    const refused = isPermissionRefusal(load.error)
    const sentence = `${what.charAt(0).toUpperCase()}${what.slice(1)} could not be loaded. ${load.error}`
    return <ScreenLoadError compact screen={what} message={refused ? load.error : sentence} onRetry={load.retry} />
  }
  return <>{children}</>
}

/* ------------------------------------------------------------------ *
 * Badge and facts
 * ------------------------------------------------------------------ */

export function MyBadge({ words }: { words: MyWords }) {
  return <StatusBadge variant={words.tone} label={words.label} />
}

/** A small list of label and value pairs; a pair with no value is left out rather than drawn as a dash. */
export function MyFacts({ items }: { items: Array<{ label: string; value: React.ReactNode | null | undefined }> }) {
  const shown = items.filter((item) => item.value !== null && item.value !== undefined && item.value !== '')
  if (shown.length === 0) return null
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
      {shown.map((item) => (
        <div key={item.label} className="flex flex-col">
          <dt className="text-xs text-muted-foreground">{item.label}</dt>
          <dd className="text-sm text-foreground">{item.value}</dd>
        </div>
      ))}
    </dl>
  )
}
