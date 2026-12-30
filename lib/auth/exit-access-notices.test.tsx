import assert from 'node:assert/strict'
import { afterEach, beforeEach, describe, it, mock } from 'node:test'
import { disposeAll, kit, w } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import { textOf } from '../fields/dom-helpers'

/**
 * The two sentences a person who has left is shown (exit closes the doors): the reason on the sign-in page, and the notice at the top of My HR. Real components in a fake browser; the
 * sentences are kept in the tab as the browser keeps them, and My HR's own calls are replaced by a fake that answers from a script.
 */

const SESSION_ENDED = 'You have been signed out. Sign in again, or ask HR if you think this is a mistake.'
const SWITCHED_OFF = 'Your login was switched off on 27 Jan 2027. Ask HR if you think this is a mistake.'
const FORMER = 'Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.'
const SESSION = { token: 'test-session-token', user_id: 7, sub_institute_id: 6, syear: 2026 }

const noop = () => undefined

async function authWrap(k: Awaited<ReturnType<typeof kit>>, element: unknown, authenticated = true) {
  const { AuthContext } = await import('../../components/auth/gtg-auth')
  const value = {
    user: authenticated ? { id: '7', email: 'asha@example.test', name: 'Asha Patel', role: 'employee' } : null,
    isAuthenticated: authenticated,
    isLoading: false,
    login: async () => undefined,
    logout: noop,
    switchRole: noop,
    applySwitchedSession: noop,
  }

  return k.h(AuthContext.Provider, { value }, element)
}

beforeEach(() => {
  w.localStorage.clear()
  w.sessionStorage.clear()
  w.localStorage.setItem('userData', JSON.stringify(SESSION))
})

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

describe('the reason on the sign-in page', () => {
  it('draws nothing when the page was opened the ordinary way', async () => {
    const k = await kit()
    const { SwitchedOffNotice } = await import('../../components/auth/login/switched-off-notice')
    await k.render(k.h(SwitchedOffNotice))

    assert.equal(k.all('[role="status"]').length, 0)
    assert.equal(textOf(k.w.document.body), '')
  })

  it('shows the server’s sentence as a calm note, not an error, when the server switched the login off', async () => {
    w.sessionStorage.setItem('gtg-login-notice', SWITCHED_OFF)
    const k = await kit()
    const { SwitchedOffNotice } = await import('../../components/auth/login/switched-off-notice')
    await k.render(k.h(SwitchedOffNotice))

    const note = k.one('[role="status"]')
    assert.ok(note, 'there is a note')
    assert.equal(textOf(note), SWITCHED_OFF)
    assert.equal(k.all('[role="alert"]').length, 0, 'it is not announced as an error')
  })

  it('shows the sentence of its own, SESSION_ENDED, when that is what was kept (the session ended and the server gave no sentence a person could read)', async () => {
    w.sessionStorage.setItem('gtg-login-notice', SESSION_ENDED)
    const k = await kit()
    const { SwitchedOffNotice } = await import('../../components/auth/login/switched-off-notice')
    await k.render(k.h(SwitchedOffNotice))

    assert.equal(textOf(k.one('[role="status"]')), 'You have been signed out. Sign in again, or ask HR if you think this is a mistake.')
    assert.equal(k.all('[role="alert"]').length, 0, 'it is not announced as an error')
  })

  it('shows SESSION_ENDED, and never the server’s "Invalid token", after the identity call is answered with a plain 401', async () => {
    const k = await kit()
    const { SwitchedOffNotice } = await import('../../components/auth/login/switched-off-notice')
    const { browserEnvironment } = await import('./exit-access-actions')
    const { ApiClient } = await import('../../services/core/api-client')
    const moves: string[] = []
    mock.method(browserEnvironment, 'path', () => '/dashboard')
    mock.method(browserEnvironment, 'go', (to: string) => { moves.push(to) })
    const original = globalThis.fetch
    globalThis.fetch = (async () => new Response(JSON.stringify({ message: 'Invalid token' }), { status: 401, headers: { 'Content-Type': 'application/json' } })) as typeof fetch

    try {
      await assert.rejects(new ApiClient('http://erp.invalid/api').get('/account/me'))
    } finally {
      globalThis.fetch = original
    }
    await k.render(k.h(SwitchedOffNotice))

    assert.deepEqual(moves, ['/login'], 'sent to the sign-in page')
    assert.equal(w.localStorage.getItem('userData'), null, 'signed out')
    assert.equal(textOf(k.one('[role="status"]')), SESSION_ENDED)
    assert.doesNotMatch(textOf(k.w.document.body), /Invalid token/)
  })

  it('is on the real sign-in page, above the form', async () => {
    w.localStorage.clear()
    w.sessionStorage.setItem('gtg-login-notice', SWITCHED_OFF)
    // The picture panel of the sign-in page watches itself scroll into view; the fake browser has no such observer.
    ;(globalThis as unknown as { IntersectionObserver: unknown }).IntersectionObserver = class { observe() {} unobserve() {} disconnect() {} }
    const k = await kit()
    const router = await routerHarness('', '/login')
    const { LoginPage } = await import('../../components/auth/login-page')
    await k.render(router.wrap(await authWrap(k, k.h(LoginPage), false) as never))
    await k.tick(20)

    const body = textOf(k.w.document.body)
    assert.match(body, /Sign in/)
    assert.ok(body.includes(SWITCHED_OFF), 'the sentence is on the page')
    assert.ok(body.indexOf(SWITCHED_OFF) < body.indexOf('Forgot'), 'above the form')
  })
})

