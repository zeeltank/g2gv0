import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  FORMER_EMPLOYEE,
  FORMER_EMPLOYEE_FALLBACK,
  HOP_LIMIT,
  HOP_WINDOW_MS,
  LOGIN_SWITCHED_OFF,
  MY_HR_PATH,
  SESSION_ENDED,
  SWITCHED_OFF_FALLBACK,
  decideOnRefusal,
  isIdentityCall,
  isLoginCall,
  isLoginPath,
  isMyHrPath,
  isOpenPlace,
  nextHop,
  parseHops,
  pathOnly,
  sentenceOf,
  shouldGoToMyHr,
  shouldSignOut,
  signOutSentence,
  type Hops,
  type RefusalAction,
} from './exit-access'
import { FORMER_NOTICE_KEY, HOPS_KEY, LOGIN_NOTICE_KEY, reactToRefusal, type RefusalEnvironment } from './exit-access-actions'
import { CLEARED_ON_SIGN_OUT } from '../browser-storage'

/**
 * Exit closes the doors, in the browser: what to do for the two answers the server gives a person who has left, and what is left alone. The decision is a table; what is done about it
 * runs here against a fake page, so nothing touches a real browser or the network.
 */

describe('the two answers', () => {
  it('are the words the server uses', () => {
    assert.equal(LOGIN_SWITCHED_OFF, 'login_switched_off')
    assert.equal(FORMER_EMPLOYEE, 'former_employee')
    assert.equal(MY_HR_PATH, '/module/hrit-solutions/my-hr')
  })
})

