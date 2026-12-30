import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { w } from '../scaffolds/dom-test-kit'

/**
 * The API client with the answers of a person who has left (exit closes the doors): a 401 `login_switched_off` ends the session and goes to the sign-in page with the server's sentence,
 * a plain 401 ("Invalid token", no code) on the identity call `/account/me` does the same with a sentence of its own (the server deleted the person's sign-ins), a 403 `former_employee`
 * keeps the sentence and goes to My HR, and every other refusal (a plain 401 from any other call included) is thrown exactly as before. An answer to a request made with a session that has
 * since been replaced is ignored. The fetch is a fake one that answers from a script, the page is jsdom, and the page moves are caught before they happen: nothing here reaches a network or
 * a real browser.
 */

const SESSION = { token: 'test-session-token', user_id: 7, sub_institute_id: 6 }
const SWITCHED_OFF = 'Your login was switched off on 27 Jan 2027. Ask HR if you think this is a mistake.'
const FORMER = 'Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.'

type Moves = { to: string[] }

async function setup(path = '/dashboard') {
  const { ApiClient, ApiError } = await import('../../services/core/api-client')
  const { browserEnvironment, LOGIN_NOTICE_KEY, FORMER_NOTICE_KEY } = await import('./exit-access-actions')
  const { MY_HR_PATH, HOP_LIMIT } = await import('./exit-access')
  const moves: Moves = { to: [] }

  mock.method(browserEnvironment, 'go', (to: string) => { moves.to.push(to) })
  mock.method(browserEnvironment, 'path', () => path)

  const answer = (status: number, body: unknown) => {
    globalThis.fetch = (async () => new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })) as typeof fetch
  }

  return { client: new ApiClient('http://erp.invalid/api'), ApiError, moves, answer, LOGIN_NOTICE_KEY, FORMER_NOTICE_KEY, MY_HR_PATH, HOP_LIMIT }
}

const originalFetch = globalThis.fetch

beforeEach(() => {
  w.localStorage.clear()
  w.sessionStorage.clear()
  w.localStorage.setItem('userData', JSON.stringify(SESSION))
  w.localStorage.setItem('gtg-session', JSON.stringify({ user: { id: '7' }, isAuthenticated: true }))
  w.localStorage.setItem('gtg-theme', 'dark')
})

afterEach(() => {
  mock.restoreAll()
  globalThis.fetch = originalFetch
})

describe('a 401 that says the login is switched off', () => {
  it('ends the session, keeps the server’s sentence for the sign-in page, goes there, and still throws the refusal', async () => {
    const s = await setup()
    s.answer(401, { status: 0, code: 'login_switched_off', message: SWITCHED_OFF })

    await assert.rejects(s.client.get('/offboarding/cases'), (error: unknown) => error instanceof s.ApiError && error.status === 401 && error.message === SWITCHED_OFF)

    assert.equal(w.localStorage.getItem('userData'), null, 'the stored session is gone')
    assert.equal(w.localStorage.getItem('gtg-session'), null, 'and so is the mirror the app starts from')
    assert.equal(w.localStorage.getItem('gtg-theme'), null, 'and what the next person must not inherit')
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), SWITCHED_OFF, 'the sentence survives the sweep, for the sign-in page')
    assert.deepEqual(s.moves.to, ['/login'])
  })

  it('does it once for many answers that arrive together', async () => {
    const s = await setup()
    s.answer(401, { code: 'login_switched_off', message: SWITCHED_OFF })

    const results = await Promise.allSettled([s.client.get('/a'), s.client.get('/b'), s.client.get('/c')])

    assert.ok(results.every((result) => result.status === 'rejected'))
    assert.deepEqual(s.moves.to, ['/login'], 'the first one signs out, the others find nobody to sign out')
  })

  it('does nothing for the sign-in call itself: the sign-in screen shows its own sentence', async () => {
    const s = await setup('/login')
    s.answer(401, { code: 'login_switched_off', message: SWITCHED_OFF })

    await assert.rejects(s.client.post('/login', { email: 'a@b.test' }), (error: unknown) => error instanceof s.ApiError && error.message === SWITCHED_OFF)

    assert.deepEqual(s.moves.to, [])
    assert.ok(w.localStorage.getItem('userData'), 'nothing was signed out')
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null)
  })

  it('does nothing while the sign-in page is open, whichever call is refused', async () => {
    const s = await setup('/login')
    s.answer(401, { code: 'login_switched_off', message: SWITCHED_OFF })

    await assert.rejects(s.client.get('/anything'))

    assert.deepEqual(s.moves.to, [])
  })

  it('also acts for a file download and for a raw file read', async () => {
    const s = await setup()
    s.answer(401, { code: 'login_switched_off', message: SWITCHED_OFF })
    await assert.rejects(s.client.getBlob('/payslip/1'), (error: unknown) => error instanceof s.ApiError && error.message === SWITCHED_OFF)
    assert.deepEqual(s.moves.to, ['/login'])

    w.localStorage.setItem('userData', JSON.stringify(SESSION))
    await assert.rejects(s.client.getFile('/file/1'), (error: unknown) => error instanceof s.ApiError && error.message === SWITCHED_OFF)
    assert.deepEqual(s.moves.to, ['/login', '/login'])
  })
})

