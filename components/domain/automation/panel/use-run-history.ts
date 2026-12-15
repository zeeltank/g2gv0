'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { listAutomationRuns, type AutomationPage, type AutomationRun, type RunStatus } from '@/lib/platform/automations'
import { errorInfo, type ErrorInfo } from '@/lib/automation/errors'
import { rangeFrom, statusesFor, toRunFilters, type HistoryFilters } from '@/lib/automation/filters'
import { mergeRunSources, type RunSource } from '@/lib/automation/merge-runs'
import { clockOffset, serverNow } from '@/lib/automation/server-clock'
import { isKnownZone, startOfDayUtc } from '@/lib/automation/time'

const PAGE = 25
/** The longest a timer may wait (a little under 25 days); a day is far inside it. */
const LONGEST_WAIT = 2_000_000_000

/** One status (or every status) read page by page. */
interface Source extends RunSource {
  status: RunStatus | undefined
  /** The last page read: how deep this source is, so a read again can read as deep. */
  page: number
  rows: AutomationRun[]
  /** When each run was read, on the server's clock: what lets the merge keep the freshest copy of a run two sources both hold. */
  readAt: number[]
}

export interface RunHistoryState {
  phase: 'loading' | 'ready' | 'error'
  /** The runs to show, newest first, in an order that will not change when more are read. */
  rows: AutomationRun[]
  hasMore: boolean
  refreshing: boolean
  loadingMore: boolean
  error: ErrorInfo | null
  moreError: string | null
  /** When the runs were read, on the SERVER's clock: the "now" that today's date and "2 hours ago" count from. */
  readAt: Date
  /** The organisation's own time zone, as the pages of runs say it; null until a page has, or when the server did not say. */
  zone: string | null
}

const FIRST: RunHistoryState = { phase: 'loading', rows: [], hasMore: false, refreshing: false, loadingMore: false, error: null, moreError: null, readAt: new Date(0), zone: null }

/** What every page of one read asks: the screen's filters, the module the server should keep to, and where a quick range starts. */
interface Question {
  filters: HistoryFilters
  module: string | undefined
  from: string | undefined
}

/** What an answer teaches: the organisation's zone, and how far the server's clock is from the visitor's. */
type Learn = (page: AutomationPage<AutomationRun>) => void

const stampOf = (page: AutomationPage<AutomationRun>): number => {
  const said = typeof page.now === 'string' ? Date.parse(page.now) : Number.NaN

  return Number.isFinite(said) ? said : Date.now()
}

const ask = (question: Question, status: RunStatus | undefined, page: number) => listAutomationRuns(toRunFilters(question.filters, status, question.from, page, PAGE, question.module))

/** Pages 1 to `upTo` of one source, read together: what the person had on screen, read afresh. */
async function readThrough(source: Source, upTo: number, question: Question, learn: Learn): Promise<Source> {
  const pages = await Promise.all(Array.from({ length: upTo }, (_, index) => ask(question, source.status, index + 1)))
  const rows: AutomationRun[] = []
  const readAt: number[] = []
  for (const page of pages) {
    learn(page)
    const at = stampOf(page)
    for (const run of page.rows) { rows.push(run); readAt.push(at) }
  }

  return { ...source, page: upTo, rows, readAt, hasMore: pages[pages.length - 1].has_more }
}

/** One more page of a source that has one. */
async function readNext(source: Source, question: Question, learn: Learn): Promise<Source> {
  if (source.page > 0 && !source.hasMore) return source
  const page = source.page + 1
  const result = await ask(question, source.status, page)
  learn(result)
  const at = stampOf(result)

  return { ...source, page, rows: [...source.rows, ...result.rows], readAt: [...source.readAt, ...result.rows.map(() => at)], hasMore: result.has_more }
}

/**
 * The run history for a set of filters, newest first.
 *
 * "Needs attention" and "Running and waiting" are several statuses and the server takes one, so each status is read as a source of its own and the sources are merged
 * (lib/automation/merge-runs.ts), which also decides how much of what has been read can be shown without a later page having to be put above it. A module's screen asks the
 * SERVER for its module's runs (`module` on every page, unless one workflow was asked for by name: a link from elsewhere can name a workflow of another module, and what it did is
 * what was asked for), so nothing is filtered here and no extra pages are read to make up for runs thrown away.
 *
 * ── THE ORGANISATION'S ZONE, THE SERVER'S CLOCK ─────────────────────────────
 *
 * Every page of runs carries the organisation's `zone` and the server's `now`. The zone names the days ("Today") and the start of a quick range; the clock measures against the
 * server's time, never the visitor's. A quick range needs the zone BEFORE the first page is asked for: when none has been read yet, one run is asked for first, which is the
 * smallest page there is, and its answer says the zone. The start of the range is worked out again at every read, so a Refresh after midnight asks for the new day; and a person
 * who leaves the screen open past midnight gets a fresh read at the start of the next day, so "Today" does not stay yesterday.
 *
 * A read again (Refresh, and what a stopped or retried run causes) reads the pages the person had loaded, so the list does not fall back to its first page.
 */
