import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { ALL_LINKS, SUMMARY, failure, myTalentScreen, ok, type Call } from './my-talent-kit'
import { designBreaches } from './my-test-kit'

/**
 * "MY INTERVIEWS" (Talent interviewer programme, wave 1, 26 Dec 2026): the interviews an employee is on, and the brief of each. The REAL screens, hooks, service and API client; only
 * `fetch` is a stand-in, answering in the shapes of hp_erp's MyTalentInterviewsController.
 *
 * EXPECTED, written before the assertions:
 *   list        two groups, "Upcoming" and "Earlier"; a row is the candidate, the role, the day and time, "Interview N" and a status chip with its WORD; a search narrows by candidate or role
 *   states      loading, "You are not on any interview yet.", "Could not load your interviews. Try again." with a way to try again, a server that has no such screen is "not available"
 *   brief       a row opens its brief inside the same screen with a Back button; the interview, the candidate, the resume, the screening summary (labelled an AI estimate), every test as
 *               "Test N of M" with a band WORD, the competency bars without marks or fit, "Questions you could ask", the shortlist decision (label only), the panel, and one quiet line:
 *               "Your scorecard is not available on this server yet." where a server sends none (wave 2 changed this line on purpose: the scorecard itself is lib/talent/my-interviews-scorecard.test.tsx)
 *   never       no salary, e-mail, mobile, recruiter, offer, marks, reason or decider text is drawn from a payload that carries those keys
 *   resume      "Open resume" asks for the link when it is pressed, opens a tab it made BEFORE asking (cut off from this page) and sends it to the address; a refused tab leaves a link with
 *               rel="noopener noreferrer"; a resume that cannot be opened says so; there is no button when the candidate has no file
 *   summary     My Talent shows ONE linked row "My interviews" with "N upcoming" only when N is above 0
 *   map         the screen is bound by its link and needs no menu id
 */

type Screen = Awaited<ReturnType<typeof myTalentScreen>>

let active: Screen | null = null
const originals: Array<() => void> = []

afterEach(async () => {
  for (const restore of originals.splice(0)) restore()
  active?.restore()
  active = null
  await disposeAll()
})

const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value))

const row = (over: Record<string, unknown> = {}) => ({
  interview_id: 71, candidate_name: 'Aarav Shah', job_title: 'Mathematics Teacher', date: '2099-01-12', time: '10:30', status: 'Scheduled', status_key: 'scheduled',
  interview_no: 2, group: 'upcoming', ...over,
})

const LIST = {
  interviews: [
    row(),
    row({ interview_id: 72, candidate_name: 'Zeenat Khan', job_title: 'Art Coordinator', date: '2099-02-03', time: '14:05', interview_no: 1 }),
    row({ interview_id: 73, candidate_name: 'Ravi Menon', job_title: 'Mathematics Teacher', date: '2098-11-20', time: '09:00', status: 'Completed', status_key: 'completed', interview_no: 3, group: 'earlier' }),
    row({ interview_id: 74, candidate_name: 'Isha Rao', job_title: 'Librarian', date: '2098-12-01', time: null, status: 'Cancelled', status_key: 'cancelled', interview_no: 1, group: 'earlier' }),
  ],
  page: 1, per_page: 30, total: 4, has_more: false, counts: { upcoming: 2, earlier: 2 },
}

/** What a server must never send, planted in the payload: the screen draws only the fields it names, so none of these may reach the page. */
// wave 2 (changed on purpose): the decision's REASON is no longer a sentinel. The server withholds it until the person's own scorecard is submitted and then sends it, and the screen draws what arrives.
const SENTINELS = ['SENTINEL-EMAIL', 'SENTINEL-MOBILE', '987654', 'SENTINEL-RECRUITER', 'SENTINEL-OFFER', 'SENTINEL-DECIDER', 'SENTINEL-AI', 'SENTINEL-RESUME', 'SENTINEL-OTHER-SCORECARD', 'store.example.test']

