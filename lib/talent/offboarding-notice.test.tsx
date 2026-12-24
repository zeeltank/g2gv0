import { afterEach, beforeEach, describe, it } from 'node:test'
import assert from 'node:assert/strict'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { ApiError } from '../../services/core/api-client'
import { getNoticeDefault, type NoticeDefault, type NoticeDefaultRequest } from '../../services/talent/offboarding-notice'
import { useNoticeDefault } from '../../hooks/use-notice-default'
import type { LaravelContext } from '../laravel-context'

/**
 * "Register an exit case": the last working day follows the notice period the organisation has written (Master setup, Probation and notice).
 *
 * The service is read against a stand-in `fetch` (what it asks for, and what it makes of the answer). The hook is read in a fake browser with a stand-in for the question, so the order
 * of events can be set by the test: an answer that arrives late, a person who types meanwhile, an employee who is changed. Nothing here reaches a real server.
 */

const CONTEXT: LaravelContext = { token: 'test-token', subInstituteId: '6', syear: '2026', userId: '28', organizationId: '', orgType: '', profileId: '4' }

interface Seen {
  method: string
  path: string
  query: URLSearchParams
  headers: Record<string, string>
}

let seen: Seen[] = []
let answer: () => { status?: number; body: unknown } = () => ({ body: {} })
const original = globalThis.fetch

beforeEach(() => {
  seen = []
  w.localStorage.setItem('userData', JSON.stringify({ token: 'test-token', sub_institute_id: 6, user_id: 28, user_profile_id: 4, syear: 2026 }))
  globalThis.fetch = (async (input: unknown, init?: { method?: string; headers?: Record<string, string> }) => {
    const url = new URL(String(input), 'http://test.local')
    seen.push({ method: init?.method ?? 'GET', path: url.pathname, query: url.searchParams, headers: init?.headers ?? {} })
    const reply = answer()

    return new Response(JSON.stringify(reply.body), { status: reply.status ?? 200, headers: { 'Content-Type': 'application/json' } })
  }) as typeof fetch
})

afterEach(async () => {
  globalThis.fetch = original
  w.localStorage.clear()
  answer = () => ({ body: {} })
  await disposeAll()
})

const reply = (data: unknown) => ({ body: { status: 1, message: 'Notice period.', data } })

describe('the call', () => {
  it('asks for the person leaving and the day notice is given, and not for the person who is asking', async () => {
    answer = () => reply({ notice_days: 60, last_working_day: '2027-04-30', source: 'category' })
    const found = await getNoticeDefault(CONTEXT, { userId: '412', noticeDate: '2027-03-01' })

    assert.equal(seen.length, 1)
    assert.equal(seen[0].method, 'GET')
    assert.ok(seen[0].path.endsWith('/offboarding/notice-default'), seen[0].path)
    assert.deepEqual(seen[0].query.getAll('user_id'), ['412'], 'the person leaving, once, and not the one who is signed in (28)')
    assert.equal(seen[0].query.get('notice_date'), '2027-03-01')
    assert.equal(seen[0].headers.Authorization, 'Bearer test-token', 'who is asking is decided from the token')
    assert.deepEqual(found, { notice_days: 60, last_working_day: '2027-04-30', source: 'category' })
  })

  it('reads every place the notice period can come from', async () => {
    for (const source of ['organisation', 'department', 'grade', 'category', 'employee', 'default'] as const) {
      answer = () => reply({ notice_days: 30, last_working_day: '2027-03-31', source })
      assert.equal((await getNoticeDefault(CONTEXT, { userId: 1, noticeDate: '2027-03-01' })).source, source)
    }

    answer = () => reply({ notice_days: 30, last_working_day: '2027-03-31', source: 'somewhere else' })
    assert.equal((await getNoticeDefault(CONTEXT, { userId: 1, noticeDate: '2027-03-01' })).source, 'default')
  })

  it('refuses an answer that has no last working day, so the caller uses its own', async () => {
    for (const data of [null, {}, { notice_days: 30 }, { notice_days: 30, last_working_day: 'soon' }, { notice_days: 30, last_working_day: '' }]) {
      answer = () => reply(data)
      await assert.rejects(getNoticeDefault(CONTEXT, { userId: 1, noticeDate: '2027-03-01' }), /could not be read/, JSON.stringify(data))
    }
  })

  it('says another organisation’s person, or one that is not there, is a 404', async () => {
    answer = () => ({ status: 404, body: { status: 0, message: 'That person was not found.' } })
    await assert.rejects(getNoticeDefault(CONTEXT, { userId: 999, noticeDate: '2027-03-01' }), (error: unknown) => error instanceof ApiError && error.status === 404)
  })
})