describe('what to do for a status, a body and the call that was refused', () => {
  const TABLE: Array<[name: string, status: number, body: unknown, expected: RefusalAction, endpoint?: string]> = [
    ['a 401 that says the login is switched off signs the person out', 401, { status: 0, code: 'login_switched_off', message: 'x' }, 'signOut'],
    ['the same without a sentence still signs out', 401, { code: 'login_switched_off' }, 'signOut'],
    ['a 403 that says the person is a former employee shows the notice', 403, { status: 0, code: 'former_employee', message: 'x' }, 'showFormerEmployeeNotice'],
    ['the same without a sentence still shows the notice', 403, { code: 'former_employee' }, 'showFormerEmployeeNotice'],

    ['an ordinary 401 is left alone', 401, { message: 'Unauthenticated.' }, 'none'],
    ['a 401 with no body is left alone', 401, undefined, 'none'],
    ['a 401 with a null body is left alone', 401, null, 'none'],
    ['a 401 whose body is text is left alone', 401, 'login_switched_off', 'none'],
    ['a 401 whose body is a list is left alone', 401, ['login_switched_off'], 'none'],
    ['a 401 with another code is left alone', 401, { code: 'two_factor_required' }, 'none'],
    ['a 401 with the other answer’s code is left alone', 401, { code: 'former_employee' }, 'none'],
    ['a 401 whose code is not a word is left alone', 401, { code: 401 }, 'none'],
    ['a code is read exactly: capitals are another word', 401, { code: 'LOGIN_SWITCHED_OFF' }, 'none'],
    ['a code with a space around it is another word', 401, { code: ' login_switched_off' }, 'none'],

    ['an ordinary 403 is left alone', 403, { status: 0, message: 'You do not have permission to perform this action.' }, 'none'],
    ['a 403 with no body is left alone', 403, undefined, 'none'],
    ['a 403 with the other answer’s code is left alone', 403, { code: 'login_switched_off' }, 'none'],
    ['a 403 with another code is left alone', 403, { code: 'subject_not_allowed' }, 'none'],

    ['the code on a 422 is not the answer', 422, { code: 'login_switched_off' }, 'none'],
    ['the code on a 404 is not the answer', 404, { code: 'former_employee' }, 'none'],
    ['the code on a 500 is not the answer', 500, { code: 'former_employee' }, 'none'],
    ['the code on a 200 is not the answer', 200, { code: 'login_switched_off' }, 'none'],
    ['no status at all is not the answer', 0, { code: 'login_switched_off' }, 'none'],

    // The sign-out code is the answer from any call.
    ['a 401 with the sign-out code from any call signs out', 401, { code: 'login_switched_off', message: 'x' }, 'signOut', '/api/notifications'],
    ['and from the identity call', 401, { code: 'login_switched_off', message: 'x' }, 'signOut', '/api/account/me'],

    // A plain 401 on the identity call: the server deleted the person's sign-ins, so the session is gone.
    ['a plain 401 ("Invalid token", no code) on the identity call signs the person out', 401, { message: 'Invalid token' }, 'signOut', '/api/account/me'],
    ['the same with a query on the address', 401, { message: 'Invalid token' }, 'signOut', '/api/account/me?x=1'],
    ['the same when the call is named the way the API client names it', 401, { message: 'Invalid token' }, 'signOut', '/account/me'],
    ['the same when the whole address is given', 401, { message: 'Invalid token' }, 'signOut', 'https://erp.example/api/account/me?x=1'],
    ['the same with a trailing slash', 401, { message: 'Invalid token' }, 'signOut', '/api/account/me/'],
    ['the same with no body at all', 401, undefined, 'signOut', '/api/account/me'],
    ['the same with a body that is not an object', 401, 'Unauthenticated.', 'signOut', '/api/account/me'],
    ['the same with an empty body', 401, {}, 'signOut', '/api/account/me'],
    ['a 401 on the identity call is the session ending whatever else it says: nothing else answers 401 there', 401, { code: 'token_expired' }, 'signOut', '/api/account/me'],

    // ...and ONLY there.
    ['a plain 401 on any other call is left alone: a notification call', 401, { message: 'Invalid token' }, 'none', '/api/notifications'],
    ['a plain 401 on the unread count is left alone', 401, { message: 'Invalid token' }, 'none', '/api/notifications/unread-count'],
    ['a plain 401 on another account call is left alone', 401, { message: 'Invalid token' }, 'none', '/api/account/sessions'],
    ['a plain 401 on a call that only starts like the identity call is left alone', 401, { message: 'Invalid token' }, 'none', '/api/account/memo'],
    ['a plain 401 on a call under the identity call is left alone', 401, { message: 'Invalid token' }, 'none', '/api/account/me/extra'],
    ['a plain 401 on a connector is left alone: it answers 401 for its own reasons', 401, { message: 'Connect again.' }, 'none', '/api/connectors/google/status'],
    ['a plain 401 on a two-step sign-in step is left alone', 401, { message: 'Enter the code.', two_factor_required: true }, 'none', '/api/two-factor/challenge'],
    ['a plain 401 on the sign-in call is left alone', 401, { message: 'Invalid token' }, 'none', '/login'],
    ['a plain 401 with no call named is left alone', 401, { message: 'Invalid token' }, 'none', ''],
    ['a plain 401 on a call with the identity call in its query is left alone', 401, { message: 'Invalid token' }, 'none', '/api/x?next=/api/account/me'],

    // Only a 401 is the session ending.
    ['a 403 on the identity call is not the session ending', 403, { message: 'No.' }, 'none', '/api/account/me'],
    ['a 404 on the identity call is left alone', 404, { message: 'Not found.' }, 'none', '/api/account/me'],
    ['a 500 on the identity call is left alone', 500, { message: 'Broke.' }, 'none', '/api/account/me'],
    ['a 200 on the identity call is left alone', 200, { message: 'ok' }, 'none', '/api/account/me'],
    ['the former-employee answer on the identity call is still the notice', 403, { code: 'former_employee', message: 'x' }, 'showFormerEmployeeNotice', '/api/account/me'],
  ]

  for (const [name, status, body, expected, endpoint] of TABLE) {
    it(name, () => {
      assert.equal(decideOnRefusal(status, body, endpoint), expected)
    })
  }

  it('reads the status and the body alone, as before, when no call is named', () => {
    assert.equal(decideOnRefusal(401, { code: 'login_switched_off' }), 'signOut')
    assert.equal(decideOnRefusal(403, { code: 'former_employee' }), 'showFormerEmployeeNotice')
    assert.equal(decideOnRefusal(401, { message: 'Invalid token' }), 'none')
  })
})

