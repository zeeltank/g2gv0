import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  activeChoices,
  isAnswerable,
  isBlank,
  joinPickMany,
  normaliseAnswer,
  REQUIRED_MESSAGE,
  splitPickMany,
  toIsoDate,
  validateAnswer,
  validateAnswers,
} from './validate'

/**
 * The client's copy of the server's answer rules, as a table that reads like the rules: one line per thing a person might type. The exhaustive table both sides run
 * is `validation-vectors.json` (`validation-vectors.test.ts` runs it); this one is here so the rules can be read in one screen. A case that fails names itself.
 */

type Spec = { type: string; preset?: string | null; number_min?: string | null; number_max?: string | null; options?: Array<{ value: string; label: string; active?: boolean }> }

const field = (spec: Spec) => ({ preset: null, number_min: null, number_max: null, options: [], ...spec })
const choices = [
  { value: 'a', label: 'A', active: true },
  { value: 'b', label: 'B', active: true },
  { value: 'c', label: 'C', active: true },
  { value: 'old', label: 'Old', active: false },
]

const BAD_DATE = 'Enter a date such as 2026-04-01.'
const PICK_ONE = 'Pick one of the choices.'
const PICK_SOME = 'Pick only from the choices.'
const NOT_A_NUMBER = 'Enter a number such as 12 or 12.5.'
const BAD_PHONE = 'Enter a phone number such as +91 98765 43210.'
const BAD_EMAIL = 'Enter an email address such as name@example.com.'
const BAD_PIN = 'Enter a 6-digit PIN code.'
const BAD_FORMAT = 'Does not match the required format.'

