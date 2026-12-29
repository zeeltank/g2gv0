'use client'

/**
 * Everything the Daily agents drawer reads from the server and every change it asks for.
 *
 * `useDailyAgents` reads the list when the drawer opens, again every 15 seconds while it is open (every 3 while any agent's last run is being worked on), and when the window
 * comes back to the front. Only the NEWEST answer may fill the screen: a slow answer to an earlier read is dropped, and so is one that was on its way when the screen changed
 * something itself. `useAgentActions` is what one row does (run now, pause or resume, delete) and how it follows the run it started. Every timer and every request that is still
 * on its way is cancelled when the drawer closes.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { isLaravelContextReady, type LaravelContext } from '@/lib/laravel-context'
import { LIST_FAILED, POLL, anyRunWorking, runToSummary, sortAgents, statusNotice, statusSwitch } from '@/lib/social/agent-daily-model'
import { isRunWorking } from '@/lib/social/agent-words'
import { errorSentence, isAccessDenied } from '@/lib/social/workspace-errors'
import { ApiError } from '@/services/core'
import { socialAgentService, type AgentRun, type AgentRunSummary, type DailyAgent } from '@/services/social/agent'

/** Focus and visibility often fire together; the second one adds nothing. */
const DEBOUNCE_MS = 1000
const NO_LABELS: Readonly<Record<string, string>> = {}

type Phase = 'loading' | 'ready' | 'error' | 'denied'

interface ListState {
  /** The agents as the server last said them (unsorted), or null before the first answer. */
  agents: DailyAgent[] | null
  phase: Phase
  /** The last read failed. With agents on screen they may be out of date; without, there is nothing to show. */
  error: string
  refreshing: boolean
  /** When the agents were last read: the moment "Next: Today 10:00" is worked out from. */
  readAt: Date | null
}

