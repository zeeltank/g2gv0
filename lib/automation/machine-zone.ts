/**
 * Test support: runs `work` while the machine says it is in a different time zone, and PROVES the machine said so.
 *
 * A test that sets `process.env.TZ` and then checks that the code gave the same answer proves nothing if setting it changed nothing (a platform that ignores the change, a
 * zone that happens to be the machine's own): it would pass for code that reads the machine's clock. So this reads the machine's own hour for a fixed instant before and after,
 * and fails loudly when the change did not take. It tries the zones in turn and uses the first that differs from where the machine already is.
 *
 * It has no tests of its own and is imported only by tests.
 */
import assert from 'node:assert/strict'

/** An instant whose hour on the wall is different in every zone below. */
const PROBE = Date.UTC(2026, 11, 18, 10, 30, 0)

export function underMachineZone<T>(work: () => T, zones: readonly string[] = ['Pacific/Kiritimati', 'America/Los_Angeles', 'Pacific/Auckland']): T {
  const before = process.env.TZ
  const hourBefore = new Date(PROBE).getHours() * 60 + new Date(PROBE).getMinutes()
  try {
    for (const zone of zones) {
      process.env.TZ = zone
      if (new Date(PROBE).getHours() * 60 + new Date(PROBE).getMinutes() !== hourBefore) return work()
    }
    throw new assert.AssertionError({ message: `setting TZ to ${zones.join(' or ')} did not change the machine's clock: a test that depends on it would pass for the wrong reason` })
  } finally {
    if (before === undefined) delete process.env.TZ
    else process.env.TZ = before
  }
}