const BRIEF = {
  interview: {
    id: 71, interview_no: 2, date: '2099-01-12', time: '14:05', duration_minutes: 90, status: 'Scheduled', status_key: 'scheduled', location: 'Room 7',
    panel: [{ name: 'Meera Shah', is_me: true }, { name: 'Dev Patel', is_me: false }], mode: null, meeting_link: null, instructions: null,
  },
  candidate_pack: {
    pack_version: 1, audience: 'interviewer', generated_at: '2099-01-01T00:00:00+00:00',
    application: {
      id: 5, name: 'Aarav Shah', job_title: 'Mathematics Teacher', department: 'Science', applied_on: '2098-12-20', stage: 'Interview',
      profile: { experience: '6 years', education: 'M.Sc. Mathematics', skills: ['Algebra', 'Calculus'], certifications: ['B.Ed'], current_location: 'Surat', employment_type: 'Full-Time' },
      email: 'SENTINEL-EMAIL@leak.example.test', mobile: 'SENTINEL-MOBILE', expected_salary: 987654, recruiter: { id: 3, name: 'SENTINEL-RECRUITER' },
    },
    resume: { has_file: true, url: 'https://store.example.test/public/hp_resume/SENTINEL-RESUME.pdf' },
    screening: { summary: { strengths: ['Clear lesson plans'], gaps: ['No classroom technology'] }, ai: { recommendation: 'SENTINEL-AI' } },
    assessment: {
      rounds_total: 2, complete: false,
      rounds: [
        {
          round_no: 1, name: 'Subject test', kind: 'competency', state: 'graded', band: 'meets', percent: 71, score: 14, max_score: 20, pass_percent: 50,
          competencies: [
            { competency_id: 7, name: 'Problem solving', required_level: 3, level: 2, gap: 1, mandatory: true, score_percent: 64 },
            { competency_id: 8, name: 'Communication', required_level: 2, level: 4, gap: 0, mandatory: false },
          ],
          probes: [{ competency: 'Problem solving', topics: ['Breaks a problem into steps', 'Checks the answer'] }],
        },
        { round_no: 2, name: 'Aptitude test', kind: 'simple', state: 'invited', band: 'pending', competencies: [], probes: [] },
      ],
    },
    verdict: { value: 'advance', label: 'Move to interview', reason: 'SENTINEL-REASON', by: 'SENTINEL-DECIDER' },
    interviews: [{ interview_no: 1, date: '2099-01-02', time: '10:00', status: 'Completed', is_mine: false }, { interview_no: 2, date: '2099-01-12', time: '14:05', status: 'Scheduled', is_mine: true }],
    offer: { id: 1, status: 'SENTINEL-OFFER' },
    scorecards: [{ comment: 'SENTINEL-OTHER-SCORECARD' }],
  },
  my_scorecard: null,
  others: { text: 'SENTINEL-OTHER-SCORECARD' },
  feedback_state: 'not_available_yet',
}

interface Options {
  list?: unknown
  brief?: unknown
  link?: unknown
  search?: string
  links?: string[]
  respond?: (call: Call) => unknown | Promise<unknown>
}

async function openScreen(opts: Options = {}) {
  const screen = await myTalentScreen({
    links: opts.links,
    pathname: '/module/talent-management/my-interviews',
    search: opts.search,
    respond: async (call) => {
      const own = opts.respond ? await opts.respond(call) : undefined
      if (own !== undefined) return own
      if (/\/me\/talent\/interviews\/\d+\/resume-link$/.test(call.path)) return opts.link === undefined ? ok({ url: 'https://signed.example.test/resume.pdf?expiration=1', expires_at: '2099-01-01T00:05:00+00:00' }) : opts.link
      if (/\/me\/talent\/interviews\/\d+$/.test(call.path)) return opts.brief === undefined ? ok(clone(BRIEF)) : opts.brief
      if (call.path.endsWith('/me/talent/interviews')) return opts.list === undefined ? ok(clone(LIST)) : opts.list
      return undefined
    },
  })
  active = screen
  const { MyInterviews } = await import('../../components/domain/talent/interviews/my-interviews')
  await screen.mount(screen.k.h(MyInterviews, null), 100)
  return screen
}

const text = (screen: Screen) => textOf(screen.k.w.document.body)
const buttons = (screen: Screen) => screen.k.all('button')
const buttonWith = (screen: Screen, words: string) => buttons(screen).find((candidate) => textOf(candidate).includes(words))
const asked = (screen: Screen) => screen.calls.map((call) => `${call.method} ${call.path.replace(/^.*\/api/, '')}`)

async function openBrief(opts: Options = {}) {
  const screen = await openScreen(opts)
  const opener = buttonWith(screen, 'Aarav Shah')
  assert.ok(opener, 'the row of the first interview')
  await screen.k.click(opener)
  await screen.k.tick(100)
  return screen
}

/** A stand-in for window.open: records what it was asked and hands back a tab that records where it was sent. */
function stubWindowOpen(screen: Screen, refuse = false) {
  const opened: Array<{ url: string; target: string }> = []
  const tab = { closed: false, opener: 'this page' as unknown, sent: [] as string[], location: { replace(url: string) { tab.sent.push(url) } }, close() { tab.closed = true } }
  const windowObject = screen.k.w as unknown as { open: unknown }
  const original = windowObject.open
  windowObject.open = (url: string, target: string) => {
    opened.push({ url, target })
    return refuse ? null : tab
  }
  originals.push(() => { windowObject.open = original })
  return { opened, tab }
}

