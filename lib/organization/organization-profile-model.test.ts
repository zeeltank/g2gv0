import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  addressText,
  countryName,
  dialOptions,
  emptyAddress,
  monogramOf,
  normaliseDial,
  phoneDisplay,
  phoneProblem,
  postalCodeProblem,
  profileSavePayload,
  readAddress,
  readPhone,
  resolvePlace,
  sisterFormOf,
  sisterInput,
  sisterProblem,
  emptySisterForm,
  type AddressParts,
  type ProfileFormValues,
  type ServerAddressParts,
} from '../../components/domain/organization/organization-profile-model'
import { emptyPlace } from '../geo/geo-model'
import { fakeGeoApi } from '../geo/geo-fixtures'

/**
 * THE OLD BEHAVIOUR, FROZEN. This is `splitAddress` as components/domain/organization/organization-information.tsx held it (lines 38-48) until the registered address became six
 * parts: it cut the stored text at every comma and handed the pieces out BY POSITION. It is kept here only so the shift in the screenshot stays reproduced (the same function was
 * run for real on 23 Dec 2026 before it was removed; the output is in docs/organization-management/_evidence/trackC-frontend-old-split-address.txt of the hp_erp repository).
 * Nothing in the product calls it.
 */
function oldSplitAddress(address?: string | null) {
  const parts = (address ?? '').split(',').map((part) => part.trim())
  return {
    line1: parts[0] ?? '',
    line2: parts[1] ?? '',
    city: parts[2] ?? '',
    state: parts[3] ?? '',
    postal: parts[4] ?? '',
    country: parts[5] ?? '',
  }
}

/** The text behind the screenshot: no second line of its own. */
const SCREENSHOT = 'Shop 4, Sunrise Complex, Adajan Patiya, Surat, Gujarat'

describe('the registered address: the shift in the screenshot', () => {
  it('REPRODUCED on the old positional split: City "Adajan Patiya", State "Surat", Postal code "Gujarat"', () => {
    const shown = oldSplitAddress(SCREENSHOT)
    assert.equal(shown.city, 'Adajan Patiya')
    assert.equal(shown.state, 'Surat')
    assert.equal(shown.postal, 'Gujarat')
    // And a postal code that is there moves into the Country box, while "India" falls off the end.
    const longer = oldSplitAddress(`${SCREENSHOT}, 395009, India`)
    assert.equal(longer.country, '395009')
  })

  it('is gone: the six parts the server returns are shown as they are', () => {
    const server: ServerAddressParts = { line1: 'Shop 4, Sunrise Complex', line2: 'Adajan Patiya', city: 'Surat', state: 'Gujarat', postal_code: null, country_code: 'IN', parsed: true }
    const read = readAddress({ registered_address: SCREENSHOT, registered_address_parts: server })
    assert.deepEqual(read, { line1: 'Shop 4, Sunrise Complex', line2: 'Adajan Patiya', city: 'Surat', state: 'Gujarat', postalCode: '', countryCode: 'IN' })
  })

  it('never cuts the text by position when the server has no parts: the whole text is the first line', () => {
    for (const profile of [{ registered_address: SCREENSHOT }, { registered_address: SCREENSHOT, registered_address_parts: null }, { registered_address: SCREENSHOT, registered_address_parts: {} }]) {
      assert.deepEqual(readAddress(profile), { ...emptyAddress(), line1: SCREENSHOT })
    }
  })

  it('reads an empty profile as six empty boxes', () => {
    assert.deepEqual(readAddress(undefined), emptyAddress())
    assert.deepEqual(readAddress({ registered_address: null, registered_address_parts: { line1: null, line2: ' ' } }), emptyAddress())
  })

  it('trims what it reads and upper-cases the country code', () => {
    assert.deepEqual(readAddress({ registered_address_parts: { line1: '  1 Mill Road ', city: ' Surat ', country_code: ' in ' } }), { ...emptyAddress(), line1: '1 Mill Road', city: 'Surat', countryCode: 'IN' })
  })
})

