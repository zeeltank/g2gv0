import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createBreakdownScheduler } from './breakdown-scheduler'

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

/** A stand-in for the server whose answers the test releases by hand, so it controls the ORDER they land in. */
function controlled() {
  const asked: Array<{ key: string; days: string; release: (value: string) => void; fail: (error: Error) => void }> = []
  const results: Array<[string, string, string]> = []
  const errors: Array<[string, string, string]> = []
  let running = 0
  let peak = 0

  const options = {
    compute: (key: string, days: string) =>
      new Promise<string>((resolve, reject) => {
        running += 1
        peak = Math.max(peak, running)
        asked.push({
          key,
          days,
          release: (value) => {
            running -= 1
            resolve(value)
          },
          fail: (error) => {
            running -= 1
            reject(error)
          },
        })
      }),
    onResult: (key: string, days: string, result: string) => results.push([key, days, result]),
    onError: (key: string, days: string, error: unknown) => errors.push([key, days, (error as Error).message]),
  }

  return { options, asked, results, errors, peak: () => peak }
}

describe('asking the server once the typing pauses', () => {
  it('asks once, for the last thing typed, however many keystrokes came before', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler(t.options)

    scheduler.schedule('43', '1', { delay: 30, priority: 'high' })
    await sleep(10)
    scheduler.schedule('43', '17', { delay: 30, priority: 'high' })
    await sleep(80)

    assert.equal(t.asked.length, 1, 'the question for 1 day was replaced before it was ever sent')
    assert.equal(t.asked[0].days, '17')
  })
})

describe('an answer that arrives late', () => {
  it('is thrown away when the days changed after it was asked', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler(t.options)

    scheduler.schedule('43', '1')
    scheduler.schedule('43', '17')
    assert.equal(t.asked.length, 2, 'both questions were sent: the first was already in flight when the second replaced it')

    // The answer for 17 lands first, then the stale answer for 1.
    t.asked[1].release('pay for 17 days')
    t.asked[0].release('pay for 1 day')
    await sleep(5)

    assert.deepEqual(t.results, [['43', '17', 'pay for 17 days']], 'the row ends on the answer for what it now shows')
    assert.equal(scheduler.outstanding(), 0)
  })

  it('is thrown away when a new search replaced the rows', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler(t.options)

    scheduler.schedule('43', '2')
    scheduler.cancelAll()
    t.asked[0].release('pay for 2 days')
    await sleep(5)

    assert.deepEqual(t.results, [])
  })

  it('is thrown away when its row became a saved payslip', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler(t.options)

    scheduler.schedule('43', '2')
    scheduler.cancel('43')
    t.asked[0].release('pay for 2 days')
    await sleep(5)

    assert.deepEqual(t.results, [])
  })
})

describe('a month of many employees', () => {
  it('runs only a few questions at a time and answers all of them', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler({ ...t.options, concurrency: 3 })

    for (let id = 1; id <= 10; id += 1) scheduler.schedule(String(id), '5')
    assert.equal(t.asked.length, 3, 'three run, seven wait')

    while (t.results.length < 10) {
      t.asked.filter((question) => !t.results.some(([key]) => key === question.key)).forEach((question, index) => index < 3 && question.release(`pay ${question.key}`))
      await sleep(2)
    }

    assert.ok(t.peak() <= 3, `at most three ran at once (peak ${t.peak()})`)
    assert.equal(t.results.length, 10)
  })

  it('serves a person who just typed before the background work still waiting', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler({ ...t.options, concurrency: 1 })

    scheduler.schedule('a', '1')
    scheduler.schedule('b', '1')
    scheduler.schedule('c', '1')
    scheduler.schedule('typed', '9', { priority: 'high' })
    assert.deepEqual(t.asked.map((question) => question.key), ['a'])

    t.asked[0].release('a done')
    await sleep(2)

    assert.deepEqual(t.asked.map((question) => question.key), ['a', 'typed'], 'the typed row goes next, ahead of b and c')
  })
})

describe('a question that fails', () => {
  it('reports the failure for that row only, and keeps going', async () => {
    const t = controlled()
    const scheduler = createBreakdownScheduler({ ...t.options, concurrency: 1 })

    scheduler.schedule('a', '1')
    scheduler.schedule('b', '1')
    t.asked[0].fail(new Error('network down'))
    await sleep(2)
    t.asked[1].release('b done')
    await sleep(2)

    assert.deepEqual(t.errors, [['a', '1', 'network down']])
    assert.deepEqual(t.results, [['b', '1', 'b done']])
  })
})
