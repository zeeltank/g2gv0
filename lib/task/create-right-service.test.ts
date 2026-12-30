import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'

/**
 * "MAY I CREATE A TASK?" (services/task/create-right.ts, 30 Dec 2026): `GET /task-management/create-right` -> `{ status: 1, data: { can_create: boolean } }`. The page names neither the person nor the
 * organisation (both come from the bearer token the shared client sends); only a real boolean is the server's word; a failed question is the caller's to handle, so the error is passed through as it came.
 */

afterEach(() => {
  mock.restoreAll()
})

async function fakeGet(answer: () => unknown) {
  const { apiClient } = await import('../../services/core')
  const calls: Array<{ url: string; params: unknown }> = []
  mock.method(apiClient, 'get', (async (url: string, params?: unknown) => {
    calls.push({ url, params })
    return answer()
  }) as never)
  return calls
}

describe('the question', () => {
  it('asks the create-right route once, with nothing about who is asking', async () => {
    const { taskCreateRightService } = await import('../../services/task/create-right')
    const calls = await fakeGet(() => ({ status: 1, data: { can_create: true } }))

    await taskCreateRightService.get()

    assert.deepEqual(calls, [{ url: '/task-management/create-right', params: undefined }])
  })
})

describe('the answer', () => {
  it('gives a real true and a real false as they are', async () => {
    const { taskCreateRightService } = await import('../../services/task/create-right')

    await fakeGet(() => ({ status: 1, data: { can_create: true } }))
    assert.equal(await taskCreateRightService.get(), true)

    mock.restoreAll()
    await fakeGet(() => ({ status: 1, data: { can_create: false } }))
    assert.equal(await taskCreateRightService.get(), false)
  })

  it('takes anything that is not a boolean, and a missing field (an older server), as "the server did not say"', async () => {
    const { readCanCreate, taskCreateRightService } = await import('../../services/task/create-right')

    for (const word of [1, 0, '1', 'true', 'false', null, [], {}]) assert.equal(readCanCreate({ status: 1, data: { can_create: word } }), null, JSON.stringify(word))
    assert.equal(readCanCreate({ status: 1, data: {} }), null)
    assert.equal(readCanCreate({ status: 1, data: [] }), null)
    assert.equal(readCanCreate({ data: 'x' }), null)
    assert.equal(readCanCreate(null), null)
    assert.equal(readCanCreate(undefined), null)

    await fakeGet(() => ({ status: 1, data: [] }))
    assert.equal(await taskCreateRightService.get(), null)
  })
})

describe('a failed question', () => {
  it('passes the error through as it came, so the caller can fall back to the menu', async () => {
    const { taskCreateRightService } = await import('../../services/task/create-right')
    const refused = Object.assign(new Error('Too Many Attempts.'), { status: 429 })
    await fakeGet(() => { throw refused })

    await assert.rejects(taskCreateRightService.get(), (error: unknown) => error === refused)
  })
})

describe('the card\'s lookup reads the same word the same way', () => {
  it('is the very reader the lookup re-exports', async () => {
    const lookup = await import('../../services/task/finding-tasks')
    const right = await import('../../services/task/create-right')

    assert.ok(lookup.readCanCreate === right.readCanCreate)
  })
})