describe('the sentence the sign-in page is opened with', () => {
  it('is the server’s own for the coded answer, trimmed', () => {
    assert.equal(signOutSentence({ message: '  Your login was switched off on 27 Jan 2027.  ', refusalCode: 'login_switched_off' }), 'Your login was switched off on 27 Jan 2027.')
  })

  it('is the fallback for the coded answer when the server sent no sentence', () => {
    assert.equal(signOutSentence({ message: '', refusalCode: 'login_switched_off' }), SWITCHED_OFF_FALLBACK)
    assert.equal(signOutSentence({ message: '   ', refusalCode: 'login_switched_off' }), SWITCHED_OFF_FALLBACK)
  })

  it('is SESSION_ENDED for a plain 401, whatever the server wrote: "Invalid token" is not a sentence for a person', () => {
    for (const message of ['Invalid token', 'Unauthenticated.', '', 'API Error: 401 Unauthorized']) {
      assert.equal(signOutSentence({ message }), SESSION_ENDED, message)
      assert.equal(signOutSentence({ message, refusalCode: 'token_expired' }), SESSION_ENDED, message)
    }
  })

  it('says SESSION_ENDED in the words the screen is given', () => {
    assert.equal(SESSION_ENDED, 'You have been signed out. Sign in again, or ask HR if you think this is a mistake.')
  })
})

describe('the identity call', () => {
  it('is "/account/me", however it is written down: with the API prefix, with a query, with a trailing slash, as a whole address', () => {
    for (const yes of ['/account/me', '/api/account/me', '/api/account/me?x=1', '/api/account/me/', '/account/me#top', 'https://erp.example/api/account/me', 'http://127.0.0.1:8000/api/account/me?x=1']) assert.equal(isIdentityCall(yes), true, yes)
  })

  it('is no other call, and no call that only looks like it', () => {
    for (const no of ['', '/', '/me', '/api/me', '/account', '/api/account', '/account/memo', '/api/account/memo', '/api/account/me/extra', '/api/account/sessions', '/api/accounts/me', '/x/api/account/me', '/api/x?next=/api/account/me', '/login']) assert.equal(isIdentityCall(no), false, no)
  })
})

describe('the server’s sentence', () => {
  it('is used as it is, trimmed, and the fallback stands in when there is none', () => {
    assert.equal(sentenceOf('  Your login is switched off.  ', 'fallback'), 'Your login is switched off.')
    for (const none of ['', '   ', undefined, null, 5, {}]) assert.equal(sentenceOf(none, 'fallback'), 'fallback')
  })

  it('has fallbacks in plain words, with no he or she', () => {
    for (const sentence of [SWITCHED_OFF_FALLBACK, FORMER_EMPLOYEE_FALLBACK, SESSION_ENDED]) {
      assert.doesNotMatch(sentence, /\b(he|she|his|her)\b/i)
      assert.doesNotMatch(sentence, /\b(api|token|endpoint|tenant|scheduler|sanctum)\b/i)
      assert.match(sentence, /\.$/)
    }
  })
})

