/**
 * HR OPENS A CANDIDATE'S RESUME (Talent interviewer programme, wave 4, slice S8b front end, 28 Dec 2026).
 *
 * Every screen that opened a stored resume address now asks the server for a short-lived signed one first (GET talent/applications/{id}/resume-link: `{status: 1, data: {url, expires_at,
 * file_name}}`, 404 "The resume could not be opened. It may not be on file." or 404 "Application not found.") and opens THAT in a new tab. The real helper
 * (components/domain/talent/recruitment/open-application-resume.ts), the real service call and the three real screens that use it (the candidate drawer, the Candidates row menu and the
 * candidate profile) run in a fake browser with only `fetch` and `window.open` replaced: what goes out on the wire and where the new tab is sent are read from the calls themselves.
 *
 * Pinned:
 *   - the tab is opened INSIDE the press (blank, cut off from the page), before the server has answered, and the signed address is what the tab is sent to; the stored address is not touched;
 *   - when the call fails for any reason (the older server's 404 "no such route", the server's own 404s, a refusal, a server error, a dropped connection, an answer that is not a web address) the tab
 *     is sent to the STORED address, exactly as these screens always opened it;
 *   - when there is neither, the empty tab is CLOSED again and ONE plain sentence is said, never the older server's words and never an address;
 *   - only a web address (http or https) is ever opened, signed or stored; an application with no usable number asks nothing;
 *   - a refused tab, and a tab the person closed, are told apart; the address is never kept on the page; a press that is still being answered holds the buttons (no second tab, no second ask);
 *   - "Download Resume" asks the same way and saves a file instead of opening a tab;
 *   - the three screens: each button of each screen, the signed address, the fallback, the sentence beside the right button;
 *   - no screen opens `resume_path` straight any more (a scan of the three files).
 *
 * Everything comes in through `require`, like lib/talent/candidate-report.test.tsx (one copy of the auth context and the query library with the harness).
 */
/* eslint-disable @typescript-eslint/no-require-imports -- see above */
import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, it } from 'node:test'
import { absent, cleanup, harness, waitFor } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'
import { textOf } from '../fields/dom-helpers'
import type { Kit } from '../fields/dom-helpers'
import { failure, ok } from './my-talent-kit'
import { fakeBulkBackend, KAVYA, RAVI, TARA, mountScreen, type AppRow } from './recruitment-bulk-kit'

const restores: Array<() => void> = []

afterEach(async () => {
  for (const restore of restores.splice(0)) restore()
  await cleanup()
})

const APPLICATION = 5
const STORED = 'https://store.example.test/public/hp_resume/resume_6_Meera_K_Shah_a1b2c3d4.pdf'
const SIGNED = 'https://store.example.test/public/hp_resume/resume_6_Meera_K_Shah_a1b2c3d4.pdf?expiration=1893456000&signature=SIGNED-ADDRESS-MARKER'
const FILE = 'resume_6_Meera_K_Shah_a1b2c3d4.pdf'

/** The words the real route answers with (hp_erp ApplicationResumeLinkController), and the words this side says. */
const NOT_ON_FILE = 'The resume could not be opened. It may not be on file.'
const TAB_REFUSED = 'Your browser did not open a new tab. Allow pop-ups for this site, then press the button again.'

const LINK: Reply = { status: 200, body: { status: 1, data: { url: SIGNED, expires_at: '2026-12-28T10:05:00+00:00', file_name: FILE } } }
const SERVER_NOT_ON_FILE: Reply = { status: 404, body: { status: 0, message: NOT_ON_FILE, data: null } }
const SERVER_NO_APPLICATION: Reply = { status: 404, body: { status: 0, message: 'Application not found.', data: null } }
/** What an older server says for a route it has not got: Laravel's own words, which must never reach a person. */
const OLDER_SERVER: Reply = { status: 404, body: { message: `The route api/talent/applications/${APPLICATION}/resume-link could not be found.` } }
const REFUSED: Reply = { status: 403, body: { status: 0, message: 'You do not have permission to perform this action.', data: null } }
const BROKEN: Reply = { status: 500, body: { status: 0, message: 'Server Error', data: null } }
const DROPPED: Reply = { status: 0, body: null, dropped: true }

const SCREENING = { success: true, candidateId: APPLICATION, competency_match: 78, strengths: ['Ledger work'], skill_gaps: [] }
const applicationRow = (resume: string | null) => ({
  id: APPLICATION, job_id: 3, first_name: 'Meera', middle_name: 'K', last_name: 'Shah', email: 'meera@example.invalid', mobile: '9990001234', status: 'Assessment', resume_path: resume,
  job_title: 'Accountant', applied_date: '2026-12-10',
})

