/**
 * THE PAGE OF AN OUTSIDE GUEST INTERVIEWER (`/interview`), against a fake API (Talent interviewer programme, wave 3, 26 Dec 2026, slice S5). No account, no login. The REAL page, the REAL
 * client (lib/interview-guest-api.ts) and the REAL shared brief and scorecard form run in a fake browser; only the network is replaced, so every request is on record.
 *
 * EXPECTED, written before the assertions:
 *   open        the ID in `?id=` fills the first box and NOTHING is called until the person presses "Open"; a right ID and passcode show the brief of one interview and the scorecard form
 *   session     the session the server gives back is held in the TAB's sessionStorage, never localStorage, and is in no address; every later call carries it in the BODY and nothing in a header
 *   one failure every way the door stays shut is the one sentence "These details did not work, or the access has ended. Ask the hiring team for new ones."; the passcode is cleared; a limit says
 *               how long to wait; a dropped connection says so
 *   the brief   built from a fixture that holds no HR key: no e-mail, mobile or salary on the page, no way back to a list, and the other interviewers are a COUNT with a sentence that says a guest is
 *               never told what they wrote
 *   later       a session that stops working (HR switched the access off, or made new details) sends the person back to the form with a plain sentence; "Close this page" does the same on purpose;
 *               a reload in the same tab shows the brief again without asking for the passcode a second time
 *   the page    no staff session is read, no Authorization header is sent, nothing is loaded from elsewhere (a source scan)
 */
/* eslint-disable @typescript-eslint/no-require-imports -- the code under test comes in through `require`, like lib/talent/candidate-assessment-page.test.tsx */
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import type { ComponentType } from 'react'
import { afterEach, describe, it } from 'node:test'
import { typeInto } from '../fields/dom-helpers'
import { cleanup, harness } from '../screen-access/harness'
import type { Call, Reply } from '../screen-access/fake-server'
import { routerHarness } from '../signals/router-harness'

afterEach(async () => {
  await cleanup()
})

const ID = 'IV-ABCD2345'
const PASSCODE = 'ABCD-2KQ7'
const SESSION = 'v1.41.0123456789ab.1893456000.c2lnbmF0dXJlLW9mLXRoZS1zZXJ2ZXI'
const KEY = 'gtg-interview-guest-session'
const REFUSED = 'These details did not work, or the access has ended. Ask the hiring team for new ones.'
const ENDED = 'Your session has ended. Type the Interview ID and the passcode again.'

const SCALE = [
  { level: 1, word: 'Awareness' }, { level: 2, word: 'Working Knowledge' }, { level: 3, word: 'Applied Expertise' }, { level: 4, word: 'Advanced Practice' }, { level: 5, word: 'Strategic Leadership' },
]

const CARD = {
  available: true, reason: null, message: null, status: 'none', scale: SCALE,
  recommendations: [{ value: 'strong_no', label: 'Strong no' }, { value: 'no', label: 'No' }, { value: 'yes', label: 'Yes' }, { value: 'strong_yes', label: 'Strong yes' }],
  criteria: [
    { key: 'role_knowledge', name: 'Role knowledge', level: null, required_level: null, note: '' },
    { key: 'communication', name: 'Communication', level: null, required_level: null, note: '' },
  ],
  recommendation: null, comments: '', strengths: '', concerns: '', submitted_at: null, edited: false, can_amend: false, locked: false, entered_by_hr: false,
  min_comment: 10, edit_window_hours: 24, feedback_due: true, overdue: false,
}