describe('where the person is', () => {
  it('reads the page from an address without its query, its fragment or a closing slash', () => {
    const table: Array<[string, string]> = [
      ['/login', '/login'],
      ['/login/', '/login'],
      ['/login?redirect=%2Fdashboard', '/login'],
      ['/module/hrit-solutions/my-hr/#top', '/module/hrit-solutions/my-hr'],
      ['/', '/'],
      ['', '/'],
      ['/?x=1', '/'],
    ]
    for (const [address, page] of table) assert.equal(pathOnly(address), page, address)
  })

  it('reads the page from a whole address too, without its host', () => {
    const table: Array<[string, string]> = [
      ['https://erp.example/api/account/me?x=1', '/api/account/me'],
      ['http://127.0.0.1:8000/login/', '/login'],
      ['https://erp.example:8443/module/hrit-solutions/my-hr#top', '/module/hrit-solutions/my-hr'],
      ['https://erp.example', '/'],
      ['https://erp.example/', '/'],
      ['https://erp.example?x=1', '/'],
    ]
    for (const [address, page] of table) assert.equal(pathOnly(address), page, address)
  })

  it('knows the sign-in page and what is under it, and nothing that only starts with the same letters', () => {
    for (const yes of ['/login', '/login/', '/login?redirect=%2Fx', '/login/two-step']) assert.equal(isLoginPath(yes), true, yes)
    for (const no of ['/loginhistory', '/dashboard', '/module/login', '/', '']) assert.equal(isLoginPath(no), false, no)
  })

  it('knows the sign-in call, and not another call that starts with the same letters', () => {
    for (const yes of ['/login', '/login?x=1', '/login/']) assert.equal(isLoginCall(yes), true, yes)
    for (const no of ['/loginhistory', '/offboarding/cases', '/login/extra', '/account/login']) assert.equal(isLoginCall(no), false, no)
  })

  it('knows My HR and what is under it', () => {
    for (const yes of [MY_HR_PATH, `${MY_HR_PATH}/`, `${MY_HR_PATH}?tab=pay`, `${MY_HR_PATH}/payslips`]) assert.equal(isMyHrPath(yes), true, yes)
    for (const no of ['/module/hrit-solutions', '/module/hrit-solutions/my-hr-other', '/dashboard', '/login']) assert.equal(isMyHrPath(no), false, no)
  })
})

describe('whether to sign out, so that it never loops', () => {
  const elsewhere = { endpoint: '/offboarding/cases', path: '/dashboard', hasSession: true }

  it('signs out for a call of any other screen, with a session to end', () => {
    assert.equal(shouldSignOut(elsewhere), true)
  })

  it('does not sign out for the sign-in call itself', () => {
    assert.equal(shouldSignOut({ ...elsewhere, endpoint: '/login' }), false)
  })

  it('does not sign out while the sign-in page is open', () => {
    assert.equal(shouldSignOut({ ...elsewhere, path: '/login' }), false)
    assert.equal(shouldSignOut({ ...elsewhere, path: '/login?redirect=%2Fdashboard' }), false)
  })

  it('does not sign out when there is no session left to end (a second answer to a call already in the air)', () => {
    assert.equal(shouldSignOut({ ...elsewhere, hasSession: false }), false)
  })
})

describe('whether to go to My HR, so that it never loops', () => {
  it('goes from any other page', () => {
    for (const path of ['/dashboard', '/module/hrit-solutions/leave-management/leave-requests', '/', '/organization']) assert.equal(shouldGoToMyHr({ path }), true, path)
  })

  it('stays where it is when the person is already on My HR', () => {
    for (const path of [MY_HR_PATH, `${MY_HR_PATH}/`, `${MY_HR_PATH}?x=1`]) assert.equal(shouldGoToMyHr({ path }), false, path)
  })

  it('goes from the document library and its newer page too: the server does not keep the library open (its own calls are refused), so a refused call there sends the person to My HR', () => {
    for (const path of ['/documents', '/documents/', '/documents?folder=3', '/documents/12', '/documents_new', '/documents_new/', '/documents_new/12?x=1']) assert.equal(shouldGoToMyHr({ path }), true, path)
  })

  it('knows the one page the server keeps open to a person who has left, My HR and what is under it, and no page that only starts with the same letters', () => {
    for (const yes of [MY_HR_PATH, `${MY_HR_PATH}/`, `${MY_HR_PATH}?tab=pay`, `${MY_HR_PATH}/payslips`]) assert.equal(isOpenPlace(yes), true, yes)
    for (const no of ['/documents', '/documents/', '/documents?folder=3', '/documents_new', '/documents_new/x', '/document-templates', '/documentsX', '/dashboard', '/', '/login', '/module/hrit-solutions', '/module/hrit-solutions/my-hr-other', '/module/crm/documents', '/organization']) assert.equal(isOpenPlace(no), false, no)
  })

  it('has no other open place than My HR: the library is not one', () => {
    assert.equal(isOpenPlace('/documents'), false)
    assert.equal(shouldGoToMyHr({ path: '/documents' }), true)
    assert.equal(isOpenPlace(MY_HR_PATH), true)
    assert.equal(shouldGoToMyHr({ path: MY_HR_PATH }), false)
  })
})

