/**
 * THE CLOCK OF A TIMED TEST AND THE HINTS THE CANDIDATE'S PAGE SENDS (Talent interviewer programme, wave 4, slice S7b, 28 Dec 2026): the pure rules, on their own.
 *
 * Pinned:
 *   - the countdown is the SERVER's: the deadline minus the browser's time plus how far that clock is from the server's; a browser clock hours wrong shows the right number, and a
 *     clock that jumped (a tab that slept) is right at the next look, which a counter that takes one off every second is not;
 *   - the seconds are rounded UP, so the page never reaches 0:00 (and never submits) before the server's deadline;
 *   - no deadline, no clock: an untimed test, a test not started and an answer that cannot be read all give null (the shared paper reads null as "untimed");
 *   - the three sentences of the live region are each said ONCE, in order, and not at all for a line that was already behind the page when it was opened (except time being up); more time
 *     given by HR lets a line be said again;
 *   - the hints: one departure is one count (a second within 3 seconds is the same one), a request at most every 10 seconds per kind and never more than 20 in a request, the rest
 *     waits for the next window; a flush sends at once with `keepalive`; a send that throws or rejects is swallowed and never reaches the caller; a disposed batcher is silent; and what is
 *     waiting never grows past 999.
 */
import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  ANNOUNCE_FIVE_MINUTES,
  ANNOUNCE_ONE_MINUTE,
  ANNOUNCE_TIME_UP,
  createAnnouncer,
  makeServerClock,
  minutesWord,
  secondsLeftAt,
  within,
} from './assessment-clock'
import { createSignalBatcher, LEFT_PAGE_SAME_DEPARTURE_MS, SIGNAL_GAP_MS, SIGNAL_MAX_COUNT, SIGNAL_MAX_PENDING, settleWithin, type SignalType } from './assessment-signals'

const SERVER_NOW = Date.parse('2026-12-28T12:00:00Z')
const DEADLINE = '2026-12-28T12:30:00Z'

describe('the countdown follows the server, not the browser', () => {
  it('is the deadline minus the server\'s time, whatever the browser\'s own clock says', () => {
    // the browser believes it is five hours later than the server says
    const browserNow = SERVER_NOW + 5 * 3_600_000
    const clock = makeServerClock(DEADLINE, '2026-12-28T12:00:00Z', browserNow)!

    assert.equal(secondsLeftAt(clock, browserNow), 1800)
    assert.equal(secondsLeftAt(clock, browserNow + 60_000), 1740)

    // and a browser five hours BEHIND shows the same
    const behind = SERVER_NOW - 5 * 3_600_000
    assert.equal(secondsLeftAt(makeServerClock(DEADLINE, '2026-12-28T12:00:00Z', behind)!, behind), 1800)
  })

  it('is right again after a jump (a tab that slept), where a counter that takes a second off each look is not', () => {
    const clock = makeServerClock(DEADLINE, '2026-12-28T12:00:00Z', SERVER_NOW)!

    // ten minutes passed between two looks
    assert.equal(secondsLeftAt(clock, SERVER_NOW + 600_000), 1200)
    // a counter that had 1799 after its first second and was looked at once more has 1798, not 1199
    assert.notEqual(1798, secondsLeftAt(clock, SERVER_NOW + 600_000))
  })

  it('rounds UP, so it reaches 0 only once the deadline has been reached', () => {
    const clock = makeServerClock(DEADLINE, '2026-12-28T12:00:00Z', SERVER_NOW)!
    const deadline = Date.parse(DEADLINE)

    assert.equal(secondsLeftAt(clock, deadline - 1500), 2)
    assert.equal(secondsLeftAt(clock, deadline - 400), 1, '0.4 seconds left is still 1: it does not read 0:00 early')
    assert.equal(secondsLeftAt(clock, deadline), 0)
    assert.equal(secondsLeftAt(clock, deadline + 90_000), 0, 'and never below zero')
  })

  it('has no clock without a deadline: an untimed test, a test not started, an answer that cannot be read', () => {
    assert.equal(makeServerClock(null, '2026-12-28T12:00:00Z', SERVER_NOW), null)
    assert.equal(makeServerClock(undefined, undefined, SERVER_NOW), null)
    assert.equal(makeServerClock('not a date', '2026-12-28T12:00:00Z', SERVER_NOW), null)
    assert.equal(makeServerClock('not a date', '2026-12-28T12:00:00Z', SERVER_NOW, null), null)
  })

  it('trusts the browser\'s clock only when the server did not say what time it is, and never invents one', () => {
    const clock = makeServerClock(DEADLINE, undefined, SERVER_NOW)!
    assert.equal(clock.offsetMs, 0)
    assert.equal(secondsLeftAt(clock, SERVER_NOW), 1800)

    assert.equal(makeServerClock(DEADLINE, 'garbage', SERVER_NOW)!.offsetMs, 0)
  })

  it('falls back on the seconds the server sent when the deadline cannot be read: anchored at the moment the answer arrived, not counted down', () => {
    const clock = makeServerClock(null, undefined, SERVER_NOW, 90)!
    assert.equal(secondsLeftAt(clock, SERVER_NOW), 90)
    assert.equal(secondsLeftAt(clock, SERVER_NOW + 30_000), 60)
    assert.equal(makeServerClock(null, undefined, SERVER_NOW, -5), null)
  })

  it('says minutes in the singular for one', () => {
    assert.equal(minutesWord(1), '1 minute')
    assert.equal(minutesWord(30), '30 minutes')
  })
})

