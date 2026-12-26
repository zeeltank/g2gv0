/**
 * THE CONSENT FILTER OF THE CANDIDATES LIST (finish run D7, 24 Dec 2026, track FE-3a). READ ONLY.
 *
 * The candidates list answers `consent_status` on every row ('recorded' or 'not_recorded') and a `summary` beside the rows (`consent_not_recorded_people` is the per-PERSON figure,
 * `consent_not_recorded_count` the per-application one). The real Recruitment screen, with only `fetch` replaced. Pinned:
 *   - a "Consent" field in "More filters" (All / Not recorded / Recorded), All by default, narrows the list like the other filters: it goes back to page 1, it makes "Clear filters" appear, it can be
 *     combined with them, and it SENDS NOTHING: no request carries a consent parameter, whether or not the field is used (the rows already say what is on file);
 *   - one plain line above the list says how many people have no consent recorded (the person figure when the answer has it, else the application figure), and says nothing for none;
 *   - a server that does not answer for consent gets no Consent field and no line: the screen is exactly what it was;
 *   - nothing is ever assumed to be on file: a row the server said nothing about reads as not recorded.
 */
import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { textOf, typeInto } from '../fields/dom-helpers'
import { myTalentScreen, type Call } from './my-talent-kit'
import { fakeBulkBackend, helpers, KAVYA, RAVI, TARA, type AppRow } from './recruitment-bulk-kit'
import { readConsent } from '../../hooks/use-recruitment'
import { consentNotRecordedLine, matchesConsent } from '../../components/domain/talent/recruitment/recruitment-format'

let active: Awaited<ReturnType<typeof myTalentScreen>> | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

type Status = 'recorded' | 'not_recorded'
type Summary = { total: number; consent_not_recorded_count: number; consent_recorded_count: number; consent_not_recorded_people?: number }

const SUMMARY: Summary = { total: 3, consent_not_recorded_count: 2, consent_recorded_count: 1, consent_not_recorded_people: 2 }

interface Options {
  rows?: AppRow[]
  /** The consent the server says for each application; a row left out has no `consent_status` at all. */
  consent?: Record<number, Status>
  /** undefined leaves the summary out of the answer, as a server that does not know it does. */
  summary?: Summary
}

async function openCandidates(options: Options = {}) {
  const rows = options.rows ?? [KAVYA, RAVI, TARA]
  const consent = options.consent ?? { [KAVYA.id]: 'recorded', [RAVI.id]: 'not_recorded', [TARA.id]: 'not_recorded' }
  const backend = fakeBulkBackend({ applications: rows })
  const screen = await myTalentScreen({
    role: 'hr_manager',
    pathname: '/module/talent-management/recruitment',
    search: 'tab=candidates',
    respond: (call: Call) => {
      if (call.method === 'GET' && call.path.endsWith('/candidate')) {
        return {
          success: true, status: true, message: 'Candidate List',
          data: rows.map((row) => ({
            candidate_id: row.id, first_name: row.first_name, last_name: row.last_name, email: row.email, mobile: row.mobile, status: row.status, stage: 'Applied',
            job_id: row.job_id, position: 'Mathematics Teacher', created_at: row.created_at,
            ...(consent[row.id] ? { consent_status: consent[row.id] } : {}),
          })),
          ...(options.summary ? { summary: options.summary } : {}),
        }
      }
      return backend.respond(call)
    },
  })
  active = screen
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), 150, 'hr_manager')
  const ui = await helpers(screen)
  const { k } = screen
  const table = ui.button('Table')
  assert.ok(table, 'the Table view is offered')
  await k.click(table)
  await k.tick(40)

  const names = () => k.all('tbody tr').map((row) => textOf(row))
  const has = (...who: string[]) => who.every((name) => names().some((row) => row.includes(name)))
  const range = () => /(\d+-\d+|0) of (\d+)/.exec(textOf(k.w.document.body))?.[0] ?? null
  const line = () => k.all('p').map((node) => textOf(node)).find((text) => /have no consent recorded|has no consent recorded/.test(text)) ?? null
  /** The Consent field lives in "More filters" (a native list), so it is looked for there: whether it is drawn, and the choice it shows. */
  const hasConsentField = async () => (await ui.moreFieldNames()).includes('Consent')
  const consentShows = () => ui.moreValue('Consent')
  return { screen, k, ui, names, has, range, line, hasConsentField, consentShows }
}