describe('the registered address: the six parts round-trip through the request', () => {
  const form = (address: AddressParts): ProfileFormValues => ({
    organizationName: 'Org A', organizationCode: '', industryType: '', registrationNo: '', gstNo: '', panNo: '', website: '', email: '', phone: '', phoneCountryCode: '+91',
    addressLine1: address.line1, addressLine2: address.line2, city: address.city, state: address.state, postalCode: address.postalCode, country: address.countryCode,
    workingDays: [], organizationType: '', udyamNumber: '',
  })

  /**
   * What the server does with the keys, written from `RegisteredAddress::partsFromInput`: a key that is not there is a part that is empty. And what the shared
   * `saveOrganizationProfile` does before it: an empty value is left out of the request.
   */
  function throughTheServer(address: AddressParts): ServerAddressParts {
    const sent = Object.fromEntries(Object.entries(profileSavePayload(form(address))).filter(([, value]) => value !== undefined && value !== ''))
    const part = (key: string) => (typeof sent[key] === 'string' ? (sent[key] as string) : null)
    return {
      line1: part('registered_address_line1'),
      line2: part('registered_address_line2'),
      city: part('registered_city'),
      state: part('registered_state'),
      postal_code: part('registered_postal_code'),
      country_code: part('registered_country_code'),
    }
  }

  const SAMPLES: Record<string, AddressParts> = {
    'every part': { line1: '14 Mill Road', line2: 'Adajan', city: 'Surat', state: 'Gujarat', postalCode: '395009', countryCode: 'IN' },
    // The case that used to shift: one blank part moved every later one left.
    'a blank second line': { line1: '14 Mill Road', line2: '', city: 'Surat', state: 'Gujarat', postalCode: '395009', countryCode: 'IN' },
    'a comma inside a part': { line1: 'Plot 5, Sector 3', line2: '', city: 'Surat', state: 'Gujarat', postalCode: '395009', countryCode: 'IN' },
    'only the state and the city': { line1: '', line2: '', city: 'Surat', state: 'Gujarat', postalCode: '', countryCode: '' },
    'a country that is not India': { line1: '1 Market Street', line2: 'Floor 2', city: 'Portland', state: 'Oregon', postalCode: '97201-1234', countryCode: 'US' },
    'nothing at all': emptyAddress(),
  }

  for (const [name, address] of Object.entries(SAMPLES)) {
    it(`keeps every part where it was: ${name}`, () => {
      assert.deepEqual(readAddress({ registered_address_parts: throughTheServer(address) }), address)
    })
  }

  it('sends the joined text beside the parts, in the order the old screen wrote it, for a server that has not been updated', () => {
    const payload = profileSavePayload(form(SAMPLES['every part']))
    assert.equal(payload.registered_address, '14 Mill Road, Adajan, Surat, Gujarat, 395009, India')
    assert.equal(addressText(SAMPLES['a blank second line']), '14 Mill Road, Surat, Gujarat, 395009, India')
    assert.equal(addressText(emptyAddress()), '')
  })

  it('sends the six parts under the names the server reads', () => {
    const payload = profileSavePayload(form(SAMPLES['every part']))
    assert.equal(payload.registered_address_line1, '14 Mill Road')
    assert.equal(payload.registered_address_line2, 'Adajan')
    assert.equal(payload.registered_city, 'Surat')
    assert.equal(payload.registered_state, 'Gujarat')
    assert.equal(payload.registered_postal_code, '395009')
    assert.equal(payload.registered_country_code, 'IN')
  })
})