/** What the server sends a guest: the shape of hp_erp's InterviewBrief::forParticipant, with no HR key in it. */
const BRIEF = {
  interview: {
    id: 7, interview_no: 2, date: '2027-03-10', time: '14:00', duration_minutes: 30, status: 'Scheduled', status_key: 'scheduled', location: 'Room 2',
    panel: [{ name: 'Meera Shah', is_me: false }, { name: 'Dr. Rao', is_me: true }], mode: 'video', meeting_link: 'https://meet.example.test/room-1', instructions: 'Ask about classroom technology.',
  },
  candidate_pack: {
    pack_version: 1, audience: 'interviewer', generated_at: '2027-03-10T12:00:00+00:00',
    application: {
      id: 3, name: 'Aarav Shah', job_title: 'Mathematics Teacher', department: 'Science', applied_on: '2027-03-01', stage: 'Interview Scheduled',
      profile: { experience: '6 years', education: 'M.Sc. Mathematics', skills: ['Algebra'], certifications: [], current_location: 'Surat', employment_type: 'Full-Time' },
    },
    resume: { has_file: true },
    screening: { summary: { strengths: ['Clear lesson plans'], gaps: ['No classroom technology'] } },
    assessment: {
      rounds_total: 1, complete: true,
      rounds: [{ round_no: 1, name: 'Subject test', kind: 'competency', state: 'graded', band: 'borderline', competencies: [{ competency_id: 1, name: 'Algebra', required_level: 3, level: 2, gap: 1, mandatory: true }], probes: [{ competency: 'Algebra', topics: ['Factorising'] }] }],
    },
    verdict: { value: 'advance', label: 'Move to interview' },
    interviews: [{ interview_no: 2, date: '2027-03-10', time: '14:00', status: 'Scheduled', is_mine: true }],
  },
  my_scorecard: CARD,
  others: { visible: false, submitted: 1, total: 3 },
  feedback_state: 'pending',
}

const PAGE = { organisation: 'Greenfield Academy', guest: { name: 'Dr. Rao', access_ends_at: '2027-03-13T12:00:00+00:00' }, brief: BRIEF }
const OPENED = { status: true, data: { ...PAGE, session: SESSION, session_expires_at: '2027-03-10T14:00:00+00:00' } }

const ok = (body: unknown): Reply => ({ status: 200, body })
const refusedReply = (): Reply => ({ status: 403, body: { status: false, message: REFUSED } })

interface Options {
  /** What `open` answers when the details are right; default: the opened page. */
  open?: Reply
  /** What every call that carries a session answers; default: the brief. */
  session?: Reply
  attendance?: Reply
  resume?: Reply
  /** What EVERY `open` answers, whatever was typed (a limit). */
  limit?: Reply
}

const doorOf = (options: Options) => (call: Call): Reply | null => {
  const found = /^\/api\/interview-guest\/(.+)$/.exec(call.path)
  if (!found || call.method !== 'POST') return null

  if (found[1] === 'open') {
    if (options.limit) return options.limit
    return call.body?.access_id === ID && call.body?.passcode === PASSCODE ? (options.open ?? ok(OPENED)) : refusedReply()
  }

  if (call.body?.session !== SESSION) return refusedReply()
  if (found[1] === 'attendance') return options.attendance ?? ok({ status: true, message: 'Noted. You will not be asked for a scorecard.', data: { changed: true, scorecard: { ...CARD, available: false, reason: 'did_not_attend', message: 'You said you did not attend this interview. Say that you did attend if you want to give feedback.' } } })
  if (found[1] === 'resume-link') return options.resume ?? ok({ status: true, data: { url: 'https://signed.example.test/resume.pdf?expiration=1', expires_at: '2099-01-01T00:05:00+00:00' } })

  return options.session ?? ok({ status: true, data: PAGE })
}

async function mountPage(options: Options & { id?: string; held?: boolean } = {}) {
  const t = await harness({ session: null, pathname: '/interview', delegate: doorOf(options), tabStorage: options.held ? { [KEY]: SESSION } : undefined })
  const Page = (require('../../app/interview/page') as { default: ComponentType }).default
  const search = await routerHarness(options.id ? `id=${options.id}` : '', '/interview')

  await t.mount(search.wrap(t.k.h(Page, null)))
  await t.k.tick(60)

  return t
}

type Mounted = Awaited<ReturnType<typeof mountPage>>

const text = (t: Mounted) => (t.k.w.document.body.textContent ?? '').replace(/\s+/g, ' ')
const door = (t: Mounted) => t.server.log.filter((call) => call.path.startsWith('/api/interview-guest/'))
const field = (t: Mounted, label: string) => t.k.all('input').find((input) => t.k.w.document.querySelector(`label[for="${input.id}"]`)?.textContent?.trim() === label) as HTMLInputElement | undefined