interface Config {
  /** What the resume-link route answers. */
  link: Reply
  /** The address the application row holds. */
  stored?: string | null
}

/** The fake back end: the resume route, the two reads behind the candidate drawer and the profile, and nothing else (every other read is a 404, as the screens already cope with). */
function delegateOf(config: Config) {
  return (call: Call): Reply | null => {
    if (call.method !== 'GET') return null
    if (call.path.endsWith(`/talent/applications/${APPLICATION}/resume-link`)) return config.link
    if (call.path.endsWith(`/talent-screening-results/candidate/${APPLICATION}`)) return { status: 200, body: SCREENING }
    if (call.path.endsWith('/job-applications')) return { status: 200, body: { status: 1, data: [applicationRow(config.stored === undefined ? STORED : config.stored)] } }
    if (call.path.endsWith(`/talent/applications/${APPLICATION}/assessment`)) return { status: 200, body: { status: 1, data: null } }
    return null
  }
}

async function world(config: Config) {
  return harness({ pathname: '/module/talent-management/recruitment', delegate: delegateOf(config) })
}

type World = Awaited<ReturnType<typeof world>>

/** A stand-in for window.open: records what it was asked and hands back a tab that records where it was sent. A refusing one answers null, as a pop-up blocker does. */
function stubTab(k: Kit, refuse = false) {
  const opened: Array<{ url: string; target: string; features: string | undefined }> = []
  const tab = { closed: false, opener: 'this page' as unknown, sent: [] as string[], location: { replace(url: string) { tab.sent.push(url) } }, close() { tab.closed = true } }
  const windowObject = k.w as unknown as { open: unknown }
  const original = windowObject.open
  windowObject.open = (url: string, target: string, features?: string) => {
    opened.push({ url, target, features })
    return refuse ? null : tab
  }
  restores.push(() => { windowObject.open = original })

  return { opened, tab }
}

/** Stand-in for the click on the link "Download Resume" makes: records what the file would be (nothing is navigated or saved). */
function stubSaves(k: Kit) {
  const saved: Array<{ href: string; download: string; rel: string; target: string }> = []
  const proto = k.w.HTMLAnchorElement.prototype as unknown as { click: (this: HTMLAnchorElement) => void }
  const original = proto.click
  proto.click = function click(this: HTMLAnchorElement) {
    saved.push({ href: this.href, download: this.download, rel: this.rel, target: this.target })
  }
  restores.push(() => { proto.click = original })

  return saved
}

const isLink = (call: Call) => call.method === 'GET' && call.path.endsWith(`/talent/applications/${APPLICATION}/resume-link`)
const linkCalls = (t: World) => t.server.calls('GET', `/talent/applications/${APPLICATION}/resume-link`)

function helperModule() {
  return require('../../components/domain/talent/recruitment/open-application-resume') as typeof import('../../components/domain/talent/recruitment/open-application-resume')
}

// ── the call ──────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the call for the signed address', () => {
  it('asks GET talent/applications/{id}/resume-link once, with the person\'s own session, and hands back the url, when it ends and the file name', async () => {
    const t = await world({ link: LINK })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    const link = await recruitmentService.getApplicationResumeLink(APPLICATION)

    assert.deepEqual(link, { url: SIGNED, expires_at: '2026-12-28T10:05:00+00:00', file_name: FILE })
    assert.equal(linkCalls(t).length, 1)
    assert.equal(linkCalls(t)[0].method, 'GET')
    assert.equal(linkCalls(t)[0].query.get('sub_institute_id'), '6', 'the organisation is the person\'s own')
    assert.equal(linkCalls(t)[0].query.get('token'), 'test-token')
  })

  it('takes a number written as text, and asks nothing for a number that is not an application', async () => {
    const t = await world({ link: LINK })
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    assert.equal((await recruitmentService.getApplicationResumeLink('5')).url, SIGNED)

    for (const bad of ['', 'abc', 0, -3, 1.5, 'five']) {
      await assert.rejects(() => recruitmentService.getApplicationResumeLink(bad), /could not be identified/, String(bad))
    }
    assert.equal(linkCalls(t).length, 1, 'only the real number was asked for')
  })

  it('refuses an answer that is not a web address, and an answer with no address, so nothing else is ever opened', async () => {
    const config: Config = { link: LINK }
    await world(config)
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    for (const url of ['javascript:alert(1)', 'data:text/html,<p>x</p>', 'file:///c:/cv.pdf', '//store.example.test/cv.pdf', 'resume.pdf', '', '   ', null, 7]) {
      config.link = { status: 200, body: { status: 1, data: { url, expires_at: '2026-12-28T10:05:00+00:00', file_name: FILE } } }
      await assert.rejects(() => recruitmentService.getApplicationResumeLink(APPLICATION), /could not be opened/, String(url))
    }

    for (const body of [{ status: 1, data: null }, { status: 1 }, { status: 1, data: {} }]) {
      config.link = { status: 200, body }
      await assert.rejects(() => recruitmentService.getApplicationResumeLink(APPLICATION), /could not be opened/)
    }
  })

  it('throws for a 404, a refusal and a failure, so the helper can fall back', async () => {
    const config: Config = { link: LINK }
    await world(config)
    const { recruitmentService } = require('../../services/talent/recruitment') as typeof import('../../services/talent/recruitment')

    for (const link of [OLDER_SERVER, SERVER_NOT_ON_FILE, SERVER_NO_APPLICATION, REFUSED, BROKEN]) {
      config.link = link
      await assert.rejects(() => recruitmentService.getApplicationResumeLink(APPLICATION), `status ${link.status}`)
    }
  })
})