describe('how often the browser may go to My HR, so that it never goes round in circles', () => {
  it('lets the first departures through and stops the one after the limit, inside the window', () => {
    let hops: Hops | null = null
    const verdicts: boolean[] = []

    for (let attempt = 0; attempt < HOP_LIMIT + 2; attempt += 1) {
      const next = nextHop(hops, 1_000_000 + attempt * 1_000)
      verdicts.push(next.allowed)
      hops = next.hops
    }

    assert.deepEqual(verdicts, [...Array(HOP_LIMIT).fill(true), false, false])
    assert.equal(hops?.count, HOP_LIMIT + 2, 'the count keeps going while the run lasts')
  })

  it('starts a new run once the window has passed, however long the last run was', () => {
    const run: Hops = { count: HOP_LIMIT + 5, since: 1_000_000 }
    const later = nextHop(run, 1_000_000 + HOP_WINDOW_MS + 1)

    assert.equal(later.allowed, true)
    assert.deepEqual(later.hops, { count: 1, since: 1_000_000 + HOP_WINDOW_MS + 1 })
  })

  it('counts a departure exactly at the end of the window as still the same run', () => {
    const run: Hops = { count: HOP_LIMIT, since: 1_000_000 }

    assert.equal(nextHop(run, 1_000_000 + HOP_WINDOW_MS).allowed, false)
  })

  it('starts a new run when nothing was kept, and when the clock went backwards', () => {
    assert.deepEqual(nextHop(null, 5_000), { allowed: true, hops: { count: 1, since: 5_000 } })
    assert.deepEqual(nextHop({ count: HOP_LIMIT, since: 9_000 }, 5_000), { allowed: true, hops: { count: 1, since: 5_000 } })
  })

  it('keeps the time the run began, not the time of the last departure, so a slow loop is still caught', () => {
    const first = nextHop(null, 1_000)
    const second = nextHop(first.hops, 4_000)

    assert.equal(second.hops.since, 1_000)
  })

  it('reads what was kept, and nothing that is not a run', () => {
    assert.deepEqual(parseHops('{"count":2,"since":1700000000000}'), { count: 2, since: 1700000000000 })
    for (const odd of ['', 'x', 'null', '[]', '{}', '{"count":0,"since":1}', '{"count":1.5,"since":1}', '{"count":"2","since":1}', '{"count":2}', '{"count":2,"since":"now"}', '{"count":-1,"since":1}']) {
      assert.equal(parseHops(odd), null, odd)
    }
  })

  it('is kept in a place the sign-out sweep clears, so the next person at this browser starts from nothing', () => {
    assert.ok(CLEARED_ON_SIGN_OUT.map((entry) => entry.key).includes(HOPS_KEY))
  })
})

/** A page that only writes down what was done to it. */
function fakePage(over: Partial<{ path: string; hasSession: boolean; mayHop: boolean }> = {}) {
  const log: string[] = []
  const env: RefusalEnvironment = {
    path: () => over.path ?? '/dashboard',
    hasSession: () => over.hasSession ?? true,
    endSession: () => { log.push('endSession') },
    rememberLoginNotice: (message) => { log.push(`login-notice:${message}`) },
    rememberFormerNotice: (message) => { log.push(`former-notice:${message}`) },
    allowHop: () => { log.push('hop-counted'); return over.mayHop ?? true },
    go: (to) => { log.push(`go:${to}`) },
  }

  return { env, log }
}

