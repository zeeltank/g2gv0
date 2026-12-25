'use client'

/**
 * THE LAUNCHER PANEL'S LAYOUT — THREE SECTIONS IN ONE ROW, AND THE AGENT MANAGEMENT DROPDOWN.
 *
 * ═══════════════════════════════════════════════════════════════════════════
 * WHY THIS FILE EXISTS (split out of `gtg-platform-services-launcher.tsx`)
 * ═══════════════════════════════════════════════════════════════════════════
 *
 * The panel was a three-track grid in which a two-column section took two of the three
 * tracks. Platform services and AI and insights could therefore never share a row: AI and
 * insights wrapped underneath, Signal engine wrapped again inside it, Agent Management
 * stood as seven rows of its own, and the whole panel was taller than the screen, so the
 * person had to scroll a menu to reach its last item (owner, 14 Dec 2026: "ek j line ma,
 * no scroll").
 *
 * What it does now, and which of those is load-bearing:
 *
 *  1. Platform services, AI and insights and Signal engine are sibling sections in ONE
 *     row. The row wraps (`flex-wrap`) instead of clipping when the window is too narrow
 *     for all of them, and below `sm` it is a single stacked column, as it always was.
 *  2. A section is as many 228px columns as its rows need, and no column is taller than
 *     MAX_ROWS_PER_COLUMN. That is the height of Platform services' own columns, so the
 *     panel is exactly as tall as that one and never grows with the AI list, which is
 *     what made it scroll.
 *  3. The seven Agent Management screens are ONE row with a dropdown, not seven rows. From
 *     `sm` up the dropdown is `position: fixed` at the button's own rectangle: an absolutely
 *     positioned list would have been clipped by, or lengthened, the panel's scroll box
 *     the moment it opened (the panel still scrolls on a window too short for its rows), and
 *     an inline one would have made the column seven rows taller than the page. Below `sm`,
 *     where the panel is a scrolling stack anyway, the list opens in the flow instead.
 *
 * THE ONE RULE THIS FILE DEPENDS ON: no ancestor of the panel may carry `transform`,
 * `filter`, `backdrop-filter`, `contain` or `will-change`. Any of them makes that ancestor
 * the containing block of a `fixed` descendant and the dropdown opens in the wrong place.
 */