describe('the three sentences of the live region', () => {
  it('says each once, in order, and nothing in between', () => {
    const said = createAnnouncer()
    const heard: string[] = []
    for (const seconds of [1800, 600, 301, 300, 299, 120, 61, 60, 59, 10, 1, 0, 0, 0]) {
      const sentence = said.observe(seconds)
      if (sentence) heard.push(sentence)
    }

    assert.deepEqual(heard, [ANNOUNCE_FIVE_MINUTES, ANNOUNCE_ONE_MINUTE, ANNOUNCE_TIME_UP])
    assert.equal(ANNOUNCE_FIVE_MINUTES, '5 minutes left')
    assert.equal(ANNOUNCE_ONE_MINUTE, '1 minute left')
    assert.equal(ANNOUNCE_TIME_UP, 'Time is up. Your answers are being submitted.')
  })

  it('does not say "5 minutes left" to a page opened with 3 minutes left, but says the next line when it is reached', () => {
    const said = createAnnouncer()

    assert.equal(said.observe(180), null)
    assert.equal(said.observe(120), null)
    assert.equal(said.observe(60), ANNOUNCE_ONE_MINUTE)
  })

  it('says time is up even to a page opened after the deadline', () => {
    assert.equal(createAnnouncer().observe(0), ANNOUNCE_TIME_UP)
  })

  it('says only the lower line when one look crosses two (a tab that slept)', () => {
    const said = createAnnouncer()
    assert.equal(said.observe(900), null)
    assert.equal(said.observe(40), ANNOUNCE_ONE_MINUTE)
    assert.equal(said.observe(30), null, 'and the 5-minute line, crossed in the same look, is not said afterwards')
  })

  it('can say a line again once HR has given more time and the countdown reaches it again', () => {
    const said = createAnnouncer()
    assert.equal(said.observe(900), null)
    assert.equal(said.observe(300), ANNOUNCE_FIVE_MINUTES)
    assert.equal(said.observe(290), null)
    // more time: the countdown goes back up
    assert.equal(said.observe(1190), null)
    assert.equal(said.observe(300), ANNOUNCE_FIVE_MINUTES)
  })

  it('says nothing for an untimed test', () => {
    const said = createAnnouncer()
    assert.equal(said.observe(null), null)
    assert.equal(said.observe(null), null)
  })
})