async function openWith(t: Mounted, id = ID, passcode = PASSCODE) {
  const idBox = field(t, 'Interview ID')!
  if (idBox.value !== id) await typeInto(t.k, idBox, id)
  await typeInto(t.k, field(t, 'Passcode')!, passcode)
  await t.k.click(t.k.withText('Open')!)
  await t.k.tick(80)
}

describe('opening the door', () => {
  it('fills the ID from the address, calls nothing until "Open" is pressed, and shows the form with plain labels', async () => {
    const t = await mountPage({ id: ID })

    assert.equal(field(t, 'Interview ID')?.value, ID)
    assert.equal(field(t, 'Passcode')?.value, '')
    assert.equal(door(t).length, 0, 'nothing is called before the person presses Open')
    assert.deepEqual(t.server.log, [], 'not even the employee app\'s own calls: no session, no menu, nothing')
    assert.ok(text(t).includes('Type the Interview ID and the passcode from your invitation.'))
    assert.ok(text(t).includes('This page is for guest interviewers. If you work here, sign in and open My interviews instead.'))
    assert.equal(t.k.withText('Open')!.hasAttribute('disabled'), true, 'Open is off until both boxes hold something')
  })

  it('sends the ID and the passcode in the body, no Authorization header and nothing in the address, then shows the brief of one interview', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)

    const calls = door(t)
    assert.equal(calls.length, 1)
    assert.deepEqual([calls[0].method, calls[0].path, calls[0].query.toString()], ['POST', '/api/interview-guest/open', ''])
    assert.deepEqual(calls[0].body, { access_id: ID, passcode: PASSCODE })
    assert.deepEqual(Object.keys(calls[0].headers).map((key) => key.toLowerCase()).sort(), ['accept', 'content-type'])

    const body = text(t)
    for (const expected of ['Greenfield Academy', 'Guest interviewer: Dr. Rao', 'Your access ends on 13 Mar 2027.', 'Aarav Shah', 'Mathematics Teacher', 'Subject test', 'Borderline', 'Questions you could ask', 'Your scorecard', 'Meera Shah', 'Dr. Rao (you)']) {
      assert.ok(body.includes(expected), expected)
    }

    assert.ok(field(t, 'Interview ID') === undefined, 'the sign-in form is gone')
    assert.ok(t.k.withText('Back to my interviews') === null, 'a guest has no list to go back to')
  })

  it('keeps the session in the tab\'s sessionStorage, never in localStorage, and never in an address', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)

    assert.equal(t.k.w.sessionStorage.getItem(KEY), SESSION)
    const local = t.k.w.localStorage
    for (let index = 0; index < local.length; index += 1) {
      assert.ok(!String(local.getItem(String(local.key(index)))).includes(SESSION), 'not in localStorage')
      assert.ok(!String(local.key(index)).includes('guest'), 'no key of ours in localStorage')
    }
    assert.ok(!t.k.w.location.href.includes(SESSION), 'not in the address')
    for (const call of t.server.log) assert.ok(!call.path.includes(SESSION) && !call.query.toString().includes(SESSION), 'not in any request address')
  })

  it('carries the session in the BODY of a later call and nothing in a header', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)

    await t.k.click(t.k.withText('I did not attend')!)
    await t.k.tick(80)

    const call = door(t).find((one) => one.path.endsWith('/attendance'))!
    assert.deepEqual(call.body, { session: SESSION, attended: false })
    assert.equal(call.path, '/api/interview-guest/attendance')
    assert.equal(call.query.toString(), '')
    assert.deepEqual(Object.keys(call.headers).map((key) => key.toLowerCase()).sort(), ['accept', 'content-type'])
    assert.ok(text(t).includes('You said you did not attend this interview.'), 'the form answers in the server\'s words')
  })

  it('asks for the resume with the session in the body and never shows the address to read', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)

    await t.k.click(t.k.withText('Open resume')!)
    await t.k.tick(80)

    const call = door(t).find((one) => one.path.endsWith('/resume-link'))!
    assert.deepEqual(call.body, { session: SESSION })
    assert.equal(call.query.toString(), '')
  })
})