// ── the helper ────────────────────────────────────────────────────────────────────────────────────────────────────────────────

describe('opening a resume: the signed address', () => {
  it('opens the tab on the press, before the server has answered, and sends it to the signed address (never the stored one)', async () => {
    const t = await world({ link: LINK })
    const { opened, tab } = stubTab(t.k)
    const { openApplicationResume } = helperModule()
    const release = t.server.hold(isLink)

    const pending = openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })
    await t.k.tick(20)

    assert.equal(opened.length, 1, 'one tab, opened inside the press')
    assert.equal(opened[0].url, 'about:blank', 'blank: the address is not known yet')
    assert.equal(opened[0].target, '_blank')
    assert.equal(tab.opener, null, 'cut off from this page, as rel="noopener" does for a link')
    assert.equal(tab.sent.length, 0, 'nothing is sent while the server has not answered')
    assert.equal(linkCalls(t).length, 1, 'the server was asked once')

    release()
    const outcome = await pending

    assert.deepEqual(outcome, { opened: true, via: 'signed', message: null })
    assert.deepEqual(tab.sent, [SIGNED])
    assert.equal(tab.closed, false)
    assert.ok(!tab.sent.includes(STORED), 'the stored address is not opened when a signed one came')
    assert.equal(opened.length, 1, 'no second window was opened')
  })

  it('does not need a stored address to open a signed one', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)

    const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: null })

    assert.deepEqual(outcome, { opened: true, via: 'signed', message: null })
    assert.deepEqual(tab.sent, [SIGNED])
  })

  it('takes the application number as text too (the drawer and the row hold it as a string)', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)

    const outcome = await helperModule().openApplicationResume({ applicationId: String(APPLICATION), storedAddress: STORED })

    assert.equal(outcome.via, 'signed')
    assert.deepEqual(tab.sent, [SIGNED])
  })
})

describe('opening a resume: when the call fails the stored address is opened, exactly as before', () => {
  const FAILURES: Array<[string, Reply]> = [
    ['an older server that has no such route (404 "The route ... could not be found.")', OLDER_SERVER],
    ['the server\'s own 404 "The resume could not be opened. It may not be on file."', SERVER_NOT_ON_FILE],
    ['the server\'s own 404 "Application not found."', SERVER_NO_APPLICATION],
    ['a refusal (403)', REFUSED],
    ['a server error (500)', BROKEN],
    ['a dropped connection', DROPPED],
    ['an answer that is not a web address (javascript:)', { status: 200, body: { status: 1, data: { url: 'javascript:alert(1)', expires_at: '', file_name: FILE } } }],
    ['an answer with no address', { status: 200, body: { status: 1, data: null } }],
  ]

  for (const [name, link] of FAILURES) {
    it(`sends the tab to the stored address after ${name}, and says nothing`, async () => {
      const t = await world({ link })
      const { opened, tab } = stubTab(t.k)

      const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })

      assert.deepEqual(outcome, { opened: true, via: 'stored', message: null })
      assert.deepEqual(tab.sent, [STORED])
      assert.equal(tab.closed, false)
      assert.equal(opened.length, 1)
      assert.equal(linkCalls(t).length, 1, 'asked once, not again and again')
    })
  }

  it('opens the stored address exactly as it is stored (a trimmed copy of the same text)', async () => {
    const t = await world({ link: OLDER_SERVER })
    const { tab } = stubTab(t.k)
    const odd = 'https://store.example.test/public/hp_resume/resume_6_Meera__Shah_a1b2c3d4.pdf?x=1&y=2'

    await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: `  ${odd}  ` })

    assert.deepEqual(tab.sent, [odd])
  })

  it('opens a stored address that is not one of this server\'s (an outside link) when the server says it cannot sign it', async () => {
    const t = await world({ link: SERVER_NOT_ON_FILE })
    const { tab } = stubTab(t.k)

    const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: 'https://elsewhere.example.test/files/cv.pdf' })

    assert.equal(outcome.via, 'stored')
    assert.deepEqual(tab.sent, ['https://elsewhere.example.test/files/cv.pdf'])
  })
})

