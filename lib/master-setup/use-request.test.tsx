import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { PlatformApiError } from '@/lib/platform/client'

/**
 * The one hook every read goes through, in a fake browser: it waits a moment after the key last changed, withdraws the question that is still out when the key changes again,
 * never draws the old key's answer as the new key's, and keeps the last answer on screen (marked as old) only where a caller asks it to.
 */

/** Waits, in small steps, until something is true: a loaded machine runs timers late, and a fixed wait would make these tests depend on it. */
async function until(k: Kit, condition: () => boolean, what: string) {
  for (let round = 0; round < 200 && !condition(); round += 1) await k.tick(10)
  assert.ok(condition(), `gave up waiting for ${what}`)
}

type Kit = Awaited<ReturnType<typeof kit>>

interface Probe {
  phase: string
  value: string | null
  stale: boolean
  kind: string | null
  reload: () => void
}

async function mount(initialKey: string | null, run: (key: string, signal: AbortSignal) => Promise<string>, options: { delayMs?: number; keepStale?: boolean } = {}) {
  const k = await kit()
  const { useRequest } = await import('../../hooks/use-master-setup')
  let seen: Probe = { phase: '', value: null, stale: false, kind: null, reload: () => undefined }

  function Harness({ keyName }: { keyName: string | null }) {
    const state = useRequest<string>(keyName, (signal) => run(keyName as string, signal), options)
    seen = { phase: state.phase, value: state.value, stale: state.stale, kind: state.failure?.kind ?? null, reload: state.reload }
    return null
  }

  const show = (keyName: string | null) => k.render(k.h(Harness, { keyName }))
  await show(initialKey)

  return { k, show, probe: () => seen }
}

describe('useRequest', () => {
  afterEach(disposeAll)

  it('asks nothing for a null key, and shows loading and then the answer for a key', async () => {
    const asked: string[] = []
    const { k, show, probe } = await mount(null, async (key) => (asked.push(key), `answer ${key}`), { delayMs: 80 })
    assert.equal(probe().phase, 'idle')
    assert.deepEqual(asked, [])

    await show('a')
    assert.equal(probe().phase, 'loading')
    assert.equal(probe().value, null, 'no answer yet, and none borrowed from anywhere')
    await until(k, () => probe().phase === 'ready', 'the answer')
    assert.equal(probe().value, 'answer a')
    assert.deepEqual(asked, ['a'])
  })

  it('waits for the key to stop changing, then asks once', async () => {
    const asked: string[] = []
    const { k, show } = await mount('a', async (key) => (asked.push(key), key), { delayMs: 600 })
    for (const key of ['b', 'c', 'd']) await show(key)
    assert.deepEqual(asked, [], 'still inside the wait')
    await until(k, () => asked.length > 0, 'the one question')
    await k.tick(100)
    assert.deepEqual(asked, ['d'], 'one question, for the last key')
  })

  it('withdraws the question that is still out when the key changes, and never draws its answer', async () => {
    const signals: Record<string, AbortSignal> = {}
    const release: Record<string, (value: string) => void> = {}
    const { k, show, probe } = await mount(
      'slow',
      (key, signal) => {
        signals[key] = signal
        return new Promise<string>((resolve) => {
          release[key] = resolve
        })
      },
    )
    await until(k, () => signals.slow !== undefined, 'the first question')
    assert.equal(signals.slow.aborted, false)

    await show('next')
    assert.equal(signals.slow.aborted, true, 'the old question was withdrawn')
    await until(k, () => release.next !== undefined, 'the second question')

    // A server that answers the old question late changes nothing.
    release.slow('late answer for slow')
    await k.tick(30)
    assert.equal(probe().value, null)
    release.next('answer for next')
    await until(k, () => probe().value === 'answer for next', 'the second answer')
  })

  it('keeps the last answer, marked as old, only when asked to', async () => {
    const hold: Record<string, (value: string) => void> = {}
    const run = (key: string) => new Promise<string>((resolve) => (hold[key] = resolve))

    const kept = await mount('a', run, { keepStale: true })
    await until(kept.k, () => hold.a !== undefined, 'the first question')
    hold.a('first')
    await until(kept.k, () => kept.probe().value === 'first', 'the first answer')
    await kept.show('b')
    await until(kept.k, () => hold.b !== undefined, 'the second question')
    assert.equal(kept.probe().phase, 'loading')
    assert.equal(kept.probe().value, 'first')
    assert.equal(kept.probe().stale, true)
    hold.b('second')
    await until(kept.k, () => kept.probe().value === 'second', 'the second answer')
    assert.equal(kept.probe().stale, false)
    await disposeAll()

    delete hold.a
    delete hold.b
    const plain = await mount('a', run)
    await until(plain.k, () => hold.a !== undefined, 'the first question')
    hold.a('first')
    await until(plain.k, () => plain.probe().value === 'first', 'the first answer')
    await plain.show('b')
    await until(plain.k, () => hold.b !== undefined, 'the second question')
    assert.equal(plain.probe().value, null, 'the old key’s answer is never the new key’s')
    assert.equal(plain.probe().stale, false)
  })

  it('says what went wrong as a kind, and asks again on reload', async () => {
    let attempts = 0
    const { k, probe } = await mount('a', async () => {
      attempts += 1
      if (attempts === 1) throw new PlatformApiError('No', 403)
      return 'now it works'
    })
    await until(k, () => probe().phase === 'error', 'the failure')
    assert.equal(probe().kind, 'forbidden')

    await k.act(async () => probe().reload())
    await until(k, () => probe().phase === 'ready', 'the second try')
    assert.equal(probe().value, 'now it works')
    assert.equal(attempts, 2)
  })

  it('does not call a withdrawn question a failure', async () => {
    const { k, show, probe } = await mount('a', (key, signal) => new Promise<string>((resolve, reject) => {
      signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })))
      if (key === 'b') resolve('b answer')
    }))
    await k.tick(30)
    await show('b')
    await until(k, () => probe().phase === 'ready', 'the answer')
    assert.equal(probe().kind, null)
  })
})