describe('the Save request', () => {
  const base: ProfileFormValues = {
    organizationName: 'Org A', organizationCode: 'ORG-A', industryType: 'Software', registrationNo: 'CIN-A', gstNo: '24AAAAA0000A1Z5', panNo: 'AAAAA0000A', website: 'https://example.test', email: 'office@example.test',
    phone: '98765 43210', phoneCountryCode: '+91', addressLine1: '14 Mill Road', addressLine2: '', city: 'Surat', state: 'Gujarat', postalCode: '395009', country: 'IN',
    workingDays: ['Mon', 'Tue'], organizationType: 'LLP', udyamNumber: '',
  }

  it('carries no list of sister companies, whatever else it carries', () => {
    const payload = profileSavePayload(base)
    assert.deepEqual(Object.keys(payload).filter((key) => key.startsWith('sister_companies')), [])
    assert.equal('sister_companies' in payload, false)
  })

  it('sends the number without its code and the code on its own', () => {
    const payload = profileSavePayload(base)
    assert.equal(payload.mobile_no, '9876543210')
    assert.equal(payload.country_code, '+91')
    // A number typed with its code is cleaned too, so the code can never end up inside it.
    assert.equal(profileSavePayload({ ...base, phone: '+91 98765 43210' }).mobile_no, '9876543210')
    assert.equal(profileSavePayload({ ...base, phone: '' }).mobile_no, '')
  })

  it('never sends a calling code that is not one: India is the default', () => {
    assert.equal(profileSavePayload({ ...base, phoneCountryCode: '' }).country_code, '+91')
    assert.equal(profileSavePayload({ ...base, phoneCountryCode: '44' }).country_code, '+44')
    assert.equal(profileSavePayload({ ...base, phoneCountryCode: 'abc' }).country_code, '+91')
  })

  it('keeps the registration number as the CIN, falling back to the code', () => {
    assert.equal(profileSavePayload(base).cin, 'CIN-A')
    assert.equal(profileSavePayload({ ...base, registrationNo: '' }).cin, 'ORG-A')
  })

  it('sends the working week as one list and the other statutory fields unchanged', () => {
    const payload = profileSavePayload(base)
    assert.equal(payload.work_week, 'Mon,Tue')
    assert.equal(payload.gstin, '24AAAAA0000A1Z5')
    assert.equal(payload.pan, 'AAAAA0000A')
    assert.equal(payload.organization_type, 'LLP')
    assert.equal('employee_count' in payload, false, 'the headcount is counted by the server; it is never sent')
  })
})

describe('the postal code', () => {
  it('is six digits in India, and not a leading zero', () => {
    assert.equal(postalCodeProblem('395009', 'IN'), null)
    assert.equal(postalCodeProblem('395009', 'in'), null)
    for (const bad of ['39500', '3950091', '095009', 'ABC123', '395 009']) assert.equal(postalCodeProblem(bad, 'IN'), 'Enter a six-digit postal code for India.', bad)
  })

  it('is up to 12 characters anywhere else', () => {
    assert.equal(postalCodeProblem('97201-1234', 'US'), null)
    assert.equal(postalCodeProblem('SW1A 1AA', 'GB'), null)
    assert.equal(postalCodeProblem('1234567890123', 'US'), 'The postal code can have up to 12 characters.')
  })

  it('may be left blank, with or without a country', () => {
    assert.equal(postalCodeProblem('', 'IN'), null)
    assert.equal(postalCodeProblem('   ', ''), null)
    assert.equal(postalCodeProblem('anything short', ''), 'The postal code can have up to 12 characters.')
  })
})

