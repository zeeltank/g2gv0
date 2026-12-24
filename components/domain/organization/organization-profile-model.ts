import type { CustomFieldsPayload } from '@/lib/fields/types'
import type { GeoPlace } from '@/lib/geo/geo-model'
import { countryOptions } from '@/lib/region-scope'
import type { GeoApi } from '@/services/geo/geo'

/**
 * What the Organisation Profile screen knows without a browser: the registered address in six parts, the phone number split from its country code, the request the Save
 * sends, and how a place written down as words finds its place in the State and City lists.
 *
 * Nothing here reaches a network, a clock or the page (the one call a function makes, `resolvePlace`, goes through the `GeoApi` it is handed), so each rule is proved on its own
 * in lib/organization/organization-profile-model.test.ts.
 */

/* ── The registered address ───────────────────────────────────────────────── */

/** The six parts as the form holds them. `countryCode` is the two letters ("IN"), or '' when no country was ever recorded. */
export type AddressParts = {
  line1: string
  line2: string
  city: string
  state: string
  postalCode: string
  countryCode: string
}

export const emptyAddress = (): AddressParts => ({ line1: '', line2: '', city: '', state: '', postalCode: '', countryCode: '' })

/** The six parts as the profile read returns them (`registered_address_parts`). Any part may be null; `parsed` says they were worked out from the old single text. */
export type ServerAddressParts = {
  line1?: string | null
  line2?: string | null
  city?: string | null
  state?: string | null
  postal_code?: string | null
  country_code?: string | null
  parsed?: boolean
}

/** The part of the profile the address is read from. The service's own type does not name `registered_address_parts` yet, so this is the narrow shape the screen needs. */
export type ProfileAddressSource = {
  registered_address?: string | null
  registered_address_parts?: ServerAddressParts | null
}

const trimmed = (value: string | null | undefined): string => (value ?? '').trim()

/**
 * The address as six boxes. The server's parts are used as they are. Without them (a server that has not been updated, or a profile that has none) the stored text goes whole
 * into the first line: it is NEVER cut at its commas. Cutting by position is what put "Adajan Patiya" in City and "Gujarat" in Postal code.
 */
export function readAddress(profile: ProfileAddressSource | null | undefined): AddressParts {
  const parts = profile?.registered_address_parts
  if (parts) {
    const read: AddressParts = {
      line1: trimmed(parts.line1),
      line2: trimmed(parts.line2),
      city: trimmed(parts.city),
      state: trimmed(parts.state),
      postalCode: trimmed(parts.postal_code),
      countryCode: trimmed(parts.country_code).toUpperCase(),
    }
    if (Object.values(read).some((part) => part !== '')) return read
  }
  return { ...emptyAddress(), line1: trimmed(profile?.registered_address) }
}

let countryNames: Map<string, string> | null = null

/** The name of a country by its two letters; a code the browser's list does not know comes back as it is. */
export function countryName(code: string | null | undefined): string {
  const wanted = trimmed(code).toUpperCase()
  if (wanted === '') return ''
  countryNames ??= new Map(countryOptions().map((country) => [country.code, country.name]))
  return countryNames.get(wanted) ?? wanted
}

/** The one text the rest of the product still reads: line 1, line 2, city, state, postal code, country (its name), the empty ones left out. */
export function addressText(parts: AddressParts): string {
  return [parts.line1, parts.line2, parts.city, parts.state, parts.postalCode, countryName(parts.countryCode)]
    .map((piece) => piece.trim())
    .filter(Boolean)
    .join(', ')
}

/** Why a postal code cannot be kept, in the server's own words, or null. India is six digits; anywhere else it is up to 12 characters. A blank code is allowed. */
export function postalCodeProblem(postalCode: string, countryCode: string): string | null {
  const code = postalCode.trim()
  if (code === '') return null
  if (countryCode.trim().toUpperCase() === 'IN') return /^[1-9][0-9]{5}$/.test(code) ? null : 'Enter a six-digit postal code for India.'
  return [...code].length > 12 ? 'The postal code can have up to 12 characters.' : null
}

/* ── The phone number ─────────────────────────────────────────────────────── */

export const DEFAULT_DIAL_CODE = '+91'

const digitsOf = (text: string): string => text.replace(/\D+/g, '')

