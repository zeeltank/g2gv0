'use client'

import { useMemo, useState, type ReactNode } from 'react'
import { CalendarDays, ChevronDown, FileText, Globe } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import type { IngestionSourceInfo } from '@/services/signals/opportunities'

const TZ = 'Asia/Kolkata'
const UNAVAILABLE = 'unavailable'

export interface HistoryGroup {
  key: string
  label: string
  items: IngestionSourceInfo[]
  signals: number
}

/** The calendar day (YYYY-MM-DD, signals timezone) a record was added, or null when it has no usable timestamp. Never the document's own date. */
export function addedDay(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return null
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(d)
}

function dayLabel(key: string): string {
  if (key === UNAVAILABLE) return 'Date unavailable'
  const [y, m, d] = key.split('-').map(Number)
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', { timeZone: 'UTC', day: '2-digit', month: 'long', year: 'numeric' })
}

function timeLabel(iso: string | null | undefined): string | null {
  if (!iso) return null
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? null : new Intl.DateTimeFormat('en-GB', { timeZone: TZ, hour: '2-digit', minute: '2-digit', hour12: true }).format(d)
}

/** Groups records by the day they were added, newest day first (and newest first inside a day). Records with no date go last, in "Date unavailable". Keeps every record. */
export function groupByAddedDay(sources: readonly IngestionSourceInfo[]): HistoryGroup[] {
  const map = new Map<string, IngestionSourceInfo[]>()
  for (const s of sources) {
    const key = addedDay(s.created_at) ?? UNAVAILABLE
    map.set(key, [...(map.get(key) ?? []), s])
  }
  const stamp = (s: IngestionSourceInfo) => (s.created_at ? new Date(s.created_at).getTime() || 0 : 0)
  return [...map.entries()]
    .sort(([a], [b]) => (a === UNAVAILABLE ? 1 : b === UNAVAILABLE ? -1 : b.localeCompare(a)))
    .map(([key, items]) => {
      const sorted = [...items].sort((a, b) => stamp(b) - stamp(a) || b.id - a.id)
      return { key, label: dayLabel(key), items: sorted, signals: sorted.reduce((n, s) => n + (s.findings_count || 0), 0) }
    })
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/**
 * "Ingestion History": every analysed file or link, grouped by the day it was ADDED (newest first). A day opens to its files; a file opens to the
 * signals extracted from that file only (the caller renders them, from the detail it loads for that one record). Nothing is regrouped or guessed:
 * the grouping reads the record's own created_at, and a record without one stays visible under "Date unavailable".
 */
export function IngestionHistory({ sources, activeId, onSelect, detail }: {
  sources: readonly IngestionSourceInfo[]
  /** The record whose detail is loaded (the one just added, or the one a person opened). */
  activeId: number | null
  onSelect: (id: number) => void
  /** The signals and details of the active record. Rendered inside its row while that row is open. */
  detail: ReactNode
}) {
  const groups = useMemo(() => groupByAddedDay(sources), [sources])
  const [openDays, setOpenDays] = useState<Record<string, boolean>>({})
  const [openFile, setOpenFile] = useState<number | null>(activeId)
  const [seenActive, setSeenActive] = useState<number | null>(activeId)

  // A record that becomes active (just added, or opened elsewhere) opens, together with its day.
  if (activeId !== seenActive) {
    setSeenActive(activeId)
    setOpenFile(activeId)
  }
  const activeKey = activeId === null ? null : groupByAddedDay(sources.filter((s) => s.id === activeId))[0]?.key ?? null
  const isDayOpen = (key: string, index: number) => openDays[key] ?? (key === activeKey || (activeKey === null && index === 0))

  if (sources.length === 0) return null

  return (
    <section aria-label="Ingestion History" className="space-y-3" data-testid="ingestion-history">
      <div className="flex items-center justify-between gap-2">
        <h3 className="text-sm font-bold text-foreground">Ingestion History</h3>
        <span className="text-xs text-muted-foreground">{plural(sources.length, 'item')} analysed</span>
      </div>

      <div className="space-y-2">
        {groups.map((g, gi) => {
          const open = isDayOpen(g.key, gi)
          return (
            <div key={g.key} className="overflow-hidden rounded-xl border border-border bg-card shadow-xs" data-testid="history-day">
              <button
                type="button"
                aria-expanded={open}
                onClick={() => setOpenDays((d) => ({ ...d, [g.key]: !open }))}
                className="flex w-full items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-muted/40 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <CalendarDays className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="block text-sm font-semibold text-foreground" data-testid="history-day-label">{g.label}</span>
                  <span className="block text-xs text-muted-foreground">{plural(g.items.length, 'file or link', 'files or links')} · {plural(g.signals, 'signal')}</span>
                </span>
                <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${open ? 'rotate-180' : ''}`} aria-hidden="true" />
              </button>

              {open && (
                <ul className="divide-y divide-border/60 border-t border-border/70">
                  {g.items.map((src) => {
                    const fileOpen = openFile === src.id
                    const time = timeLabel(src.created_at)
                    const failed = src.processing_status === 'failed' || src.status === 'failed'
                    return (
                      <li key={src.id} data-testid="history-file">
                        <button
                          type="button"
                          aria-expanded={fileOpen}
                          onClick={() => { if (fileOpen) { setOpenFile(null) } else { setOpenFile(src.id); onSelect(src.id) } }}
                          className="flex w-full flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-left transition-colors hover:bg-muted/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                        >
                          <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
                            {src.type === 'url' ? <Globe className="size-3.5" aria-label="Link" /> : <FileText className="size-3.5" aria-label="File" />}
                          </span>
                          <span className="min-w-0 flex-1 basis-40">
                            <span className="block truncate text-sm font-medium text-foreground">{src.page_title || src.name}</span>
                            <span className="block text-[11px] text-muted-foreground">{time ? `Added ${time}` : 'Time not recorded'}</span>
                          </span>
                          <Badge variant={src.processing_status === 'completed' ? 'success' : failed ? 'destructive' : 'warning'} className="text-[10px]">
                            {src.processing_label || src.processing_status}
                          </Badge>
                          <Badge variant="outline" className="text-[10px]" data-testid="history-file-count">
                            {src.findings_count > 0 ? plural(src.findings_count, 'signal') : 'No signals found'}
                          </Badge>
                          <ChevronDown className={`size-4 shrink-0 text-muted-foreground transition-transform duration-200 ${fileOpen ? 'rotate-180' : ''}`} aria-hidden="true" />
                        </button>
                        {fileOpen && src.id === activeId && <div className="border-t border-border/60 bg-muted/20 p-3 sm:p-4" data-testid="history-file-detail">{detail}</div>}
                      </li>
                    )
                  })}
                </ul>
              )}
            </div>
          )
        })}
      </div>
    </section>
  )
}
