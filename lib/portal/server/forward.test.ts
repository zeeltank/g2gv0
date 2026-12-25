/* The portal proxy against a stand-in backend: what goes out, what comes back, and what never reaches the browser. */
import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it } from 'node:test'
import { NextRequest } from 'next/server'
import { forwardPortalRequest, portalApiUrl } from './forward'

type Sent = { url: string; method: string; headers: Headers; body: string }

const realFetch = globalThis.fetch
let sent: Sent[] = []
let answer: () => Response | Promise<Response>

beforeEach(() => {
  sent = []
  answer = () => Response.json({ status: 1, data: {} })
  process.env.PORTAL_API_URL = 'https://backend.test'
  globalThis.fetch = (async (input: string | URL | Request, init: RequestInit = {}) => {
    const body = init.body ? new TextDecoder().decode(init.body as Uint8Array) : ''
    sent.push({ url: String(input), method: init.method ?? 'GET', headers: new Headers(init.headers), body })
    return answer()
  }) as typeof fetch
})

afterEach(() => {
  globalThis.fetch = realFetch
  delete process.env.PORTAL_API_URL
})

interface Options {
  method?: 'GET' | 'POST'
  session?: string
  origin?: string | null
  headers?: Record<string, string>
  body?: BodyInit
}

function call(path: string, { method = 'GET', session, origin, headers, body }: Options = {}) {
  const all = new Headers(headers)
  all.set('host', 'portal.test')
  if (session) all.set('cookie', `portal_session=${session}`)
  if (method === 'POST' && origin !== null) all.set('origin', origin ?? 'http://portal.test')
  const request = new NextRequest(`http://portal.test/api/portal/${path}`, { method, headers: all, body })
  return forwardPortalRequest(request, path.split('?')[0].split('/'))
}

const cookieOf = (response: Response) => response.headers.get('set-cookie') ?? ''

describe('what may be asked', () => {
  it('forwards only the listed calls', async () => {
    for (const path of ['users', 'tickets/../me', 'me/extra', 'invoices/1/pdf/../../x']) {
      assert.equal((await call(path, { session: 'abc' })).status, 404, path)
    }
    assert.equal(sent.length, 0)
  })

  it('refuses a write that did not come from this site', async () => {
    for (const origin of ['https://evil.test', 'null', null]) {
      const response = await call('auth/login', { method: 'POST', origin, body: '{}' })
      assert.equal(response.status, 403, String(origin))
    }
    assert.equal(sent.length, 0)
  })

  it('does not ask the backend anything without a session', async () => {
    const response = await call('me')
    assert.equal(response.status, 401)
    assert.equal(sent.length, 0)
  })
})

describe('the session token', () => {
  it('goes into an httpOnly cookie at sign-in and is removed from the answer', async () => {
    answer = () => Response.json({ status: 1, data: { token: 'secret-token', expiresAt: '2027-01-01', me: { contact: {} } } })
    const response = await call('auth/login', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: '{"login":"someone@example.test","password":"x"}',
    })
    const text = await response.text()
    assert.equal(response.status, 200)
    assert.ok(!text.includes('secret-token'))
    assert.ok(text.includes('expiresAt'))
    assert.match(cookieOf(response), /portal_session=secret-token/)
    assert.match(cookieOf(response), /HttpOnly/i)
    assert.match(cookieOf(response), /SameSite=lax/i)
    assert.match(cookieOf(response), /Path=\//i)
    assert.equal(sent[0].url, 'https://backend.test/api/portal/auth/login')
    assert.equal(sent[0].headers.get('authorization'), null)
    assert.match(sent[0].body, /someone@example\.test/)
  })

  it('keeps the account-choice token, which signs nobody in', async () => {
    answer = () => Response.json({ status: 1, data: { chooseToken: 'pick-one', choices: [] } })
    const response = await call('auth/login', { method: 'POST', body: '{}' })
    assert.match(await response.text(), /pick-one/)
    assert.equal(cookieOf(response), '')
  })

  it('is sent to the backend as a Bearer token', async () => {
    const response = await call('tickets?status=open', { session: 'abc' })
    assert.equal(response.status, 200)
    assert.equal(sent[0].headers.get('authorization'), 'Bearer abc')
    assert.equal(sent[0].url, 'https://backend.test/api/portal/tickets?status=open')
  })

  it('is forgotten when the backend answers 401', async () => {
    answer = () => Response.json({ status: 0, message: 'Unauthenticated.' }, { status: 401 })
    const response = await call('me', { session: 'old' })
    assert.equal(response.status, 401)
    assert.match(cookieOf(response), /portal_session=;.*Max-Age=0/i)
  })

  it('is not thrown away by a wrong password on the sign-in screen', async () => {
    answer = () => Response.json({ status: 0, message: 'Wrong details.' }, { status: 401 })
    const response = await call('auth/login', { method: 'POST', body: '{}' })
    assert.equal(response.status, 401)
    assert.match(await response.text(), /Wrong details/)
    assert.equal(cookieOf(response), '')
  })

  it('is forgotten after a changed password, and kept after a refused one', async () => {
    answer = () => Response.json({ status: 0, message: 'Your current password is not correct.' }, { status: 422 })
    const refused = await call('auth/password', { method: 'POST', session: 'abc', body: '{}' })
    assert.equal(refused.status, 422)
    assert.equal(cookieOf(refused), '')

    answer = () => Response.json({ status: 1, message: 'Your password was changed. Please sign in again.' })
    const changed = await call('auth/password', { method: 'POST', session: 'abc', body: '{}' })
    assert.equal(changed.status, 200)
    assert.match(cookieOf(changed), /Max-Age=0/i)
  })

  it('is forgotten on sign out even when the backend cannot be reached', async () => {
    answer = () => Promise.reject(new Error('down'))
    const response = await call('auth/logout', { method: 'POST', session: 'abc', body: '{}' })
    assert.equal(response.status, 200)
    assert.match(cookieOf(response), /Max-Age=0/i)
  })
})

