/**
 * A fresh one-time key for a click that must happen once: Run now sends one, and the server makes ONE run however many times that key arrives.
 *
 * `crypto.randomUUID()` is only there on a secure page (https or localhost), and this product is also served over plain http inside some networks, where it does not exist
 * and calling it would throw and make the button do nothing at all. So it falls back to random bytes, and then to the clock plus `Math.random`, and a key is always made. The
 * server keeps only letters, digits, dashes and underscores (and 64 of them), so the keys use nothing else.
 *
 * Tested in lib/automation/keys.test.ts.
 */

export function newClickKey(random: Crypto | null = typeof globalThis.crypto === 'undefined' ? null : globalThis.crypto): string {
  try {
    if (random && typeof random.randomUUID === 'function') return random.randomUUID()
    if (random && typeof random.getRandomValues === 'function') {
      return Array.from(random.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('')
    }
  } catch {
    // fall through to the last resort
  }

  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`
}

/**
 * How long a Run now key is kept after a press that got NO answer. The point of keeping it is the person who reads "Check your connection and try again" and presses again
 * within moments: that press is the same click, and a run the first call may have made must not be made twice. Two minutes is longer than anyone takes to read the sentence and
 * press, and far shorter than the time after which a press is a new decision: the server remembers a key for ever, so a key kept for hours would answer "It had already been
 * started" to a run that was never made.
 */
export const KEPT_KEY_MS = 120_000

/** Milliseconds from a clock that only moves forward, so the visitor's clock stepping back cannot make a kept key live for ever. */
function monotonicNow(): number {
  return typeof performance !== 'undefined' && typeof performance.now === 'function' ? performance.now() : Date.now()
}

/**
 * The keys of the Run now presses that have not been answered, one per workflow, each with a bounded life.
 *
 * `take` gives the key for a press: the kept one while it is fresh, otherwise a new one. `keep` is called when the call got no answer; `drop` as soon as the server answered,
 * yes or no.
 */
export function createKeyKeeper(clock: () => number = monotonicNow, lifeMs: number = KEPT_KEY_MS) {
  const kept = new Map<number, { key: string; until: number }>()

  return {
    take(id: number): string {
      const found = kept.get(id)
      if (found && clock() < found.until) return found.key
      kept.delete(id)

      return newClickKey()
    },
    keep(id: number, key: string): void {
      kept.set(id, { key, until: clock() + lifeMs })
    },
    drop(id: number): void {
      kept.delete(id)
    },
  }
}
