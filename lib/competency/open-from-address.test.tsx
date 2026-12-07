import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * The Competency Library opens the competency the ADDRESS names (FO2, 5 Dec 2026): the approval queue's "Open in Competency Library" (and the Employee Directory sheet) send
 * `?competency_id=12&competency=...`, and the Library used to ignore it and land on the plain list.
 *
 * `useOpenCompetencyFromAddress` is what the Library mounts. Rendered for real, with the answer arriving later like a real read: it opens the competency ONCE, takes the id out of the address
 * afterwards, never opens the same id twice however often the screen re-renders (and not twice under React StrictMode's double run), says "missing" for a competency that cannot be read, and
 * does nothing at all when the address names nothing.
 */

afterEach(disposeAll)

type Item = { id: number; name: string }

async function mount(initialId: string | null, load: (id: number) => Promise<Item | null | undefined>, strict = false) {
  const k = await kit()
  const { useOpenCompetencyFromAddress } = await import('../../hooks/use-open-competency-from-address')
  const calls = { opened: [] as Item[], done: 0, missing: [] as number[] }
  const { React } = k

  function Harness({ id }: { id: string | null }) {
    // new function identities on every render, like the real screen
    useOpenCompetencyFromAddress<Item>(
      id,
      (n) => load(n),
      (item) => { calls.opened.push(item) },
      () => { calls.done += 1 },
      (n) => { calls.missing.push(n) },
    )
    return k.h('div', { id: 'harness' }, id ?? 'none')
  }

  const render = (id: string | null) => {
    const el = k.h(Harness, { id })
    return k.render(strict ? k.h(React.StrictMode, null, el) : el)
  }
  await render(initialId)
  await k.tick(20)

  return { k, calls, render }
}

describe('the competency named in the address', () => {
  it('is loaded and opened once, and then the address is told it is done', async () => {
    const loaded: number[] = []
    const { calls } = await mount('12', async (id) => { loaded.push(id); return { id, name: 'Secure Software Engineering' } })

    assert.deepEqual(loaded, [12])
    assert.deepEqual(calls.opened, [{ id: 12, name: 'Secure Software Engineering' }])
    assert.equal(calls.done, 1)
    assert.deepEqual(calls.missing, [])
  })

  it('is not opened again by a re-render, nor by the same id arriving again, and a new id opens its own', async () => {
    const loaded: number[] = []
    const { k, calls, render } = await mount('12', async (id) => { loaded.push(id); return { id, name: `C${id}` } })

    await render('12')
    await k.tick(10)
    await render('12')
    await k.tick(10)
    assert.deepEqual(loaded, [12], 'one read, however often the screen re-renders')
    assert.equal(calls.opened.length, 1)

    await render('30')
    await k.tick(20)
    assert.deepEqual(loaded, [12, 30])
    assert.deepEqual(calls.opened.map((i) => i.id), [12, 30])
  })

  it('still opens exactly once under React StrictMode (it mounts, unmounts and mounts again before the answer arrives)', async () => {
    const loaded: number[] = []
    const { calls } = await mount('12', async (id) => { loaded.push(id); await new Promise((r) => setTimeout(r, 5)); return { id, name: 'X' } }, true)

    assert.equal(loaded.length, 1, 'one read')
    assert.equal(calls.opened.length, 1, 'one drawer')
    assert.equal(calls.done, 1)
  })

  it('says "missing" for a competency that cannot be read - deleted, another organisation\'s, or a failed read - and still lets the address be cleaned', async () => {
    const gone = await mount('99', async () => null)
    assert.deepEqual(gone.calls.missing, [99])
    assert.deepEqual(gone.calls.opened, [])
    assert.equal(gone.calls.done, 1)

    await disposeAll()
    const failed = await mount('98', async () => { throw new Error('404') })
    assert.deepEqual(failed.calls.missing, [98])
    assert.equal(failed.calls.done, 1)
  })

  it('does nothing when the address names no competency, and cleans up an id that is not a number', async () => {
    const none = await mount(null, async () => { throw new Error('must not be read') })
    assert.deepEqual(none.calls, { opened: [], done: 0, missing: [] })

    await disposeAll()
    const bad = await mount('0', async () => { throw new Error('must not be read') })
    assert.deepEqual(bad.calls, { opened: [], done: 1, missing: [] }, 'an id of 0 is cleaned away without a read')
  })
})