describe('opening a resume: when there is neither address', () => {
  for (const [name, link] of [['an older server', OLDER_SERVER], ['the server\'s "not on file"', SERVER_NOT_ON_FILE], ['"Application not found."', SERVER_NO_APPLICATION], ['a dropped connection', DROPPED]] as Array<[string, Reply]>) {
    it(`closes the empty tab and says one plain sentence after ${name}, with none of the server's words and no address`, async () => {
      const t = await world({ link })
      const { opened, tab } = stubTab(t.k)

      const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: '' })

      assert.deepEqual(outcome, { opened: false, via: null, message: NOT_ON_FILE })
      assert.equal(tab.closed, true, 'the tab opened on the press is closed again')
      assert.deepEqual(tab.sent, [], 'it was never sent anywhere')
      assert.equal(opened.length, 1)
      assert.doesNotMatch(outcome.message ?? '', /route|could not be found|Application not found|http|expiration/i)
    })
  }

  it('does not open a stored value that is not a web address: nothing is run, nothing is navigated, and the sentence is said', async () => {
    const t = await world({ link: OLDER_SERVER })
    const { tab } = stubTab(t.k)

    for (const stored of ['javascript:alert(1)', 'data:text/html,<p>x</p>', 'file:///c:/cv.pdf', 'ftp://store.example.test/cv.pdf', '/uploads/cv.pdf', 'hp_resume/cv.pdf', 'see attachment', '   ', null, undefined]) {
      tab.closed = false
      const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: stored })

      assert.equal(outcome.message, NOT_ON_FILE, String(stored))
      assert.equal(tab.closed, true, String(stored))
    }
    assert.deepEqual(tab.sent, [])
  })

  it('does not open a signed address that is not a web address either, and falls to the stored one', async () => {
    const t = await world({ link: { status: 200, body: { status: 1, data: { url: 'javascript:alert(1)', expires_at: '', file_name: FILE } } } })
    const { tab } = stubTab(t.k)

    const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })

    assert.equal(outcome.via, 'stored')
    assert.deepEqual(tab.sent, [STORED])
  })
})

describe('opening a resume: an application with no usable number', () => {
  it('asks the server nothing for a number that is not an application, and opens the stored address', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)

    for (const id of [null, undefined, '', '  ', 0, '0', -1, 1.5, 'abc']) {
      const outcome = await helperModule().openApplicationResume({ applicationId: id, storedAddress: STORED })
      assert.equal(outcome.via, 'stored', String(id))
    }

    assert.equal(linkCalls(t).length, 0, 'no request for a number that is not an application')
    assert.equal(tab.sent.length, 9)
    assert.ok(tab.sent.every((address) => address === STORED))
  })

  it('says the sentence when there is no number and no stored address', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)

    const outcome = await helperModule().openApplicationResume({ applicationId: null, storedAddress: null })

    assert.equal(outcome.message, NOT_ON_FILE)
    assert.equal(tab.closed, true)
    assert.equal(linkCalls(t).length, 0)
  })
})