import { useEffect, useId, useRef, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '@/lib/utils'

export interface MenuLinkItem {
  id: string
  label: string
  icon: LucideIcon | undefined
  href: string
  /** `Soon`. Absent for anything built, live or in progress — a badge on everything says nothing. */
  badge?: string
}

/** A row that opens a dropdown of links instead of navigating. */
export interface MenuGroupItem {
  id: string
  label: string
  icon: LucideIcon | undefined
  items: MenuLinkItem[]
}

export type MenuItem = MenuLinkItem | MenuGroupItem

export interface MenuColumn {
  label?: string
  items: MenuItem[]
}

export interface MenuSection {
  id: string
  label: string
  href: string
  columns: MenuColumn[]
}

/**
 * The tallest a column may be, in rows. It is the height of Platform services' own two
 * columns as the launcher shows them (seven services in each), so a longer list is cut
 * into more columns rather than a longer panel.
 */
export const MAX_ROWS_PER_COLUMN = 7

/**
 * Cuts `items` into the fewest columns of at most `maxRows`, as even as it can: thirteen
 * rows at seven become 7 + 6, not 7 + 6 by luck of the order, and eight become 4 + 4 rather
 * than a column of seven with one row left over. Order is kept, top to bottom, left to right.
 */
export function splitIntoColumns<T>(items: readonly T[], maxRows: number): T[][] {
  if (items.length === 0) {
    return []
  }

  const columnCount = Math.ceil(items.length / maxRows)
  const rowsPerColumn = Math.ceil(items.length / columnCount)

  return Array.from({ length: columnCount }, (_, index) =>
    items.slice(index * rowsPerColumn, (index + 1) * rowsPerColumn),
  )
}

function isGroup(item: MenuItem): item is MenuGroupItem {
  return 'items' in item
}

/**
 * Written out per count rather than built from the number: Tailwind only emits a class it
 * can read in the source. Three is the most any section has ever needed; a fourth column
 * would wrap onto a second line of its section, which is the right failure.
 */
const COLUMN_TRACKS: Record<number, string> = {
  1: 'sm:grid-cols-[228px]',
  2: 'sm:grid-cols-[repeat(2,228px)]',
  3: 'sm:grid-cols-[repeat(3,228px)]',
}

const ROW_CLASS =
  'flex h-10 w-full items-center gap-2 rounded-xl border border-border bg-card px-3 py-1.5 text-left text-sm font-semibold text-muted-foreground shadow-xs transition-all outline-none hover:border-muted-foreground/30 hover:bg-muted/60 hover:text-foreground hover:shadow-sm focus-visible:ring-2 focus-visible:ring-ring'

/** The gap between the Agent Management button and its dropdown, and between the dropdown and the screen's bottom edge. */
const DROPDOWN_OFFSET = 4

function MenuGlyph({ label, icon: Icon, size }: { label: string; icon: LucideIcon | undefined; size: 'row' | 'dropdown' }) {
  return (
    /* A label with no glyph falls back to its own initial, which is what the sidebar does
       for an unresolvable icon — a missing glyph never costs the row its shape. */
    <span
      className={cn(
        'flex shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground',
        size === 'row' ? 'size-6' : 'size-5 text-xs',
      )}
      aria-hidden="true"
    >
      {Icon ? <Icon className="size-[15px]" /> : label.charAt(0).toUpperCase()}
    </span>
  )
}

function MenuLinkRow({ item, onNavigate }: { item: MenuLinkItem; onNavigate: (href: string) => void }) {
  return (
    <button type="button" onClick={() => onNavigate(item.href)} title={item.label} className={ROW_CLASS}>
      <MenuGlyph label={item.label} icon={item.icon} size="row" />
      <span className="min-w-0 flex-1 truncate">{item.label}</span>
      {item.badge && (
        <span className="shrink-0 text-[10px] tracking-wider text-muted-foreground/70 uppercase">
          {item.badge}
        </span>
      )}
    </button>
  )
}

/**
 * Where the list is. From `sm` up it floats: `overlay`, placed from the button's rectangle at
 * the moment of the click. Below `sm` the panel is one stacked column that scrolls, so there
 * the list opens in the flow and pushes the rows beneath it down, like an accordion: a floating
 * list would have to be squeezed into whatever is left of a phone's screen under the button.
 */
type DropdownState =
  | { mode: 'inline' }
  | { mode: 'overlay'; top: number; left: number; width: number; maxHeight: number }

/** Tailwind's `sm`. In rem, as Tailwind's is, so the two agree whatever the browser's text size. */
const OVERLAY_QUERY = '(min-width: 40rem)'

/**
 * A row that opens a list of links. Open means `dropdown` is set.
 *
 * It closes on a click anywhere else, on Esc, when the window resizes, and (floating only)
 * when a scroll has moved the button away from where the list was placed, which would leave
 * the list stranded. Esc closes only the dropdown: it marks the key `defaultPrevented`, which
 * is the launcher's cue to leave the panel open.
 */
function MenuGroupRow({ item, onNavigate }: { item: MenuGroupItem; onNavigate: (href: string) => void }) {
  const [dropdown, setDropdown] = useState<DropdownState | null>(null)
  const toggleRef = useRef<HTMLButtonElement>(null)
  const listRef = useRef<HTMLUListElement>(null)
  const listId = useId()
  const open = dropdown !== null

  const toggle = () => {
    const button = toggleRef.current
    if (open || !button) {
      setDropdown(null)
      return
    }

    if (!window.matchMedia(OVERLAY_QUERY).matches) {
      setDropdown({ mode: 'inline' })
      return
    }

    const rect = button.getBoundingClientRect()
    const top = rect.bottom + DROPDOWN_OFFSET
    setDropdown({
      mode: 'overlay',
      top,
      left: rect.left,
      width: rect.width,
      // Never taller than the room below it: on a very short window the list scrolls
      // inside itself rather than running off the screen.
      maxHeight: Math.max(window.innerHeight - top - DROPDOWN_OFFSET, 0),
    })
  }

  useEffect(() => {
    if (!dropdown) {
      return
    }

    const inside = (target: EventTarget | null) =>
      target instanceof Node && (toggleRef.current?.contains(target) || listRef.current?.contains(target))

    const handlePointerDown = (event: PointerEvent) => {
      if (!inside(event.target)) {
        setDropdown(null)
      }
    }

    // Capture phase, so it also hears the panel's own scroll box (scroll does not bubble).
    // It closes a floating list only when the button has actually moved from where the list
    // was placed: a scroll event that arrives late, from the list itself, or from anywhere
    // else, moves nothing and must not shut a list the person has just opened. An inline list
    // moves with its button and has nothing to strand.
    const handleScroll = (event: Event) => {
      if (dropdown.mode === 'inline' || inside(event.target)) {
        return
      }

      const rect = toggleRef.current?.getBoundingClientRect()
      if (
        !rect ||
        Math.abs(rect.bottom + DROPDOWN_OFFSET - dropdown.top) > 0.5 ||
        Math.abs(rect.left - dropdown.left) > 0.5
      ) {
        setDropdown(null)
      }
    }

    const close = () => setDropdown(null)

    document.addEventListener('pointerdown', handlePointerDown)
    window.addEventListener('scroll', handleScroll, true)
    window.addEventListener('resize', close)

    return () => {
      document.removeEventListener('pointerdown', handlePointerDown)
      window.removeEventListener('scroll', handleScroll, true)
      window.removeEventListener('resize', close)
    }
  }, [dropdown])

  return (
    <li
      onKeyDown={(event) => {
        if (event.key === 'Escape' && open) {
          event.preventDefault()
          setDropdown(null)
          toggleRef.current?.focus()
        }
      }}
      // Tab past the last screen: focus lands on the row the list is covering, and a list
      // left open over the row you are on is worse than none. Focus moving WITHIN the row
      // (button to list, item to item) is not leaving it.
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) {
          setDropdown(null)
        }
      }}
    >
      <button
        ref={toggleRef}
        type="button"
        onClick={toggle}
        title={item.label}
        aria-haspopup="true"
        aria-expanded={open}
        aria-controls={open ? listId : undefined}
        className={cn(ROW_CLASS, open && 'border-muted-foreground/30 bg-muted/60 text-foreground shadow-sm')}
      >
        <MenuGlyph label={item.label} icon={item.icon} size="row" />
        <span className="min-w-0 flex-1 truncate">{item.label}</span>
        <ChevronDown
          className={cn('size-4 shrink-0 transition-transform duration-200', open && 'rotate-180')}
          aria-hidden="true"
        />
      </button>

      {dropdown && (
        <ul
          ref={listRef}
          id={listId}
          aria-label={item.label}
          className={cn(
            'space-y-0.5 overflow-y-auto rounded-xl border border-border bg-popover p-1',
            dropdown.mode === 'overlay' ? 'fixed z-10 shadow-lg' : 'mt-1',
          )}
          style={
            dropdown.mode === 'overlay'
              ? { top: dropdown.top, left: dropdown.left, width: dropdown.width, maxHeight: dropdown.maxHeight }
              : undefined
          }
        >
          {item.items.map((link) => (
            <li key={link.id}>
              <button
                type="button"
                onClick={() => onNavigate(link.href)}
                title={link.label}
                className="flex h-9 w-full items-center gap-2 rounded-lg px-2 text-left text-sm font-semibold text-muted-foreground transition-colors outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
              >
                <MenuGlyph label={link.label} icon={link.icon} size="dropdown" />
                <span className="min-w-0 flex-1 truncate">{link.label}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </li>
  )
}

/**
 * One section of the panel: a heading that is itself a destination, then its columns.
 *
 * The rule sits above the whole section rather than above each column, so a two-column
 * section reads as one heading over two lists instead of as two headings that happen to
 * be adjacent.
 */
function MenuSectionBlock({
  section,
  onNavigate,
}: {
  section: MenuSection
  onNavigate: (href: string) => void
}) {
  const headingId = `platform-launcher-section-${section.id}`

  return (
    <nav aria-labelledby={headingId} className="min-w-0">
      <div className="px-1 pb-2">
        <button
          type="button"
          id={headingId}
          onClick={() => onNavigate(section.href)}
          className="max-w-full truncate rounded-md text-left text-sm font-bold text-popover-foreground transition-colors outline-none hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
        >
          {section.label}
        </button>
      </div>

      <div className={cn('grid gap-x-3 border-t border-border pt-2', COLUMN_TRACKS[Math.min(section.columns.length, 3)])}>
        {section.columns.map((column, index) => (
          /* Side by side from `sm`; stacked below it, where a labelled column is set apart
             and an unlabelled one (the second half of a long list) carries on from the one
             above it as if the list had never been cut. */
          <div
            key={column.label ?? index}
            className={cn('min-w-0', index > 0 && (column.label ? 'mt-4 sm:mt-0' : 'mt-1 sm:mt-0'))}
          >
            {column.label && (
              <p className="px-1 pb-1.5 text-[11px] font-semibold tracking-wide text-muted-foreground uppercase">
                {column.label}
              </p>
            )}

            <ul className="space-y-1">
              {column.items.map((item) =>
                isGroup(item) ? (
                  <MenuGroupRow key={item.id} item={item} onNavigate={onNavigate} />
                ) : (
                  <li key={item.id}>
                    <MenuLinkRow item={item} onNavigate={onNavigate} />
                  </li>
                ),
              )}
            </ul>
          </div>
        ))}
      </div>
    </nav>
  )
}

export function PlatformLauncherPanel({
  sections,
  onNavigate,
}: {
  sections: MenuSection[]
  onNavigate: (href: string) => void
}) {
  if (sections.length === 0) {
    return <p className="p-2 text-sm text-muted-foreground">No platform services available.</p>
  }

  return (
    <div className="flex flex-col gap-y-5 sm:flex-row sm:flex-wrap sm:items-start sm:gap-x-6">
      {sections.map((section) => (
        <MenuSectionBlock key={section.id} section={section} onNavigate={onNavigate} />
      ))}
    </div>
  )
}