describe('the one sentence, and the limits', () => {
  it('says the same sentence for every refusal, clears the passcode and calls nothing else', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t, ID, 'WRONG-CODE')

    assert.equal(t.k.one('[role="alert"]')?.textContent, REFUSED)
    assert.equal(field(t, 'Passcode')?.value, '', 'the passcode is typed again on purpose')
    assert.equal(field(t, 'Interview ID')?.value, ID, 'the ID stays')
    assert.equal(t.k.w.sessionStorage.getItem(KEY), null)

    // another ID: the same sentence, nothing more
    await openWith(t, 'IV-ZZZZZZZZ', 'ABCD-2KQ7')
    assert.equal(t.k.one('[role="alert"]')?.textContent, REFUSED)
    assert.equal(door(t).length, 2)
  })

  it('says how long to wait when the server has had too many tries, and keeps the ID', async () => {
    const t = await mountPage({ id: ID, limit: { status: 429, body: { status: false, message: 'You have tried this too many times. Please try again in 7 minutes.' } } })
    await openWith(t)

    assert.equal(t.k.one('[role="alert"]')?.textContent, 'You have tried this too many times. Please try again in 7 minutes.')
    assert.equal(field(t, 'Interview ID')?.value, ID)
    assert.equal(t.k.w.sessionStorage.getItem(KEY), null)
  })

  it('shows a dropped connection as one plain sentence and not as a blank page', async () => {
    const t = await harness({ session: null, pathname: '/interview', delegate: () => ({ status: 200, body: {}, dropped: true }) })
    const Page = (require('../../app/interview/page') as { default: ComponentType }).default
    const search = await routerHarness(`id=${ID}`, '/interview')
    await t.mount(search.wrap(t.k.h(Page, null)))
    await t.k.tick(40)
    await typeInto(t.k, field(t, 'Passcode')!, PASSCODE)
    await t.k.click(t.k.withText('Open')!)
    await t.k.tick(60)

    assert.equal(t.k.one('[role="alert"]')?.textContent, 'The server could not be reached. Check your connection and try again.')
  })
})

describe('later', () => {
  it('sends the person back to the form with a plain sentence when the session stops working', async () => {
    const t = await mountPage({ id: ID, attendance: refusedReply() })
    await openWith(t)
    assert.ok(field(t, 'Interview ID') === undefined)

    await t.k.click(t.k.withText('I did not attend')!)
    await t.k.tick(80)

    assert.ok(field(t, 'Interview ID') !== undefined, 'the form is back')
    assert.ok(text(t).includes(ENDED))
    assert.equal(t.k.w.sessionStorage.getItem(KEY), null, 'a dead session is forgotten')
  })

  it('"Close this page" forgets the session on purpose', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)
    assert.equal(t.k.w.sessionStorage.getItem(KEY), SESSION)

    await t.k.click(t.k.withText('Close this page')!)
    await t.k.tick(40)

    assert.equal(t.k.w.sessionStorage.getItem(KEY), null)
    assert.ok(field(t, 'Interview ID') !== undefined)
    assert.ok(text(t).includes('You have closed the page.'))
  })

  it('shows the brief again after a reload in the same tab without asking for the passcode a second time', async () => {
    const t = await mountPage({ held: true })

    const calls = door(t)
    assert.equal(calls.length, 1)
    assert.deepEqual([calls[0].path, calls[0].body], ['/api/interview-guest/brief', { session: SESSION }])
    assert.ok(text(t).includes('Aarav Shah'))
    assert.ok(field(t, 'Interview ID') === undefined)
  })

  it('draws the same first page whether or not the tab holds a session, so the server\'s page and the browser\'s agree (no "Hydration failed" on a reload)', async () => {
    // found in a real browser run (26 Dec 2026): the first render used to read the tab's storage, so a reload drew the "Opening your interview" skeleton where the server had sent the form
    const { renderToString } = require('react-dom/server') as { renderToString: (element: unknown) => string }
    const firstPage = async (held: boolean) => {
      const t = await harness({ session: null, pathname: '/interview', delegate: doorOf({}), tabStorage: held ? { [KEY]: SESSION } : undefined })
      const Page = (require('../../app/interview/page') as { default: ComponentType }).default
      const search = await routerHarness(`id=${ID}`, '/interview')
      const html = renderToString(search.wrap(t.k.h(Page, null)))
      await cleanup()

      return html
    }

    const holding = await firstPage(true)
    const empty = await firstPage(false)

    assert.ok(empty.includes('Type the Interview ID'), 'the form is what the server sends')
    assert.ok(holding === empty, 'a tab that holds a session draws exactly the same first page')
  })

  it('goes back to the form, with the plain sentence, when the held session no longer works', async () => {
    const t = await mountPage({ held: true, session: refusedReply() })

    assert.ok(field(t, 'Interview ID') !== undefined)
    assert.ok(text(t).includes(ENDED))
    assert.equal(t.k.w.sessionStorage.getItem(KEY), null)
  })
})