describe('a plain 401 on the identity call (the server deleted the person’s sign-ins)', () => {
  const SESSION_ENDED = 'You have been signed out. Sign in again, or ask HR if you think this is a mistake.'

  it('ends the session, keeps SESSION_ENDED for the sign-in page (never the server’s "Invalid token"), goes there, and still throws the refusal', async () => {
    const s = await setup()
    s.answer(401, { message: 'Invalid token' })

    await assert.rejects(s.client.get('/account/me'), (error: unknown) => error instanceof s.ApiError && error.status === 401 && error.message === 'Invalid token' && error.refusalCode === undefined)

    assert.equal(w.localStorage.getItem('userData'), null, 'the stored session is gone')
    assert.equal(w.localStorage.getItem('gtg-session'), null, 'and so is the mirror the app starts from')
    assert.equal(w.localStorage.getItem('gtg-theme'), null, 'and what the next person must not inherit')
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), SESSION_ENDED, 'the sentence survives the sweep, for the sign-in page')
    assert.deepEqual(s.moves.to, ['/login'])
  })

  it('does it for the call made the way the account service makes it, with its query', async () => {
    const s = await setup()
    s.answer(401, { message: 'Invalid token' })

    await assert.rejects(s.client.get('/account/me', { sub_institute_id: '6', type: 'API' }))

    assert.deepEqual(s.moves.to, ['/login'])
  })

  it('does it once for the many answers of a page that was loading when the sign-ins were deleted', async () => {
    const s = await setup()
    s.answer(401, { message: 'Invalid token' })

    const results = await Promise.allSettled([s.client.get('/account/me'), s.client.get('/account/me'), s.client.get('/notifications/unread-count'), s.client.get('/account/me')])

    assert.ok(results.every((result) => result.status === 'rejected'))
    assert.deepEqual(s.moves.to, ['/login'], 'the first one signs out, the others find nobody to sign out')
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), SESSION_ENDED)
  })

  it('keeps the server’s own sentence when the answer from the identity call carries the sign-out code', async () => {
    const s = await setup()
    s.answer(401, { code: 'login_switched_off', message: SWITCHED_OFF })

    await assert.rejects(s.client.get('/account/me'))

    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), SWITCHED_OFF)
    assert.deepEqual(s.moves.to, ['/login'])
  })

  it('does NOT sign out for a plain 401 from any other call: a connector or a two-step step answers 401 for its own reasons', async () => {
    for (const endpoint of ['/notifications/unread-count', '/notifications', '/account/sessions', '/account/memo', '/account/me/extra', '/connectors/google/status', '/two-factor/challenge', '/task-management/workspace']) {
      const s = await setup()
      s.answer(401, { message: 'Invalid token' })

      await assert.rejects(s.client.get(endpoint), (error: unknown) => error instanceof s.ApiError && error.status === 401 && error.message === 'Invalid token', endpoint)

      assert.deepEqual(s.moves.to, [], endpoint)
      assert.ok(w.localStorage.getItem('userData'), `${endpoint} left the session alone`)
      assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null, endpoint)
      mock.restoreAll()
    }
  })

  it('does nothing while the sign-in page is open', async () => {
    const s = await setup('/login')
    s.answer(401, { message: 'Invalid token' })

    await assert.rejects(s.client.get('/account/me'))

    assert.deepEqual(s.moves.to, [])
    assert.ok(w.localStorage.getItem('userData'))
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null)
  })

  it('does nothing when no session is stored: there is nothing to end, and the server’s answer is its own', async () => {
    const s = await setup()
    w.localStorage.removeItem('userData')
    s.answer(401, { message: 'Invalid token' })

    await assert.rejects(s.client.get('/account/me'), (error: unknown) => error instanceof s.ApiError && error.message === 'Invalid token')

    assert.deepEqual(s.moves.to, [])
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null)
  })

  it('ignores a late answer to a request made with a session that has since been replaced: it cannot sign out the new one', async () => {
    const s = await setup()
    globalThis.fetch = (async () => {
      // While the request is in the air the person signs out and in again: the stored session is another one when the answer comes.
      w.localStorage.setItem('userData', JSON.stringify({ ...SESSION, token: 'a-newer-session-token' }))
      return new Response(JSON.stringify({ message: 'Invalid token' }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch

    await assert.rejects(s.client.get('/account/me'), (error: unknown) => error instanceof s.ApiError && error.status === 401)

    assert.deepEqual(s.moves.to, [], 'nobody was sent anywhere')
    assert.ok(w.localStorage.getItem('userData'), 'the newer session is still there')
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null)
  })

  it('also ignores the coded answer to an old session', async () => {
    const s = await setup()
    globalThis.fetch = (async () => {
      w.localStorage.setItem('userData', JSON.stringify({ ...SESSION, token: 'a-newer-session-token' }))
      return new Response(JSON.stringify({ code: 'login_switched_off', message: SWITCHED_OFF }), { status: 401, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch

    await assert.rejects(s.client.get('/offboarding/cases'))

    assert.deepEqual(s.moves.to, [])
    assert.ok(w.localStorage.getItem('userData'))
  })

  it('acts when the session is the same one the request was made with', async () => {
    const s = await setup()
    s.answer(401, { message: 'Invalid token' })

    await assert.rejects(s.client.get('/account/me'))

    assert.deepEqual(s.moves.to, ['/login'])
  })
})

describe('a 403 that says the person is a former employee', () => {
  it('keeps the server’s sentence for My HR, goes there, and still throws the refusal', async () => {
    const s = await setup()
    s.answer(403, { status: 0, code: 'former_employee', message: FORMER })

    await assert.rejects(s.client.get('/task-management/workspace'), (error: unknown) => error instanceof s.ApiError && error.status === 403 && error.message === FORMER)

    assert.equal(w.sessionStorage.getItem(s.FORMER_NOTICE_KEY), FORMER)
    assert.deepEqual(s.moves.to, [s.MY_HR_PATH])
    assert.ok(w.localStorage.getItem('userData'), 'the person stays signed in: their payslips and documents are still theirs')
  })

  it('never goes round in circles: after a few departures in a few seconds (a page that sends the person straight back) it stays where it is, and the sentence is still kept', async () => {
    const s = await setup()
    s.answer(403, { code: 'former_employee', message: FORMER })

    for (let attempt = 0; attempt < s.HOP_LIMIT + 3; attempt += 1) await assert.rejects(s.client.get('/task-management/workspace'))

    assert.deepEqual(s.moves.to, Array(s.HOP_LIMIT).fill(s.MY_HR_PATH), 'it left only as often as the limit allows')
    assert.equal(w.sessionStorage.getItem(s.FORMER_NOTICE_KEY), FORMER)
  })

  it('goes to My HR from the document library and its newer page, as from the Directory: the server keeps neither open, and its own calls there are refused', async () => {
    for (const path of ['/documents', '/documents_new']) {
      const s = await setup(path)
      s.answer(403, { code: 'former_employee', message: FORMER })

      await assert.rejects(s.client.get('/documents/folders/tree'), (error: unknown) => error instanceof s.ApiError && error.message === FORMER, 'the screen still gets the refusal, with the server’s sentence')

      assert.deepEqual(s.moves.to, [s.MY_HR_PATH], path)
      assert.equal(w.sessionStorage.getItem(s.FORMER_NOTICE_KEY), FORMER, 'with the sentence kept for My HR to say')
      mock.restoreAll()
      w.sessionStorage.clear()
    }
  })

  it('goes to My HR from the Directory', async () => {
    const s = await setup('/organization')
    s.answer(403, { code: 'former_employee', message: FORMER })

    await assert.rejects(s.client.get('/employees-management'))

    assert.deepEqual(s.moves.to, [s.MY_HR_PATH])
  })

  it('stays where it is when the person is already on My HR, or on a page under it, and keeps the sentence for the page', async () => {
    for (const path of ['/module/hrit-solutions/my-hr', '/module/hrit-solutions/my-hr/payslips']) {
      const s = await setup(path)
      s.answer(403, { code: 'former_employee', message: FORMER })

      await assert.rejects(s.client.get('/me/something'))

      assert.deepEqual(s.moves.to, [], path)
      assert.equal(w.sessionStorage.getItem(s.FORMER_NOTICE_KEY), FORMER)
      assert.equal(w.sessionStorage.getItem('gtg-former-employee-hops'), null, 'and no departure was counted')
      mock.restoreAll()
      w.sessionStorage.clear()
    }
  })
})

describe('every other refusal', () => {
  it('is thrown exactly as before and moves nobody: a plain 401', async () => {
    const s = await setup()
    s.answer(401, { message: 'Unauthenticated.' })

    await assert.rejects(s.client.get('/x'), (error: unknown) => error instanceof s.ApiError && error.status === 401 && error.message === 'Unauthenticated.' && error.refusalCode === undefined)

    assert.deepEqual(s.moves.to, [])
    assert.ok(w.localStorage.getItem('userData'))
    assert.equal(w.sessionStorage.getItem(s.LOGIN_NOTICE_KEY), null)
  })

  it('and a 401 with another code (the two-step sign-in)', async () => {
    const s = await setup()
    s.answer(401, { message: 'Enter the code from your authenticator app.', two_factor_required: true, code: 'two_factor_required' })

    await assert.rejects(s.client.get('/x'), (error: unknown) => error instanceof s.ApiError && error.twoFactorRequired === true)

    assert.deepEqual(s.moves.to, [])
    assert.ok(w.localStorage.getItem('userData'))
  })

  it('and a plain 403', async () => {
    const s = await setup()
    s.answer(403, { status: 0, message: 'You do not have permission to perform this action.' })

    await assert.rejects(s.client.get('/x'), (error: unknown) => error instanceof s.ApiError && error.status === 403 && error.message === 'You do not have permission to perform this action.')

    assert.deepEqual(s.moves.to, [])
    assert.equal(w.sessionStorage.getItem(s.FORMER_NOTICE_KEY), null)
  })

  it('and a 403 with no sentence in it', async () => {
    const s = await setup()
    s.answer(403, { code: 'former_employee' })

    await assert.rejects(s.client.get('/x'), (error: unknown) => error instanceof s.ApiError && error.status === 403 && error.message.startsWith('API Error: 403') && error.refusalCode === undefined)

    assert.deepEqual(s.moves.to, [], 'with no sentence the answer is read as an ordinary refusal, as it was before')
  })

  it('and an answer that is not JSON at all', async () => {
    const s = await setup()
    globalThis.fetch = (async () => new Response('<html>Bad gateway</html>', { status: 502, statusText: 'Bad Gateway' })) as typeof fetch

    await assert.rejects(s.client.get('/x'), (error: unknown) => error instanceof s.ApiError && error.status === 502)

    assert.deepEqual(s.moves.to, [])
  })

  it('and a good answer is read as it always was', async () => {
    const s = await setup()
    s.answer(200, { status: 1, data: { ok: true } })

    assert.deepEqual(await s.client.get('/x'), { status: 1, data: { ok: true } })
    assert.deepEqual(s.moves.to, [])
  })
})
