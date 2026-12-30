import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { ATTENTION_LIMIT } from '../intelligence-center/attention'

/**
 * THE LOOKUP BEHIND "TASK CREATED" ON THE "NEEDS YOUR ATTENTION" CARD (services/task/finding-tasks.ts, 30 Dec 2026).
 *
 * `GET /task-management/finding-tasks?fingerprints=a:b,c:d` answers, for each finding asked about, the key its "Create task" must use and the task that key already made. The page names neither
 * the person nor the organisation (both come from the token), asks about at most ten findings in one request (the server refuses more with a 422), and reads the answer defensively: a
 * finding with no key is dropped (a create without the server's key would not be remembered) and a task described badly is "no task". A failed question is the caller's to handle (the card
 * says it could not check), so the error is passed through as it came.
 */

afterEach(() => {
  mock.restoreAll()
})

interface Call { url: string; params: Record<string, string> | undefined }

/** Replaces the shared client's GET with one that records each call and answers with `answer(call number, call)`. */
async function fakeGet(answer: (n: number, call: Call) => unknown) {
  const { apiClient } = await import('../../services/core')
  const calls: Call[] = []
  mock.method(apiClient, 'get', (async (url: string, params?: Record<string, string>) => {
    calls.push({ url, params })
    return answer(calls.length, { url, params })
  }) as never)
  return calls
}

const print = (n: number) => `hr.task_workflow:overdue${n}:t1:organization0:`
const key = (n: number) => `finding:${String(n).padStart(24, '0')}:u2:2026-W53`
const body = (items: Record<string, unknown>, canCreate?: unknown) => ({ status: 1, data: { items, ...(canCreate === undefined ? {} : { can_create: canCreate }) } })
const none = (n: number) => ({ key: key(n), task: null })

describe('the question', () => {
  it('asks the finding-tasks route once, with the findings joined by commas, and names neither the person nor the organisation', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    const calls = await fakeGet(() => body({}))

    await findingTasksService.lookup([print(1), print(2), print(3)])

    assert.equal(calls.length, 1)
    assert.equal(calls[0].url, '/task-management/finding-tasks')
    assert.deepEqual(calls[0].params, { fingerprints: `${print(1)},${print(2)},${print(3)}` }, 'one parameter, nothing about who is asking')
  })

  it('asks nothing for an empty list', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    const calls = await fakeGet(() => body({}))

    assert.deepEqual(await findingTasksService.lookup([]), { items: {}, canCreate: null })
    assert.equal(calls.length, 0)
  })

  it('never puts more than ten findings in one request: a longer list is asked in parts, in order, and the answers are joined', async () => {
    const { findingTasksService, MAX_FINGERPRINTS_PER_CALL } = await import('../../services/task/finding-tasks')
    const asked = Array.from({ length: 25 }, (_, i) => print(i + 1))
    const calls = await fakeGet((_n, call) => body(Object.fromEntries((call.params?.fingerprints ?? '').split(',').map((one) => [one, none(Number(one.match(/overdue(\d+):/)?.[1]))]))))

    const found = await findingTasksService.lookup(asked)

    assert.equal(MAX_FINGERPRINTS_PER_CALL, 10, 'the server\'s own limit')
    assert.deepEqual(calls.map((call) => (call.params?.fingerprints ?? '').split(',').length), [10, 10, 5])
    assert.deepEqual(calls.flatMap((call) => (call.params?.fingerprints ?? '').split(',')), asked, 'every finding asked about once, in the order given')
    assert.deepEqual(Object.keys(found.items).sort(), [...asked].sort(), 'and an answer for each of the 25')
  })

  it('asks exactly ten in one request, and the card\'s five in one request', async () => {
    const { findingTasksService, MAX_FINGERPRINTS_PER_CALL } = await import('../../services/task/finding-tasks')
    const calls = await fakeGet(() => body({}))

    await findingTasksService.lookup(Array.from({ length: 10 }, (_, i) => print(i + 1)))
    await findingTasksService.lookup(Array.from({ length: ATTENTION_LIMIT }, (_, i) => print(i + 1)))

    assert.deepEqual(calls.map((call) => (call.params?.fingerprints ?? '').split(',').length), [10, ATTENTION_LIMIT])
    assert.ok(ATTENTION_LIMIT <= MAX_FINGERPRINTS_PER_CALL, 'the card never needs more than one request')
  })
})

