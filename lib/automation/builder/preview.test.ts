import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { createPreviewQueue, mergeProblems, PREVIEW_DELAY_MS, type Timers } from './preview'

/**
 * Hand-written expectations for the timing of "Try it": a clock the test turns by hand, and answers the test releases by hand, so what is checked is the ORDER things happen
 * in, which is where this goes wrong, and not how long the test waits.
 */

function harness(options: { delay?: number } = {}) {
  let next = 1
  const scheduled = new Map<number, { callback: () => void; ms: number }>()
  const timers: Timers = {
    set: (callback, ms) => {
      const id = next++
      scheduled.set(id, { callback, ms })

      return id
    },
    clear: (handle) => { scheduled.delete(handle as number) },
  }
  const asked: string[] = []
  const pending: Array<{ request: string; resolve: (answer: string) => void; reject: (error: unknown) => void }> = []
  const events: string[] = []

  const queue = createPreviewQueue<string, string>({
    delay: options.delay,
    timers,
    run: (request) => {
      asked.push(request)

      return new Promise((resolve, reject) => { pending.push({ request, resolve, reject }) })
    },
    onAnswer: (answer, fresh) => events.push(`${fresh ? 'fresh' : 'stale'}:${answer}`),
    onFailure: (error, fresh) => events.push(`${fresh ? 'failed' : 'failed-stale'}:${String(error)}`),
    onPending: () => events.push('pending'),
    onIdle: () => events.push('idle'),
  })

  /** Lets the timers that are due go off. */
  const tick = () => { for (const [id, t] of [...scheduled]) { scheduled.delete(id); t.callback() } }
  const settle = () => new Promise((resolve) => setImmediate(resolve))

  return { queue, asked, pending, events, tick, settle, scheduled }
}

describe('createPreviewQueue: a request goes out half a second after the last change', () => {
  it('waits the delay before asking, and uses 500 milliseconds unless told otherwise', () => {
    const h = harness()
    h.queue.request('a')
    assert.deepEqual(h.asked, [])
    assert.equal([...h.scheduled.values()][0].ms, PREVIEW_DELAY_MS)
    assert.equal(PREVIEW_DELAY_MS, 500)
    h.tick()
    assert.deepEqual(h.asked, ['a'])
  })

  it('asks only the last of several quick changes', () => {
    const h = harness()
    h.queue.request('a')
    h.queue.request('b')
    h.queue.request('c')
    assert.equal(h.scheduled.size, 1, 'one timer, not three')
    h.tick()
    assert.deepEqual(h.asked, ['c'])
  })

  it('says the form is out of date as soon as it changes', () => {
    const h = harness()
    h.queue.request('a')
    assert.deepEqual(h.events, ['pending'])
  })
})

describe('createPreviewQueue: which answers reach the screen', () => {
  it('delivers the answer as fresh when nothing newer is waiting', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.pending[0].resolve('answer a')
    await h.settle()
    assert.deepEqual(h.events, ['pending', 'fresh:answer a'])
  })

  it('drops the answer to an older request once a newer one has been sent', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.queue.request('b')
    h.tick()
    assert.deepEqual(h.asked, ['a', 'b'])
    h.pending[1].resolve('answer b')
    h.pending[0].resolve('answer a')
    await h.settle()
    assert.deepEqual(h.events.filter((e) => e.includes('answer')), ['fresh:answer b'])
  })

  it('delivers an older answer as stale while a newer change is still waiting, so the screen keeps something on the page', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.queue.request('b')
    h.pending[0].resolve('answer a')
    await h.settle()
    assert.deepEqual(h.events.filter((e) => e.includes('answer')), ['stale:answer a'])
    h.tick()
    h.pending[1].resolve('answer b')
    await h.settle()
    assert.equal(h.events.at(-1), 'fresh:answer b')
  })

  it('does not deliver an answer, and sends nothing, when the form cannot be tried', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.queue.request(null)
    h.pending[0].resolve('answer a')
    await h.settle()
    assert.deepEqual(h.events, ['pending', 'idle'])
    h.tick()
    assert.deepEqual(h.asked, ['a'])
  })

  it('takes back a request that was waiting when the form can no longer be tried', () => {
    const h = harness()
    h.queue.request('a')
    h.queue.request(null)
    assert.equal(h.scheduled.size, 0)
    h.tick()
    assert.deepEqual(h.asked, [])
  })
})

describe('createPreviewQueue: failures', () => {
  it('delivers the failure of the newest request', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.pending[0].reject('no connection')
    await h.settle()
    assert.deepEqual(h.events, ['pending', 'failed:no connection'])
  })

  it('does not deliver the failure of a request that was overtaken', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.queue.request('b')
    h.tick()
    h.pending[0].reject('old failure')
    h.pending[1].resolve('answer b')
    await h.settle()
    assert.deepEqual(h.events.filter((e) => e.includes('failure') || e.includes('answer')), ['fresh:answer b'])
  })

  it('treats a request that throws before it is sent as a failure, not a crash', async () => {
    const events: string[] = []
    const queue = createPreviewQueue<string, string>({
      timers: { set: (callback) => { callback(); return 1 }, clear: () => undefined },
      run: () => { throw new Error('could not start') },
      onAnswer: () => events.push('answer'),
      onFailure: (error) => events.push(`failed:${(error as Error).message}`),
      onPending: () => undefined,
      onIdle: () => undefined,
    })
    queue.request('a')
    await queue.flush()
    assert.deepEqual(events, ['failed:could not start'])
  })
})

describe('createPreviewQueue: flush and cancel', () => {
  it('sends what is waiting at once and resolves when its answer has been delivered', async () => {
    const h = harness()
    h.queue.request('a')
    let done = false
    const flushed = h.queue.flush().then(() => { done = true })
    assert.deepEqual(h.asked, ['a'], 'sent without waiting for the timer')
    assert.equal(h.scheduled.size, 0, 'and the timer is gone')
    await h.settle()
    assert.equal(done, false, 'not done until the answer is in')
    h.pending[0].resolve('answer a')
    await flushed
    assert.equal(done, true)
    assert.equal(h.events.at(-1), 'fresh:answer a')
  })

  it('resolves at once when nothing is waiting or on the way', async () => {
    const h = harness()
    await h.queue.flush()
    assert.deepEqual(h.asked, [])
  })

  it('stops everything when the screen goes away', async () => {
    const h = harness()
    h.queue.request('a')
    h.tick()
    h.queue.request('b')
    h.queue.cancel()
    h.tick()
    h.pending[0].resolve('answer a')
    await h.settle()
    assert.deepEqual(h.asked, ['a'])
    assert.deepEqual(h.events, ['pending', 'pending'])
    h.queue.request('c')
    assert.equal(h.scheduled.size, 0)
  })
})

describe('mergeProblems: the first layer with a sentence for a field wins', () => {
  it('prefers the sentence from a refused save, then what the form saw, then the preview', () => {
    assert.deepEqual(
      mergeProblems({ name: 'From the save.' }, { name: 'From the form.', scope_ref: 'Choose the department.' }, { name: 'From the preview.', steps: 'Add a step.' }),
      { name: 'From the save.', scope_ref: 'Choose the department.', steps: 'Add a step.' },
    )
  })

  it('skips layers that are missing and sentences that are empty', () => {
    assert.deepEqual(mergeProblems(null, undefined, { a: '   ', b: 'B.' }, { a: 'A.' }), { b: 'B.', a: 'A.' })
  })

  it('gives nothing for nothing', () => {
    assert.deepEqual(mergeProblems(), {})
  })
})