describe('opening a resume: the tab', () => {
  it('says what to do when the browser would not open a tab at all, and sends nothing anywhere', async () => {
    const t = await world({ link: LINK })
    const { opened, tab } = stubTab(t.k, true)

    const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })

    assert.deepEqual(outcome, { opened: false, via: null, message: TAB_REFUSED })
    assert.equal(opened.length, 1, 'one try, no second window')
    assert.deepEqual(tab.sent, [])
    assert.doesNotMatch(outcome.message ?? '', /http|expiration|store\.example/, 'the sentence carries no address')
  })

  it('stays quiet when the person closed the tab before the address came: nothing is sent and nothing is said', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)
    const release = t.server.hold(isLink)

    const pending = helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })
    await t.k.tick(20)
    tab.closed = true
    release()
    const outcome = await pending

    assert.deepEqual(outcome, { opened: false, via: null, message: null })
    assert.deepEqual(tab.sent, [])
  })

  it('closes the tab and says the sentence when the browser will not take the address', async () => {
    const t = await world({ link: LINK })
    const { tab } = stubTab(t.k)
    tab.location.replace = () => { throw new Error('refused') }

    const outcome = await helperModule().openApplicationResume({ applicationId: APPLICATION, storedAddress: STORED })

    assert.deepEqual(outcome, { opened: false, via: null, message: NOT_ON_FILE })
    assert.equal(tab.closed, true)
  })
})

describe('"Download Resume"', () => {
  it('asks the same way and saves the signed address as a file under the name it was given, in no tab of its own', async () => {
    const t = await world({ link: LINK })
    const { opened } = stubTab(t.k)
    const saved = stubSaves(t.k)

    const outcome = await helperModule().downloadApplicationResume({ applicationId: APPLICATION, storedAddress: STORED }, 'Meera-K-Shah-resume')

    assert.deepEqual(outcome, { opened: true, via: 'signed', message: null })
    assert.deepEqual(saved, [{ href: SIGNED, download: 'Meera-K-Shah-resume', rel: 'noopener noreferrer', target: '' }])
    assert.equal(opened.length, 0, 'no tab')
    assert.equal(linkCalls(t).length, 1)
  })

  it('saves the stored address when the server has no signed one, as the button always did', async () => {
    const t = await world({ link: OLDER_SERVER })
    const saved = stubSaves(t.k)

    const outcome = await helperModule().downloadApplicationResume({ applicationId: APPLICATION, storedAddress: STORED }, 'x-resume')

    assert.equal(outcome.via, 'stored')
    assert.equal(saved.length, 1)
    assert.equal(saved[0].href, STORED)
  })

  it('saves nothing and says the sentence when there is no address at all', async () => {
    const t = await world({ link: OLDER_SERVER })
    const saved = stubSaves(t.k)

    const outcome = await helperModule().downloadApplicationResume({ applicationId: APPLICATION, storedAddress: 'see attachment' }, 'x-resume')

    assert.deepEqual(outcome, { opened: false, via: null, message: NOT_ON_FILE })
    assert.equal(saved.length, 0)
    assert.equal(t.k.all('a').length, 0, 'no link is left on the page')
  })
})

