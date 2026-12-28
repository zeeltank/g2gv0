'use client'

import { useRef, type ComponentType, type KeyboardEvent, type SVGProps } from 'react'
import { cn } from '@/lib/utils'
import { tabButtonId, tabPanelId, type PageTab } from './page-tabs'

export interface SectionNavItem extends PageTab {
  /** Shown beside the label. Purely decorative — the label alone identifies the section to a screen reader. */
  icon?: ComponentType<SVGProps<SVGSVGElement>>
  /** One line, shown under the label in the rail. */
  description?: string
}

/**
 * A vertical rail of sections, for a page with too many of them to fit in a one-line tab
 * strip (`PageTabs` degrades to a scrolling row once it runs out of width, which reads as
 * "half the tabs are missing" rather than "there are more, scroll"). Stacks full-width above
 * the content on narrow screens instead of switching to a second, differently-shaped nav —
 * one less layout to maintain.
 *
 * Pair with `TabPanel`, same as `PageTabs`: both key off the same `tabButtonId`/`tabPanelId`
 * pair, so panels wired up for one work unchanged with the other.
 *
 * Visual vocabulary matches `components/settings/settings-shell.tsx`'s section rail — same
 * active-row treatment (`border-primary/20 bg-primary/10`), same card shell — so two screens
 * solving the same "too many sections for tabs" problem don't end up looking like two
 * different products.
 */
export function SectionNav({
  tabs,
  active,
  onChange,
  label,
  idPrefix,
  railTitle,
}: {
  tabs: readonly SectionNavItem[]
  active: string
  onChange: (id: string) => void
  /** Names the group of sections for a screen reader, for example "Settings sections". */
  label: string
  idPrefix: string
  /** Shown as the rail's own small heading, e.g. "Sections". */
  railTitle?: string
}) {
  const buttons = useRef<Record<string, HTMLButtonElement | null>>({})

  const go = (index: number) => {
    const next = tabs[(index + tabs.length) % tabs.length]
    if (!next) return
    onChange(next.id)
    buttons.current[next.id]?.focus()
  }

  const onKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const index = tabs.findIndex((tab) => tab.id === active)
    const target =
      event.key === 'ArrowDown' ? index + 1
        : event.key === 'ArrowUp' ? index - 1
          : event.key === 'Home' ? 0
            : event.key === 'End' ? tabs.length - 1
              : null
    if (target === null) return
    event.preventDefault()
    go(target)
  }

  return (
    <nav
      aria-label={label}
      className="flex w-full shrink-0 flex-col overflow-hidden rounded-xl border border-border bg-card shadow-sm lg:w-72"
    >
      {railTitle && (
        <div className="shrink-0 border-b border-border bg-muted/20 px-4 py-3">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">{railTitle}</p>
        </div>
      )}

      <div
        role="tablist"
        aria-label={label}
        aria-orientation="vertical"
        onKeyDown={onKeyDown}
        className="max-h-64 space-y-1 overflow-y-auto p-2 lg:max-h-none lg:flex-1"
      >
        {tabs.map((tab) => {
          const selected = tab.id === active
          const Icon = tab.icon

          return (
            <button
              key={tab.id}
              ref={(el) => { buttons.current[tab.id] = el }}
              type="button"
              role="tab"
              id={tabButtonId(idPrefix, tab.id)}
              aria-selected={selected}
              aria-controls={tabPanelId(idPrefix, tab.id)}
              tabIndex={selected ? 0 : -1}
              onClick={() => onChange(tab.id)}
              className={cn(
                'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                selected
                  ? 'border border-primary/20 bg-primary/10 shadow-sm'
                  : 'border border-transparent hover:bg-muted/60',
              )}
            >
              {Icon && (
                <Icon
                  className={cn('mt-0.5 size-4 shrink-0', selected ? 'text-primary' : 'text-muted-foreground')}
                  aria-hidden="true"
                />
              )}
              <span className="min-w-0 flex-1">
                <span
                  className={cn(
                    'flex items-center gap-2 text-sm',
                    selected ? 'font-semibold text-primary' : 'font-medium text-foreground',
                  )}
                >
                  <span className="truncate">{tab.label}</span>
                  {tab.count !== undefined && tab.count !== null && (
                    <span className="text-xs font-normal text-muted-foreground">{tab.count}</span>
                  )}
                </span>
                {tab.description && (
                  <span className="mt-0.5 line-clamp-1 block text-xs text-muted-foreground">{tab.description}</span>
                )}
              </span>
            </button>
          )
        })}
      </div>
    </nav>
  )
}
