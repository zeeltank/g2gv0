import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPoller, type PollerEnv } from './poller'

/**
 * The poller with a clock moved by hand: time only passes when the test says so, so "once a minute" and "never faster" are checked in microseconds instead of minutes, and
 * nothing here can be slow or flaky.
 */
function world() {
  let now = 0
  let visible = true
  let ids = 0
  const timers = new Map<number, { at: number; run: () => void }>()
  const env: PollerEnv = {
    setTimeout: (run, ms) => { ids += 1; timers.set(ids, { at: now + ms, run }); return ids },
    clearTimeout: (handle) => { timers.delete(handle as number) },
    now: () => now,
    visible: () => visible,
  }
  const flush = () => new Promise<void>((resolve) => setImmediate(resolve))

  return {
    env,
    now: () => now,
    pending: () => timers.size,
    flush,
    setVisible(next: boolean) { visible = next },
    /** Moves the clock forward, firing every timer that falls due on the way, in order, and letting each look finish before the next. */
    async advance(ms: number) {
      const target = now + ms
      for (;;) {
        const next = [...timers.entries()].filter(([, t]) => t.at <= target).sort((a, b) => a[1].at - b[1].at)[0]
        if (!next) break
        timers.delete(next[0])
        now = Math.max(now, next[1].at)
        next[1].run()
        await flush()
      }
      now = target
      await flush()
    },
  }
}

/** A look that records the moment it started, and finishes at once. */
function counter(w: ReturnType<typeof world>) {
  const starts: number[] = []

  return { starts, look: async () => { starts.push(w.now()) } }
}

const MINUTE = 60_000

describe('the poller', () => {
  it('looks at once when started, and then once a minute, not before', async () => {
    const w = world()
    const c = counter(w)
    createPoller(c.look, MINUTE, w.env).start()
    await w.flush()
    assert.deepEqual(c.starts, [0])
    await w.advance(MINUTE - 1)
    assert.deepEqual(c.starts, [0], 'one millisecond short of a minute: no second look')
    await w.advance(1)
    assert.deepEqual(c.starts, [0, MINUTE])
    await w.advance(MINUTE)
    assert.deepEqual(c.starts, [0, MINUTE, 2 * MINUTE])
  })

  it('does not look at all while the tab is hidden, and keeps no timer', async () => {
    const w = world()
    w.setVisible(false)
    const c = counter(w)
    createPoller(c.look, MINUTE, w.env).start()
    await w.advance(10 * MINUTE)
    assert.deepEqual(c.starts, [])
    assert.equal(w.pending(), 0)
  })

  it('looks at once when a hidden tab is shown', async () => {
    const w = world()
    w.setVisible(false)
    const c = counter(w)
    const poller = createPoller(c.look, MINUTE, w.env)
    poller.start()
    await w.advance(5 * MINUTE)
    w.setVisible(true)
    poller.visibilityChanged()
    await w.flush()
    assert.deepEqual(c.starts, [5 * MINUTE])
  })

  it('stops its timer when the tab is hidden between two looks, and waits out the rest of the minute when it is shown again', async () => {
    const w = world()
    const c = counter(w)
    const poller = createPoller(c.look, MINUTE, w.env)
    poller.start()
    await w.advance(10_000)
    w.setVisible(false)
    poller.visibilityChanged()
    assert.equal(w.pending(), 0, 'no timer while hidden')
    await w.advance(20_000)
    w.setVisible(true)
    poller.visibilityChanged()
    await w.flush()
    assert.deepEqual(c.starts, [0], 'shown again at 30 s: the last look was 30 s ago, so no look yet')
    await w.advance(29_999)
    assert.deepEqual(c.starts, [0])
    await w.advance(1)
    assert.deepEqual(c.starts, [0, MINUTE], 'the look comes at the minute, not a whole minute after the tab came back')
  })

  it('looks at once when the tab comes back after more than a minute away', async () => {
    const w = world()
    const c = counter(w)
    const poller = createPoller(c.look, MINUTE, w.env)
    poller.start()
    await w.flush()
    w.setVisible(false)
    poller.visibilityChanged()
    await w.advance(5 * MINUTE)
    w.setVisible(true)
    poller.visibilityChanged()
    await w.flush()
    assert.deepEqual(c.starts, [0, 5 * MINUTE])
  })

  it('cannot be made to look faster by switching tabs back and forth', async () => {
    const w = world()
    const c = counter(w)
    const poller = createPoller(c.look, MINUTE, w.env)
    poller.start()
    await w.flush()
    for (let i = 0; i < 20; i += 1) {
      await w.advance(1000)
      w.setVisible(false)
      poller.visibilityChanged()
      w.setVisible(true)
      poller.visibilityChanged()
    }
    assert.deepEqual(c.starts, [0], '20 seconds of switching: still only the first look')
    await w.advance(MINUTE)
    assert.equal(c.starts.length, 2)
  })

  it('never starts a look while one is still going, and times the next from when the slow one STARTED', async () => {
    const w = world()
    const starts: number[] = []
    let finish: () => void = () => undefined
    const slow = () => new Promise<void>((resolve) => { starts.push(w.now()); finish = resolve })
    createPoller(slow, MINUTE, w.env).start()
    await w.flush()
    assert.deepEqual(starts, [0])
    await w.advance(3 * MINUTE)
    assert.deepEqual(starts, [0], 'three minutes pass with the first look still going: no second one')
    finish()
    await w.flush()
    await w.advance(0)
    assert.deepEqual(starts, [0, 3 * MINUTE], 'it began more than a minute ago, so the next look follows at once')
  })

  it('looks at once on request, restarts the minute from there, and still never overlaps a look in progress', async () => {
    const w = world()
    const c = counter(w)
    const poller = createPoller(c.look, MINUTE, w.env)
    poller.start()
    await w.advance(20_000)
    poller.refresh()
    await w.flush()
    assert.deepEqual(c.starts, [0, 20_000])
    await w.advance(MINUTE - 1)
    assert.deepEqual(c.starts, [0, 20_000], 'the minute now counts from 20 s')
    await w.advance(1)
    assert.deepEqual(c.starts, [0, 20_000, 20_000 + MINUTE])
  })

  it('stops for good: no timer is left, and a look that finishes afterwards schedules nothing', async () => {
    const w = world()
    let finish: () => void = () => undefined
    const slow = () => new Promise<void>((resolve) => { finish = resolve })
    const poller = createPoller(slow, MINUTE, w.env)
    poller.start()
    await w.flush()
    poller.stop()
    finish()
    await w.flush()
    assert.equal(w.pending(), 0)
    await w.advance(10 * MINUTE)
    assert.equal(w.pending(), 0)
  })

  it('keeps its rhythm when a look throws', async () => {
    const w = world()
    let calls = 0
    const poller = createPoller(async () => { calls += 1; throw new Error('server down') }, MINUTE, w.env)
    poller.start()
    await w.flush()
    await w.advance(2 * MINUTE)
    assert.equal(calls, 3)
  })
})