// ── the candidate drawer ──────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the candidate drawer', () => {
  async function mountDrawer(config: Config) {
    const t = await world(config)
    const { CandidateDetailPanel } = require('../../components/domain/talent/recruitment/candidate-detail-panel') as typeof import('../../components/domain/talent/recruitment/candidate-detail-panel')
    const candidate = {
      id: String(APPLICATION), name: 'Meera K Shah', role: 'Accountant', jobOpening: 'Accountant', stage: 'Assessment', appliedOn: '10 Dec 2026', lastUpdated: '24 Dec 2026', email: 'meera@example.invalid',
      phone: '9990001234', location: 'Pune', experience: '4 years', expectedCtc: '—', source: 'Careers page', recruiter: 'Rita', recruiterId: '1', recruiterInitials: 'R', tags: [],
      resume: config.stored === undefined ? STORED : (config.stored ?? ''), starred: false, consentStatus: 'not_recorded',
    }
    const stub = stubTab(t.k)
    const saved = stubSaves(t.k)

    await t.mount(t.k.h(CandidateDetailPanel, { candidate, initialTab: 'assessments', onClose: () => {}, onSaved: () => {} }))
    await waitFor(t.k, () => textOf(t.k.w.document.body).includes('View Resume'), 'the Screening tab with the resume buttons')

    const page = () => textOf(t.k.w.document.body)
    const named = (name: string) => t.k.all('button').find((node) => textOf(node) === name || node.getAttribute('aria-label') === name) as HTMLButtonElement | undefined
    const press = async (name: string) => {
      const found = named(name)
      assert.ok(found, `the "${name}" button is drawn`)
      await t.k.click(found)
      await t.k.tick(60)
    }
    const alerts = () => t.k.all('[role="alert"]').map((node) => textOf(node)).filter((words) => words.includes('resume'))

    return { ...t, ...stub, saved, page, named, press, alerts }
  }

  it('"Open resume" beside the file name, "View Resume" and "Download Resume" all ask for the signed address; the first two open it in a tab, the third saves it', async () => {
    const m = await mountDrawer({ link: LINK })

    await m.press('Open resume')
    assert.deepEqual(m.tab.sent, [SIGNED], 'the row icon')
    assert.equal(m.opened.length, 1)
    assert.equal(m.opened[0].url, 'about:blank')

    await m.press('View Resume')
    assert.deepEqual(m.tab.sent, [SIGNED, SIGNED], 'the View Resume button')
    assert.equal(m.opened.length, 2)

    await m.press('Download Resume')
    assert.equal(m.saved.length, 1)
    assert.equal(m.saved[0].href, SIGNED)
    assert.equal(m.saved[0].download, 'Meera-K-Shah-resume')
    assert.equal(m.saved[0].rel, 'noopener noreferrer')
    assert.equal(m.opened.length, 2, 'the download opened no tab')

    assert.equal(linkCalls(m).length, 3, 'one ask for each press')
    assert.ok(m.opened.every((call) => call.url === 'about:blank'), 'the stored address was never opened from a button')
    assert.ok(!m.page().includes('SIGNED-ADDRESS-MARKER'), 'the signed address is not kept on the page')
    assert.deepEqual(m.alerts(), [])
  })

  it('on an older server every one of the three opens the stored address, as before', async () => {
    const m = await mountDrawer({ link: OLDER_SERVER })

    await m.press('Open resume')
    await m.press('View Resume')
    await m.press('Download Resume')

    assert.deepEqual(m.tab.sent, [STORED, STORED])
    assert.equal(m.saved.length, 1)
    assert.equal(m.saved[0].href, STORED)
    assert.deepEqual(m.alerts(), [])
  })

  it('says ONE sentence beside the button that was pressed, and no other, when the stored value is not an address and the server has none', async () => {
    const m = await mountDrawer({ link: SERVER_NOT_ON_FILE, stored: 'see attachment' })

    await m.press('Open resume')
    assert.deepEqual(m.alerts(), [NOT_ON_FILE], 'under the resume row')
    assert.equal(m.tab.closed, true, 'the empty tab was closed again')
    assert.deepEqual(m.tab.sent, [])

    await m.press('View Resume')
    assert.deepEqual(m.alerts(), [NOT_ON_FILE], 'now under the buttons, and the first sentence is gone: one at a time')
    assert.equal(m.saved.length, 0)

    await m.press('Download Resume')
    assert.deepEqual(m.alerts(), [NOT_ON_FILE])
    assert.equal(m.saved.length, 0, 'nothing was saved')
  })

  it('holds the three buttons while a press is being answered, so a second press opens no second tab and asks nothing more', async () => {
    const m = await mountDrawer({ link: LINK })
    const release = m.server.hold(isLink)

    await m.press('View Resume')
    assert.equal(m.opened.length, 1)
    assert.equal(m.named('View Resume')?.disabled, true)
    assert.equal(m.named('Download Resume')?.disabled, true)
    assert.equal(m.named('Open resume')?.disabled, true)

    await m.k.click(m.named('View Resume')!)
    await m.k.tick(20)
    assert.equal(m.opened.length, 1, 'no second tab')
    assert.equal(linkCalls(m).length, 1, 'no second ask')

    release()
    await m.k.tick(60)
    assert.deepEqual(m.tab.sent, [SIGNED])
    assert.equal(m.named('View Resume')?.disabled, false, 'the buttons are back')
  })

  it('has no resume buttons enabled for a candidate with no resume on file, and asks nothing', async () => {
    const m = await mountDrawer({ link: LINK, stored: null })

    assert.equal(m.named('View Resume')?.disabled, true)
    assert.equal(m.named('Download Resume')?.disabled, true)
    absent(m.named('Open resume'), 'no icon beside the file name')
    assert.equal(linkCalls(m).length, 0)
    assert.equal(m.opened.length, 0)
  })
})

// ── the Candidates row menu ───────────────────────────────────────────────────────────────────────────────────────────────────