describe('the answer (data.items)', () => {
  it('gives, for each finding asked about, the key to create with and the task that key already made, with its id as text', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    await fakeGet(() => body({
      [print(1)]: { key: key(1), task: { id: 501, title: 'Chase the owners', status: 'IN-PROGRESS', due_date: '2027-01-06' } },
      [print(2)]: none(2),
    }))

    const found = await findingTasksService.lookup([print(1), print(2)])

    assert.deepEqual(found.items, {
      [print(1)]: { key: key(1), task: { id: '501', title: 'Chase the owners', status: 'IN-PROGRESS', due_date: '2027-01-06' } },
      [print(2)]: { key: key(2), task: null },
    })
  })

  it('keeps only the findings that were asked about, drops one with no key, and takes a task described badly as no task', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    await fakeGet(() => body({
      [print(1)]: { key: key(1), task: { id: '7', title: 'Fine', status: 'PENDING', due_date: null } },
      [print(2)]: { key: '   ', task: null },
      [print(3)]: { key: key(3), task: { title: 'No id on it', status: 'PENDING' } },
      [print(4)]: { key: key(4), task: 'not a task' },
      [print(5)]: { task: null },
      [print(99)]: none(99),
    }))

    const found = await findingTasksService.lookup([print(1), print(2), print(3), print(4), print(5)])

    assert.deepEqual(Object.keys(found.items).sort(), [print(1), print(3), print(4)].sort(), 'no key means no entry; an answer about a finding nobody asked about is left out')
    assert.deepEqual(found.items[print(1)].task, { id: '7', title: 'Fine', status: 'PENDING', due_date: null })
    assert.equal(found.items[print(3)].task, null, 'a task with no id is no task')
    assert.equal(found.items[print(4)].task, null)
  })

  it('reads an answer with no items as no answer, not as an error', async () => {
    const { findingTasksService, readFindingTasks } = await import('../../services/task/finding-tasks')
    await fakeGet(() => ({ status: 1 }))

    assert.deepEqual(await findingTasksService.lookup([print(1)]), { items: {}, canCreate: null })
    assert.deepEqual(readFindingTasks(null, [print(1)]), {})
    assert.deepEqual(readFindingTasks({ data: { items: 'x' } }, [print(1)]), {})
  })
})

describe('the server\'s word on who may create (data.can_create)', () => {
  it('reads a real true and a real false, beside the items', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')

    await fakeGet(() => body({ [print(1)]: none(1) }, true))
    assert.deepEqual(await findingTasksService.lookup([print(1)]), { items: { [print(1)]: none(1) }, canCreate: true })

    mock.restoreAll()
    await fakeGet(() => body({ [print(1)]: none(1) }, false))
    assert.deepEqual(await findingTasksService.lookup([print(1)]), { items: { [print(1)]: none(1) }, canCreate: false })
  })

  it('takes anything that is not a boolean, and a missing field (an older server), as "the server did not say"', async () => {
    const { readCanCreate } = await import('../../services/task/finding-tasks')

    for (const word of [1, 0, '1', 'true', 'false', null, [], {}]) assert.equal(readCanCreate(body({}, word)), null, `${JSON.stringify(word)}`)
    assert.equal(readCanCreate(body({})), null, 'no field at all')
    assert.equal(readCanCreate(null), null)
    assert.equal(readCanCreate({ data: 'x' }), null)
    assert.equal(readCanCreate(body({}, true)), true)
    assert.equal(readCanCreate(body({}, false)), false)
  })

  it('across the parts of a long list a "no" from any part is a no, a "yes" needs every part, and anything else is "did not say"', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    const asked = Array.from({ length: 25 }, (_, i) => print(i + 1))

    await fakeGet(() => body({}, true))
    assert.equal((await findingTasksService.lookup(asked)).canCreate, true)

    mock.restoreAll()
    await fakeGet((n) => body({}, n === 2 ? false : true))
    assert.equal((await findingTasksService.lookup(asked)).canCreate, false)

    mock.restoreAll()
    await fakeGet((n) => (n === 3 ? body({}) : body({}, true)))
    assert.equal((await findingTasksService.lookup(asked)).canCreate, null, 'one part that did not say is not a yes')
  })
})

describe('a failed question', () => {
  it('passes the error through as it came, so the card can say it could not check', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    const refused = Object.assign(new Error('The server is busy.'), { status: 500 })
    await fakeGet(() => { throw refused })

    await assert.rejects(findingTasksService.lookup([print(1)]), (error: unknown) => error === refused)
  })

  it('fails the whole lookup when one part of a long list fails: never an answer that knows about some findings and not others', async () => {
    const { findingTasksService } = await import('../../services/task/finding-tasks')
    const refused = Object.assign(new Error('Look up at most 10 findings at a time.'), { status: 422 })
    await fakeGet((n) => { if (n === 2) throw refused; return body({}) })

    await assert.rejects(findingTasksService.lookup(Array.from({ length: 15 }, (_, i) => print(i + 1))), (error: unknown) => error === refused)
  })
})