const CASES: Array<[string, Spec, unknown, string | null]> = [
  // empty is valid for every type: whether an answer is needed is the required rule
  ['empty text', { type: 'text' }, '', null],
  ['spaces only', { type: 'text' }, '   ', null],
  ['null number', { type: 'number', number_min: '5' }, null, null],
  ['undefined date', { type: 'date' }, undefined, null],
  ['empty pickmany', { type: 'pickmany', options: choices }, '', null],

  // short text and its formats
  ['short text', { type: 'text' }, 'Anita', null],
  ['191 characters', { type: 'text' }, 'a'.repeat(191), null],
  ['192 characters', { type: 'text' }, 'a'.repeat(192), 'Use 191 characters or fewer.'],
  ['191 multi-byte characters count as 191', { type: 'text' }, '€'.repeat(191), null],
  ['pincode', { type: 'text', preset: 'pincode' }, '400001', null],
  ['pincode too short', { type: 'text', preset: 'pincode' }, '40001', BAD_PIN],
  ['pincode with a letter', { type: 'text', preset: 'pincode' }, '4000O1', BAD_PIN],
  ['pan', { type: 'text', preset: 'pan' }, 'ABCDE1234F', null],
  ['pan in lower case', { type: 'text', preset: 'pan' }, 'abcde1234f', 'Enter a PAN such as ABCDE1234F.'],
  ['pan with the digits first', { type: 'text', preset: 'pan' }, '1234ABCDEF', 'Enter a PAN such as ABCDE1234F.'],
  ['a format this version does not know refuses everything, as the server does', { type: 'text', preset: 'zip4' }, 'anything', BAD_FORMAT],
  ['a format name is not case sensitive', { type: 'text', preset: 'PinCode' }, '400001', null],
  ['a format on a number box is ignored', { type: 'number', preset: 'pan' }, '7', null],

  // long text
  ['4000 characters', { type: 'textarea' }, 'a'.repeat(4000), null],
  ['4001 characters', { type: 'textarea' }, 'a'.repeat(4001), 'Use 4000 characters or fewer.'],

  // number
  ['integer', { type: 'number' }, '12', null],
  ['decimal', { type: 'number' }, '12.5', null],
  ['negative', { type: 'number' }, '-3', null],
  ['an exponent is refused', { type: 'number' }, '1e3', NOT_A_NUMBER],
  ['a leading dot is refused', { type: 'number' }, '.5', NOT_A_NUMBER],
  ['a trailing dot is refused', { type: 'number' }, '5.', NOT_A_NUMBER],
  ['a thousands separator is refused', { type: 'number' }, '1,000', NOT_A_NUMBER],
  ['a plus sign is fine', { type: 'number' }, '+3', null],
  ['a number sent as a number', { type: 'number' }, 12.5, null],
  ['true is not a number', { type: 'number' }, true, NOT_A_NUMBER],
  ['spaces around a number are trimmed', { type: 'number' }, ' 7 ', null],
  ['words', { type: 'number' }, 'abc', NOT_A_NUMBER],
  ['digits then letters', { type: 'number' }, '12abc', NOT_A_NUMBER],
  ['two dots', { type: 'number' }, '1.2.3', NOT_A_NUMBER],
  ['below the minimum', { type: 'number', number_min: '5' }, '4', 'Below the minimum of 5.'],
  ['at the minimum', { type: 'number', number_min: '5' }, '5', null],
  ['above the maximum', { type: 'number', number_max: '10' }, '11', 'Above the maximum of 10.'],
  ['at the maximum', { type: 'number', number_max: '10' }, '10', null],
  ['decimal bounds', { type: 'number', number_min: '0.5', number_max: '1.5' }, '1.6', 'Above the maximum of 1.5.'],
  ['bounds with spaces read as numbers and quote the trimmed text', { type: 'number', number_min: ' 5 ' }, '4', 'Below the minimum of 5.'],
  ['a bound that is not a number is not enforced', { type: 'number', number_min: 'abc', number_max: '' }, '-99999', null],
  ['bounds are compared as exact decimals, not floats', { type: 'number', number_max: '9007199254740992' }, '9007199254740993', 'Above the maximum of 9007199254740992.'],
  ['minus zero is zero', { type: 'number', number_min: '0', number_max: '0' }, '-0', null],
  ['a negative below a negative minimum', { type: 'number', number_min: '-10' }, '-11', 'Below the minimum of -10.'],

  // date
  ['a real day', { type: 'date' }, '2026-04-01', null],
  ['a leap day', { type: 'date' }, '2028-02-29', null],
  ['30 February', { type: 'date' }, '2026-02-30', BAD_DATE],
  ['29 February in a common year', { type: 'date' }, '2027-02-29', BAD_DATE],
  ['month 13', { type: 'date' }, '2026-13-01', BAD_DATE],
  ['day first', { type: 'date' }, '01/04/2026', BAD_DATE],
  ['a time after the day is refused: it is a day', { type: 'date' }, '2026-04-01T10:30:00', BAD_DATE],
  ['a day not written with two digits', { type: 'date' }, '2026-4-1', BAD_DATE],
  ['year zero', { type: 'date' }, '0000-01-01', BAD_DATE],
  ['a number is not a date', { type: 'date' }, 20260401, BAD_DATE],

  // yes / no
  ['yes', { type: 'yesno' }, 'yes', null],
  ['no', { type: 'yesno' }, 'no', null],
  ['Yes as typed', { type: 'yesno' }, 'Yes', null],
  ['true', { type: 'yesno' }, 'true', null],
  ['1', { type: 'yesno' }, '1', null],
  ['sent as a boolean', { type: 'yesno' }, false, null],
  ['maybe', { type: 'yesno' }, 'maybe', 'Choose yes or no.'],
  ['2', { type: 'yesno' }, 2, 'Choose yes or no.'],

  // pick one
  ['an offered choice', { type: 'dropdown', options: choices }, 'b', null],
  ['a removed choice', { type: 'dropdown', options: choices }, 'old', PICK_ONE],
  ['a choice that never existed', { type: 'dropdown', options: choices }, 'zzz', PICK_ONE],
  ['an old checkbox field is checked like pick one', { type: 'checkbox', options: choices }, 'a', null],
  ['an old checkbox field refuses a removed choice', { type: 'checkbox', options: choices }, 'old', PICK_ONE],

  // pick several
  ['two choices', { type: 'pickmany', options: choices }, '|a|b|', null],
  ['a choice that never existed among them', { type: 'pickmany', options: choices }, '|a|z|', PICK_SOME],
  ['a removed choice among them', { type: 'pickmany', options: choices }, '|a|old|', PICK_SOME],
  ['an array of choices', { type: 'pickmany', options: choices }, ['a', 'c'], null],
  ['a bare list is read too', { type: 'pickmany', options: choices }, 'a|b', null],
  ['a list inside a list', { type: 'pickmany', options: choices }, ['a', ['b']], PICK_SOME],
  ['a pipe inside one pick', { type: 'pickmany', options: choices }, ['a|b'], PICK_SOME],
  ['true', { type: 'pickmany', options: choices }, true, PICK_SOME],

  // phone
  ['an international number', { type: 'phone' }, '+91 98765 43210', null],
  ['a number with a leading zero', { type: 'phone' }, '09876543210', null],
  ['brackets and dashes', { type: 'phone' }, '+91-(22)-1234', null],
  ['too short', { type: 'phone' }, '12345', BAD_PHONE],
  ['seven characters', { type: 'phone' }, '1234567', null],
  ['fifteen digits is the maximum', { type: 'phone' }, '+111111111111111', null],
  ['sixteen digits', { type: 'phone' }, '+1111111111111111', BAD_PHONE],
  ['punctuation without a digit', { type: 'phone' }, '---------', BAD_PHONE],
  ['letters', { type: 'phone' }, 'abc1234567', BAD_PHONE],
  ['a plus in the middle', { type: 'phone' }, '98765+43210', BAD_PHONE],
  ['short text with the phone format', { type: 'text', preset: 'phone' }, 'call me', BAD_PHONE],

  // email
  ['a plain address', { type: 'email' }, 'name@company.com', null],
  ['a tag and a subdomain', { type: 'email' }, 'user+tag@sub.example.org', null],
  ['the shortest', { type: 'email' }, 'a@b.co', null],
  ['no dot in the domain', { type: 'email' }, 'name@company', BAD_EMAIL],
  ['two dots in the name', { type: 'email' }, 'a..b@x.com', BAD_EMAIL],
  ['a dot first', { type: 'email' }, '.a@x.com', BAD_EMAIL],
  ['a space', { type: 'email' }, 'a b@x.com', BAD_EMAIL],
  ['no name', { type: 'email' }, '@x.com', BAD_EMAIL],
  ['a dash first in a part of the domain', { type: 'email' }, 'a@-x.com', BAD_EMAIL],
  ['65 characters before the at', { type: 'email' }, `${'a'.repeat(65)}@x.com`, BAD_EMAIL],

  // what is not checked here
  ['an old file field accepts text', { type: 'file' }, 'anything at all', null],
  ['a type this version does not know refuses a value, as the server does', { type: 'hologram' }, 'x', 'This kind of field is not supported.'],
  ['and takes an empty answer', { type: 'hologram' }, '', null],
  ['text sent as a list', { type: 'text' }, ['a'], 'Enter text.'],
  ['text sent as a boolean', { type: 'textarea' }, true, 'Enter text.'],
]

