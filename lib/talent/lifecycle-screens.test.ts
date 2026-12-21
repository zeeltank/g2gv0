import assert from 'node:assert/strict'
import { describe, it } from 'node:test'

import { ApiError } from '../../services/core/api-client'
import {
  OFFER_ID_PARAM,
  consumeOfferParam,
  preselectableOffer,
  withoutOfferParam,
} from '../../components/domain/talent/onboarding/onboarding-offer-param'
import { accessDeniedText, isPermissionRefusal } from '../../components/domain/talent/onboarding/screen-access'
import { labelFor, mapReferenceData } from '../../components/domain/talent/onboarding/org-reference-data'
import { addDaysIso, endsBeforeStart, localIsoDate, toIsoDate } from '../../components/domain/talent/onboarding/date-value'
import {
  blankExitCaseForm,
  lastDayError,
  managerForEmployee,
  validateExitCaseForm,
} from '../../components/domain/talent/offboarding/offboarding-form'
import { choiceOptions, selectedValue } from '../../components/domain/talent/mobility-succession/mobility-fields'
import { tabForPathname } from '../../components/domain/talent/performance/performance-route'
import type { OfferOption } from '../../services/talent/onboarding'

/**
 * Talent lifecycle screens (Onboarding, Offboarding, Mobility, Performance, Administration):
 * the rules that sit outside the 2,000-line screens, as plain functions.
 */

const OFFER = (value: string): OfferOption => ({
  value,
  label: `Offer ${value}`,
  position: 'Teacher',
  start_date: '2027-01-04',
  candidate_name: 'Asha Rao',
  candidate_email: 'asha@example.invalid',
  candidate_phone: null,
  location: 'Surat',
  department_id: '3',
  manager_id: '9',
  application_id: '55',
})

describe('?offerId= handoff from Recruitment to Onboarding', () => {
  it('is consumed once: the same id never opens the dialog twice', () => {
    const first = consumeOfferParam('12', null)
    assert.deepEqual(first, { offerId: '12', consumed: '12' })

    const again = consumeOfferParam('12', first.consumed)
    assert.equal(again.offerId, null, 'a second look at the same id does nothing')
    assert.equal(again.consumed, '12')
  })

  it('opens again for a DIFFERENT id (a second handoff in the same visit), and ignores empty values', () => {
    assert.equal(consumeOfferParam('13', '12').offerId, '13')
    assert.equal(consumeOfferParam('', null).offerId, null)
    assert.equal(consumeOfferParam(null, '12').offerId, null)
    assert.equal(consumeOfferParam('   ', null).offerId, null)
  })

  it('is taken out of the address and nothing else is', () => {
    assert.equal(withoutOfferParam('/module/talent-management/onboarding', `${OFFER_ID_PARAM}=12`), '/module/talent-management/onboarding')
    assert.equal(
      withoutOfferParam('/module/talent-management/onboarding', new URLSearchParams('offerId=12&tab=probation')),
      '/module/talent-management/onboarding?tab=probation',
    )
    assert.equal(withoutOfferParam('/x', ''), '/x')
  })

  it('preselects only an offer that is still waiting (an id for an offer that has a journey now is ignored)', () => {
    assert.equal(preselectableOffer('12', [OFFER('12'), OFFER('13')]), '12')
    assert.equal(preselectableOffer('99', [OFFER('12')]), '')
    assert.equal(preselectableOffer(null, [OFFER('12')]), '')
    assert.equal(preselectableOffer('12', []), '')
  })
})