export function useRunHistory(module: string | null, filters: HistoryFilters) {
  const { outcome, workflow, range } = filters
  const [state, setState] = useState<RunHistoryState>(FIRST)
  const [token, setToken] = useState(0)
  const generation = useRef(0)
  const sources = useRef<Source[]>([])
  const moreInFlight = useRef(false)
  const zoneRef = useRef<string | null>(null)
  const offsetRef = useRef(0)
  /** Where the quick range started for the read on screen, so "Show more" asks the same question and the pages line up. */
  const fromRef = useRef<string | undefined>(undefined)
  const shownFor = useRef('')
  // A module's runs only, unless one workflow was named.
  const scoped = module !== null && workflow === null ? module : undefined
  const viewKey = JSON.stringify([module, outcome, workflow, range])

  const learn = useCallback<Learn>((page) => {
    if (typeof page.zone === 'string' && isKnownZone(page.zone)) zoneRef.current = page.zone.trim()
    if (typeof page.now === 'string') offsetRef.current = clockOffset(page.now, Date.now())
  }, [])

  useEffect(() => {
    const mineGeneration = ++generation.current
    const current: HistoryFilters = { outcome, workflow, range }
    const sameView = shownFor.current === '' || shownFor.current === viewKey
    shownFor.current = viewKey
    const earlier = sameView ? sources.current : []
    moreInFlight.current = false
    const fresh: Source[] = (statusesFor(outcome) ?? [undefined]).map((status) => ({ status, rows: [], readAt: [], hasMore: false, page: earlier.find((source) => source.status === status)?.page ?? 0 }))

    queueMicrotask(async () => {
      if (mineGeneration !== generation.current) return
      setState((s) => ({ ...s, refreshing: true, loadingMore: false, error: null, moreError: null }))
      try {
        if (range !== 'any' && zoneRef.current === null) learn(await listAutomationRuns({ limit: 1 }))
        if (mineGeneration !== generation.current) return
        const from = rangeFrom(range, zoneRef.current, serverNow(offsetRef.current))
        fromRef.current = from
        const question: Question = { filters: current, module: scoped, from }
        const list = await Promise.all(fresh.map((source) => readThrough(source, Math.max(1, source.page), question, learn)))
        if (mineGeneration !== generation.current) return
        sources.current = list
        const shown = mergeRunSources(list)
        setState({ phase: 'ready', rows: shown.rows, hasMore: shown.hasMore, refreshing: false, loadingMore: false, error: null, moreError: null, readAt: serverNow(offsetRef.current), zone: zoneRef.current })
      } catch (cause) {
        if (mineGeneration !== generation.current) return
        const info = errorInfo(cause, 'The run history could not be loaded. Check your connection and try again.')
        setState((s) => (s.rows.length > 0 ? { ...s, phase: 'ready', refreshing: false, moreError: info.message } : { ...FIRST, phase: 'error', error: info }))
      }
    })
  }, [outcome, workflow, range, scoped, token, viewKey, learn])

  const loadMore = useCallback(async () => {
    if (moreInFlight.current) return
    moreInFlight.current = true
    const mineGeneration = generation.current
    setState((s) => ({ ...s, loadingMore: true, moreError: null }))
    try {
      const question: Question = { filters: { outcome, workflow, range }, module: scoped, from: fromRef.current }
      const list = await Promise.all(sources.current.map((source) => readNext(source, question, learn)))
      if (mineGeneration !== generation.current) return
      sources.current = list
      const shown = mergeRunSources(list)
      setState((s) => ({ ...s, rows: shown.rows, hasMore: shown.hasMore, loadingMore: false, readAt: serverNow(offsetRef.current), zone: zoneRef.current }))
    } catch (cause) {
      if (mineGeneration !== generation.current) return
      setState((s) => ({ ...s, loadingMore: false, moreError: errorInfo(cause, 'More runs could not be loaded. Check your connection and try again.').message }))
    } finally {
      moreInFlight.current = false
    }
  }, [outcome, workflow, range, scoped, learn])

  const reload = useCallback(() => setToken((value) => value + 1), [])

  // At the start of the organisation's next day, read again: the headings ("Today", "Yesterday") and a quick range both count days.
  const { phase, zone, readAt } = state
  useEffect(() => {
    if (phase !== 'ready' || zone === null) return
    const nextDay = Date.parse(startOfDayUtc(zone, readAt, -1))
    const wait = Math.max(0, nextDay - serverNow(offsetRef.current).getTime()) + 1_000
    const timer = setTimeout(reload, Math.min(wait, LONGEST_WAIT))

    return () => clearTimeout(timer)
  }, [phase, zone, readAt, reload])

  return { ...state, loadMore, reload }
}
