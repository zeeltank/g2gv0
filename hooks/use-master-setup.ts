'use client'

/**
 * Master setup: the hooks a screen reads the server through.
 *
 * ── ONE SHAPE FOR EVERY READ ────────────────────────────────────────────────
 *
 * `useRequest` asks the server for whatever a key names, a moment after the key last changed, and throws the answer away if the key changed again meanwhile: the question that
 * is still out is withdrawn (`AbortController`), so a late answer to an old question can never be drawn. What a screen sees is DERIVED from the key and the last answer, never
 * copied into state of its own, so a new key shows "loading" at once and never the old key's answer for a moment (except where a caller asks for the old answer to stay while
 * the new one comes: the preview, which would otherwise flicker on every keystroke).
 *
 * `client` is read through a ref, so a screen that builds one inline cannot start a loop.
 */

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react'
import { failureOf, isAbort, type Failure } from '@/lib/master-setup/failure'
import { masterSetupClient, type MasterSetupClient } from '@/services/platform/master-setup'
import type {
  AreaDetail,
  AreasResponse,
  HistoryEntry,
  ImpactResult,
  LivePreview,
  PersonHit,
  PreviewRequest,
  PreviewResult,
  ResolveResult,
  ScopeRef,
} from '@/types/master-setup'

export { masterSetupClient, type MasterSetupClient }

export interface RequestState<T> {
  /** `idle`: nothing is being asked. `loading`: asked, no answer for this question yet. */
  phase: 'idle' | 'loading' | 'ready' | 'error'
  /** The answer to the current question, or (when the caller keeps it) the last answer to an earlier one. */
  value: T | null
  /** `value` answers an earlier question, and the one for now is still on its way. */
  stale: boolean
  failure: Failure | null
  /** Asks the same question again. */
  reload: () => void
}

interface Settled<T> {
  key: string
  attempt: number
  value: T | null
  failure: Failure | null
}

export function useRequest<T>(key: string | null, run: (signal: AbortSignal) => Promise<T>, options: { delayMs?: number; keepStale?: boolean } = {}): RequestState<T> {
  const { delayMs = 0, keepStale = false } = options
  const [attempt, setAttempt] = useState(0)
  const [settled, setSettled] = useState<Settled<T> | null>(null)
  const runRef = useRef(run)

  useEffect(() => {
    runRef.current = run
  })

  useEffect(() => {
    if (key === null) return

    const controller = new AbortController()
    const timer = setTimeout(() => {
      Promise.resolve()
        .then(() => runRef.current(controller.signal))
        .then(
          (value) => {
            if (!controller.signal.aborted) setSettled({ key, attempt, value, failure: null })
          },
          (error: unknown) => {
            if (controller.signal.aborted || isAbort(error)) return
            setSettled({ key, attempt, value: null, failure: failureOf(error) })
          },
        )
    }, delayMs)

    return () => {
      clearTimeout(timer)
      controller.abort()
    }
  }, [key, attempt, delayMs])

  const reload = useCallback(() => setAttempt((count) => count + 1), [])

  if (key === null) return { phase: 'idle', value: null, stale: false, failure: null, reload }

  const fresh = settled !== null && settled.key === key && settled.attempt === attempt

  if (fresh) return { phase: settled.failure ? 'error' : 'ready', value: settled.value, stale: false, failure: settled.failure, reload }

  const earlier = keepStale && settled !== null && settled.failure === null ? settled.value : null

  return { phase: 'loading', value: earlier, stale: earlier !== null, failure: null, reload }
}

export function useAreas(client: MasterSetupClient, module: string | null): RequestState<AreasResponse> {
  return useRequest(`areas|${module ?? ''}`, (signal) => client.getAreas(module, signal))
}

/** One area. After a change the screen reads it again and keeps showing the last read meanwhile, so it does not blink; a screen is keyed by the area, so another area never shows this one. */
export function useAreaDetail(client: MasterSetupClient, areaKey: string | null): RequestState<AreaDetail> {
  return useRequest(areaKey ? `area|${areaKey}` : null, (signal) => client.getArea(areaKey ?? '', signal), { keepStale: true })
}