/** A batcher with a clock and timers moved by hand, and a record of what it sent. */
function lab(over: { fail?: 'throw' | 'reject' } = {}) {
  let time = 1_000_000
  const sent: Array<{ type: SignalType; count: number; keepalive: boolean; at: number }> = []
  const timers: Array<{ id: number; at: number; run: () => void }> = []
  let nextId = 1

  const batcher = createSignalBatcher({
    send: (type, count, options) => {
      sent.push({ type, count, keepalive: options.keepalive, at: time })
      if (over.fail === 'throw') throw new Error('offline')
      if (over.fail === 'reject') return Promise.reject(new Error('offline'))
      return Promise.resolve()
    },
    now: () => time,
    setTimer: (run, ms) => {
      const id = nextId++
      timers.push({ id, at: time + ms, run })
      return id
    },
    clearTimer: (handle) => {
      const at = timers.findIndex((timer) => timer.id === handle)
      if (at >= 0) timers.splice(at, 1)
    },
  })

  return {
    batcher,
    sent,
    timers,
    /** Moves the clock and runs what was due, in order. */
    pass(ms: number) {
      const until = time + ms
      for (;;) {
        const due = timers.filter((timer) => timer.at <= until).sort((a, b) => a.at - b.at)[0]
        if (!due) break
        timers.splice(timers.indexOf(due), 1)
        time = Math.max(time, due.at)
        due.run()
      }
      time = until
    },
  }
}

describe('the hints: one departure is one count', () => {
  it('counts the tab being hidden and the window losing focus ONCE when they come within 3 seconds, and again after', () => {
    const t = lab()

    assert.equal(t.batcher.note('left_page'), true)
    t.pass(10)
    assert.equal(t.batcher.note('left_page'), false, 'the second event of the same departure')
    t.pass(LEFT_PAGE_SAME_DEPARTURE_MS - 20)
    assert.equal(t.batcher.note('left_page'), false, 'still inside the 3 seconds of the first')
    t.pass(100)
    assert.equal(t.batcher.note('left_page'), true, 'a new departure')
  })

  it('counts every paste (a paste is not a departure)', () => {
    const t = lab()
    t.batcher.note('pasted')
    t.batcher.note('pasted')
    t.batcher.note('pasted')
    assert.equal(t.sent[0].count + t.batcher.pending().pasted, 3)
  })
})

describe('the hints are batched: at most one request of a kind every 10 seconds, and 1 to 20 in a request', () => {
  it('sends the first at once, holds the next ones, and sends them together when the 10 seconds are up', () => {
    const t = lab()

    t.batcher.note('pasted')
    assert.deepEqual(t.sent.map((s) => [s.type, s.count, s.keepalive]), [['pasted', 1, false]], 'the first goes at once')

    t.pass(2000)
    t.batcher.note('pasted')
    t.pass(2000)
    t.batcher.note('pasted')
    t.pass(2000)
    t.batcher.note('pasted')
    assert.equal(t.sent.length, 1, 'three more within the 10 seconds are held')
    assert.equal(t.batcher.pending().pasted, 3)

    t.pass(SIGNAL_GAP_MS)
    assert.deepEqual(t.sent.map((s) => [s.type, s.count]), [['pasted', 1], ['pasted', 3]], 'and go in ONE request, with their count')
    assert.ok(t.sent[1].at - t.sent[0].at >= SIGNAL_GAP_MS, 'never sooner than 10 seconds after the last')
    assert.equal(t.batcher.pending().pasted, 0)
  })

  it('keeps each kind on its own 10 seconds', () => {
    const t = lab()
    t.batcher.note('pasted')
    t.batcher.note('left_page')
    assert.deepEqual(t.sent.map((s) => s.type).sort(), ['left_page', 'pasted'])
  })

  it('never puts more than 20 in a request: the rest waits for the next window', () => {
    const t = lab()
    t.batcher.note('pasted')
    t.pass(1000)
    for (let i = 0; i < 45; i += 1) t.batcher.note('pasted')
    assert.equal(t.sent.length, 1)

    t.pass(SIGNAL_GAP_MS)
    assert.equal(t.sent[1].count, SIGNAL_MAX_COUNT)
    assert.equal(t.batcher.pending().pasted, 25)

    t.pass(SIGNAL_GAP_MS)
    assert.equal(t.sent[2].count, SIGNAL_MAX_COUNT)

    t.pass(SIGNAL_GAP_MS)
    assert.equal(t.sent[3].count, 5)
    assert.equal(t.batcher.pending().pasted, 0)
    for (const request of t.sent) assert.ok(request.count >= 1 && request.count <= SIGNAL_MAX_COUNT)
  })

  it('never holds back more than 999', () => {
    const t = lab()
    t.batcher.note('pasted')
    t.pass(10)
    for (let i = 0; i < 1500; i += 1) t.batcher.note('pasted')
    assert.equal(t.batcher.pending().pasted, SIGNAL_MAX_PENDING)
  })
})