export function useDailyAgents(context: LaravelContext) {
  const ready = isLaravelContextReady(context)
  const [state, setState] = useState<ListState>({ agents: null, phase: 'loading', error: '', refreshing: false, readAt: null })
  const sequence = useRef(0)
  const pending = useRef(0)
  const lastStart = useRef(0)
  const contextRef = useRef(context)
  // Refs are only written after a render has been committed, never while one is being computed.
  useEffect(() => {
    contextRef.current = context
  })

  const read = useCallback(async (quiet: boolean) => {
    const mine = ++sequence.current
    pending.current += 1
    lastStart.current = Date.now()
    setState((current) => (quiet ? { ...current, refreshing: true } : { ...current, phase: current.agents ? current.phase : 'loading', error: '', refreshing: false }))
    try {
      const answer = await socialAgentService.agents(contextRef.current)
      const agents = answer?.data?.agents
      if (!Array.isArray(agents)) throw new Error(LIST_FAILED)
      if (mine !== sequence.current) return
      setState({ agents, phase: 'ready', error: '', refreshing: false, readAt: new Date() })
    } catch (reason) {
      if (mine !== sequence.current) return
      setState((current) => {
        if (isAccessDenied(reason)) return { ...current, agents: null, phase: 'denied', error: '', refreshing: false }
        const sentence = errorSentence(reason, LIST_FAILED)
        return current.agents ? { ...current, phase: 'ready', error: sentence, refreshing: false } : { ...current, phase: 'error', error: sentence, refreshing: false }
      })
    } finally {
      pending.current -= 1
    }
  }, [])

  // The first read, as soon as the session is known.
  useEffect(() => {
    if (!ready) return
    queueMicrotask(() => { void read(false) })
  }, [ready, read])

  // The same question again: on a timer (faster while a run is being worked on), and when the person comes back to the window.
  const fast = anyRunWorking(state.agents)
  useEffect(() => {
    if (!ready) return
    const visible = () => typeof document === 'undefined' || document.visibilityState === 'visible'
    const onTimer = () => {
      // a slow server is not asked twice at once
      if (visible() && pending.current === 0) void read(true)
    }
    const onReturn = () => {
      if (visible() && pending.current === 0 && Date.now() - lastStart.current >= DEBOUNCE_MS) void read(true)
    }
    const timer = window.setInterval(onTimer, fast ? POLL.working : POLL.idle)
    window.addEventListener('focus', onReturn)
    document.addEventListener('visibilitychange', onReturn)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onReturn)
      document.removeEventListener('visibilitychange', onReturn)
    }
  }, [ready, fast, read])

  /** Change what is on screen right now. An answer already on its way was asked before the change, so it is dropped. */
  const patch = useCallback((update: (agents: DailyAgent[]) => DailyAgent[]) => {
    sequence.current += 1
    setState((current) => (current.agents ? { ...current, agents: update(current.agents), refreshing: false } : current))
  }, [])
  /** The server's answer for one agent replaces what was shown for it. */
  const replaceAgent = useCallback((agent: DailyAgent) => patch((agents) => (agents.some((entry) => entry.id === agent.id) ? agents.map((entry) => (entry.id === agent.id ? agent : entry)) : [...agents, agent])), [patch])
  const removeAgent = useCallback((id: number) => patch((agents) => agents.filter((entry) => entry.id !== id)), [patch])
  /** A run this person just started is the agent's last run from now on. */
  const setLastRun = useCallback((id: number, run: AgentRunSummary) => patch((agents) => agents.map((entry) => (entry.id === id ? { ...entry, last_run: run } : entry))), [patch])

  const reload = useCallback(() => read(true), [read])
  const retry = useCallback(() => read(false), [read])
  const agents = useMemo(() => (state.agents ? sortAgents(state.agents) : null), [state.agents])
  const sessionMissing = !ready
  return {
    agents,
    phase: sessionMissing ? ('error' as const) : state.phase,
    error: sessionMissing ? 'Your session has ended. Please sign in again.' : state.error,
    refreshing: state.refreshing,
    readAt: state.readAt,
    reload, retry, replaceAgent, removeAgent, setLastRun,
  }
}

export type DailyAgentsList = ReturnType<typeof useDailyAgents>

/**
 * The names of the products, by key. The agent only carries keys, and the real names ("ScholarClone", "G2G") are in the products list, which is read once, quietly: until it
 * answers (or if it never does) the screen shows a readable form of the key.
 */
export function useProductLabels(context: LaravelContext): Readonly<Record<string, string>> {
  const ready = isLaravelContextReady(context)
  const [labels, setLabels] = useState<Readonly<Record<string, string>>>(NO_LABELS)
  const contextRef = useRef(context)
  useEffect(() => {
    contextRef.current = context
  })
  useEffect(() => {
    if (!ready) return
    let alive = true
    void (async () => {
      try {
        const answer = await socialAgentService.options(contextRef.current)
        if (!alive) return
        const products = answer?.data?.products
        if (Array.isArray(products)) setLabels(Object.fromEntries(products.map((product) => [product.key, product.label])))
      } catch {
        // the names are a nicety: the readable key stays
      }
    })()
    return () => { alive = false }
  }, [ready])
  return labels
}

export type RowBusy = 'run' | 'status' | 'delete' | null

export interface AgentActions {
  /** The change that is being saved right now. One at a time. */
  busy: RowBusy
  /** The sentence for the last change that failed ("" when none did). */
  error: string
  /** The run this person started from the row: followed while it is worked on, kept after it ends until the list carries a newer one. */
  liveRun: AgentRun | null
  /** The run could not be asked about for a moment (it is still being tried). */
  progressError: string
  runNow: () => Promise<void>
  toggleStatus: () => Promise<void>
  /** Delete the agent. Resolves to whether it is gone. */
  remove: () => Promise<boolean>
}