describe('the notice at the top of My HR', () => {
  it('draws nothing for a person who has not left', async () => {
    const k = await kit()
    const { FormerEmployeeNotice } = await import('../../components/domain/hrms/hrit/my-hr/components/FormerEmployeeNotice')
    await k.render(k.h(FormerEmployeeNotice))

    assert.equal(k.all('[role="status"]').length, 0)
  })

  it('shows the server’s sentence for a person who has', async () => {
    w.sessionStorage.setItem('gtg-former-employee-notice', FORMER)
    const k = await kit()
    const { FormerEmployeeNotice } = await import('../../components/domain/hrms/hrit/my-hr/components/FormerEmployeeNotice')
    await k.render(k.h(FormerEmployeeNotice))

    assert.equal(textOf(k.one('[role="status"]')), FORMER)
  })

  it('says the sentence that a refused call of the document library kept, once the person has been sent to My HR (the library is not kept open)', async () => {
    const k = await kit()
    const { FormerEmployeeNotice } = await import('../../components/domain/hrms/hrit/my-hr/components/FormerEmployeeNotice')
    const { browserEnvironment, reactToRefusal } = await import('./exit-access-actions')
    const moves: string[] = []
    mock.method(browserEnvironment, 'path', () => '/documents')
    mock.method(browserEnvironment, 'go', (to: string) => { moves.push(to) })

    reactToRefusal({ status: 403, message: FORMER, refusalCode: 'former_employee' }, '/documents/folders/tree')
    await k.render(k.h(FormerEmployeeNotice))

    assert.deepEqual(moves, ['/module/hrit-solutions/my-hr'], 'sent to My HR')
    assert.equal(textOf(k.one('[role="status"]')), FORMER, 'and My HR says why')
  })

  it('appears at once when a call of My HR itself is refused while the page is open', async () => {
    const k = await kit()
    const { FormerEmployeeNotice } = await import('../../components/domain/hrms/hrit/my-hr/components/FormerEmployeeNotice')
    const { browserEnvironment } = await import('./exit-access-actions')
    await k.render(k.h(FormerEmployeeNotice))
    assert.equal(k.all('[role="status"]').length, 0)

    await k.act(async () => { browserEnvironment.rememberFormerNotice(FORMER) })

    assert.equal(textOf(k.one('[role="status"]')), FORMER)
  })
})

describe('the My HR page', () => {
  async function openPage({ summary }: { summary: 'ok' | 'fails' }) {
    const k = await kit()
    const router = await routerHarness('', '/module/hrit-solutions/my-hr')
    const { myHrService } = await import('../../services/hrms/my-hr')
    mock.method(myHrService, 'getSummary', async () => {
      if (summary === 'fails') throw new Error('Could not reach the server.')
      return { status: 1, data: { year: 2026, leave_balances: [], pending_leave: 0, awaiting: [], latest_payslip: null, salary_structure_years: [] } }
    })
    mock.method(myHrService, 'getPayslips', async () => ({ status: 1, data: [] }))
    mock.method(myHrService, 'getPayBreakdown', async () => ({ status: 1, data: { months: [], years: [] } }))
    // A person who has left also gets "Documents filed for you" on this page: its one read is answered here, so that this page never reaches for a network (lib/hrms/filed-documents-page.test.tsx pins the card).
    const { accountService } = await import('../../services/account')
    mock.method(accountService, 'documents', async () => ({ status: 200, data: [], document_types: { personnel: {}, organization: {} } }))

    const MyHrPage = (await import('../../components/domain/hrms/hrit/my-hr/page')).default
    await k.render(router.wrap(await authWrap(k, k.h(MyHrPage)) as never))
    await k.tick(30)

    return k
  }

  it('says why everything else is closed, above the page, for a person who has left', async () => {
    w.sessionStorage.setItem('gtg-former-employee-notice', FORMER)
    const k = await openPage({ summary: 'ok' })

    const body = textOf(k.w.document.body)
    assert.ok(body.includes(FORMER), 'the sentence is on the page')
    assert.match(body, /My HR/, 'and so is the page')
    assert.ok(body.indexOf(FORMER) < body.indexOf('Your leave, your pay and your documents'), 'above the page’s own heading')
    assert.equal(k.all('[role="status"]').length >= 1, true)
  })

  it('says it when the page itself could not be loaded, which is when it is needed most', async () => {
    w.sessionStorage.setItem('gtg-former-employee-notice', FORMER)
    const k = await openPage({ summary: 'fails' })

    const body = textOf(k.w.document.body)
    assert.match(body, /Unable to load My HR/)
    assert.ok(body.includes(FORMER))
  })

  it('is exactly as it was for a person who has not left', async () => {
    const k = await openPage({ summary: 'ok' })

    const body = textOf(k.w.document.body)
    assert.match(body, /Your leave, your pay and your documents/)
    assert.doesNotMatch(body, /last working day/)
  })
})
