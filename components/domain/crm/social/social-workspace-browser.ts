'use client'

/**
 * The small facts about the browser the workspace needs: what time it is now, whether the screen is a phone's, what the person chose last time, and a value that settles after typing.
 * Storage is only ever a convenience here: every read and write is guarded, and the screen is right without it.
 */
import { useCallback, useEffect, useRef, useState, useSyncExternalStore, type RefObject } from 'react'

/** The current moment, refreshed on a timer and when the person returns to the tab, so "the past" on the calendar moves with the clock. */
export function useNow(intervalMs = 30_000): Date {
  const [now, setNow] = useState(() => new Date())
  useEffect(() => {
    const tick = () => setNow(new Date())
    const timer = window.setInterval(tick, intervalMs)
    window.addEventListener('focus', tick)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', tick)
    }
  }, [intervalMs])
  return now
}

const noSubscription = () => () => undefined

/** False on the server and on the first client paint, true afterwards: for anything that is only known in the browser (the signed-in session) and must not change what the server drew. */
export function useMounted(): boolean {
  return useSyncExternalStore(noSubscription, () => true, () => false)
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
 * A choice that is remembered between visits (the last view, whether the legend is open). `restored` turns true once the stored value, if any, has been read, so a screen that
 * would fetch different data for each choice can wait for it instead of asking for the wrong one first.
 */
export function useRememberedChoice<T extends string>(key: string, fallback: T, allowed: readonly T[]): { value: T; choose: (next: T) => void; restored: boolean } {
  const [value, setValue] = useState<T>(fallback)
  const [restored, setRestored] = useState(false)
  useEffect(() => {
    queueMicrotask(() => {
      try {
        const stored = window.localStorage.getItem(key)
        if (stored !== null && (allowed as readonly string[]).includes(stored)) setValue(stored as T)
      } catch {
        // Storage can be blocked or empty: the default is right.
      }
      setRestored(true)
    })
  }, [key, allowed])
  const choose = useCallback((next: T) => {
    setValue(next)
    try {
      window.localStorage.setItem(key, next)
    } catch {
      // Not saving is fine.
    }
  }, [key])
  return { value, choose, restored }
}

/** `value`, but only once it has stayed the same for `delayMs`: for a search box that asks the server. */
export function useSettledValue<T>(value: T, delayMs = 300): T {
  const [settled, setSettled] = useState(value)
  useEffect(() => {
    const timer = window.setTimeout(() => setSettled(value), delayMs)
    return () => window.clearTimeout(timer)
  }, [value, delayMs])
  return settled
}

/** Runs `action` once, `delayMs` after `schedule()` is called. Whatever is still waiting is cancelled when the screen goes away. */
export function useLater(action: () => void, delayMs: number): () => void {
  const timers = useRef<number[]>([])
  const latest = useRef(action)
  useEffect(() => {
    latest.current = action
  })
  useEffect(() => {
    const waiting = timers
    return () => waiting.current.forEach((timer) => window.clearTimeout(timer))
  }, [])
  return useCallback(() => {
    timers.current.push(window.setTimeout(() => latest.current(), delayMs))
  }, [delayMs])
}

/**
 * Runs `refit` (a frame later) whenever the WIDTH of `ref`'s element changes. FullCalendar re-fits itself when the window is resized, not when its container is: the app shell's side
 * panel opening or closing changes the container's width without a window resize, and the grid is then left too wide (the last column cut off). Height changes are ignored: a calendar
 * that re-fits to its own new height would otherwise ask again. Nothing is stored in state; the observer is disconnected when the element goes away.
 */
export function useRefitOnResize(ref: RefObject<HTMLElement | null>, refit: () => void): void {
  const latest = useRef(refit)
  useEffect(() => {
    latest.current = refit
  })
  useEffect(() => {
    const element = ref.current
    if (!element || typeof ResizeObserver === 'undefined') return
    let width = element.getBoundingClientRect().width
    let frame = 0
    const observer = new ResizeObserver((entries) => {
      const next = entries[entries.length - 1]?.contentRect.width ?? element.getBoundingClientRect().width
      if (Math.abs(next - width) < 1) return
      width = next
      cancelAnimationFrame(frame)
      frame = requestAnimationFrame(() => latest.current())
    })
    observer.observe(element)
    return () => {
      cancelAnimationFrame(frame)
      observer.disconnect()
    }
  }, [ref])
}