describe('the poller when the clock it is given goes backwards (a computer whose time is put back, or corrected by the network)', () => {
  /** An environment whose `now()` is set by hand and which records how long each timer was asked to wait. */
  function steppedWorld() {
    let now = 1_000_000
    let visible = true
    const asked: number[] = []
    const timers = new Map<number, () => void>()
    let ids = 0
    const env: PollerEnv = {
      setTimeout: (run, ms) => { ids += 1; asked.push(ms); timers.set(ids, run); return ids },
      clearTimeout: (handle) => { timers.delete(handle as number) },
      now: () => now,
      visible: () => visible,
    }

    return { env, asked, timers, setNow(next: number) { now = next }, setVisible(next: boolean) { visible = next } }
  }

  it('never waits more than a minute for the next look, although the clock was put back an hour while the look was going', async () => {
    const w = steppedWorld()
    let finish: () => void = () => undefined
    const slow = () => new Promise<void>((resolve) => { finish = resolve })
    createPoller(slow, MINUTE, w.env).start()
    w.setNow(1_000_000 - 60 * MINUTE)
    finish()
    await new Promise<void>((resolve) => setImmediate(resolve))
    assert.equal(w.asked.length, 1)
    assert.ok(w.asked[0] <= MINUTE, `waits at most a minute, asked for ${w.asked[0]} ms`)
  })

  it('never waits more than a minute when a hidden tab is shown after the clock was put back', async () => {
    const w = steppedWorld()
    const poller = createPoller(async () => undefined, MINUTE, w.env)
    poller.start()
    await new Promise<void>((resolve) => setImmediate(resolve))
    w.setVisible(false)
    poller.visibilityChanged()
    w.setNow(1_000_000 - 60 * MINUTE)
    w.setVisible(true)
    poller.visibilityChanged()
    assert.ok(w.asked.every((ms) => ms <= MINUTE), `every wait is at most a minute: ${w.asked.join(', ')}`)
  })
})