describe('the list', () => {
  it('has the groups Upcoming and Earlier, and a row for each interview with the candidate, the role, the day and time, the interview number and a status word', async () => {
    const screen = await openScreen()
    const page = text(screen)

    assert.match(page, /My interviews/)
    assert.match(page, /Upcoming 2 interviews/)
    assert.match(page, /Earlier 2 interviews/)
    assert.ok(page.indexOf('Upcoming') < page.indexOf('Earlier'))

    const first = textOf(buttonWith(screen, 'Aarav Shah') ?? null)
    assert.match(first, /Aarav Shah/)
    assert.match(first, /Mathematics Teacher, Interview 2/)
    assert.match(first, /12 Jan 2099 at 10:30 am/)
    assert.match(first, /Scheduled/)

    assert.match(textOf(buttonWith(screen, 'Zeenat Khan') ?? null), /Art Coordinator, Interview 1.*3 Feb 2099 at 2:05 pm.*Scheduled/)
    assert.match(textOf(buttonWith(screen, 'Ravi Menon') ?? null), /Interview 3.*20 Nov 2098 at 9:00 am.*Completed/)
    assert.match(textOf(buttonWith(screen, 'Isha Rao') ?? null), /Librarian, Interview 1.*1 Dec 2098.*Cancelled/, 'an interview with no time says only the day')
  })

  it('lists upcoming first and earlier after, in the order the server sent them', async () => {
    const screen = await openScreen()
    const names = buttons(screen).map((candidate) => /Aarav|Zeenat|Ravi|Isha/.exec(textOf(candidate))?.[0]).filter(Boolean)

    assert.deepEqual(names, ['Aarav', 'Zeenat', 'Ravi', 'Isha'])
  })

  it('never says a status with a colour alone: every status chip carries its word, and a cancelled one says Cancelled', async () => {
    const screen = await openScreen()
    const chips = screen.k.all('button').flatMap((candidate) => Array.from(candidate.querySelectorAll('div')).filter((div) => /^(Scheduled|Completed|Cancelled)$/.test(textOf(div))))

    assert.equal(chips.length, 4)
    assert.deepEqual(chips.map(textOf), ['Scheduled', 'Scheduled', 'Completed', 'Cancelled'])
    for (const chip of chips) assert.notEqual(textOf(chip), '')
  })

  it('asks the server only for the caller\'s own list, with no person named', async () => {
    const screen = await openScreen()
    const calls = screen.calls.filter((call) => call.path.includes('/me/talent/interviews'))

    assert.equal(calls.length, 1)
    assert.equal(calls[0].method, 'GET')
    assert.equal(calls[0].search, '', 'nothing about a person, an organisation or a filter is sent')
  })

  it('says so when the person is on no interview', async () => {
    const screen = await openScreen({ list: ok({ interviews: [], page: 1, per_page: 30, total: 0, has_more: false, counts: { upcoming: 0, earlier: 0 } }) })

    assert.match(text(screen), /You are not on any interview yet\./)
    assert.equal(screen.k.all('input').length, 0, 'there is nothing to search')
  })

  it('says it could not load, offers Try again, and shows the list when the second try works', async () => {
    let attempts = 0
    const screen = await openScreen({
      respond: (call) => {
        if (call.path.endsWith('/me/talent/interviews') && attempts++ === 0) return failure(500, 'The server is having a bad day.')
        return undefined
      },
    })

    assert.match(text(screen), /Could not load your interviews\. Try again\./)
    const retry = buttonWith(screen, 'Try again')
    assert.ok(retry)

    await screen.k.click(retry)
    await screen.k.tick(100)

    assert.doesNotMatch(text(screen), /Could not load/)
    assert.match(text(screen), /Aarav Shah/)
  })

  it('treats a server that does not have the screen yet as "not available", not as an error to retry', async () => {
    const screen = await openScreen({ list: failure(404, 'The route api/me/talent/interviews could not be found.') })

    assert.match(text(screen), /My interviews is not available on this server yet\./)
    assert.doesNotMatch(text(screen), /could not be found/)
    assert.equal(buttonWith(screen, 'Try again'), undefined)
  })

  it('says the sign-in has ended, with nothing to retry, on a 401', async () => {
    const screen = await openScreen({ list: failure(401, 'Token expired') })

    assert.match(text(screen), /Your session has ended\. Sign in again to continue\./)
    assert.equal(buttonWith(screen, 'Try again'), undefined)
  })

  it('narrows the rows by candidate or role as the person types, and Clear brings them back', async () => {
    const screen = await openScreen()
    const box = screen.k.one('input[aria-label="Search interviews"]')
    assert.ok(box)

    await typeInto(screen.k, box, 'zeenat')
    await screen.k.tick(450)
    assert.ok(buttonWith(screen, 'Zeenat Khan'))
    assert.equal(buttonWith(screen, 'Aarav Shah'), undefined)
    assert.match(text(screen), /Upcoming 1 interview\b/)
    assert.match(text(screen), /Earlier No earlier interviews\./)

    await typeInto(screen.k, box, 'librarian')
    await screen.k.tick(450)
    assert.ok(buttonWith(screen, 'Isha Rao'))
    assert.match(text(screen), /Upcoming Nothing is coming up\./)

    await typeInto(screen.k, box, 'nobody here')
    await screen.k.tick(450)
    assert.match(text(screen), /No interview matches that search\./)

    const clear = buttonWith(screen, 'Clear filters')
    assert.ok(clear)
    await screen.k.click(clear)
    await screen.k.tick(450)
    assert.ok(buttonWith(screen, 'Aarav Shah') && buttonWith(screen, 'Ravi Menon'))
  })

  it('asks for the next page while the server says there is more, and shows them together', async () => {
    const more = (page: number) => ok({ interviews: [row({ interview_id: 100 + page, candidate_name: `Candidate ${page}` })], page, per_page: 30, total: 3, has_more: page < 3, counts: { upcoming: 3, earlier: 0 } })
    const screen = await openScreen({
      respond: (call) => {
        if (!call.path.endsWith('/me/talent/interviews')) return undefined
        return more(Number(call.query.get('page') ?? '1'))
      },
    })

    assert.deepEqual(screen.calls.filter((call) => call.path.endsWith('/me/talent/interviews')).map((call) => call.query.get('page')), [null, '2', '3'])
    assert.ok(buttonWith(screen, 'Candidate 1') && buttonWith(screen, 'Candidate 2') && buttonWith(screen, 'Candidate 3'))
    assert.match(text(screen), /Upcoming 3 interviews/)
  })
})

