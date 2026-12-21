import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { mapInterview, mapJob, mapOffer, mapRequisition } from '@/hooks/use-recruitment'
import { buildOfferDefaults } from '@/components/domain/talent/recruitment/recruitment-action-drawer'
import { validScore } from '@/components/domain/talent/recruitment/interview-tools-drawer'
import {
  UNKNOWN, buildPeopleById, digitsOnly, formatAmount, parseIdList, resolvePerson, seedSalary, toDateKey,
} from '@/components/domain/talent/recruitment/recruitment-format'
import {
  POSTING_STATUS_OPTIONS, normalisePostingStatus, normalisePriority, PRIORITY_LEVELS,
} from '@/lib/recruitment-vocabulary'
import { isAccessDenied, isAccessDeniedMessage, isOpenJobPosting } from '@/services/talent/recruitment'
import type { Candidate, JobOpening } from '@/components/domain/talent/recruitment/recruitment-data'
import type { InterviewApi, JobPostingApi, RequisitionApi, TalentOfferApi } from '@/types/recruitment'

/**
 * RECRUITMENT: WHAT THE SERVER SENDS AND WHAT THE SCREEN SHOWS (21 Dec 2026, track F1).
 *
 * Pure mapping only - no screen is mounted. Each case is a thing that was visibly wrong in a browser:
 * every requisition said "Medium" and "0/N" because the screen read `priority_level` and `filled` while the
 * endpoint sends `job_level` and `hires`; a creator, a report manager and an interviewer came out as a raw
 * user id; a stored 'Active' posting did not match the lowercase option of its own Select.
 */

const PEOPLE = buildPeopleById(
  [{ id: 63, first_name: 'Hema', last_name: 'Rao' }, { id: 28, name: 'Asha Kapoor' }],
  [{ id: 63, first_name: 'Someone', last_name: 'Else' }, { id: 71, first_name: 'Dev', last_name: null }],
)

describe('requisitions: the names the endpoint really uses', () => {
  const row: RequisitionApi = {
    id: 14, title: 'Maths teacher', department: 'Academics', location: 'Ahmedabad', positions: 3,
    hires: 2, job_level: 'High', status: 'Active', created_by: 63, created_at: '2026-12-01 10:00:00',
  }

  it('reads job_level as the priority and hires as the filled count', () => {
    const mapped = mapRequisition(row, PEOPLE)
    assert.equal(mapped.priority, 'High')
    assert.equal(mapped.filled, 2)
    assert.equal(mapped.headcount, 3)
    assert.equal(mapped.status, 'Open')
  })

  it('still reads the older names when they are all there is, and is case-insensitive about the priority', () => {
    const mapped = mapRequisition({ ...row, hires: undefined, job_level: undefined, filled: 1, priority_level: 'CRITICAL' }, PEOPLE)
    assert.equal(mapped.priority, 'Critical')
    assert.equal(mapped.filled, 1)
  })

  it('says "Not set" for a posting with no priority rather than calling it Medium', () => {
    assert.equal(mapRequisition({ ...row, job_level: null }, PEOPLE).priority, 'Not set')
  })

  it('shows the creator by NAME, and a dash - never the numeric id - when the person cannot be found', () => {
    assert.equal(mapRequisition(row, PEOPLE).createdBy, 'Hema Rao')
    assert.equal(mapRequisition({ ...row, created_by: 9999 }, PEOPLE).createdBy, UNKNOWN)
    assert.equal(mapRequisition({ ...row, created_by: null }, PEOPLE).createdBy, UNKNOWN)
    assert.equal(mapRequisition({ ...row, created_by: '1318' }, {}).createdBy, UNKNOWN)
  })

  it('maps Requested to Pending and anything that is not live to Closed', () => {
    assert.equal(mapRequisition({ ...row, status: 'Requested' }, PEOPLE).status, 'Pending')
    assert.equal(mapRequisition({ ...row, status: 'Closed' }, PEOPLE).status, 'Closed')
  })
})

