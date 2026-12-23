import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { fakeServer } from './test-kit'

/**
 * The requests the client of the Releases API makes, read off the wire: what is in the body of a status change. The screen tests prove the editor sends the revision it holds; this
 * one proves the client sends it only when it is given one.
 */

afterEach(async () => { await disposeAll() })

async function withServer<T>(run: (calls: ReturnType<typeof fakeServer>['calls']) => Promise<T>): Promise<T> {
  const k = await kit()
  const server = fakeServer({ answers: { 'POST /releases/12/status': { id: 12, version: '1.2.0', status: 'published', rev: 5 } } })

  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 28 }))

  try {
    return await run(server.calls)
  } finally {
    server.restore()
  }
}

describe('changeStatus', () => {
  it('sends the revision when it is given one, and the reason trimmed, and nothing it was not given', async () => {
    const { changeStatus } = await import('../../services/releases/api')

    await withServer(async (calls) => {
      await changeStatus(12, 'published', undefined, 4)
      await changeStatus(12, 'withdrawn', '  It listed a feature that was not shipped  ', 4)
      await changeStatus(12, 'published')
      await changeStatus(12, 'published', '   ')
      await changeStatus(12, 'published', undefined, 0)

      assert.deepEqual(calls.map((call) => [call.method, call.path, call.body]), [
        ['POST', '/releases/12/status', { to: 'published', rev: 4 }],
        ['POST', '/releases/12/status', { to: 'withdrawn', reason: 'It listed a feature that was not shipped', rev: 4 }],
        ['POST', '/releases/12/status', { to: 'published' }],
        ['POST', '/releases/12/status', { to: 'published' }],
        ['POST', '/releases/12/status', { to: 'published', rev: 0 }],
      ])
    })
  })

  it('reads the answer, revision included', async () => {
    const { changeStatus } = await import('../../services/releases/api')

    await withServer(async () => {
      const moved = await changeStatus(12, 'published', undefined, 4)

      assert.deepEqual([moved.version, moved.status, moved.rev], ['1.2.0', 'published', 5])
    })
  })
})