describe('the brief', () => {
  it('opens inside the same screen from a row, with a Back button, and Back returns to the list', async () => {
    const screen = await openBrief()

    assert.ok(asked(screen).includes('GET /me/talent/interviews/71'))
    assert.match(text(screen), /Aarav Shah/)
    assert.match(text(screen), /Mathematics Teacher, Interview 2/)
    assert.deepEqual(screen.router.written, [], 'no new route: the address is not written')

    const back = buttonWith(screen, 'Back to my interviews')
    assert.ok(back)
    await screen.k.click(back)
    await screen.k.tick(100)

    assert.match(text(screen), /Upcoming 2 interviews/)
    assert.equal(buttonWith(screen, 'Back to my interviews'), undefined)
  })

  it('takes keyboard focus when it opens, and gives focus back to the row it came from when the person goes Back', async () => {
    const screen = await openScreen()
    const opener = buttonWith(screen, 'Zeenat Khan')
    assert.ok(opener)
    await screen.k.click(opener)
    await screen.k.tick(100)

    // the pressed row left the page: focus is on the brief, and the next Tab is its Back button
    const held = screen.k.w.document.activeElement as HTMLElement
    assert.equal(held.getAttribute('tabindex'), '-1')
    assert.ok(held.contains(buttonWith(screen, 'Back to my interviews') as HTMLElement))
    assert.notEqual(held, screen.k.w.document.body)

    await screen.k.click(buttonWith(screen, 'Back to my interviews') as HTMLElement)
    await screen.k.tick(100)

    // the list is back, and focus is on the row of the interview that was open (not on the first row, not on the page)
    const back = screen.k.w.document.activeElement as HTMLElement
    assert.equal(back.tagName, 'BUTTON')
    assert.match(textOf(back), /Zeenat Khan/)
    assert.equal(back.closest('li')?.getAttribute('data-interview-id'), '72')
  })

  it('has the parts in the order the interviewer reads them, and ends with the scorecard and then the other interviewers (wave 2: changed on purpose, it ended with one quiet line)', async () => {
    const screen = await openBrief()
    const page = text(screen)
    const order = ['The interview', 'The candidate', 'Resume', 'Screening summary', 'Tests', 'Shortlist decision', 'The panel', 'Your scorecard is not available on this server yet.', 'The other interviewers']
    const at = order.map((heading) => page.indexOf(heading))

    assert.ok(at.every((position) => position >= 0), `every part is there: ${JSON.stringify(at)}`)
    assert.deepEqual([...at].sort((a, b) => a - b), at, 'in this order')
    assert.ok(page.endsWith('Their names and words are not shown until you submit your scorecard.'))
  })

  it('says the interview in plain words: when, how long, where, which interview, and who is on the panel with the person marked', async () => {
    const screen = await openBrief()
    const page = text(screen)

    assert.match(page, /When 12 Jan 2099 at 2:05 pm/)
    assert.match(page, /How long 1 hour 30 minutes/)
    assert.match(page, /Where Room 7/)
    assert.match(page, /Which interview Interview 2/)
    assert.match(page, /Meera Shah \(you\)/)
    assert.match(page, /Dev Patel/)
    assert.doesNotMatch(page, /Dev Patel \(you\)/)
  })

  it('summarises the candidate: role, department, when they applied, experience, education, place, type, skills and certifications', async () => {
    const screen = await openBrief()
    const page = text(screen)

    for (const expected of [/Role Mathematics Teacher/, /Department Science/, /Applied on 20 Dec 2098/, /Experience 6 years/, /Education M\.Sc\. Mathematics/, /Location Surat/, /Employment type Full-Time/, /Skills Algebra Calculus/, /Certifications B\.Ed/]) {
      assert.match(page, expected)
    }
  })

  it('labels the screening summary an AI estimate and lists strengths and gaps', async () => {
    const screen = await openBrief()
    const page = text(screen)

    assert.match(page, /Screening summary/)
    assert.match(page, /AI estimate/)
    assert.match(page, /Strengths Clear lesson plans/)
    assert.match(page, /Gaps No classroom technology/)
  })

  it('shows every test as "Test N of M" with a band in words, the competency gaps, and questions to ask', async () => {
    const screen = await openBrief()
    const rounds = screen.k.all('[data-testid="brief-round"]')

    assert.equal(rounds.length, 2)
    const first = textOf(rounds[0])
    assert.match(first, /Test 1 of 2/)
    assert.match(first, /Subject test/)
    assert.match(first, /Meets the bar/)
    assert.match(first, /Problem solving/)
    assert.match(first, /Mandatory/)
    assert.match(first, /Below the requirement/)
    assert.match(first, /Meets the requirement/, 'Communication is above what the role needs')
    assert.match(first, /The role needs level 3/)
    assert.match(first, /Questions you could ask/)
    assert.match(first, /Problem solving Breaks a problem into steps Checks the answer/)

    const second = textOf(rounds[1])
    assert.match(second, /Test 2 of 2/)
    assert.match(second, /Aptitude test/)
    assert.match(second, /Not marked yet/)
    assert.match(second, /invited to this test and has not started it/)
    assert.doesNotMatch(second, /Questions you could ask/)
  })

  it('draws the competency bars without marks, without a percent and without the fit figure', async () => {
    const screen = await openBrief()
    const page = text(screen)

    assert.match(page, /Competencies/)
    assert.doesNotMatch(page, /% of the marks/)
    assert.doesNotMatch(page, /No marks yet/)
    assert.doesNotMatch(page, /Fit to the role/)
    assert.doesNotMatch(page, /\d+%/, 'there is no percent anywhere on the page')
    assert.doesNotMatch(page, /\b(score|marks|passed|pass mark)\b/i)
    assert.equal(screen.k.all('[role="meter"]').length, 2)
  })

  it('shows the shortlist decision as its label, and the reason only when the server sends it (after your own scorecard); the key a payload names `by` is never read', async () => {
    const screen = await openBrief()

    assert.match(text(screen), /Shortlist decision Move to interview/)
    assert.match(text(screen), /Reason: SENTINEL-REASON/)
    assert.doesNotMatch(text(screen), /SENTINEL-DECIDER/)

    const pending = clone(BRIEF)
    pending.candidate_pack.verdict = { value: null, label: 'No decision yet', reason: null, by: null } as never
    await disposeAll()
    active?.restore()
    const again = await openBrief({ brief: ok(pending) })
    assert.match(text(again), /Shortlist decision No decision yet/)
  })

  it('draws no decision at all for a server that has none yet', async () => {
    const old = clone(BRIEF)
    old.candidate_pack.verdict = null as never
    const screen = await openBrief({ brief: ok(old) })

    assert.doesNotMatch(text(screen), /Shortlist decision/)
    assert.match(text(screen), /Your scorecard is not available on this server yet\./)
  })

  it('draws no salary, e-mail, mobile, recruiter, offer, mark, reason, decider or other interviewer\'s scorecard from a payload that carries them', async () => {
    const screen = await openBrief()
    const html = screen.k.w.document.body.innerHTML + text(screen)

    for (const sentinel of SENTINELS) assert.ok(!html.includes(sentinel), `the page must not carry ${sentinel}`)
    for (const word of ['e-mail', 'Email', 'Mobile', 'Salary', 'Recruiter', 'Offer', 'Percent']) assert.doesNotMatch(text(screen), new RegExp(`\\b${word}\\b`), word)
    assert.doesNotMatch(text(screen), /\b14\b|\b71\b|\b64\b/, 'no mark, percent or score digits from the payload')
  })

  it('says a cancelled interview is cancelled and still shows the candidate', async () => {
    const cancelled = clone(BRIEF)
    cancelled.interview.status = 'Cancelled'
    cancelled.interview.status_key = 'cancelled'
    const screen = await openBrief({ brief: ok(cancelled) })

    assert.match(text(screen), /This interview was cancelled\./)
    assert.match(text(screen), /Cancelled/)
    assert.match(text(screen), /Aarav Shah/)
  })

  it('says there is no test, or none sat yet, in a sentence', async () => {
    const none = clone(BRIEF)
    none.candidate_pack.assessment = { rounds_total: 0, complete: false, rounds: [] } as never
    none.candidate_pack.screening = { summary: { strengths: [], gaps: [] } } as never
    const screen = await openBrief({ brief: ok(none) })

    assert.match(text(screen), /There is no test for this role\./)
    assert.match(text(screen), /There is no screening summary for this candidate yet\./)

    const planned = clone(BRIEF)
    planned.candidate_pack.assessment = { rounds_total: 2, complete: false, rounds: [] } as never
    await disposeAll()
    active?.restore()
    const again = await openBrief({ brief: ok(planned) })
    assert.match(text(again), /The candidate has not sat a test yet\./)
  })

  it('carries the facts of wave two when the server sends them: how, a meeting link, and instructions', async () => {
    const wave2 = clone(BRIEF)
    Object.assign(wave2.interview, { mode: 'video', meeting_link: 'https://meet.example.test/abc', instructions: 'Ask about lesson plans.' })
    const screen = await openBrief({ brief: ok(wave2) })

    assert.match(text(screen), /How Video call/)
    assert.match(text(screen), /Instructions for the panel Ask about lesson plans\./)
    const link = screen.k.all('a').find((anchor) => anchor.getAttribute('href') === 'https://meet.example.test/abc')
    assert.ok(link)
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer')
    assert.equal(link.getAttribute('target'), '_blank')

    const unsafe = clone(BRIEF)
    Object.assign(unsafe.interview, { meeting_link: 'javascript:alert(1)' })
    await disposeAll()
    active?.restore()
    const safe = await openBrief({ brief: ok(unsafe) })
    assert.equal(safe.k.all('a').filter((anchor) => /javascript:/.test(anchor.getAttribute('href') ?? '')).length, 0, 'only a web address becomes a link')
  })

  it('says "not found" with a way back for an interview that is not theirs or not there, and offers no retry', async () => {
    const screen = await openBrief({ brief: failure(404, 'This interview was not found.') })

    assert.match(text(screen), /This interview was not found\./)
    assert.ok(buttonWith(screen, 'Back to my interviews'))
    assert.equal(buttonWith(screen, 'Retry'), undefined)
  })

  it('says a failure in words and retries it', async () => {
    let attempts = 0
    const screen = await openBrief({
      respond: (call) => (/\/interviews\/71$/.test(call.path) && attempts++ === 0 ? failure(500, 'The brief could not be built.') : undefined),
    })

    assert.match(text(screen), /The brief could not be built\./)
    const retry = buttonWith(screen, 'Retry')
    assert.ok(retry)
    await screen.k.click(retry)
    await screen.k.tick(100)

    assert.match(text(screen), /The interview/)
    assert.match(text(screen), /Aarav Shah/)
  })

  it('opens straight on the brief when the address names the interview (?interview=71)', async () => {
    const screen = await openScreen({ search: 'interview=71' })

    assert.ok(asked(screen).includes('GET /me/talent/interviews/71'))
    assert.ok(buttonWith(screen, 'Back to my interviews'))
    assert.equal(asked(screen).includes('GET /me/talent/interviews'), false, 'the list is not asked for first')

    const junk = await (async () => { await disposeAll(); active?.restore(); return openScreen({ search: 'interview=abc' }) })()
    assert.match(text(junk), /Upcoming 2 interviews/, 'a number that is not a number opens the list')
  })
})