describe('a refused screen is not a fault', () => {
  it('recognises a 403 by status and by the words the server uses', () => {
    assert.equal(isPermissionRefusal(new ApiError('Forbidden', 403)), true)
    assert.equal(isPermissionRefusal(new ApiError('anything at all', 403)), true)
    assert.equal(isPermissionRefusal('You do not have permission to perform this action.'), true)
    assert.equal(isPermissionRefusal(new Error('Unauthorized')), true)
  })

  it('leaves network failures and server faults to "Try again"', () => {
    assert.equal(isPermissionRefusal(new ApiError('Server Error', 500)), false)
    assert.equal(isPermissionRefusal('Failed to fetch'), false)
    assert.equal(isPermissionRefusal('The workflow list could not be loaded.'), false)
    assert.equal(isPermissionRefusal(null), false)
    assert.equal(isPermissionRefusal(undefined), false)
  })

  it('says the same sentence on every screen', () => {
    assert.equal(
      accessDeniedText('Onboarding'),
      'You do not have access to Onboarding. Ask an administrator for the permission.',
    )
  })
})

describe('the organisation lists the forms select from', () => {
  const REFERENCE = {
    departments: [{ id: 3, name: 'Science', parent_id: null }],
    locations: [{ id: 7, name: 'Surat Campus', code: 'SRT' }],
    job_roles: [{ id: 21, name: 'Teacher', department_id: 3, category: null }],
    managers: [{ id: 9, first_name: 'Meera', last_name: 'Shah', employee_no: 'E-9' }],
  }

  it('maps the reference data to option lists, with the employee number on a manager', () => {
    const mapped = mapReferenceData(REFERENCE as never)
    assert.deepEqual(mapped.locations, [{ value: '7', label: 'Surat Campus' }])
    assert.deepEqual(mapped.departments, [{ value: '3', label: 'Science' }])
    assert.deepEqual(mapped.managers, [{ value: '9', label: 'Meera Shah (E-9)' }])
    assert.equal(mapped.jobRoles[0].department_id, '3')
  })

  it('reports NO centres when the tenant has none, so the form falls back to typing', () => {
    assert.deepEqual(mapReferenceData({ ...REFERENCE, locations: undefined } as never).locations, [])
    assert.deepEqual(mapReferenceData(null).locations, [])
  })

  it('resolves an id to its name, and shows a typed value as itself', () => {
    const { departments } = mapReferenceData(REFERENCE as never)
    assert.equal(labelFor(departments, '3'), 'Science')
    assert.equal(labelFor(departments, 3), 'Science')
    assert.equal(labelFor(departments, '404'), null, 'an unknown id is not shown as a number')
    assert.equal(labelFor(departments, 'Surat'), 'Surat', 'older records stored a typed place')
    assert.equal(labelFor(departments, null), null)
  })
})

describe('dates are local, not UTC', () => {
  it('formats a local date without moving it to the previous day', () => {
    // 00:30 on 4 January, local time: toISOString() would be 3 January anywhere east of UTC.
    assert.equal(localIsoDate(new Date(2027, 0, 4, 0, 30)), '2027-01-04')
    assert.equal(toIsoDate(new Date(2027, 0, 4, 0, 30)), '2027-01-04')
    assert.equal(toIsoDate('2027-01-04T10:00:00'), '2027-01-04')
    assert.equal(toIsoDate(undefined), '')
  })

  it('adds days across a month end and compares ISO dates', () => {
    assert.equal(addDaysIso('2026-12-21', 30), '2027-01-20')
    assert.equal(endsBeforeStart('2026-12-21', '2026-12-20'), true)
    assert.equal(endsBeforeStart('2026-12-21', '2026-12-21'), false)
    assert.equal(endsBeforeStart('', '2026-12-20'), false)
  })
})