export function useHistory(client: MasterSetupClient, areaKey: string, scope: ScopeRef, enabled: boolean): RequestState<HistoryEntry[]> {
  return useRequest(enabled ? `history|${areaKey}|${scope.scope_type}|${scope.scope_id}` : null, (signal) => client.getHistory(areaKey, scope, signal))
}

export function useImpact(client: MasterSetupClient, areaKey: string, scope: ScopeRef | null): RequestState<ImpactResult> {
  return useRequest(scope ? `impact|${areaKey}|${scope.scope_type}|${scope.scope_id}` : null, (signal) => client.getImpact(areaKey, scope as ScopeRef, signal))
}

export function useWhy(client: MasterSetupClient, areaKey: string, userId: number | null): RequestState<ResolveResult> {
  return useRequest(userId !== null ? `why|${areaKey}|${userId}` : null, (signal) => client.getWhy(areaKey, { user_id: userId as number }, signal))
}

/**
 * What a rule does for a person, asked again on every change, `delayMs` after the last one (400 ms on screen). Nothing is written. The last answer stays on screen, marked stale,
 * until the new one arrives. A caller disables Save while `phase` is `loading`.
 */
export function usePolicyPreview(client: MasterSetupClient, areaKey: string, request: PreviewRequest | null, delayMs = 400): RequestState<PreviewResult> {
  return useRequest(request ? `preview|${areaKey}|${JSON.stringify(request)}` : null, (signal) => client.previewPolicy(areaKey, request as PreviewRequest, signal), { delayMs, keepStale: true })
}

export function usePeopleSearch(client: MasterSetupClient, query: string, enabled: boolean, delayMs = 250): RequestState<PersonHit[]> {
  return useRequest(enabled ? `people|${query.trim()}` : null, (signal) => client.searchPeople(query.trim(), signal), { delayMs })
}

/** What turning the area on would do. A failure of kind `not_found` means this area has no on / off. */
export function useLivePreview(client: MasterSetupClient, areaKey: string, enabled: boolean): RequestState<LivePreview> {
  return useRequest(enabled ? `live|${areaKey}` : null, (signal) => client.getLivePreview(areaKey, signal))
}

const PHONE = '(max-width: 639px)'

function subscribePhone(onChange: () => void): () => void {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return () => undefined

  const list = window.matchMedia(PHONE)
  list.addEventListener('change', onChange)

  return () => list.removeEventListener('change', onChange)
}

function readPhone(): boolean {
  return typeof window !== 'undefined' && typeof window.matchMedia === 'function' ? window.matchMedia(PHONE).matches : false
}

/** True on a phone-width screen. The server render and the first paint say false. */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribePhone, readPhone, () => false)
}

/**
 * Keeps a sticky bar from covering the control that has focus: while `ref`'s element is on screen, the nearest scrolling parent (or the page) gets a `scroll-padding-bottom` as
 * tall as the bar, so Tab and "scroll into view" stop above it (WCAG 2.2, 2.4.11).
 */
export function useScrollPaddingFor(ref: { current: HTMLElement | null }): void {
  useEffect(() => {
    const bar = ref.current
    if (!bar) return

    let holder: HTMLElement = document.documentElement
    for (let parent = bar.parentElement; parent; parent = parent.parentElement) {
      const overflow = getComputedStyle(parent).overflowY
      if (overflow === 'auto' || overflow === 'scroll') {
        holder = parent
        break
      }
    }

    const before = holder.style.scrollPaddingBottom
    const apply = () => {
      holder.style.scrollPaddingBottom = `${bar.offsetHeight}px`
    }
    apply()

    const observer = typeof ResizeObserver === 'function' ? new ResizeObserver(apply) : null
    observer?.observe(bar)

    return () => {
      observer?.disconnect()
      holder.style.scrollPaddingBottom = before
    }
  }, [ref])
}