describe('a flush sends what is waiting NOW, with keepalive, whatever the 10-second rule says', () => {
  it('sends both kinds at once, marked keepalive, and leaves nothing waiting', async () => {
    const t = lab()
    t.batcher.note('pasted') // the first of a kind goes at once
    t.pass(1000)
    t.batcher.note('pasted')
    t.batcher.note('pasted') // two more, held for the 10 seconds
    t.batcher.note('left_page') // the first of its kind goes at once
    t.pass(LEFT_PAGE_SAME_DEPARTURE_MS + 500)
    t.batcher.note('left_page') // a new departure, held for the 10 seconds
    assert.equal(t.sent.length, 2, 'two requests so far: the first paste, the first departure')
    assert.deepEqual(t.batcher.pending(), { left_page: 1, pasted: 2 })

    await t.batcher.flush()

    const flushed = t.sent.slice(2)
    assert.deepEqual(flushed.map((s) => [s.type, s.count, s.keepalive]).sort(), [['left_page', 1, true], ['pasted', 2, true]], 'both kinds, now, and marked keepalive: the page may be going away')
    assert.deepEqual(t.batcher.pending(), { left_page: 0, pasted: 0 })
    assert.equal(t.timers.length, 0, 'and no timer is left to send it twice')
  })

  it('has nothing to say when nothing is waiting', async () => {
    const t = lab()
    await t.batcher.flush()
    assert.equal(t.sent.length, 0)
  })
})

describe('a hint never costs the candidate anything', () => {
  it('swallows a send that throws, and one that rejects: note and flush answer normally', async () => {
    for (const fail of ['throw', 'reject'] as const) {
      const t = lab({ fail })
      assert.doesNotThrow(() => t.batcher.note('pasted'))
      await assert.doesNotReject(t.batcher.flush())
      assert.equal(t.sent.length, 1)
    }
  })

  it('is silent once disposed: nothing is counted, nothing is sent, no timer is left', () => {
    const t = lab()
    t.batcher.note('pasted')
    t.pass(100)
    t.batcher.note('pasted')
    assert.equal(t.timers.length, 1)

    t.batcher.dispose()
    assert.equal(t.timers.length, 0)
    assert.equal(t.batcher.note('pasted'), false)
    assert.equal(t.batcher.note('left_page'), false)
    t.pass(SIGNAL_GAP_MS * 2)
    assert.equal(t.sent.length, 1)
  })
})

describe('a look at the server that must not hold the candidate up', () => {
  it('answers what the server said, null when it fails, and null when it takes too long, and leaves no timer behind', async () => {
    assert.equal(await within(Promise.resolve('later deadline'), 5000), 'later deadline')
    assert.equal(await within(Promise.reject(new Error('offline')), 5000), null)

    const slow = Date.now()
    assert.equal(await within(new Promise<string>(() => undefined), 40), null)
    assert.ok(Date.now() - slow >= 30)

    const quick = Date.now()
    await within(Promise.resolve(1), 60_000)
    assert.ok(Date.now() - quick < 1000, 'the work was over: the 60 seconds were not waited for')
  })
})

describe('waiting for a hint without being held up by it', () => {
  it('answers when the work is over, and when the time is up if it never is', async () => {
    const started = Date.now()
    await settleWithin(Promise.resolve('sent'), 5000)
    assert.ok(Date.now() - started < 1000, 'the work was over: no waiting for the timer')

    const slow = Date.now()
    await settleWithin(new Promise(() => undefined), 40)
    assert.ok(Date.now() - slow >= 30, 'a hint that never answers is left behind after the time')

    await assert.doesNotReject(settleWithin(Promise.reject(new Error('offline')), 5000))
  })
})