describe('validateAnswer', () => {
  for (const [name, spec, raw, expected] of CASES) {
    it(name, () => {
      assert.equal(validateAnswer(field(spec), raw), expected)
    })
  }
})

describe('normaliseAnswer', () => {
  const NORMAL: Array<[string, Spec, unknown, string | null]> = [
    ['trims text', { type: 'text' }, '  Anita ', 'Anita'],
    ['nothing is null', { type: 'text' }, '   ', null],
    ['null is null', { type: 'text' }, null, null],
    ['trims a number and does not reformat it', { type: 'number' }, ' 007.50 ', '007.50'],
    ['yes in any case is yes', { type: 'yesno' }, ' YES ', 'yes'],
    ['true is yes', { type: 'yesno' }, 'true', 'yes'],
    ['false is no', { type: 'yesno' }, 'False', 'no'],
    ['an answer that is neither is left for the check to refuse', { type: 'yesno' }, 'maybe', 'maybe'],
    ['a date with a time is left as typed, for the check to refuse', { type: 'date' }, '2026-04-01T10:00:00', '2026-04-01T10:00:00'],
    ['yes as 1', { type: 'yesno' }, 1, 'yes'],
    ['no as false', { type: 'yesno' }, false, 'no'],
    ['a number is kept as text', { type: 'text' }, 12345, '12345'],
    ['a date that is not a day is left alone', { type: 'date' }, 'next week', 'next week'],
    ['pick several is written in the order the choices were made', { type: 'pickmany', options: choices }, '|c|a|', '|a|c|'],
    ['pick several keeps only choices that exist', { type: 'pickmany', options: choices }, '|a|z|old|', '|a|'],
    ['pick several from a list', { type: 'pickmany', options: choices }, ['b', 'a', 'b'], '|a|b|'],
    ['pick several with none left is no answer', { type: 'pickmany', options: choices }, '|z|', null],
    ['pick several from nothing', { type: 'pickmany', options: choices }, '', null],
  ]

  for (const [name, spec, raw, expected] of NORMAL) {
    it(name, () => {
      assert.equal(normaliseAnswer(field(spec), raw), expected)
    })
  }
})

