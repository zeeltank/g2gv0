/**
 * What the composer remembers in the browser: the accounts the person chose last time, so the next new post starts with them. Kept per organisation and per person (a shared computer
 * must not hand one person another's choice), read back defensively (the numbers are checked against the accounts that exist now), and never touched when editing a post.
 *
 * The key starts with `g2g-social:`. `lib/browser-storage.ts` (sign-out) does not list it yet: that file is not this track's (see the report).
 */

export const REMEMBER_PREFIX = 'g2g-social:last-accounts:'

type Reader = Pick<Storage, 'getItem'>
type Writer = Pick<Storage, 'setItem'>

export function rememberKey(context: { subInstituteId: string; userId: string }): string {
  return `${REMEMBER_PREFIX}${context.subInstituteId}:${context.userId}`
}

/** The browser's storage, or null when it is blocked (private windows, site data switched off). */
export function browserStorage(): Storage | null {
  try {
    return typeof window === 'undefined' ? null : window.localStorage
  } catch {
    return null
  }
}

export function readRemembered(storage: Reader | null, key: string): number[] {
  if (!storage) return []
  try {
    const parsed: unknown = JSON.parse(storage.getItem(key) ?? '[]')
    return Array.isArray(parsed) ? parsed.filter((value): value is number => Number.isInteger(value) && value > 0).slice(0, 20) : []
  } catch {
    return []
  }
}

export function writeRemembered(storage: Writer | null, key: string, ids: readonly number[]): void {
  if (!storage) return
  try {
    storage.setItem(key, JSON.stringify(ids.slice(0, 20)))
  } catch {
    // storage full or blocked: the choice is simply not remembered
  }
}