describe('the phone number: "+91 +91" cannot be printed', () => {
  it('shows nothing when there is no number: a code on its own is not a phone number', () => {
    assert.equal(phoneDisplay('', '+91'), '')
    assert.equal(phoneDisplay(null, '+91'), '')
    assert.equal(phoneDisplay(undefined, undefined), '')
    // What the old screen stored: the code, kept inside the number box.
    assert.equal(phoneDisplay('+91', '+91'), '')
    assert.equal(phoneDisplay('+91 +91', '+91'), '')
    assert.equal(phoneDisplay('+91+91', '+91'), '')
  })

  it('shows the code once, then the digits', () => {
    assert.equal(phoneDisplay('9876543210', '+91'), '+91 9876543210')
    assert.equal(phoneDisplay('98765 43210', '+91'), '+91 9876543210')
    // A number that still carries its code.
    assert.equal(phoneDisplay('+91 98765 43210', '+91'), '+91 9876543210')
    assert.equal(phoneDisplay('+919876543210', '+91'), '+91 9876543210')
    assert.equal(phoneDisplay('+91 +91 98765 43210', '+91'), '+91 9876543210')
    assert.equal(phoneDisplay('(+91) 98765-43210', '+91'), '+91 9876543210')
  })

  it('uses the code the number was stored with, and India when it has none', () => {
    assert.equal(phoneDisplay('7911123456', '+44'), '+44 7911123456')
    assert.equal(phoneDisplay('9876543210', null), '+91 9876543210')
    assert.equal(phoneDisplay('9876543210', ''), '+91 9876543210')
    assert.equal(phoneDisplay('9876543210', '91'), '+91 9876543210')
  })

  it('reads another country\'s code from the list instead of printing it behind India\'s', () => {
    const dials = ['+91', '+44', '+1', '+1684', '+971']
    assert.deepEqual(readPhone('+44 7911 123456', '+91', dials), { dial: '+44', number: '7911123456' })
    assert.deepEqual(readPhone('+1684 7311234', '+91', dials), { dial: '+1684', number: '7311234' }, 'the longest code that fits wins')
    // Without the list there is nothing to read it against: the digits are kept and the stored code stays.
    assert.deepEqual(readPhone('+44 7911 123456', '+91'), { dial: '+91', number: '447911123456' })
    assert.equal(phoneDisplay('+971 50 123 4567', '+91', dials), '+971 501234567')
  })

  it('splits a number pasted with its code into the code and the digits', () => {
    assert.deepEqual(readPhone('+91 98765 43210', '+91', ['+91']), { dial: '+91', number: '9876543210' })
    assert.deepEqual(readPhone('98765', '+91', ['+91']), { dial: '+91', number: '98765' })
    assert.deepEqual(readPhone('', '+971', ['+971']), { dial: '+971', number: '' })
  })

  it('accepts seven to fifteen digits, or none', () => {
    assert.equal(phoneProblem(''), null)
    assert.equal(phoneProblem('9876543210'), null)
    assert.equal(phoneProblem('1234567'), null)
    assert.equal(phoneProblem('123456789012345'), null)
    assert.equal(phoneProblem('123456'), 'Enter a phone number of 7 to 15 digits.')
    assert.equal(phoneProblem('1234567890123456'), 'Enter a phone number of 7 to 15 digits.')
  })

  it('normalises a code to the plus and one to four digits', () => {
    assert.equal(normaliseDial('+91'), '+91')
    assert.equal(normaliseDial(' 44 '), '+44')
    assert.equal(normaliseDial('+1 684'), '+1684')
    assert.equal(normaliseDial('+12345'), '+91')
    assert.equal(normaliseDial(null), '+91')
  })
})

describe('the list of calling codes', () => {
  const rows = [
    { country_code: 'IN', dial_code: '+91', name: 'India' },
    { country_code: 'AE', dial_code: '+971', name: 'United Arab Emirates' },
    { country_code: 'CA', dial_code: '+1', name: 'Canada' },
    { country_code: 'US', dial_code: '+1', name: 'United States' },
  ]

  it('has one option per code, the countries that share it named together, in the server\'s order (India first)', () => {
    assert.deepEqual(dialOptions(rows, '+91'), [
      { value: '+91', label: '+91', hint: 'India' },
      { value: '+971', label: '+971', hint: 'United Arab Emirates' },
      { value: '+1', label: '+1', hint: 'Canada, United States' },
    ])
  })

  it('adds the stored code when the list does not hold it, and still offers one code when the list is empty', () => {
    assert.equal(dialOptions(rows, '+44')[0].value, '+44')
    assert.deepEqual(dialOptions([], '+91'), [{ value: '+91', label: '+91', hint: '' }])
  })

  it('leaves out anything that is not a calling code', () => {
    assert.equal(dialOptions([{ country_code: 'XX', dial_code: '91', name: 'No plus' }, { country_code: 'YY', dial_code: '+123456', name: 'Too long' }], '+91').length, 1)
  })
})

describe('the country name', () => {
  it('is the browser\'s name for the two letters, or the letters themselves when it has none', () => {
    assert.equal(countryName('IN'), 'India')
    assert.equal(countryName(' in '), 'India')
    assert.equal(countryName(''), '')
    assert.equal(countryName(null), '')
    assert.equal(countryName('ZZ'), 'ZZ')
  })
})