describe('people: ids become names, and an id that cannot be named is a dash', () => {
  it('keeps the first (more specific) list when two lists name the same person', () => {
    assert.equal(PEOPLE['63'], 'Hema Rao')
    assert.equal(PEOPLE['71'], 'Dev')
  })

  it('resolves a name already stored as text, and refuses an id', () => {
    assert.equal(resolvePerson('Meera Shah', PEOPLE), 'Meera Shah')
    assert.equal(resolvePerson(28, PEOPLE), 'Asha Kapoor')
    assert.equal(resolvePerson('0', PEOPLE), UNKNOWN)
    assert.equal(resolvePerson('', PEOPLE), UNKNOWN)
    assert.equal(resolvePerson(404, PEOPLE), UNKNOWN)
  })

  it('reads interviewer ids from an array, a JSON string or a comma list', () => {
    assert.deepEqual(parseIdList([63, '28']), ['63', '28'])
    assert.deepEqual(parseIdList('[63,28]'), ['63', '28'])
    assert.deepEqual(parseIdList('63, 28'), ['63', '28'])
    assert.deepEqual(parseIdList(null), [])
  })
})

describe('interviews and offers show people, not ids', () => {
  const jobs = new Map<string, JobPostingApi>()
  const interview: InterviewApi = {
    id: 5, job_id: 7, applicant_id: 12, interview_date: '2026-12-30', time: '10:00', duration: 45,
    location: ' Room 1 ', interviewer_id: [63, 28, 4040], round_no: 2, status: 'Completed', candidate_name: 'Meera Shah', title: 'Teacher',
  }

  it('names the interviewers and dashes the one nobody can name', () => {
    const mapped = mapInterview(interview, jobs, PEOPLE)
    assert.deepEqual(mapped.interviewers, ['Hema Rao', 'Asha Kapoor', UNKNOWN])
    assert.equal(mapped.round, 2)
    assert.equal(mapped.location, 'Room 1')
    assert.equal(mapped.status, 'Completed')
  })

  it('has no round at all when the schedule carries none, instead of "Round -"', () => {
    assert.equal(mapInterview({ ...interview, round_no: null }, jobs, PEOPLE).round, null)
  })

  it('shows the offer\'s report manager by name (it is who the hire reports to, not who approved)', () => {
    const offer: TalentOfferApi = { id: 3, application_id: 12, job_id: 7, status: 'sent', reportmanager: 63, salary: 800000, candidate_name: 'Meera Shah', position: 'Teacher' }
    const mapped = mapOffer(offer, new Map(), jobs, PEOPLE)
    assert.equal(mapped.reportsTo, 'Hema Rao')
    assert.equal(mapOffer({ ...offer, reportmanager: 555 }, new Map(), jobs, PEOPLE).reportsTo, UNKNOWN)
    assert.equal(mapOffer({ ...offer, reportmanager: null }, new Map(), jobs, PEOPLE).reportsTo, UNKNOWN)
  })

  it('shows a job\'s own employment type, and its department by name even when the row has only the id', () => {
    const job = { id: 9, title: 'Teacher', department_id: 4, location: 'Surat', employment_type: 'Contract', positions: 1, status: 'Active' } as JobPostingApi
    const mapped = mapJob(job, new Map(), { '4': 'Academics' })
    assert.equal(mapped.employmentType, 'Contract')
    assert.equal(mapped.department, 'Academics')
    assert.equal(mapJob(job, new Map(), {}).department, UNKNOWN)
  })
})