/** A calling code as the server keeps it ("+91"). Anything that is not one to four digits becomes India's. */
export function normaliseDial(text: string | null | undefined): string {
  const digits = digitsOf(text ?? '')
  return digits === '' || digits.length > 4 ? DEFAULT_DIAL_CODE : `+${digits}`
}

/**
 * A number split from its country code. `dial` is the code ("+91"); `number` is the digits that follow it, with no code in them.
 *
 * The stored `mobile_no` is meant to hold the number alone, but an older screen let people keep the code in the box, so "+91 98765 43210", "+91" and even "+91 +91" are in the
 * data. A leading "+91" is taken off (as often as it repeats). A number that begins with another country's "+" is read against `dials` (the calling codes the server lists,
 * longest match first) so "+44 7911 123456" becomes +44 and 7911123456 instead of a "+91" in front of a British number.
 */
export function readPhone(mobileNo: string | null | undefined, countryCode: string | null | undefined, dials: readonly string[] = []): { dial: string; number: string } {
  let dial = normaliseDial(countryCode)
  let compact = (mobileNo ?? '').replace(/[\s\-().]/g, '')

  const stripOwn = () => {
    const own = `+${digitsOf(dial)}`
    while (compact.startsWith(own)) compact = compact.slice(own.length)
  }
  stripOwn()

  if (compact.startsWith('+')) {
    const match = [...dials].sort((a, b) => b.length - a.length).find((candidate) => compact.startsWith(candidate))
    if (match) {
      dial = match
      compact = compact.slice(match.length)
      stripOwn()
    }
  }

  return { dial, number: digitsOf(compact) }
}

/** The number as a person reads it: its code, a space, the digits. Nothing at all when there are no digits (a code alone is not a phone number). */
export function phoneDisplay(mobileNo: string | null | undefined, countryCode: string | null | undefined, dials: readonly string[] = []): string {
  const { dial, number } = readPhone(mobileNo, countryCode, dials)
  return number === '' ? '' : `${dial} ${number}`
}

/** Why a typed number cannot be kept, or null. Seven to fifteen digits, the same range the employee drawer allows; an empty box is allowed. */
export function phoneProblem(number: string): string | null {
  const digits = digitsOf(number)
  if (digits === '') return null
  return digits.length >= 7 && digits.length <= 15 ? null : 'Enter a phone number of 7 to 15 digits.'
}

/** A calling code the server lists: `dial_code` ("+91"), the country it belongs to. */
export type DialChoice = { country_code: string; dial_code: string; name: string }

/** One option per calling code (several countries share +1 and +7), India first as the server lists it, the stored code added when the list does not hold it. */
export function dialOptions(dialCodes: readonly DialChoice[], current: string): { value: string; label: string; hint: string }[] {
  const order: string[] = []
  const names = new Map<string, string[]>()
  for (const row of dialCodes) {
    if (!/^\+\d{1,4}$/.test(row.dial_code)) continue
    if (!names.has(row.dial_code)) {
      names.set(row.dial_code, [])
      order.push(row.dial_code)
    }
    names.get(row.dial_code)?.push(row.name)
  }
  const wanted = normaliseDial(current)
  if (!names.has(wanted)) {
    names.set(wanted, [])
    order.unshift(wanted)
  }
  return order.map((dial) => ({ value: dial, label: dial, hint: (names.get(dial) ?? []).join(', ') }))
}

/* ── The Save ─────────────────────────────────────────────────────────────── */

export type ProfileFormValues = {
  organizationName: string
  organizationCode: string
  industryType: string
  registrationNo: string
  gstNo: string
  panNo: string
  website: string
  email: string
  /** The number WITHOUT its country code. */
  phone: string
  /** "+91". */
  phoneCountryCode: string
  addressLine1: string
  addressLine2: string
  city: string
  state: string
  postalCode: string
  /** Two letters, or '' when none is chosen. */
  country: string
  workingDays: string[]
  organizationType: string
  udyamNumber: string
  logoFile?: File
  customFields?: CustomFieldsPayload
}

export type ProfileSavePayload = Record<string, string | File | CustomFieldsPayload | undefined>

/**
 * What the profile Save sends. The six address parts travel under their own names, and the joined text beside them for a server that has not been updated (one that has,
 * joins the text itself and ignores this one). The number goes without its code and the code on its own. There is NO `sister_companies` here: a sister company is added, changed and
 * removed on its own routes, one at a time, and a list in this request would replace them all.
 *
 * A part that is empty is not sent at all (the shared `saveOrganizationProfile` leaves out empty values), and the server reads a missing part as cleared.
 */
