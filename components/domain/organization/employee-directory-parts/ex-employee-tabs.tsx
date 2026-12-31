'use client'

/**
 * The Employee Directory's two tabs, "Employees" and "Ex-employees" (S2, 31 Dec 2026).
 *
 * The standard tab control, in the vocabulary the repository's other tabs use (the shared PageTabs and the Agent library): a tab list of buttons with an underline for the open one,
 * one tab in the tab order, the arrow keys, Home and End to move between them, and a number in a muted pill. The open tab is kept in the address (`?tab=ex`) and written with a
 * replace, so a refresh and a shared link land on the same tab and the Back button is not filled with tab changes. The Employees tab is the default and is left out of the address.
 *
 * Both tabs control the one panel the screen draws under them (`DIRECTORY_PANEL_ID`), which is named after the open tab.
 */

import * as React from 'react'
import { usePathname, useRouter, useSearchParams } from 'next/navigation'
import { writeTab } from '@/components/shared/scaffolds/url-tab'
import { DEFAULT_TAB, DIRECTORY_TABS, TAB_PARAM, tabFromAddress, tabName, type DirectoryTab, type TabCounts } from '@/lib/organization/former-employees'
import { cn } from '@/lib/utils'

/** The id of the panel both tabs control. */
export const DIRECTORY_PANEL_ID = 'employee-directory-panel'

/** The id of one tab's button, for the panel to be named after. */
export const directoryTabId = (tab: DirectoryTab) => `employee-directory-tab-${tab}`

/**
 * The open tab, kept in the address. `hrefFor` is the address that opens a tab (for a link: a new window or a copied link lands on the same tab).
 * Needs a Suspense boundary above it, like any component that reads the address; the Directory is always lazy-loaded inside one.
 */
export function useDirectoryTab() {
  const router = useRouter()
  const pathname = usePathname()
  const searchParams = useSearchParams()
  const tab = tabFromAddress(searchParams.get(TAB_PARAM))

  const hrefFor = React.useCallback((next: DirectoryTab) => {
    const query = writeTab(new URLSearchParams(searchParams.toString()), next, DEFAULT_TAB, TAB_PARAM).toString()

    return query ? `${pathname}?${query}` : pathname
  }, [pathname, searchParams])

  const setTab = React.useCallback((next: DirectoryTab) => {
    router.replace(hrefFor(next), { scroll: false })
  }, [router, hrefFor])

  return { tab, setTab, hrefFor }
}

export function DirectoryTabs({ active, counts, onChange }: {
  active: DirectoryTab
  /** The numbers of the two tabs; null (an older server) draws the tabs without numbers. */
  counts: TabCounts | null
  onChange: (tab: DirectoryTab) => void
}) {
  const buttons = React.useRef<Record<string, HTMLButtonElement | null>>({})

  const go = (index: number) => {
    const next = DIRECTORY_TABS[(index + DIRECTORY_TABS.length) % DIRECTORY_TABS.length]

    if (!next) return
    onChange(next.id)
    buttons.current[next.id]?.focus()
  }

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    const focused = DIRECTORY_TABS.findIndex((tab) => buttons.current[tab.id] === event.target)
    const index = focused >= 0 ? focused : DIRECTORY_TABS.findIndex((tab) => tab.id === active)
    const target =
      event.key === 'ArrowRight' ? index + 1
        : event.key === 'ArrowLeft' ? index - 1
          : event.key === 'Home' ? 0
            : event.key === 'End' ? DIRECTORY_TABS.length - 1
              : null

    if (target === null) return
    event.preventDefault()
    go(target)
  }

  return (
    <div role="tablist" aria-label="People" onKeyDown={onKeyDown} className="flex gap-1 overflow-x-auto border-b border-border">
      {DIRECTORY_TABS.map((tab) => {
        const selected = tab.id === active
        const count = counts?.[tab.id] ?? null

        return (
          <button
            key={tab.id}
            ref={(element) => { buttons.current[tab.id] = element }}
            type="button"
            role="tab"
            id={directoryTabId(tab.id)}
            aria-selected={selected}
            aria-controls={DIRECTORY_PANEL_ID}
            // The label and the number are two inline pieces with no space between them in the markup; the name a screen reader reads has one.
            aria-label={count === null ? undefined : tabName(tab.label, count)}
            tabIndex={selected ? 0 : -1}
            onClick={() => onChange(tab.id)}
            className={cn(
              'inline-flex min-h-11 touch-manipulation items-center gap-2 whitespace-nowrap border-b-2 px-4 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring sm:min-h-10',
              selected
                ? 'border-primary text-[color-mix(in_oklab,var(--primary)_50%,var(--foreground))]'
                : 'border-transparent text-muted-foreground hover:text-foreground',
            )}
          >
            {tab.label}
            {count !== null && <span className="rounded-full bg-muted px-2 py-0.5 text-xs tabular-nums text-muted-foreground">{count}</span>}
          </button>
        )
      })}
    </div>
  )
}