describe('a posting\'s status is compared without regard to case', () => {
  it('reads the capitalised value the database stores', () => {
    assert.equal(normalisePostingStatus('Active'), 'active')
    assert.equal(normalisePostingStatus('Draft'), 'draft')
    assert.equal(normalisePostingStatus('Closed'), 'closed')
    assert.equal(normalisePostingStatus('Inactive'), 'inactive')
    assert.equal(normalisePostingStatus('Requested'), 'requested')
    assert.equal(normalisePostingStatus('nonsense'), '')
    assert.equal(normalisePostingStatus(null), '')
  })

  it('offers exactly the four values the server accepts on write - lowercase, and never Requested', () => {
    assert.deepEqual(POSTING_STATUS_OPTIONS.map((option) => option.value), ['draft', 'active', 'inactive', 'closed'])
    assert.ok(POSTING_STATUS_OPTIONS.every((option) => option.value === option.value.toLowerCase()))
    assert.ok(!POSTING_STATUS_OPTIONS.some((option) => (option.value as string) === 'requested'))
  })

  it('treats a stored "Active" posting as open, and Draft, Closed or Requested as not open', () => {
    const base = { id: 1, title: 'T', department_id: 1, location: 'X', employment_type: 'Full-Time', positions: 1 } as JobPostingApi
    assert.equal(isOpenJobPosting({ ...base, status: 'Active' }), true)
    assert.equal(isOpenJobPosting({ ...base, status: 'Draft' }), false)
    assert.equal(isOpenJobPosting({ ...base, status: 'Closed' }), false)
    assert.equal(isOpenJobPosting({ ...base, status: 'Requested' }), false)
  })

  it('offers Critical among the priorities and reads a stored value in any case', () => {
    assert.ok(PRIORITY_LEVELS.includes('Critical'))
    assert.equal(normalisePriority('critical'), 'Critical')
    assert.equal(normalisePriority(''), '')
    assert.equal(normalisePriority('urgent'), '')
  })
})

describe('the offer form starts from what is known and guesses nothing', () => {
  const candidate = { id: '12', jobId: '7', name: 'Meera Shah', jobOpening: 'Teacher', expectedCtc: '800000' } as Candidate
  const jobs = [{ id: '7', title: 'Teacher' }] as JobOpening[]
  const today = new Date(2026, 11, 21)

  it('seeds the salary only from one plain number', () => {
    assert.equal(buildOfferDefaults(candidate, jobs, today).salary, '800000')
    assert.equal(buildOfferDefaults({ ...candidate, expectedCtc: '₹80,000' }, jobs, today).salary, '80000')
    assert.equal(buildOfferDefaults({ ...candidate, expectedCtc: '₹80,000 - ₹100,000' }, jobs, today).salary, '')
    assert.equal(buildOfferDefaults({ ...candidate, expectedCtc: UNKNOWN }, jobs, today).salary, '')
    assert.equal(seedSalary('12.50'), '12')
  })

  it('proposes a joining date four weeks out, in the viewer\'s own calendar', () => {
    assert.equal(buildOfferDefaults(candidate, jobs, today).start_date, '2027-01-18')
    assert.equal(toDateKey(new Date(2026, 0, 2)), '2026-01-02')
    assert.equal(toDateKey('2026-12-24T00:00:00.000000Z'), '2026-12-24')
  })
})

describe('small field rules', () => {
  it('keeps only digits in an amount and formats it with Indian grouping', () => {
    assert.equal(digitsOnly('₹ 8,00,000 /yr'), '800000')
    assert.equal(formatAmount(800000), '8,00,000')
    assert.equal(formatAmount(null), UNKNOWN)
  })

  it('accepts a score only as a whole number from 1 to 10', () => {
    for (const ok of ['1', '7', '10']) assert.equal(validScore(ok), true, ok)
    for (const bad of ['', '0', '11', '5.5', '-3', 'abc', undefined]) assert.equal(validScore(bad as string | undefined), false, String(bad))
  })
})

describe('a refusal is not a failure to retry', () => {
  it('recognises a 403 from the error the API client throws', () => {
    assert.equal(isAccessDenied(Object.assign(new Error('You do not have permission to perform this action.'), { status: 403 })), true)
    assert.equal(isAccessDenied(Object.assign(new Error('boom'), { status: 500 })), false)
    assert.equal(isAccessDenied(new Error('Failed to fetch')), false)
    assert.equal(isAccessDenied(null), false)
  })

  it('recognises the same refusal from its message alone (the dashboard hook keeps only the text)', () => {
    assert.equal(isAccessDeniedMessage('You do not have permission to perform this action.'), true)
    assert.equal(isAccessDeniedMessage('Forbidden'), true)
    assert.equal(isAccessDeniedMessage('Internal Server Error'), false)
    assert.equal(isAccessDeniedMessage(null), false)
  })
})