describe('the rules, without a screen', () => {
  it('matchesConsent: Any keeps every row; a row the server did not call recorded reads as NOT recorded, never as recorded', () => {
    for (const status of ['recorded', 'not_recorded', null, undefined] as const) assert.equal(matchesConsent('', status), true, `Any keeps ${String(status)}`)
    assert.equal(matchesConsent('recorded', 'recorded'), true)
    assert.equal(matchesConsent('recorded', 'not_recorded'), false)
    assert.equal(matchesConsent('recorded', null), false, 'nothing is assumed to be on file')
    assert.equal(matchesConsent('recorded', undefined), false)
    assert.equal(matchesConsent('not_recorded', 'not_recorded'), true)
    assert.equal(matchesConsent('not_recorded', null), true, 'a row nobody said anything about is not recorded')
    assert.equal(matchesConsent('not_recorded', 'recorded'), false)
  })

  it('consentNotRecordedLine: the sentence for a count, the singular for one, nothing for none', () => {
    assert.equal(consentNotRecordedLine(216), '216 people have no consent recorded.')
    assert.equal(consentNotRecordedLine(1), '1 person has no consent recorded.')
    assert.equal(consentNotRecordedLine(1284), '1,284 people have no consent recorded.')
    for (const nothing of [0, -3, null, undefined, Number.NaN]) assert.equal(consentNotRecordedLine(nothing), null, String(nothing))
  })

  it('readConsent: the person figure when the answer has it, else the application figure, else the rows; unknown for a server that says nothing', () => {
    const rows = [{ consent_status: 'not_recorded' }, { consent_status: 'recorded' }, { consent_status: 'not_recorded' }] as never
    assert.deepEqual(readConsent({ data: [], summary: { total: 284, consent_not_recorded_count: 284, consent_recorded_count: 0, consent_not_recorded_people: 216 } }), { known: true, notRecorded: 216 })
    assert.deepEqual(readConsent({ data: [], summary: { total: 10, consent_not_recorded_count: 7, consent_recorded_count: 3 } }), { known: true, notRecorded: 7 })
    assert.deepEqual(readConsent({ data: rows }), { known: true, notRecorded: 2 }, 'no summary: the rows that say so')
    assert.deepEqual(readConsent({ data: [] }), { known: false, notRecorded: 0 })
    assert.deepEqual(readConsent({ data: [{ status: 'Applied' }] as never }), { known: false, notRecorded: 0 }, 'rows that say nothing about consent')
    assert.deepEqual(readConsent(null), { known: false, notRecorded: 0 })
    assert.deepEqual(readConsent({ data: [], summary: { total: 0, consent_not_recorded_count: 0, consent_recorded_count: 0, consent_not_recorded_people: 0 } }), { known: true, notRecorded: 0 }, 'zero is a figure')
  })
})

describe('the Consent field', () => {
  it('is offered as All, Not recorded and Recorded, starts on All, and shows everybody', async () => {
    const c = await openCandidates({ summary: SUMMARY })

    assert.ok(await c.hasConsentField(), 'the field is drawn in More filters')
    assert.deepEqual(await c.ui.optionsOfMore('Consent'), ['All', 'Not recorded', 'Recorded'])
    assert.equal(await c.consentShows(), 'All')
    assert.ok(c.has('Kavya Iyer', 'Ravi Menon', 'Tara Joshi'), 'everybody is listed')
  })

  it('narrows the list to the people with no consent recorded, or to those with one, and back', async () => {
    const c = await openCandidates({ summary: SUMMARY })

    await c.ui.chooseMore('Consent', 'Not recorded')
    assert.equal(c.names().length, 2)
    assert.ok(c.has('Ravi Menon', 'Tara Joshi'))

    await c.ui.chooseMore('Consent', 'Recorded')
    assert.equal(c.names().length, 1)
    assert.ok(c.has('Kavya Iyer'))

    await c.ui.chooseMore('Consent', 'All')
    assert.equal(c.names().length, 3)
  })

  it('SENDS NOTHING: no request carries a consent parameter, and choosing a state asks the server for nothing at all', async () => {
    const c = await openCandidates({ summary: SUMMARY })
    const before = c.screen.calls.length

    await c.ui.chooseMore('Consent', 'Not recorded')
    await c.ui.chooseMore('Consent', 'Recorded')
    await c.ui.chooseMore('Consent', 'All')

    assert.equal(c.screen.calls.length, before, 'choosing a state made no request')
    assert.ok(c.screen.calls.every((call) => !call.query.has('consent') && !JSON.stringify(call.body ?? '').includes('consent')), 'and no request ever carries consent')
    assert.ok(c.screen.calls.every((call) => call.method === 'GET' || !/consent/i.test(call.path)), 'and nothing is written about consent')
  })

  it('goes back to page 1 like the other filters, makes "Clear filters" appear, and is cleared by it', async () => {
    const rows: AppRow[] = Array.from({ length: 30 }, (_, index) => ({
      id: 6000 + index, job_id: 3, first_name: `Person${index}`, last_name: 'Test', email: `p${index}@candidates.invalid`, mobile: '9000000000', status: 'Pending Review',
      created_at: '2026-12-01 10:00:00', recruiter_id: null, recruiter_name: null, tags: [],
    }))
    const consent = Object.fromEntries(rows.map((row, index) => [row.id, index % 2 === 0 ? 'recorded' : 'not_recorded'])) as Record<number, Status>
    const c = await openCandidates({ rows, consent, summary: { total: 30, consent_not_recorded_count: 15, consent_recorded_count: 15, consent_not_recorded_people: 15 } })

    assert.equal(c.range(), '1-25 of 30')
    const second = c.k.all('button').find((node) => node.getAttribute('aria-label') === 'Page 2')
    assert.ok(second)
    await c.k.click(second)
    await c.k.tick(40)
    assert.equal(c.range(), '26-30 of 30', 'on page 2')

    assert.equal(c.ui.button('Clear filters'), undefined, 'nothing is filtered yet, so there is nothing to clear')
    await c.ui.chooseMore('Consent', 'Recorded')
    assert.equal(c.range(), '1-15 of 15', 'a changed filter goes back to page 1')
    assert.ok(c.ui.button('Clear filters'), 'the filter counts')
    assert.ok(c.k.all('button').some((node) => node.getAttribute('aria-label') === 'More filters, 1 applied'), 'and More filters says one is applied')

    await c.ui.press('Clear filters')
    assert.equal(c.range(), '1-25 of 30')
    assert.equal(await c.consentShows(), 'All', 'Clear puts the field back on All')
  })

  it('is combined with the other filters', async () => {
    const c = await openCandidates({ summary: SUMMARY })

    await c.ui.chooseMore('Consent', 'Not recorded')
    const search = c.k.one('input[aria-label="Search candidates"]') as HTMLInputElement | null
    assert.ok(search)
    await typeInto(c.k, search, 'Tara')
    await c.k.tick(400) // the search is sent once typing pauses (300 ms)
    assert.equal(c.names().length, 1)
    assert.ok(c.has('Tara Joshi'))
  })

  it('reads a row the server said nothing about as not recorded, and never as recorded', async () => {
    const c = await openCandidates({ consent: { [KAVYA.id]: 'recorded' }, summary: SUMMARY })

    await c.ui.chooseMore('Consent', 'Not recorded')
    assert.ok(c.has('Ravi Menon', 'Tara Joshi'), 'the rows with no consent_status are not recorded')
    assert.ok(!c.has('Kavya Iyer'))
    await c.ui.chooseMore('Consent', 'Recorded')
    assert.ok(c.has('Kavya Iyer'))
    assert.ok(!c.has('Ravi Menon'), 'and are never taken for recorded')
  })
})