describe('the stored forms', () => {
  it('splits and joins a pick-several answer without losing or doubling a choice', () => {
    assert.deepEqual(splitPickMany('|a|b|'), ['a', 'b'])
    assert.deepEqual(splitPickMany('|a||a| b |'), ['a', 'b'])
    assert.deepEqual(splitPickMany(''), [])
    assert.deepEqual(splitPickMany(null), [])
    assert.equal(joinPickMany(['a', 'b']), '|a|b|')
    assert.equal(joinPickMany([]), null)
    assert.equal(joinPickMany(['', '']), null)
    assert.equal(joinPickMany(splitPickMany('|x|y|z|')), '|x|y|z|')
  })

  it('knows a blank answer from a real one', () => {
    for (const blank of [null, undefined, '', '  ', []]) assert.equal(isBlank(blank), true, JSON.stringify(blank))
    for (const real of ['0', 0, 'no', ['a']]) assert.equal(isBlank(real), false, JSON.stringify(real))
  })

  it('reads a day only when it is a real one', () => {
    assert.equal(toIsoDate('2026-04-01'), '2026-04-01')
    assert.equal(toIsoDate(' 2026-04-01 '), '2026-04-01')
    assert.equal(toIsoDate('2026-04-01 09:00'), null)
    assert.equal(toIsoDate('2026-4-1'), null)
    assert.equal(toIsoDate('2026-02-30'), null)
    assert.equal(toIsoDate('04/01/2026'), null)
  })

  it('offers only the choices that are still active', () => {
    assert.deepEqual(activeChoices(choices).map((choice) => choice.value), ['a', 'b', 'c'])
    const unflagged = [{ value: 'x', active: undefined }]
    assert.deepEqual(activeChoices(unflagged).length, 1, 'a choice with no flag is offered')
  })
})

describe('isAnswerable', () => {
  it('leaves out what a person may not fill: read-only, hidden from them, and a file', () => {
    assert.equal(isAnswerable({ type: 'text' }), true)
    assert.equal(isAnswerable({ type: 'text', editable: true, masked: false }), true)
    assert.equal(isAnswerable({ type: 'text', editable: false }), false)
    assert.equal(isAnswerable({ type: 'text', masked: true }), false)
    assert.equal(isAnswerable({ type: 'file' }), false)
  })
})

describe('validateAnswers, the form as a whole', () => {
  const fields = [
    { id: 1, ...field({ type: 'text' }), required: true },
    { id: 2, ...field({ type: 'number', number_min: '5' }), required: false },
    { id: 3, ...field({ type: 'dropdown', options: choices }), required: true },
    { id: 4, ...field({ type: 'pickmany', options: choices }), required: false },
    { id: 5, ...field({ type: 'text' }), required: true, editable: false },
    { id: 6, ...field({ type: 'text' }), required: true, masked: true },
  ]

  it('on a create screen, a required field with no answer is an error whether or not the answer was sent', () => {
    const { errors } = validateAnswers(fields, {}, 'create')
    assert.deepEqual(errors, { 1: REQUIRED_MESSAGE, 3: REQUIRED_MESSAGE })
  })

  it('on a create screen, a required field sent empty is the same error', () => {
    const { errors } = validateAnswers(fields, { '1': '', '3': null }, 'create')
    assert.deepEqual(errors, { 1: REQUIRED_MESSAGE, 3: REQUIRED_MESSAGE })
  })

  it('on an edit screen, only a required field whose answer was sent empty is an error: an answer never sent is left as it is', () => {
    assert.deepEqual(validateAnswers(fields, {}, 'edit').errors, {})
    assert.deepEqual(validateAnswers(fields, { '1': '   ' }, 'edit').errors, { 1: REQUIRED_MESSAGE })
    assert.deepEqual(validateAnswers(fields, { '3': null }, 'detail').errors, { 3: REQUIRED_MESSAGE })
  })

  it('a field that is read-only or hidden from this person is never required of them', () => {
    const { errors, ignored } = validateAnswers(fields, { '1': 'x', '3': 'a' }, 'create')
    assert.deepEqual(errors, {})
    assert.deepEqual(ignored, [])
  })

  it('names the sentence for a bad answer and keeps the good ones, normalised', () => {
    const { errors, clean } = validateAnswers(fields, { '1': '  Anita ', '2': '4', '3': 'b', '4': '|c|a|' }, 'create')
    assert.deepEqual(errors, { 2: 'Below the minimum of 5.' })
    assert.deepEqual(clean, { 1: 'Anita', 3: 'b', 4: '|a|c|' })
  })

  it('an answer for a field the form does not have, or may not fill, is ignored, not sent', () => {
    const { ignored, clean } = validateAnswers(fields, { '1': 'x', '3': 'a', '5': 'nope', '6': 'nope', '99': 'who' }, 'create')
    assert.deepEqual(ignored.sort((x, y) => x - y), [5, 6, 99])
    assert.deepEqual(clean, { 1: 'x', 3: 'a' })
  })

  it('on an edit screen an empty answer that is allowed clears the answer', () => {
    const { clean, errors } = validateAnswers(fields, { '2': '', '4': null }, 'edit')
    assert.deepEqual(errors, {})
    assert.deepEqual(clean, { 2: null, 4: null })
  })
})
