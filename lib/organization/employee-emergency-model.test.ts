import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cleanNumber, contactOf, contactPayload, contactProblems, emptyContact, limitSentence, numberProblem, numberText, relationText, type ContactForm,
} from '../../components/domain/organization/edit-employee/profile/emergency-model'
import type { DialCodeOption, EmergencyContact, RelationshipOption } from '../../services/organization/employee-record'

/** The emergency-contact form's rules (CONTRACT section 4.2), said before the round trip. The server checks them again. */

const RELATIONSHIPS: RelationshipOption[] = [{ code: 'spouse', label: 'Spouse' }, { code: 'parent', label: 'Parent' }, { code: 'other', label: 'Other' }]
const DIAL_CODES: DialCodeOption[] = [
  { country_code: 'IN', dial_code: '+91', name: 'India' },
  { country_code: 'GB', dial_code: '+44', name: 'United Kingdom' },
  { country_code: 'GG', dial_code: '+44', name: 'Guernsey' },
]
const LISTS = { relationships: RELATIONSHIPS, dialCodes: DIAL_CODES }

const valid = (over: Partial<ContactForm> = {}): ContactForm => ({ ...emptyContact(), full_name: 'Ravi Shah', relationship: 'spouse', phone_number: '9876543210', ...over })

describe('a phone number as it is checked', () => {
  it('takes out spaces, hyphens, dots, brackets, a typed calling code and one leading zero', () => {
    assert.equal(cleanNumber('98765 43210', '+91'), '9876543210')
    assert.equal(cleanNumber('98765-43210', '+91'), '9876543210')
    assert.equal(cleanNumber('09876543210', '+91'), '9876543210')
    assert.equal(cleanNumber('+91 98765 43210', '+91'), '9876543210')
    assert.equal(cleanNumber('(022) 2345 6789', '+91'), '2223456789')
    assert.equal(cleanNumber('0098765', '+91'), '098765', 'only one leading zero goes')
  })

  it('refuses a nine-digit +91 number, and says why', () => {
    assert.equal(numberProblem('+91', '987654321'), 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.')
    assert.equal(numberProblem('+91', '98765432101'), 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.', 'and so is eleven')
    assert.equal(numberProblem('+91', '5876543210'), 'An Indian mobile number has 10 digits and starts with 6, 7, 8 or 9.', 'and one that starts with 5')
  })

  it('accepts a ten-digit +91 number however it was typed', () => {
    for (const typed of ['9876543210', '98765 43210', '98765-43210', '09876543210', '+91 98765 43210', '6000000000']) assert.equal(numberProblem('+91', typed), null, typed)
  })

  it('asks other countries only for 4 to 14 digits', () => {
    assert.equal(numberProblem('+44', '7911123456'), null)
    assert.equal(numberProblem('+44', '1234'), null)
    assert.equal(numberProblem('+44', '123'), 'A phone number has 4 to 14 digits.')
    assert.equal(numberProblem('+44', '123456789012345'), 'A phone number has 4 to 14 digits.')
  })

  it('refuses letters and an empty box', () => {
    assert.equal(numberProblem('+44', 'abc1234'), 'A phone number has digits only. Spaces and hyphens are fine.')
    assert.equal(numberProblem('+44', ''), 'Enter a phone number.')
    assert.equal(numberProblem('+44', ' - '), 'Enter a phone number.')
  })
})

describe('the whole contact form', () => {
  it('has nothing to say about a complete form', () => {
    assert.deepEqual(contactProblems(valid(), LISTS), {})
    assert.deepEqual(contactProblems(valid({ alt_phone_number: '07911 123456', alt_phone_region: 'GB', email: 'ravi@example.test', relationship: 'other', relationship_other: 'Neighbour' }), LISTS), {})
  })

  it('refuses a nine-digit +91 number on the number, and no other box', () => {
    const problems = contactProblems(valid({ phone_number: '987654321' }), LISTS)
    assert.deepEqual(Object.keys(problems), ['phone_number'])
    assert.match(problems.phone_number ?? '', /10 digits/)
  })

  it('asks for a name of 2 to 150 characters', () => {
    assert.equal(contactProblems(valid({ full_name: '' }), LISTS).full_name, 'Enter their full name.')
    assert.equal(contactProblems(valid({ full_name: ' A ' }), LISTS).full_name, 'A name needs at least 2 characters.')
    assert.equal(contactProblems(valid({ full_name: 'A'.repeat(151) }), LISTS).full_name, 'A name can be up to 150 characters.')
    assert.equal(contactProblems(valid({ full_name: 'A'.repeat(150) }), LISTS).full_name, undefined)
  })

  it('asks for a relationship from the list, and for words when it is “Other”', () => {
    assert.equal(contactProblems(valid({ relationship: '' }), LISTS).relationship, 'Choose how they are related to this person.')
    assert.equal(contactProblems(valid({ relationship: 'cousin' }), LISTS).relationship, 'Choose how they are related to this person.')
    assert.equal(contactProblems(valid({ relationship: 'other', relationship_other: '  ' }), LISTS).relationship_other, 'Say how they are related.')
    assert.equal(contactProblems(valid({ relationship: 'other', relationship_other: 'x'.repeat(61) }), LISTS).relationship_other, 'This can be up to 60 characters.')
    assert.equal(contactProblems(valid({ relationship: 'spouse', relationship_other: 'ignored' }), LISTS).relationship_other, undefined, 'words are asked for only with “Other”')
  })

  it('needs a calling code from the list', () => {
    assert.equal(contactProblems(valid({ phone_region: 'ZZ' }), LISTS).phone_region, 'Choose a country code.')
  })

  it('checks the second number only when one was typed, by the same rules', () => {
    assert.equal(contactProblems(valid({ alt_phone_number: '' }), LISTS).alt_phone_number, undefined)
    assert.match(contactProblems(valid({ alt_phone_number: '987654321' }), LISTS).alt_phone_number ?? '', /10 digits/)
    assert.equal(contactProblems(valid({ alt_phone_number: '9876543210', alt_phone_region: 'ZZ' }), LISTS).alt_phone_region, 'Choose a country code.')
  })

  it('checks an email address only when one was typed', () => {
    assert.equal(contactProblems(valid({ email: '' }), LISTS).email, undefined)
    assert.equal(contactProblems(valid({ email: 'ravi@example.test' }), LISTS).email, undefined)
    assert.equal(contactProblems(valid({ email: 'ravi' }), LISTS).email, 'Enter a valid email address.')
  })
})

describe('what is sent, and what a saved contact becomes in the form', () => {
  it('sends digits only, the calling code of the chosen country, and nothing for what was left empty', () => {
    assert.deepEqual(contactPayload(valid({ phone_number: '+91 98765-43210', email: '  ' }), DIAL_CODES), {
      full_name: 'Ravi Shah', relationship: 'spouse', relationship_other: null, phone_country_code: '+91', phone_number: '9876543210',
      alt_phone_country_code: null, alt_phone_number: null, email: null, is_primary: false,
    })
  })

  it('sends the words for “Other”, a second number with its own code, and the main-contact choice', () => {
    const sent = contactPayload(valid({ relationship: 'other', relationship_other: ' Neighbour ', alt_phone_region: 'GB', alt_phone_number: '07911 123456', email: ' ravi@example.test ', is_primary: true }), DIAL_CODES)
    assert.equal(sent.relationship_other, 'Neighbour')
    assert.equal(sent.alt_phone_country_code, '+44')
    assert.equal(sent.alt_phone_number, '7911123456')
    assert.equal(sent.email, 'ravi@example.test')
    assert.equal(sent.is_primary, true)
  })

  it('opens a saved contact on the first country that holds its calling code, and on India for +91', () => {
    const saved: EmergencyContact = {
      id: 1, full_name: 'Ravi Shah', relationship: 'parent', relationship_label: 'Parent', relationship_other: null, phone_country_code: '+44', phone_number: '7911123456',
      alt_phone_country_code: null, alt_phone_number: null, email: null, is_primary: true,
    }
    const form = contactOf(saved, DIAL_CODES)
    assert.equal(form.phone_region, 'GB', 'several countries share +44: the first one')
    assert.equal(form.alt_phone_number, '')
    assert.equal(form.is_primary, true)
    assert.equal(contactOf({ ...saved, phone_country_code: '+91' }, DIAL_CODES).phone_region, 'IN')
  })

  it('starts a new contact on India and not as the main contact', () => {
    assert.equal(emptyContact().phone_region, 'IN')
    assert.equal(emptyContact().is_primary, false)
  })
})

describe('the words around a contact', () => {
  it('says the limit as a sentence', () => {
    assert.equal(limitSentence(5), 'You can keep up to 5 emergency contacts.')
  })

  it('writes a number with its calling code, and leaves out what is not there', () => {
    assert.equal(numberText('+91', '9876543210'), '+91 9876543210')
    assert.equal(numberText(null, '123'), '123')
    assert.equal(numberText(null, null), '')
  })

  it('says how they are related in the person’s own words when “Other” has some', () => {
    const base = { relationship: 'other', relationship_label: 'Other', relationship_other: 'Neighbour' }
    assert.equal(relationText(base), 'Neighbour')
    assert.equal(relationText({ ...base, relationship_other: null }), 'Other')
    assert.equal(relationText({ relationship: 'spouse', relationship_label: 'Spouse', relationship_other: null }), 'Spouse')
  })
})
