/**
 * Where the person left the guide from, kept for the return bar.
 *
 * The bar's address (`?ob=<step key>`) says WHICH step, not which page of the guide it was opened from (a module's own page with `?module=`, or the central page with a chosen
 * journey), so the guide writes the address down when a step's button is pressed and the bar reads it back. It is a per-browser-tab convenience in `sessionStorage`: the bar
 * works without it (it then goes to the central page, on the step's journey), and the storage can be blocked or full, so every access is guarded.
 */
import { GUIDE_PATH } from './guide'

export const RETURN_STORAGE_KEY = 'g2g-onboarding-return'

/** Writes down the guide address a step was opened from. */
export function rememberGuideAddress(stepKey: string, address: string, storage: Pick<Storage, 'setItem'> | null = defaultStorage()): void {
  try {
    storage?.setItem(RETURN_STORAGE_KEY, JSON.stringify({ key: stepKey, address }))
  } catch {
    /* blocked or full: the bar falls back to the central page */
  }
}

/** The address written down for this step, or null. Only an address inside the guide is ever returned, so a value written by anything else cannot send the person elsewhere. */
export function rememberedGuideAddress(stepKey: string, storage: Pick<Storage, 'getItem'> | null = defaultStorage()): string | null {
  try {
    const stored = JSON.parse(storage?.getItem(RETURN_STORAGE_KEY) ?? 'null') as { key?: unknown; address?: unknown } | null
    const address = stored && stored.key === stepKey && typeof stored.address === 'string' ? stored.address : null

    return address !== null && (address === GUIDE_PATH || address.startsWith(`${GUIDE_PATH}?`)) ? address : null
  } catch {
    return null
  }
}

function defaultStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.sessionStorage
  } catch {
    return null
  }
}