describe('the Candidates row menu "Open resume"', () => {
  const KAVYA_STORED = 'https://store.example.test/public/hp_resume/resume_6_Kavya_Iyer_c3d4e5f6.pdf'
  const KAVYA_SIGNED = `${KAVYA_STORED}?expiration=1893456000&signature=KAVYA-SIGNED-MARKER`

  async function openCenter(link: unknown, resume: string | null = KAVYA_STORED) {
    const applications: AppRow[] = [{ ...KAVYA, resume_path: resume } as AppRow, RAVI, TARA]
    const backend = fakeBulkBackend({ applications })
    const center = await mountScreen({
      backend,
      respond: (call) => {
        if (call.method === 'GET' && call.path.endsWith(`/talent/applications/${KAVYA.id}/resume-link`)) return link
        return undefined
      },
    })
    restores.push(() => center.screen.restore())
    const stub = stubTab(center.k)
    const toggle = center.k.all('button').find((node) => center.ui.textOf(node) === 'Table')
    assert.ok(toggle, 'the Table view is offered')
    await center.k.click(toggle)
    await center.k.tick(40)

    const openMenu = async (name: string) => {
      const trigger = center.k.all('button').find((node) => node.getAttribute('aria-label') === `Actions for ${name}`)
      assert.ok(trigger, `an actions button for ${name}`)
      await center.k.act(async () => { trigger.dispatchEvent(new center.k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0 })) })
      await center.k.tick(30)
    }
    const items = () => center.k.all('[role="menuitem"]').map((node) => center.ui.textOf(node))
    const press = async (label: string) => {
      const item = center.k.all('[role="menuitem"]').find((node) => center.ui.textOf(node) === label)
      assert.ok(item, `the menu offers "${label}": ${items().join(' | ')}`)
      await center.k.click(item)
      await center.k.tick(80)
    }
    const asked = () => center.screen.calls.filter((call) => call.method === 'GET' && call.path.endsWith(`/talent/applications/${KAVYA.id}/resume-link`))

    return { ...center, ...stub, openMenu, items, press, asked }
  }

  it('asks for the signed address of THAT application and sends the tab it opened on the press to it', async () => {
    const m = await openCenter(ok({ url: KAVYA_SIGNED, expires_at: '2026-12-28T10:05:00+00:00', file_name: 'resume_6_Kavya_Iyer_c3d4e5f6.pdf' }))

    await m.openMenu('Kavya Iyer')
    await m.press('Open resume')

    assert.equal(m.asked().length, 1)
    assert.equal(m.opened.length, 1)
    assert.equal(m.opened[0].url, 'about:blank')
    assert.deepEqual(m.tab.sent, [KAVYA_SIGNED])
    assert.ok(!m.ui.text().includes('KAVYA-SIGNED-MARKER'), 'the address is not kept on the page')
    assert.equal(m.k.all('[role="alertdialog"]').length, 0, 'nothing to say')
  })

  it('opens the stored address when the server is the older kind (404)', async () => {
    const m = await openCenter(failure(404, `The route api/talent/applications/${KAVYA.id}/resume-link could not be found.`))

    await m.openMenu('Kavya Iyer')
    await m.press('Open resume')

    assert.deepEqual(m.tab.sent, [KAVYA_STORED])
    assert.equal(m.k.all('[role="alertdialog"]').length, 0)
  })

  it('says one sentence in the notice, and closes the empty tab, when neither address opens', async () => {
    const m = await openCenter(failure(404, NOT_ON_FILE), 'see attachment')

    await m.openMenu('Kavya Iyer')
    await m.press('Open resume')

    assert.equal(m.tab.closed, true)
    assert.deepEqual(m.tab.sent, [])
    const notice = textOf(m.k.one('[role="alertdialog"]'))
    assert.match(notice, /The resume was not opened/)
    assert.match(notice, /The resume could not be opened\. It may not be on file\./)
    assert.doesNotMatch(notice, /route|could not be found/i)
  })

  it('still offers "Open resume" only to a row that has a resume, and nothing is asked until it is pressed', async () => {
    const m = await openCenter(ok({ url: KAVYA_SIGNED, expires_at: '', file_name: '' }))

    await m.openMenu('Kavya Iyer')
    assert.ok(m.items().includes('Open resume'))
    assert.equal(m.asked().length, 0, 'opening the menu asks nothing')
    await m.k.press('Escape')
    await m.k.tick(250)

    await m.openMenu('Ravi Menon')
    assert.ok(!m.items().includes('Open resume'), `Ravi has no resume: ${m.items().join(' | ')}`)
  })
})

// ── the candidate profile ─────────────────────────────────────────────────────────────────────────────────────────────────────