describe('State and City from words', () => {
  it('finds the state and the city by name, so a saved place opens as chosen from the lists', async () => {
    const { api, calls } = fakeGeoApi()
    const place = await resolvePlace(api, 'IN', { ...emptyPlace(), state: 'gujarat', city: 'SURAT' })
    assert.deepEqual(place, { stateId: 1, cityId: 12, state: 'Gujarat', city: 'Surat' })
    assert.deepEqual(calls.cities.map((call) => call.stateId), [1])
  })

  it('keeps a city the list does not hold as words, under the state it did find', async () => {
    const { api } = fakeGeoApi()
    const place = await resolvePlace(api, 'IN', { ...emptyPlace(), state: 'Gujarat', city: 'Adajan Patiya' })
    assert.deepEqual(place, { stateId: 1, cityId: null, state: 'Gujarat', city: 'Adajan Patiya' })
  })

  it('leaves the place alone when the state is not in the list, the lists are not set up, or the country has none', async () => {
    const words = { ...emptyPlace(), state: 'Atlantis', city: 'Surat' }
    const known = fakeGeoApi()
    assert.equal(await resolvePlace(known.api, 'IN', words), words)
    assert.equal(known.calls.cities.length, 0, 'no state, so no city is looked up')
    const gujarat = { ...emptyPlace(), state: 'Gujarat' }
    assert.equal(await resolvePlace(known.api, null, gujarat), gujarat, 'a country the lists do not know asks for nothing')
    assert.equal(known.calls.states.length, 1, 'only the first call went to the lists')
    const off = fakeGeoApi({ available: false })
    const same = { ...emptyPlace(), state: 'Gujarat' }
    assert.equal(await resolvePlace(off.api, 'IN', same), same)
  })

  it('asks nothing when the place has no words or already has its ids', async () => {
    const { api, calls } = fakeGeoApi()
    const empty = emptyPlace()
    assert.equal(await resolvePlace(api, 'IN', empty), empty)
    const chosen = { stateId: 1, cityId: 12, state: 'Gujarat', city: 'Surat' }
    assert.equal(await resolvePlace(api, 'IN', chosen), chosen)
    assert.equal(calls.states.length, 0)
  })

  it('matches names without regard to accents or spacing', async () => {
    const { api } = fakeGeoApi()
    const place = await resolvePlace(api, 'IN', { ...emptyPlace(), state: '  Tamil   Nadu ' })
    assert.equal(place.stateId, 5)
  })
})

describe('the sister company form', () => {
  it('needs a legal name and nothing else', () => {
    assert.equal(sisterProblem(emptySisterForm()), 'Enter the legal name.')
    assert.equal(sisterProblem({ ...emptySisterForm(), legal_name: '   ' }), 'Enter the legal name.')
    assert.equal(sisterProblem({ ...emptySisterForm(), legal_name: 'RK Infratel' }), null)
  })

  it('starts from the record, with a blank for a column that has nothing', () => {
    assert.deepEqual(sisterFormOf({ legal_name: 'RK Infratel', employee_count: 12 }), { legal_name: 'RK Infratel', cin: '', industry: '', registered_address: '', employee_count: '12' })
    assert.deepEqual(sisterFormOf({ legal_name: null, cin: 'U1', industry: 'Telecom', registered_address: 'Surat', employee_count: null }), { legal_name: '', cin: 'U1', industry: 'Telecom', registered_address: 'Surat', employee_count: '' })
  })

  it('sends the five boxes trimmed, a cleared one as an empty text', () => {
    assert.deepEqual(sisterInput({ legal_name: ' RK Infratel ', cin: '', industry: ' Telecom', registered_address: 'Surat ', employee_count: ' 12' }), {
      legal_name: 'RK Infratel', cin: '', industry: 'Telecom', registered_address: 'Surat', employee_count: '12',
    })
  })

  it('draws two capitals for the tile, or a dash', () => {
    assert.equal(monogramOf('rk infratel'), 'RK')
    assert.equal(monogramOf('  '), '—')
    assert.equal(monogramOf(null), '—')
  })
})