/** A question that stays open until the test answers it. */
function pending() {
  let resolve!: (value: NoticeDefault) => void
  let reject!: (error: unknown) => void
  const promise = new Promise<NoticeDefault>((done, fail) => {
    resolve = done
    reject = fail
  })

  return { promise, resolve, reject }
}

const found = (lastWorkingDay: string): NoticeDefault => ({ notice_days: 30, last_working_day: lastWorkingDay, source: 'organisation' })

interface Props {
  enabled?: boolean
  employeeId: string
  noticeDate: string
  typed?: boolean
}

/** The hook on a page of its own, with the questions it asks and the days it fills in written down. */
async function mount(ask?: (context: LaravelContext, request: NoticeDefaultRequest) => Promise<NoticeDefault>) {
  const k = await kit()
  const fills: string[] = []

  function Harness({ enabled = true, employeeId, noticeDate, typed = false }: Props) {
    useNoticeDefault({ context: CONTEXT, enabled, employeeId, noticeDate, typed, fallbackDays: 30, onFill: (day) => fills.push(day), ...(ask ? { ask } : {}) })
    return null
  }

  const show = (props: Props) => k.render(k.h(Harness, props))

  return { k, fills, show }
}

/** Waits, in small steps, until something is true: a loaded machine runs timers late. */
async function until(k: Awaited<ReturnType<typeof kit>>, condition: () => boolean, what: string) {
  for (let round = 0; round < 100 && !condition(); round += 1) await k.tick(10)
  assert.ok(condition(), `gave up waiting for ${what}`)
}