describe('the resume', () => {
  it('opens a tab when the button is pressed, asks for the link, and sends the tab to the signed address', async () => {
    const screen = await openBrief()
    const { opened, tab } = stubWindowOpen(screen)

    assert.equal(asked(screen).filter((call) => call.endsWith('/resume-link')).length, 0, 'nothing is asked for until the button is pressed')

    const button = buttonWith(screen, 'Open resume')
    assert.ok(button)
    await screen.k.click(button)
    await screen.k.tick(100)

    assert.deepEqual(asked(screen).filter((call) => call.endsWith('/resume-link')), ['GET /me/talent/interviews/71/resume-link'])
    assert.equal(opened.length, 1)
    assert.equal(opened[0].target, '_blank')
    assert.equal(opened[0].url, 'about:blank', 'the tab is opened before the address is known, so a pop-up blocker allows it')
    assert.equal(tab.opener, null, 'cut off from this page, as rel="noopener" does for a link')
    assert.deepEqual(tab.sent, ['https://signed.example.test/resume.pdf?expiration=1'])
    assert.equal(tab.closed, false)
    assert.doesNotMatch(screen.k.w.document.body.innerHTML, /signed\.example\.test/, 'the address is not kept on the page once it has been used')
  })

  it('leaves an ordinary link, with rel="noopener noreferrer", when the browser refused the new tab', async () => {
    const screen = await openBrief()
    stubWindowOpen(screen, true)

    await screen.k.click(buttonWith(screen, 'Open resume') as HTMLElement)
    await screen.k.tick(100)

    const link = screen.k.all('a').find((anchor) => anchor.getAttribute('href') === 'https://signed.example.test/resume.pdf?expiration=1')
    assert.ok(link, 'a link to press')
    assert.equal(link.getAttribute('rel'), 'noopener noreferrer')
    assert.equal(link.getAttribute('target'), '_blank')
    assert.match(text(screen), /Your browser did not open a new tab\./)
  })

  it('says so, with no address in it, and closes the empty tab when the resume cannot be opened', async () => {
    const screen = await openBrief({ link: failure(404, 'The resume could not be opened. It may not be on file. Ask HR for it.') })
    const { tab } = stubWindowOpen(screen)

    await screen.k.click(buttonWith(screen, 'Open resume') as HTMLElement)
    await screen.k.tick(100)

    assert.match(text(screen), /The resume could not be opened\. It may not be on file\. Ask HR for it\./)
    assert.equal(tab.closed, true)
    assert.deepEqual(tab.sent, [])
    assert.ok(buttonWith(screen, 'Open resume'), 'the button is back, to try again')
  })

  it('refuses an address that is not a web address', async () => {
    const screen = await openBrief({ link: ok({ url: 'javascript:alert(1)', expires_at: '2099-01-01T00:05:00+00:00' }) })
    const { tab } = stubWindowOpen(screen)

    await screen.k.click(buttonWith(screen, 'Open resume') as HTMLElement)
    await screen.k.tick(100)

    assert.deepEqual(tab.sent, [])
    assert.equal(tab.closed, true)
    assert.match(text(screen), /The resume could not be opened/)
  })

  it('has no resume section and no button when the candidate has no file', async () => {
    const without = clone(BRIEF)
    without.candidate_pack.resume = { has_file: false } as never
    const screen = await openBrief({ brief: ok(without) })

    assert.equal(buttonWith(screen, 'Open resume'), undefined)
    assert.doesNotMatch(text(screen), /Resume/)
  })
})

