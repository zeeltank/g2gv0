'use client'

import { ChevronDown, PanelLeft, PanelLeftClose } from 'lucide-react'
import { useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react'

import type { NavGroup, NavRow } from '@/lib/client-presentation/deck-nav'

/**
 * The slide sidebar. Two states of one control: a slim rail of ticks (one per slide, the current one in the deck's accent, a label on hover) that shows with
 * the other controls, and an expandable panel that lists every slide of the current version by its headline, grouped by section, with each product's
 * parts folded under its overview. A click on a row, or on a tick, goes straight to that slide. The panel pushes the stage (the shell fits the stage to the
 * space that is left), so nothing on the slide is hidden while someone picks.
 *
 * Keys: S opens and closes it (handled by the shell). Inside the list the arrow keys, Home and End move between rows; Enter opens the focused row.
 */
export const NAV_W = 304

interface Block { row: NavRow; children: NavRow[] }

/** A products group is a list of depth-0 rows each followed by its depth-1 parts; everything else is flat. */
const blocksOf = (rows: NavRow[]): Block[] => {
  const out: Block[] = []
  for (const row of rows) {
    if (row.depth === 1 && out.length) out[out.length - 1].children.push(row)
    else out.push({ row, children: [] })
  }
  return out
}

const pad2 = (n: number) => String(n).padStart(2, '0')

interface PanelProps {
  title: string
  groups: NavGroup[]
  currentKey: string
  total: number
  open: boolean
  onClose: () => void
  onGoto: (key: string) => void
  /** Said under the title ("Full deck", "Five-slide version"). */
  versionLabel: string
}

export function DeckNavPanel({ title, groups, currentKey, total, open, onClose, onGoto, versionLabel }: PanelProps) {
  const listRef = useRef<HTMLUListElement>(null)
  const [folded, setFolded] = useState<Record<string, boolean>>({})   // a product the user opened or closed by hand (true = open)

  // the product that holds the current slide is open unless the user closed it by hand
  const familyOfCurrent = useMemo(() => {
    for (const g of groups) {
      if (g.kind !== 'products') continue
      for (const b of blocksOf(g.rows)) if (b.row.key === currentKey || b.children.some((c) => c.key === currentKey)) return b.row.key
    }
    return null
  }, [groups, currentKey])
  const isOpen = (key: string) => folded[key] ?? key === familyOfCurrent
  const currentIndex = useMemo(() => groups.flatMap((g) => g.rows).find((r) => r.key === currentKey)?.index ?? 0, [groups, currentKey])

  // keep the current row in view whenever the panel opens or the slide changes
  useEffect(() => {
    if (!open) return
    listRef.current?.querySelector<HTMLElement>('[aria-current="true"]')?.scrollIntoView({ block: 'nearest' })
  }, [open, currentKey, folded])

  const onKeyDown = (e: KeyboardEvent<HTMLUListElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return
    const buttons = [...(listRef.current?.querySelectorAll<HTMLElement>('button[data-row]') ?? [])]
    if (!buttons.length) return
    const at = buttons.indexOf(document.activeElement as HTMLElement)
    const to = e.key === 'Home' ? 0 : e.key === 'End' ? buttons.length - 1 : e.key === 'ArrowDown' ? Math.min(buttons.length - 1, at + 1) : Math.max(0, at <= 0 ? 0 : at - 1)
    e.preventDefault()
    buttons[to]?.focus()
  }

  const rowButton = (row: NavRow, withNumber: boolean) => (
    <button
      type="button"
      className="cp-row-btn"
      data-row={row.key}
      aria-current={row.key === currentKey ? 'true' : undefined}
      tabIndex={row.key === currentKey || (!groups.some((g) => g.rows.some((r) => r.key === currentKey)) && row.index === 0) ? 0 : -1}
      title={row.label}
      onClick={() => onGoto(row.key)}
    >
      {withNumber && <span className="cp-row-num">{pad2(row.index + 1)}</span>}
      <span className="cp-row-label">{row.label}</span>
    </button>
  )

  return (
    <aside id="cp-nav" className="cp-ui cp-nav" data-cp-nav-panel data-open={open ? 'true' : 'false'} aria-label="Slides" aria-hidden={!open} inert={!open}>
      <div className="cp-nav-head">
        <div>
          <h2 className="cp-nav-title">{title}</h2>
          <p className="cp-nav-meta">{versionLabel}, {total} slides</p>
        </div>
        <button type="button" className="cp-btn cp-btn-icon" onClick={onClose} aria-label="Hide slide list" title="Hide slide list (S)">
          <PanelLeftClose />
        </button>
      </div>
      <ul className="cp-nav-list" ref={listRef} onKeyDown={onKeyDown} data-cp-nav-list>
        {groups.map((g) => (
          <li key={g.id}>
            {g.label && <p className="cp-nav-section">{g.label}</p>}
            <ul className="cp-nav-items" style={g.label ? undefined : { marginTop: 12 }}>
              {blocksOf(g.rows).map(({ row, children }) => {
                const expandable = children.length > 0
                const expanded = expandable && isOpen(row.key)
                return (
                  <li key={row.key}>
                    <div className="cp-row" data-depth="0">
                      {rowButton(row, true)}
                      {expandable && (
                        <button type="button" className="cp-row-fold" aria-expanded={expanded} aria-label={`${expanded ? 'Hide' : 'Show'} the parts of ${row.label}`} onClick={() => setFolded((f) => ({ ...f, [row.key]: !expanded }))}>
                          <ChevronDown />
                        </button>
                      )}
                    </div>
                    {expanded && (
                      <ul className="cp-nav-items" style={{ marginTop: 2 }}>
                        {children.map((c) => (
                          <li key={c.key}><div className="cp-row" data-depth="1">{rowButton(c, false)}</div></li>
                        ))}
                      </ul>
                    )}
                  </li>
                )
              })}
            </ul>
          </li>
        ))}
      </ul>
      <div className="cp-nav-foot">
        <span>Slide {currentIndex + 1} of {total}</span>
        <span className="cp-key">S</span>
      </div>
    </aside>
  )
}

interface RailProps {
  groups: NavGroup[]
  currentKey: string
  hidden: boolean
  onOpen: () => void
  onGoto: (key: string) => void
}

/** The collapsed sidebar: an open button and one tick per slide (a short gap between sections). */
export function DeckNavRail({ groups, currentKey, hidden, onOpen, onGoto }: RailProps) {
  return (
    <nav className="cp-ui cp-rail" data-cp-nav-rail data-hidden={hidden ? 'true' : 'false'} aria-label="Slides">
      <button type="button" className="cp-btn cp-btn-icon" onClick={onOpen} aria-label="Show slide list" aria-expanded="false" aria-controls="cp-nav" title="Show slide list (S)">
        <PanelLeft />
      </button>
      <ol className="cp-ticks">
        {groups.map((g, gi) => (
          <li key={g.id} style={{ display: 'contents' }}>
            {gi > 0 && <div className="cp-tick-gap" aria-hidden="true" />}
            {g.rows.map((r) => (
              <button key={r.key} type="button" className="cp-tick" data-depth={r.depth} aria-current={r.key === currentKey ? 'true' : undefined} aria-label={`${pad2(r.index + 1)} ${r.label}`} onClick={() => onGoto(r.key)}>
                <span className="cp-tick-tip">{pad2(r.index + 1)}  {r.label}</span>
              </button>
            ))}
          </li>
        ))}
      </ol>
    </nav>
  )
}