describe('the last working day', () => {
  it('asks nothing until the employee and the notice date are both known, and the form is open', async () => {
    const asked: NoticeDefaultRequest[] = []
    const { k, fills, show } = await mount(async (_context, request) => (asked.push(request), found('2027-03-31')))

    await show({ employeeId: '', noticeDate: '2027-03-01' })
    await show({ employeeId: '412', noticeDate: '' })
    await show({ employeeId: '412', noticeDate: '2027-03-01', enabled: false })
    await k.tick(30)
    assert.deepEqual(asked, [])
    assert.deepEqual(fills, [])
  })

  it('asks for the employee and the notice date and fills in the day the server gives', async () => {
    const asked: NoticeDefaultRequest[] = []
    const { k, fills, show } = await mount(async (_context, request) => (asked.push(request), found('2027-04-30')))

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await until(k, () => fills.length > 0, 'the day')
    assert.deepEqual(asked, [{ userId: '412', noticeDate: '2027-03-01' }])
    assert.deepEqual(fills, ['2027-04-30'])
  })

  it('asks again when the notice date changes, and when another employee is chosen', async () => {
    const asked: string[] = []
    const { k, fills, show } = await mount(async (_context, request) => (asked.push(`${request.userId} ${request.noticeDate}`), found('2027-04-30')))

    await show({ employeeId: '1', noticeDate: '2027-03-01' })
    await until(k, () => fills.length === 1, 'the first day')
    await show({ employeeId: '1', noticeDate: '2027-03-08' })
    await until(k, () => fills.length === 2, 'the second day')
    await show({ employeeId: '2', noticeDate: '2027-03-08' })
    await until(k, () => fills.length === 3, 'the third day')
    assert.deepEqual(asked, ['1 2027-03-01', '1 2027-03-08', '2 2027-03-08'])
  })

  it('falls back to 30 days from the notice date when the call fails', async () => {
    const { k, fills, show } = await mount(async () => { throw new Error('The server could not be reached.') })

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await until(k, () => fills.length > 0, 'the fallback')
    assert.deepEqual(fills, ['2027-03-31'])
  })

  it('counts the 30 days across a month end', async () => {
    const { k, fills, show } = await mount(async () => { throw new Error('nope') })

    await show({ employeeId: '412', noticeDate: '2027-02-15' })
    await until(k, () => fills.length > 0, 'the fallback')
    assert.deepEqual(fills, ['2027-03-17'])
  })

  it('never asks for a day somebody typed, and never replaces it', async () => {
    const asked: NoticeDefaultRequest[] = []
    const { k, fills, show } = await mount(async (_context, request) => (asked.push(request), found('2027-04-30')))

    await show({ employeeId: '412', noticeDate: '2027-03-01', typed: true })
    await show({ employeeId: '413', noticeDate: '2027-03-09', typed: true })
    await k.tick(30)
    assert.deepEqual(asked, [])
    assert.deepEqual(fills, [])
  })

  it('drops an answer that arrives after the person typed the day', async () => {
    const slow = pending()
    const { k, fills, show } = await mount(() => slow.promise)

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await show({ employeeId: '412', noticeDate: '2027-03-01', typed: true })
    slow.resolve(found('2027-04-30'))
    await k.tick(30)
    assert.deepEqual(fills, [], 'the typed day stands')
  })

  it('drops the fallback too when the person typed while the call was failing', async () => {
    const slow = pending()
    const { k, fills, show } = await mount(() => slow.promise)

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await show({ employeeId: '412', noticeDate: '2027-03-01', typed: true })
    slow.reject(new Error('late failure'))
    await k.tick(30)
    assert.deepEqual(fills, [])
  })

  it('drops the answer to an employee who is no longer the one chosen', async () => {
    const first = pending()
    const second = pending()
    const { k, fills, show } = await mount((_context, request) => (request.userId === '1' ? first.promise : second.promise))

    await show({ employeeId: '1', noticeDate: '2027-03-01' })
    await show({ employeeId: '2', noticeDate: '2027-03-01' })
    second.resolve(found('2027-05-01'))
    await until(k, () => fills.length === 1, 'the second employee’s day')
    first.resolve(found('2027-04-01'))
    await k.tick(30)
    assert.deepEqual(fills, ['2027-05-01'], 'the first employee’s late answer is not drawn')
  })

  it('does not ask again for a re-render with the same employee and date', async () => {
    const asked: NoticeDefaultRequest[] = []
    const { k, fills, show } = await mount(async (_context, request) => (asked.push(request), found('2027-04-30')))

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await until(k, () => fills.length === 1, 'the day')
    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await k.tick(30)
    assert.equal(asked.length, 1)
  })
})

describe('the last working day, through the real call', () => {
  it('asks the server for the employee and the date, and fills in what it says', async () => {
    answer = () => reply({ notice_days: 60, last_working_day: '2027-04-30', source: 'category' })
    const { k, fills, show } = await mount()

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await until(k, () => fills.length > 0, 'the day')
    assert.deepEqual(fills, ['2027-04-30'])
    assert.equal(seen.length, 1)
    assert.deepEqual(seen[0].query.getAll('user_id'), ['412'])
    assert.equal(seen[0].query.get('notice_date'), '2027-03-01')
  })

  it('falls back to 30 days when the server answers with an error, and when it does not know the person', async () => {
    for (const status of [500, 404, 403]) {
      answer = () => ({ status, body: { status: 0, message: 'No.' } })
      const { k, fills, show } = await mount()

      await show({ employeeId: '412', noticeDate: '2027-03-01' })
      await until(k, () => fills.length > 0, `the fallback after a ${status}`)
      assert.deepEqual(fills, ['2027-03-31'], String(status))
      await disposeAll()
    }
  })

  it('falls back to 30 days when the server answers with something that is not a day', async () => {
    answer = () => reply({ notice_days: 30, last_working_day: 'next month', source: 'default' })
    const { k, fills, show } = await mount()

    await show({ employeeId: '412', noticeDate: '2027-03-01' })
    await until(k, () => fills.length > 0, 'the fallback')
    assert.deepEqual(fills, ['2027-03-31'])
  })
})