describe('the line above the list', () => {
  it('says how many people have no consent recorded, for the whole list, whatever the filters are', async () => {
    const c = await openCandidates({ summary: SUMMARY })
    assert.equal(c.line(), '2 people have no consent recorded.')

    await c.ui.chooseMore('Consent', 'Recorded')
    assert.equal(c.line(), '2 people have no consent recorded.', 'it counts the whole list, so it does not move with the field')
  })

  it('uses the person figure when the answer has it ("216 legacy candidates"), and the application figure when it does not', async () => {
    const people = await openCandidates({ summary: { total: 284, consent_not_recorded_count: 284, consent_recorded_count: 0, consent_not_recorded_people: 216 } })
    assert.equal(people.line(), '216 people have no consent recorded.')
    await disposeAll()
    active?.restore()
    active = null

    const applications = await openCandidates({ summary: { total: 3, consent_not_recorded_count: 2, consent_recorded_count: 1 } })
    assert.equal(applications.line(), '2 people have no consent recorded.')
  })

  it('says "1 person has no consent recorded." for one, and says nothing for none (the field stays)', async () => {
    const one = await openCandidates({ summary: { ...SUMMARY, consent_not_recorded_people: 1 } })
    assert.equal(one.line(), '1 person has no consent recorded.')
    await disposeAll()
    active?.restore()
    active = null

    const none = await openCandidates({
      consent: { [KAVYA.id]: 'recorded', [RAVI.id]: 'recorded', [TARA.id]: 'recorded' },
      summary: { total: 3, consent_not_recorded_count: 0, consent_recorded_count: 3, consent_not_recorded_people: 0 },
    })
    assert.equal(none.line(), null, 'no line for zero')
    assert.ok(await none.hasConsentField(), 'but the field is still there')
  })
})

describe('a server that does not answer for consent', () => {
  it('gets no Consent field and no line, and the list is as it was', async () => {
    const c = await openCandidates({ consent: {} })

    assert.equal(await c.hasConsentField(), false, 'no Consent field in More filters (Location and Tag are still there)')
    assert.deepEqual(await c.ui.moreFieldNames(), ['Location', 'Tag'])
    assert.equal(c.line(), null, 'no line')
    assert.ok(c.has('Kavya Iyer', 'Ravi Menon', 'Tara Joshi'))
    assert.equal(c.ui.button('Clear filters'), undefined, 'and nothing is filtered, so there is no Clear filters')
  })
})

describe('the service', () => {
  it('asks the candidate list for a consent state only when it is given one (the screen itself never gives one)', async () => {
    const calls: Call[] = []
    active = await myTalentScreen({ role: 'hr_manager', respond: (call) => { calls.push(call); return { status: true, data: [] } } })
    const { recruitmentService } = await import('../../services/talent/recruitment')

    await recruitmentService.getCandidateKanban()
    await recruitmentService.getCandidateKanban({ consent: 'not_recorded' })

    assert.equal(calls[0].query.has('consent'), false, 'asked with nothing: nothing is sent')
    assert.equal(calls[1].query.get('consent'), 'not_recorded')
  })
})