describe('Create exit case', () => {
  it('dates the form from WHEN IT OPENS, not from when the module loaded', () => {
    const monday = blankExitCaseForm(new Date(2026, 11, 21, 9, 0))
    const later = blankExitCaseForm(new Date(2027, 0, 2, 9, 0))
    assert.equal(monday.notice_date, '2026-12-21')
    assert.equal(monday.last_working_day, '2027-01-20')
    assert.equal(later.notice_date, '2027-01-02')
    assert.equal(later.last_working_day, '2027-02-01')
  })

  it('makes no choice for the person: no reason and no manager are pre-selected', () => {
    const form = blankExitCaseForm(new Date(2026, 11, 21))
    assert.equal(form.exit_reason, '')
    assert.equal(form.manager_id, '')
    assert.equal(form.employee_id, '')
  })

  it('refuses a last working day before the notice date, with the message', () => {
    assert.equal(lastDayError('2026-12-21', '2026-12-20'), 'The last working day must be on or after the notice date.')
    assert.equal(lastDayError('2026-12-21', '2026-12-21'), null)
    const form = { ...blankExitCaseForm(new Date(2026, 11, 21)), employee_id: '5', exit_reason: 'Relocation', last_working_day: '2026-12-01' }
    assert.equal(validateExitCaseForm(form), 'The last working day must be on or after the notice date.')
    assert.equal(validateExitCaseForm({ ...form, last_working_day: '2027-01-20' }), null)
  })

  it('names the first missing thing, in the order the fields appear', () => {
    const blank = blankExitCaseForm(new Date(2026, 11, 21))
    assert.equal(validateExitCaseForm(blank), 'Choose the employee who is leaving.')
    assert.equal(validateExitCaseForm({ ...blank, employee_id: '5' }), 'Choose the reason for leaving.')
  })

  it('takes the manager from the employee, never from "the first other person in the department"', () => {
    assert.equal(managerForEmployee({ manager_id: '9' }), '9')
    assert.equal(managerForEmployee({ manager_id: 9 }), '9')
    assert.equal(managerForEmployee({ manager_id: null }), '')
    assert.equal(managerForEmployee({}), '')
    assert.equal(managerForEmployee(undefined), '')
  })
})

describe('grade and job-title choices', () => {
  const GRADES = [{ value: '1', label: 'G4' }, { value: '2', label: 'G5' }]

  it('lists the tenant grades, then the add entry', () => {
    const options = choiceOptions(GRADES, '', { addLabel: 'Add a new grade…', emptyLabel: 'Not set' })
    assert.deepEqual(options.map((option) => option.label), ['Not set', 'G4', 'G5', 'Add a new grade…'])
  })

  it('keeps a value that is not on the list, so editing never blanks it', () => {
    const options = choiceOptions(GRADES, 'G9', { addLabel: 'Add a new grade…', emptyLabel: 'Not set' })
    assert.ok(options.some((option) => option.label === 'G9 (not on the list)' && option.value === 'G9'))
    // ...but a value that IS on the list (any case) is not duplicated.
    assert.equal(choiceOptions(GRADES, 'g4', { emptyLabel: 'Not set' }).length, 3)
  })

  it('offers no add entry for a list that must not be bypassed (job titles)', () => {
    const options = choiceOptions([{ value: '1', label: 'Teacher' }], '', { emptyLabel: 'Select a job role' })
    assert.deepEqual(options.map((option) => option.label), ['Select a job role', 'Teacher'])
  })

  it('selects the matching option for the stored text', () => {
    assert.equal(selectedValue(GRADES, 'g5'), 'G5')
    assert.equal(selectedValue(GRADES, 'G9'), 'G9')
    assert.notEqual(selectedValue(GRADES, ''), '')
  })
})

describe('which Performance tab an address opens', () => {
  it('opens Compensation from the Compensation row and Reviews from the Reviews row', () => {
    assert.equal(tabForPathname('/module/talent-management/compensation'), 'compensation')
    assert.equal(tabForPathname('/module/talent-management/compensation/'), 'compensation')
    assert.equal(tabForPathname('/module/talent-management/compensation?x=1'), 'compensation')
    assert.equal(tabForPathname('/module/talent-management/performance-reviews-and-appraisals'), 'reviews')
  })

  it('says nothing for an address that is neither row', () => {
    assert.equal(tabForPathname('/module/talent-management/onboarding'), null)
    assert.equal(tabForPathname(null), null)
    assert.equal(tabForPathname(''), null)
  })
})
