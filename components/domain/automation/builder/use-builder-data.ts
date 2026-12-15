'use client'

/**
 * What the builder reads: the registry (what can be chosen) and, when a workflow is being edited, the workflow itself; and the lists of people, departments, roles and courses
 * the pickers choose from.
 *
 * The lists are fetched only when something on the form needs them (a department picker, a person picker), and once: asking for the whole organisation's people on every opening of
 * the builder would be paid for by everyone who only wanted a reminder for themself. A list that cannot be loaded is a sentence and a "Try again", never a blank box, and nothing
 * else on the form depends on it.
 */
import { useCallback, useEffect, useRef, useState } from 'react'
import { getAutomation, getAutomationRegistry, type AutomationDetail, type AutomationRegistry } from '@/lib/platform/automations'
import { PlatformApiError } from '@/lib/platform/client'
import { getLaravelContext } from '@/lib/laravel-context'
import { employeeDirectoryService } from '@/services/organization/employee-directory'
import { lmsCatalogService } from '@/services/lms/catalog'
import { coursesAsChoices, lookupsFromReference, type Choice, type Lookups } from '@/lib/automation/builder/lookups'
import { isSignedOut, SIGNED_OUT_ON_OPENING } from '@/lib/automation/builder/sign-in'

// ─── the workflow and the registry ────────────────────────────────────────────────────────────────────────────────────────────────

export type LoadState =
  | { phase: 'loading' }
  | { phase: 'failed'; message: string; notFound: boolean }
  | { phase: 'ready'; registry: AutomationRegistry; detail: AutomationDetail | null }

const NOT_AVAILABLE = 'This workflow is not available to you.'
const COULD_NOT_LOAD = 'The workflow could not be loaded. Check your connection and try again.'

/** What a failed load says. A 404 is "not available to you" (what a person cannot see is not found, and the screen does not say more); anything else is the server's own sentence. */
export function loadFailure(error: unknown, editing: boolean): { message: string; notFound: boolean } {
  if (isSignedOut(error)) return { message: SIGNED_OUT_ON_OPENING, notFound: false }
  if (error instanceof PlatformApiError) {
    if (error.status === 404) return { message: NOT_AVAILABLE, notFound: true }
    if (error.message.trim() !== '') return { message: error.message, notFound: false }
  }

  return { message: editing ? COULD_NOT_LOAD : 'The choices for the builder could not be loaded. Check your connection and try again.', notFound: false }
}

export function useBuilderLoad(automationId: number | null): { state: LoadState; retry: () => void } {
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<LoadState>({ phase: 'loading' })

  useEffect(() => {
    let cancelled = false
    Promise.all([getAutomationRegistry(), automationId === null ? Promise.resolve(null) : getAutomation(automationId)])
      .then(([registry, detail]) => { if (!cancelled) setState({ phase: 'ready', registry, detail }) })
      .catch((error: unknown) => { if (!cancelled) setState({ phase: 'failed', ...loadFailure(error, automationId !== null) }) })

    return () => { cancelled = true }
  }, [automationId, attempt])

  const retry = useCallback(() => {
    setState({ phase: 'loading' })
    setAttempt((n) => n + 1)
  }, [])

  return { state, retry }
}

// ─── people, departments and roles ────────────────────────────────────────────────────────────────────────────────────────────────

export interface LookupsState {
  status: 'idle' | 'loading' | 'ready' | 'failed'
  data: Lookups
  /** Ask for the lists, if nobody has yet. Safe to call from every picker that needs them. */
  ensure: () => void
  retry: () => void
}

const NO_LISTS: Lookups = { people: [], departments: [], profiles: [] }

export function useLookups(): LookupsState {
  const [state, setState] = useState<{ status: LookupsState['status']; data: Lookups }>({ status: 'idle', data: NO_LISTS })
  const started = useRef(false)

  const load = useCallback(() => {
    setState((s) => ({ ...s, status: 'loading' }))
    employeeDirectoryService
      .referenceData(getLaravelContext())
      .then((answer) => setState({ status: 'ready', data: lookupsFromReference(answer.data) }))
      .catch(() => setState((s) => ({ ...s, status: 'failed' })))
  }, [])

  const ensure = useCallback(() => {
    if (started.current) return
    started.current = true
    load()
  }, [load])

  return { status: state.status, data: state.data, ensure, retry: load }
}

// ─── courses ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────────

export interface CourseSearch {
  items: Choice[]
  total: number
  loading: boolean
  failed: boolean
  /** What was typed. The list follows it after a short pause. */
  search: (query: string) => void
  retry: () => void
}

const COURSE_PAGE = 30
const COURSE_PAUSE_MS = 300

/** The published courses of the organisation, by name, from the Learning catalogue. Reads the first page, and a new page of matches as a word is typed. */
export function useCourseSearch(): CourseSearch {
  const [query, setQuery] = useState('')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ items: Choice[]; total: number; loading: boolean; failed: boolean }>({ items: [], total: 0, loading: true, failed: false })
  const first = useRef(true)

  useEffect(() => {
    let cancelled = false
    const wait = first.current ? 0 : COURSE_PAUSE_MS
    first.current = false
    const timer = setTimeout(() => {
      lmsCatalogService
        .getCourses(getLaravelContext(), { search: query, status: 1, perPage: COURSE_PAGE, sortBy: 'title', sortDir: 'asc' })
        .then((answer) => { if (!cancelled) setState({ items: coursesAsChoices(answer.data), total: answer.meta?.total ?? answer.data.length, loading: false, failed: false }) })
        .catch(() => { if (!cancelled) setState((s) => ({ ...s, loading: false, failed: true })) })
    }, wait)

    return () => {
      cancelled = true
      clearTimeout(timer)
    }
  }, [query, attempt])

  // The list is asked for again only when the word really changed: a list that closes tells this the word is gone, and when it was empty already there is nothing new to ask,
  // so marking it "loading" would leave it loading for ever.
  const typed = useRef('')
  const search = useCallback((next: string) => {
    if (next === typed.current) return
    typed.current = next
    setState((s) => ({ ...s, loading: true, failed: false }))
    setQuery(next)
  }, [])

  const retry = useCallback(() => {
    setState((s) => ({ ...s, loading: true, failed: false }))
    setAttempt((n) => n + 1)
  }, [])

  return { ...state, search, retry }
}

/** The name of one course by its number, for a course that was chosen earlier and is not on the page of matches. Null until it is known, or when it cannot be found. */
export function useCourseName(id: number | null): string | null {
  const [found, setFound] = useState<{ id: number; name: string | null } | null>(null)

  useEffect(() => {
    if (id === null) return
    let cancelled = false
    lmsCatalogService
      .getCourse(getLaravelContext(), id)
      .then((answer) => { if (!cancelled) setFound({ id, name: answer.data.display_name?.trim() || null }) })
      .catch(() => { if (!cancelled) setFound({ id, name: null }) })

    return () => { cancelled = true }
  }, [id])

  return found !== null && found.id === id ? found.name : null
}