describe('reacting to a refused request', () => {
  it('signs out, keeps the server’s sentence for the sign-in page AFTER the sweep, and goes there', () => {
    const page = fakePage()
    const done = reactToRefusal({ status: 401, message: 'Your login was switched off on 27 Jan 2027.', refusalCode: 'login_switched_off' }, '/offboarding/cases', page.env)

    assert.equal(done, 'signOut')
    assert.deepEqual(page.log, ['endSession', 'login-notice:Your login was switched off on 27 Jan 2027.', 'go:/login'])
  })

  it('says its own sentence when the server sent none', () => {
    const page = fakePage()
    reactToRefusal({ status: 401, message: '', refusalCode: 'login_switched_off' }, '/x', page.env)

    assert.deepEqual(page.log, ['endSession', `login-notice:${SWITCHED_OFF_FALLBACK}`, 'go:/login'])
  })

  it('does nothing for the sign-in call, for the sign-in page, and with no session', () => {
    const failure = { status: 401, message: 'Your login is switched off.', refusalCode: 'login_switched_off' }

    for (const [name, page, endpoint] of [
      ['the sign-in call', fakePage(), '/login'],
      ['the sign-in page', fakePage({ path: '/login' }), '/x'],
      ['no session', fakePage({ hasSession: false }), '/x'],
    ] as const) {
      assert.equal(reactToRefusal(failure, endpoint, page.env), 'none', name)
      assert.deepEqual(page.log, [], name)
    }
  })

  it('signs out for a plain 401 on the identity call, keeps SESSION_ENDED (never the server’s "Invalid token") for the sign-in page AFTER the sweep, and goes there', () => {
    for (const endpoint of ['/api/account/me', '/api/account/me?x=1', '/account/me']) {
      const page = fakePage()
      const done = reactToRefusal({ status: 401, message: 'Invalid token' }, endpoint, page.env)

      assert.equal(done, 'signOut', endpoint)
      assert.deepEqual(page.log, ['endSession', `login-notice:${SESSION_ENDED}`, 'go:/login'], endpoint)
    }
  })

  it('keeps the server’s own sentence when the coded answer comes from the identity call', () => {
    const page = fakePage()
    reactToRefusal({ status: 401, message: 'Your login was switched off on 27 Jan 2027.', refusalCode: 'login_switched_off' }, '/api/account/me', page.env)

    assert.deepEqual(page.log, ['endSession', 'login-notice:Your login was switched off on 27 Jan 2027.', 'go:/login'])
  })

  it('does nothing for a plain 401 on the identity call when there is no session to end, when the sign-in page is open, and for the sign-in call', () => {
    const failure = { status: 401, message: 'Invalid token' }

    for (const [name, page, endpoint] of [
      ['no session', fakePage({ hasSession: false }), '/api/account/me'],
      ['the sign-in page', fakePage({ path: '/login' }), '/api/account/me'],
      ['the sign-in page with a query', fakePage({ path: '/login?redirect=%2Fdashboard' }), '/api/account/me'],
      ['the sign-in call', fakePage(), '/login'],
    ] as const) {
      assert.equal(reactToRefusal(failure, endpoint, page.env), 'none', name)
      assert.deepEqual(page.log, [], name)
    }
  })

  it('does nothing at all for a plain 401 from any other call', () => {
    for (const endpoint of ['/api/notifications', '/api/notifications/unread-count', '/api/account/sessions', '/api/account/memo', '/api/connectors/google/status', '/api/two-factor/challenge', '/offboarding/cases', '']) {
      const page = fakePage()

      assert.equal(reactToRefusal({ status: 401, message: 'Invalid token' }, endpoint, page.env), 'none', endpoint)
      assert.deepEqual(page.log, [], endpoint)
    }
  })

  it('keeps the server’s sentence for My HR and goes there from another page', () => {
    const page = fakePage()
    const done = reactToRefusal({ status: 403, message: 'Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.', refusalCode: 'former_employee' }, '/tasks', page.env)

    assert.equal(done, 'showFormerEmployeeNotice')
    assert.deepEqual(page.log, ['former-notice:Your last working day was 18 Dec 2026. You can still open your payslips and documents until 17 Jan 2027.', 'hop-counted', `go:${MY_HR_PATH}`])
  })

  it('keeps the sentence and stays put when the person is already on My HR, and counts no departure', () => {
    const page = fakePage({ path: MY_HR_PATH })
    reactToRefusal({ status: 403, message: 'Your last working day was 18 Dec 2026.', refusalCode: 'former_employee' }, '/me/summary', page.env)

    assert.deepEqual(page.log, ['former-notice:Your last working day was 18 Dec 2026.'])
  })

  it('keeps the sentence and goes to My HR from the document library and its newer page, as from any other screen (the server keeps neither open)', () => {
    for (const path of ['/documents', '/documents?folder=3', '/documents_new']) {
      const page = fakePage({ path })
      const done = reactToRefusal({ status: 403, message: 'Your last working day was 18 Dec 2026.', refusalCode: 'former_employee' }, '/documents/folders/tree', page.env)

      assert.equal(done, 'showFormerEmployeeNotice')
      assert.deepEqual(page.log, ['former-notice:Your last working day was 18 Dec 2026.', 'hop-counted', `go:${MY_HR_PATH}`], path)
    }
  })

  it('goes from every other page, once, to My HR, and from My HR or anything under it it goes nowhere: two pages cannot send the person to each other', () => {
    const from = (path: string) => {
      const page = fakePage({ path })
      reactToRefusal({ status: 403, message: 'x', refusalCode: 'former_employee' }, '/x', page.env)

      return page.log.filter((entry) => entry.startsWith('go:'))
    }

    for (const path of ['/dashboard', '/organization', '/module/hrit-solutions/leave-management/leave-requests', '/document-templates', '/documents', '/documents_new']) assert.deepEqual(from(path), [`go:${MY_HR_PATH}`], path)
    assert.deepEqual(from(MY_HR_PATH), [], 'My HR sends nobody anywhere')
    assert.deepEqual(from(`${MY_HR_PATH}/payslips`), [], 'nor does a page under My HR')
  })

  it('keeps the sentence but does not go when the browser has just gone to My HR too often (a page that sends the person straight back)', () => {
    const page = fakePage({ mayHop: false })
    const done = reactToRefusal({ status: 403, message: 'Your last working day was 18 Dec 2026.', refusalCode: 'former_employee' }, '/tasks', page.env)

    assert.equal(done, 'showFormerEmployeeNotice')
    assert.deepEqual(page.log, ['former-notice:Your last working day was 18 Dec 2026.', 'hop-counted'])
  })

  it('says its own sentence when the server sent none', () => {
    const page = fakePage()
    reactToRefusal({ status: 403, message: ' ', refusalCode: 'former_employee' }, '/x', page.env)

    assert.deepEqual(page.log, [`former-notice:${FORMER_EMPLOYEE_FALLBACK}`, 'hop-counted', `go:${MY_HR_PATH}`])
  })

  it('does nothing at all for every other answer', () => {
    const others = [
      { status: 401, message: 'Unauthenticated.' },
      { status: 401, message: 'Enter the code.', refusalCode: 'two_factor_required' },
      { status: 403, message: 'You do not have permission to perform this action.' },
      { status: 403, message: 'No.', refusalCode: 'login_switched_off' },
      { status: 422, message: 'The last working day has not passed yet.', refusalCode: 'former_employee' },
      { status: 500, message: 'Something broke.' },
    ]
    for (const failure of others) {
      const page = fakePage()
      assert.equal(reactToRefusal(failure, '/x', page.env), 'none', JSON.stringify(failure))
      assert.deepEqual(page.log, [], JSON.stringify(failure))
    }
  })
})

describe('the two sentences kept in the tab', () => {
  it('are in the sign-out sweep, so the next person at this browser never reads them', () => {
    const swept = CLEARED_ON_SIGN_OUT.map((entry) => entry.key)

    assert.ok(swept.includes(LOGIN_NOTICE_KEY), 'the sign-in page’s sentence')
    assert.ok(swept.includes(FORMER_NOTICE_KEY), 'the My HR sentence')
  })
})