describe('files', () => {
  it('passes a download on with its name, unable to run in the page', async () => {
    answer = () =>
      new Response('%PDF-1.7', {
        headers: { 'content-type': 'application/pdf', 'content-disposition': 'attachment; filename="INV-7.pdf"' },
      })
    const response = await call('invoices/7/pdf', { session: 'abc' })
    assert.equal(response.status, 200)
    assert.equal(response.headers.get('content-disposition'), 'attachment; filename="INV-7.pdf"')
    assert.equal(response.headers.get('x-content-type-options'), 'nosniff')
    assert.match(response.headers.get('content-security-policy') ?? '', /sandbox/)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    assert.equal(await response.text(), '%PDF-1.7')
  })

  it('brings the browser back to the page when a download fails or the session has ended', async () => {
    const browser = { accept: 'text/html,application/xhtml+xml' }
    answer = () => Response.json({ status: 0, message: 'Not found.' }, { status: 404 })
    const missing = await call('invoices/7/pdf', { session: 'abc', headers: browser })
    assert.equal(missing.status, 303)
    assert.equal(missing.headers.get('location'), '/portal/billing/invoices/7?download=failed')

    answer = () => new Response(null, { status: 401 })
    const ended = await call('tickets/3/files/9', { session: 'old', headers: browser })
    assert.equal(ended.status, 303)
    assert.equal(ended.headers.get('location'), '/portal/login?next=%2Fportal%2Fsupport%2F3&reason=ended')
    assert.match(cookieOf(ended), /Max-Age=0/i)
  })

  it('forwards an upload as the browser built it', async () => {
    const form = new FormData()
    form.set('subject', 'Cannot sign in')
    form.append('files[]', new File(['hello'], 'note.txt', { type: 'text/plain' }))
    const response = await call('tickets', { method: 'POST', session: 'abc', body: form })
    assert.equal(response.status, 200)
    assert.match(sent[0].headers.get('content-type') ?? '', /^multipart\/form-data; boundary=/)
    assert.match(sent[0].body, /name="subject"\r\n\r\nCannot sign in/)
    assert.match(sent[0].body, /filename="note\.txt"/)
  })

  it('refuses a body that is too large before it reaches the backend', async () => {
    const response = await call('auth/forgot', { method: 'POST', body: 'x'.repeat(70 * 1024) })
    assert.equal(response.status, 413)
    assert.equal(sent.length, 0)
  })
})

describe('the backend address and its mistakes', () => {
  it('uses PORTAL_API_URL first, with or without /api', () => {
    for (const value of ['https://a.test', 'https://a.test/api/', 'https://a.test/']) {
      process.env.PORTAL_API_URL = value
      assert.equal(portalApiUrl(), 'https://a.test/api/portal', value)
    }
  })

  it('never passes an error page on to the browser', async () => {
    answer = () => new Response('<html><body>SQLSTATE at /var/www</body></html>', { status: 500, headers: { 'content-type': 'text/html' } })
    const response = await call('me', { session: 'abc' })
    assert.equal(response.status, 500)
    const text = await response.text()
    assert.ok(!text.includes('<html') && !text.includes('SQLSTATE'))
  })
})