describe('the My Talent summary row', () => {
  function listOf(total: number) {
    return { status: 1, message: 'ok', data: [], pagination: { page: 1, per_page: 1, total, last_page: Math.max(1, total) }, summary: null }
  }

  async function openDashboard(summary: unknown, links?: string[]) {
    const screen = await myTalentScreen({
      links,
      pathname: '/module/talent-management/talent-dashboard',
      respond: (call) => {
        if (call.path.endsWith('/me/talent/summary')) return ok(clone(summary))
        if (call.path.endsWith('/performance/reviews') || call.path.endsWith('/performance/goals')) return listOf(1)
        return undefined
      },
    })
    active = screen
    const { MyTalent } = await import('../../components/domain/talent/dashboard/my-talent')
    await screen.mount(screen.k.h(MyTalent, null), 100)
    return screen
  }

  const MENU = [...ALL_LINKS, '/module/talent-management/my-interviews']

  it('shows ONE linked row "My interviews" with the number upcoming, only when the number is above 0', async () => {
    const screen = await openDashboard({ ...SUMMARY, interviews: { upcoming: 3 } }, MENU)
    const page = text(screen)

    assert.match(page, /My interviews 3 upcoming/)
    assert.equal(screen.k.all('h2').filter((heading) => textOf(heading) === 'My interviews').length, 1)
    const link = screen.k.all('a').find((anchor) => textOf(anchor) === 'Open my interviews')
    assert.ok(link)
    assert.equal(link.getAttribute('href'), '/module/talent-management/my-interviews')
  })

  it('draws no row for 0, for a server that does not send the number, or for a person whose menu has no such screen (the figure stays, the link goes)', async () => {
    assert.doesNotMatch(text(await openDashboard({ ...SUMMARY, interviews: { upcoming: 0 } }, MENU)), /My interviews/)

    await disposeAll()
    active?.restore()
    assert.doesNotMatch(text(await openDashboard({ ...SUMMARY }, MENU)), /My interviews/)

    await disposeAll()
    active?.restore()
    const noLink = await openDashboard({ ...SUMMARY, interviews: { upcoming: 2 } })
    assert.match(text(noLink), /My interviews 2 upcoming/)
    assert.equal(noLink.k.all('a').filter((anchor) => textOf(anchor) === 'Open my interviews').length, 0)
  })
})