describe('the candidate profile', () => {
  async function mountProfile(config: Config) {
    const t = await world(config)
    const { TalentProfileView } = require('../../components/domain/talent/profile/talent-profile-view') as typeof import('../../components/domain/talent/profile/talent-profile-view')
    const stub = stubTab(t.k)

    await t.mount(t.k.h(TalentProfileView, { profileId: String(APPLICATION) }))
    await waitFor(t.k, () => textOf(t.k.w.document.body).includes('Meera K Shah'), 'the profile')

    const page = () => textOf(t.k.w.document.body)
    const named = (name: string) => t.k.all('button').find((node) => textOf(node) === name) as HTMLButtonElement | undefined
    const press = async (name: string) => {
      const found = named(name)
      assert.ok(found, `the "${name}" button is drawn: ${page().slice(0, 300)}`)
      await t.k.click(found)
      await t.k.tick(60)
    }
    const alerts = () => t.k.all('[role="alert"]').map((node) => textOf(node)).filter((words) => words.includes('resume'))

    return { ...t, ...stub, page, named, press, alerts }
  }

  it('"Résumé" in the header and "Open" in Documents both ask for the signed address and send a tab to it', async () => {
    const m = await mountProfile({ link: LINK })

    await m.press('Résumé')
    assert.deepEqual(m.tab.sent, [SIGNED])
    assert.equal(m.opened[0].url, 'about:blank')

    await m.press('Documents')
    await m.press('Open')
    assert.deepEqual(m.tab.sent, [SIGNED, SIGNED])
    assert.equal(linkCalls(m).length, 2)
    assert.ok(m.opened.every((call) => call.url === 'about:blank'), 'the stored address was never opened from a button')
    assert.ok(!m.page().includes('SIGNED-ADDRESS-MARKER'))
    assert.deepEqual(m.alerts(), [])
  })

  it('opens the stored address on an older server', async () => {
    const m = await mountProfile({ link: OLDER_SERVER })

    await m.press('Résumé')
    await m.press('Documents')
    await m.press('Open')

    assert.deepEqual(m.tab.sent, [STORED, STORED])
    assert.deepEqual(m.alerts(), [])
  })

  it('says the sentence beside the button that was pressed when neither address opens', async () => {
    const m = await mountProfile({ link: SERVER_NOT_ON_FILE, stored: 'see attachment' })

    await m.press('Résumé')
    assert.deepEqual(m.alerts(), [NOT_ON_FILE])
    assert.equal(m.tab.closed, true)

    await m.press('Documents')
    await m.press('Open')
    assert.deepEqual(m.alerts(), [NOT_ON_FILE], 'one sentence at a time, now in Documents')
  })

  it('has the header button off for a candidate with no resume on file, as it always did', async () => {
    const m = await mountProfile({ link: LINK, stored: null })

    assert.equal(m.named('Résumé')?.disabled, true)
    assert.equal(linkCalls(m).length, 0)
  })
})

// ── nothing opens the stored address straight any more ────────────────────────────────────────────────────────────────────────

describe('the three screens', () => {
  const ROOT = join(__dirname, '..', '..')
  const read = (file: string) => readFileSync(join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')
  const FILES = [
    'components/domain/talent/recruitment/candidate-detail-panel.tsx',
    'components/domain/talent/recruitment/recruitment-center.tsx',
    'components/domain/talent/profile/talent-profile-view.tsx',
  ]

  it('no longer pass the stored resume address to window.open or to a download link', () => {
    for (const file of FILES) {
      const source = read(file)
      assert.doesNotMatch(source, /window\.open\(\s*(resumeUrl|candidate\.resume|row\.value|application\??\.resume_path)/, `${file} opens a stored resume straight`)
      assert.doesNotMatch(source, /link\.href\s*=\s*resumeUrl/, `${file} saves a stored resume straight`)
    }
  })

  it('all use the one helper', () => {
    for (const file of FILES) assert.match(read(file), /from '(\.|\.\.\/recruitment)\/open-application-resume'/, file)
  })

  it('leave no other place under components or app that hands a resume address to window.open: a scan', () => {
    // the interviewer's and the guest's resume buttons ask for their own signed link and send a tab to it (open-resume.ts); the application forms only upload
    const filesUnder = (directory: string): string[] =>
      readdirSync(directory).flatMap((name) => {
        const path = join(directory, name)
        return statSync(path).isDirectory() ? filesUnder(path) : /\.(tsx?)$/.test(name) && !/\.test\./.test(name) ? [path] : []
      })
    const files = [...filesUnder(join(ROOT, 'components')), ...filesUnder(join(ROOT, 'app'))]
    assert.ok(files.length > 500, `${files.length} files read: a scan of nothing proves nothing`)

    const offenders = files.filter((file) => /window\.open\([^)]*resume/i.test(readFileSync(file, 'utf8')))
    assert.deepEqual(offenders.map((file) => file.slice(ROOT.length + 1).replace(/\\/g, '/')), [])
  })
})