export function profileSavePayload(values: ProfileFormValues): ProfileSavePayload {
  // Whatever was typed, the code that leaves here is the code alone and the number is digits alone.
  const phone = readPhone(values.phone, values.phoneCountryCode)
  const address: AddressParts = {
    line1: values.addressLine1,
    line2: values.addressLine2,
    city: values.city,
    state: values.state,
    postalCode: values.postalCode,
    countryCode: values.country,
  }

  return {
    legal_name: values.organizationName,
    cin: values.registrationNo || values.organizationCode,
    gstin: values.gstNo,
    pan: values.panNo,
    registered_address: addressText(address),
    registered_address_line1: address.line1.trim(),
    registered_address_line2: address.line2.trim(),
    registered_city: address.city.trim(),
    registered_state: address.state.trim(),
    registered_postal_code: address.postalCode.trim(),
    registered_country_code: address.countryCode.trim().toUpperCase(),
    industry: values.industryType,
    organization_type: values.organizationType,
    udyam_registration_no: values.udyamNumber,
    work_week: values.workingDays.join(','),
    mobile_no: phone.number,
    country_code: phone.dial,
    email: values.email,
    website: values.website,
    logo: values.logoFile,
    custom_fields: values.customFields,
  }
}

/* ── State and City from words ────────────────────────────────────────────── */

const fold = (value: string): string => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * A place that is only words (what an address keeps) as the lists hold it: the state is looked up by name among the country's states, and the city by name among that state's
 * cities, so a saved "Gujarat" and "Surat" open as chosen from the lists and not as "Other / not in the list". Words that match nothing, a country with no list, or a server that
 * is not set up leave the place exactly as it was.
 */
export async function resolvePlace(api: GeoApi, country: string | null, place: GeoPlace): Promise<GeoPlace> {
  if (country === null || place.stateId !== null || place.state.trim() === '') return place

  const states = await api.states(country)
  if (!states.available) return place
  const state = states.data.find((candidate) => fold(candidate.name) === fold(place.state))
  if (!state) return place

  let next: GeoPlace = { ...place, stateId: state.id, state: state.name }
  if (place.city.trim() !== '' && place.cityId === null) {
    const cities = await api.cities(state.id, place.city.trim())
    const city = cities.available ? cities.data.find((candidate) => fold(candidate.name) === fold(place.city)) : undefined
    if (city) next = { ...next, cityId: city.id, city: city.name }
  }
  return next
}

/* ── Sister companies ─────────────────────────────────────────────────────── */

/** Two capitals from a company's name for its tile; a dash when it has none. */
export function monogramOf(name: string | null | undefined): string {
  return (name ?? '').trim().slice(0, 2).toUpperCase() || '—'
}

/** What the sister dialog holds, as the strings the routes take. The employee count stays text: it is a free band in the table. */
export type SisterForm = {
  legal_name: string
  cin: string
  industry: string
  registered_address: string
  employee_count: string
}

export const emptySisterForm = (): SisterForm => ({ legal_name: '', cin: '', industry: '', registered_address: '', employee_count: '' })

/** The dialog's starting values for a sister that exists (blank for a missing column). */
export function sisterFormOf(row: { legal_name?: string | null; cin?: string | null; industry?: string | null; registered_address?: string | null; employee_count?: string | number | null }): SisterForm {
  return {
    legal_name: row.legal_name ?? '',
    cin: row.cin ?? '',
    industry: row.industry ?? '',
    registered_address: row.registered_address ?? '',
    employee_count: row.employee_count === null || row.employee_count === undefined ? '' : String(row.employee_count),
  }
}

/** Why a sister cannot be saved yet, or null: only the name is required. */
export function sisterProblem(form: SisterForm): string | null {
  return form.legal_name.trim() === '' ? 'Enter the legal name.' : null
}

/** The five boxes as the add and change routes take them: a cleared box is sent as an empty text (the route sets it to nothing), never left out. */
export function sisterInput(form: SisterForm) {
  return {
    legal_name: form.legal_name.trim(),
    cin: form.cin.trim(),
    industry: form.industry.trim(),
    registered_address: form.registered_address.trim(),
    employee_count: form.employee_count.trim(),
  }
}