describe('the service and the map', () => {
  it('reads every page, keeps only the rows it can use, and says when there are more pages than it asks for', async () => {
    const screen = await myTalentScreen({
      respond: (call) => {
        if (!call.path.endsWith('/me/talent/interviews')) return undefined
        const page = Number(call.query.get('page') ?? '1')
        return ok({ interviews: [row({ interview_id: page }), { interview_id: 0 }, 'junk', null, { nothing: true }], page, per_page: 30, total: 99, has_more: true, counts: { upcoming: 99, earlier: 0 } })
      },
    })
    active = screen
    const { myInterviewsService } = await import('../../services/talent/me')

    const list = await myInterviewsService.list()

    assert.equal(screen.calls.length, 10, 'it stops at ten pages')
    assert.equal(list.truncated, true)
    assert.equal(list.interviews.length, 10, 'the rows it could not use are dropped')
    assert.equal(list.total, 99)
  })

  it('keeps only the fields the screen draws, and gives every missing one a plain default', async () => {
    const screen = await myTalentScreen({ respond: (call) => (/interviews\/71$/.test(call.path) ? ok({ interview: { id: 71 }, candidate_pack: {} }) : undefined) })
    active = screen
    const { myInterviewsService } = await import('../../services/talent/me')

    const brief = await myInterviewsService.brief(71)

    assert.equal(brief.interview.status, 'Scheduled')
    assert.deepEqual(brief.interview.panel, [])
    assert.equal(brief.candidate_pack.application.name, 'Candidate')
    assert.deepEqual(brief.candidate_pack.assessment, { rounds_total: 0, complete: false, rounds: [] })
    assert.equal(brief.candidate_pack.verdict, null)
    assert.equal(brief.my_scorecard, null)
    assert.equal(brief.others, null)

    const full = await (async () => {
      screen.restore()
      const again = await myTalentScreen({ respond: (call) => (/interviews\/71$/.test(call.path) ? ok(clone(BRIEF)) : undefined) })
      active = again
      return myInterviewsService.brief(71)
    })()
    const held = JSON.stringify(full)
    for (const sentinel of SENTINELS) assert.ok(!held.includes(sentinel), `the service must not hold ${sentinel}`)
  })

  it('refuses a number that is not an interview before it asks the server anything', async () => {
    const screen = await myTalentScreen()
    active = screen
    const { myInterviewsService } = await import('../../services/talent/me')

    await assert.rejects(() => myInterviewsService.brief(0), /could not be identified/)
    await assert.rejects(() => myInterviewsService.resumeLink(-3), /could not be identified/)
    await assert.rejects(() => myInterviewsService.brief(1.5), /could not be identified/)
    assert.equal(screen.calls.length, 0)
  })

  it('binds the screen by its link and needs no menu id, in the content map of Talent Management', async () => {
    const { M3_CONTENT } = await import('../../hooks/content-map-m3')
    const { loadContentRoute } = await import('../../hooks/use-content-map')
    const { TALENT_MY_INTERVIEWS_ACCESS_LINK } = await import('../gtg-navigation')

    assert.equal(TALENT_MY_INTERVIEWS_ACCESS_LINK, '/module/talent-management/my-interviews')
    const entry = M3_CONTENT.find((route) => route.accessLink === TALENT_MY_INTERVIEWS_ACCESS_LINK)
    assert.ok(entry)
    assert.equal(entry.menuId, undefined)
    assert.equal(entry.submenuId, undefined)

    // whatever id the menu row got on this host, the link finds it
    const found = await loadContentRoute({ moduleId: '3', menuId: '999', submenuId: '4242' }, TALENT_MY_INTERVIEWS_ACCESS_LINK)
    assert.equal(found, entry)
    // and a person on another screen is not given it
    const other = await loadContentRoute({ moduleId: '3', menuId: '47', submenuId: '47' }, '/module/talent-management/recruitment')
    assert.notEqual(other, entry)
  })
})