describe('what the page shows a guest', () => {
  it('has no e-mail, mobile or salary anywhere, tells the guest only how many scorecards are in, and has no sentence a guest could never act on', async () => {
    const t = await mountPage({ id: ID })
    await openWith(t)

    const html = t.k.w.document.body.innerHTML
    const body = text(t)

    for (const leak of ['mobile', 'Mobile', 'salary', 'Salary', 'expected_salary', 'recruiter', 'Recruiter', 'SENTINEL', 'access_id']) {
      assert.ok(!html.includes(leak), leak + ' is not on the page')
    }
    assert.ok(!/[\w.]+@[\w.]+\.\w+/.test(body), 'no e-mail address is printed')

    assert.ok(body.includes('The other interviewers'))
    assert.ok(body.includes('1 of 3 interviewers have submitted.'))
    assert.ok(body.includes('Guest interviewers are told how many scorecards are in, not what they say.'))
    assert.ok(!body.includes('Their names and words are not shown until you submit your scorecard.'), 'a guest is never promised what they will never see')
    assert.ok(!body.includes('Back to my interviews'))
    assert.ok(!body.includes('!'), 'no exclamation mark')
  })
})

describe('the source of the page and its client', () => {
  const root = join(__dirname, '..', '..')
  const read = (path: string) => readFileSync(join(root, path), 'utf8')

  it('read no staff session, set no Authorization header, never touch localStorage and load nothing from elsewhere', () => {
    for (const path of ['lib/interview-guest-api.ts', 'app/interview/page.tsx', 'app/interview/layout.tsx']) {
      const code = read(path).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:])\/\/.*$/gm, '$1')

      assert.doesNotMatch(code, /localStorage/, path + ' never touches localStorage')
      assert.doesNotMatch(code, /Authorization|Bearer/i, path + ' sends no Authorization header')
      assert.doesNotMatch(code, /readLaravelSession|getLaravelContext|apiClient|webClient/, path + ' reads no staff session and uses no staff client')
      assert.doesNotMatch(code, /<script|next\/script|@vercel\/analytics|googletagmanager|fonts\.googleapis|https?:\/\/[a-z]/i, path + ' loads nothing from elsewhere')
    }
  })

  it('the page file exports only the default page (Next.js refuses to build a page that exports anything else)', () => {
    const named = read('app/interview/page.tsx').match(/^export\s+(?!default\b).*/gm) ?? []

    assert.deepEqual(named, [])
    assert.match(read('app/interview/page.tsx'), /^export default function InterviewGuestPage\(/m)
    // the layout is where the page's metadata lives: never indexed, never followed
    assert.match(read('app/interview/layout.tsx'), /robots: \{ index: false, follow: false \}/)
  })

  it('the address of the page is a bare page: no employee providers, no analytics (the portal boundary), and the proxy never guards it', () => {
    const { isGuestInterviewPath } = require('../../lib/interview-guest-paths') as typeof import('../../lib/interview-guest-paths')

    assert.ok(isGuestInterviewPath('/interview') && isGuestInterviewPath('/interview/x'))
    assert.ok(!isGuestInterviewPath('/interviews') && !isGuestInterviewPath('/module/talent-management/my-interviews') && !isGuestInterviewPath('/dashboard'))
    assert.match(read('components/portal/portal-boundary.tsx'), /isGuestInterviewPath/)
  })
})