export function useAgentActions(options: {
  context: LaravelContext
  agent: DailyAgent
  list: Pick<DailyAgentsList, 'reload' | 'replaceAgent' | 'removeAgent' | 'setLastRun'>
  /** One plain sentence about what the server did. */
  notify: (message: string) => void
}): AgentActions {
  const { agent, notify } = options
  const { reload, replaceAgent, removeAgent, setLastRun } = options.list
  const [busy, setBusy] = useState<RowBusy>(null)
  const [error, setError] = useState('')
  const [liveRun, setLiveRun] = useState<AgentRun | null>(null)
  const [progressError, setProgressError] = useState('')
  const inFlight = useRef(false)
  const contextRef = useRef(options.context)
  const reloadRef = useRef(reload)
  useEffect(() => {
    contextRef.current = options.context
    reloadRef.current = reload
  })

  const begin = useCallback((what: Exclude<RowBusy, null>) => {
    if (inFlight.current) return false
    inFlight.current = true
    setBusy(what)
    setError('')
    return true
  }, [])
  const end = useCallback(() => {
    inFlight.current = false
    setBusy(null)
  }, [])

  const runNow = useCallback(async () => {
    if (!begin('run')) return
    try {
      const run = (await socialAgentService.runAgentNow(contextRef.current, agent.id)).data
      setProgressError('')
      setLiveRun(run)
      setLastRun(agent.id, runToSummary(run))
      // a run that ended inside the request (it failed at once) has nothing to follow: the list is read again to carry the new next run
      if (!isRunWorking(run.status)) void reloadRef.current()
    } catch (reason) {
      setError(errorSentence(reason, 'The agent could not be run.'))
      void reloadRef.current()
    } finally {
      end()
    }
  }, [agent.id, begin, end, setLastRun])

  // Follow the run this row started: ask about it every 3 seconds while it is worked on; stop when it is ready, done or failed, and when the drawer closes.
  const followedId = liveRun && isRunWorking(liveRun.status) ? liveRun.id : null
  useEffect(() => {
    if (followedId === null) return
    let alive = true
    let turn = 0
    const timer = window.setInterval(() => {
      const mine = ++turn
      void (async () => {
        try {
          const fresh = (await socialAgentService.run(contextRef.current, followedId)).data
          if (!alive || mine !== turn) return
          setProgressError('')
          setLiveRun(fresh)
          if (!isRunWorking(fresh.status)) void reloadRef.current()
        } catch (reason) {
          if (!alive || mine !== turn) return
          if (reason instanceof ApiError && reason.status === 404) {
            // the run is gone from the server: there is nothing left to follow, and the list says what is true
            setLiveRun(null)
            void reloadRef.current()
            return
          }
          setProgressError(errorSentence(reason, 'The progress could not be read.'))
        }
      })()
    }, POLL.working)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [followedId])

  const toggleStatus = useCallback(async () => {
    if (!begin('status')) return
    const { next } = statusSwitch(agent)
    try {
      const updated = (await socialAgentService.setAgentStatus(contextRef.current, agent.id, next)).data
      replaceAgent(updated)
      notify(statusNotice(updated, new Date()))
    } catch (reason) {
      setError(errorSentence(reason, next === 'paused' ? 'The agent could not be paused.' : 'The agent could not be resumed.'))
      void reloadRef.current()
    } finally {
      end()
    }
  }, [agent, begin, end, notify, replaceAgent])

  const remove = useCallback(async () => {
    if (!begin('delete')) return false
    try {
      await socialAgentService.deleteAgent(contextRef.current, agent.id)
      removeAgent(agent.id)
      notify(`“${agent.name}” was deleted.`)
      return true
    } catch (reason) {
      setError(errorSentence(reason, 'The agent could not be deleted.'))
      void reloadRef.current()
      return false
    } finally {
      end()
    }
  }, [agent.id, agent.name, begin, end, notify, removeAgent])

  return { busy, error, liveRun, progressError, runNow, toggleStatus, remove }
}