describe('the competency bars, with the three optional props', () => {
  const COMPETENCIES = [
    { competency_id: 7, name: 'Problem solving', required_level: 3, level: 2, score_percent: 64, measured_items: 4, is_mandatory: true },
    { competency_id: 8, name: 'Communication', required_level: 2, level: null, score_percent: null, measured_items: 0, is_mandatory: false },
  ]

  async function bars(props: Record<string, unknown>, opts: { signedOut?: boolean } = {}) {
    const screen = await myTalentScreen({ respond: () => undefined })
    active = screen
    if (opts.signedOut) screen.k.w.localStorage.removeItem('userData')
    const { AssessmentCompetencyBars } = await import('../../components/domain/talent/recruitment/assessment-competency-bars')
    await screen.mount(screen.k.h(AssessmentCompetencyBars, { competencies: COMPETENCIES, fitPercent: 78, awaiting: 0, ...props } as never), 60)
    return screen
  }

  it('renders exactly as before when the props are absent: the percent of marks and the fit figure are there', async () => {
    const page = text(await bars({}))

    assert.match(page, /Fit to the role 78%/)
    assert.match(page, /64% of the marks/)
    assert.match(page, /No marks yet/)
    assert.match(page, /Level 2, .*Below the requirement/)
  })

  it('detail="band" leaves out the marks and hideFit leaves out the fit, each on its own', async () => {
    const band = text(await bars({ detail: 'band' }))
    assert.doesNotMatch(band, /% of the marks|No marks yet/)
    assert.match(band, /Fit to the role 78%/)
    assert.match(band, /Below the requirement/)
    assert.match(band, /Not measured yet/)

    await disposeAll()
    active?.restore()
    const fit = text(await bars({ hideFit: true }))
    assert.doesNotMatch(fit, /Fit to the role/)
    assert.match(fit, /64% of the marks/)
  })

  it('uses the words it is given for the levels and asks nobody when there is no sign-in (a page for an outside interviewer)', async () => {
    const screen = await bars({ names: { 2: 'Plain words two', 3: 'Plain words three' }, detail: 'band', hideFit: true }, { signedOut: true })
    const page = text(screen)

    assert.match(page, /Level 2, Plain words two/)
    assert.match(page, /The role needs level 3, Plain words three/)
    assert.equal(screen.calls.length, 0, 'nothing was asked of the server')
  })

  it('still draws nothing for a paper with no competency', async () => {
    const screen = await bars({ competencies: [] })

    assert.equal(screen.k.all('section').length, 0)
  })
})

describe('the design rules of the Talent screens, as a gate over the files of this screen', () => {
  const FILES = [
    'components/domain/talent/interviews/my-interviews.tsx',
    'components/domain/talent/interviews/interview-brief.tsx',
    'components/domain/talent/interviews/interview-format.ts',
    'components/domain/talent/interviews/open-resume.ts',
    'components/domain/talent/interviews/use-my-interviews.ts',
  ]

  it('has no hex colour, palette colour, gradient, glow, tracked or uppercase label, emoji, exclamation mark, browser date format or click on a non-control', () => {
    assert.deepEqual(designBreaches(FILES), [])
  })

  it('writes no tint behind red words and no type under 12px (the gates of the Talent folder read these files too)', async () => {
    const { readFileSync } = await import('node:fs')
    const { join } = await import('node:path')
    for (const file of FILES) {
      const source = readFileSync(join(__dirname, '..', '..', file), 'utf8')
      assert.doesNotMatch(source, /bg-destructive\/\d+|bg-red-\d+/, file)
      assert.doesNotMatch(source, /text-\[(?:9|10|11)px\]/, file)
    }
  })
})
