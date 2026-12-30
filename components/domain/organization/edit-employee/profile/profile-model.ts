/**
 * The Profile form as plain data: which fields it holds, what each is when the record is loaded, which of them a person changed, what a save sends, and what is wrong
 * with the ones they changed. Pure, so each rule is proved on its own (lib/organization/employee-profile-model.test.ts).
 *
 * ── A SAVE SENDS ONLY WHAT WAS CHANGED ─────────────────────────────────────
 *
 * The old form carried the whole record and posted all of it on every save. Anything this screen had read badly (a city shown as the street line, a centre or an
 * experience that never loaded, a gender defaulted to Male) was then written back over what was stored, on a save that had nothing to do with it. Now the form keeps the
 * values it was loaded with (the baseline); a field is in the request only when it differs from its baseline, and a save with no difference sends nothing at all.
 */
import { toDateOnly } from '@/lib/date-only'
import { presetProblem } from '@/lib/fields/validate'
import { experienceError } from '@/lib/organization/employee-record-fields'
import { statusCode, type DrawerEmployee } from './employee-model'
import { todayDateOnly } from './shared'

/** Every field the Profile saves with the person, in the order a person meets them. */
export const FIELD_KEYS = [
  'name_suffix', 'first_name', 'middle_name', 'last_name', 'email', 'mobile', 'birthdate', 'gender',
  'location_id', 'department_id', 'allocated_standards', 'user_profile_id', 'grade', 'employee_no', 'joined_date', 'total_experience', 'status',
  'country_code', 'state', 'city', 'address', 'address_2', 'pincode',
  'reporting_manager_id', 'reporting_method',
] as const

export type FieldKey = (typeof FIELD_KEYS)[number]
export type ProfileForm = Record<FieldKey, string>

/** The parts of the left rail. "More details" holds the organisation's own questions and exists only when there is something to show there. */
export type SectionId = 'personal' | 'work' | 'address' | 'emergency' | 'reporting' | 'more'

export const SECTIONS: ReadonlyArray<{ id: SectionId; label: string }> = [
  { id: 'personal', label: 'Personal' },
  { id: 'work', label: 'Work' },
  { id: 'address', label: 'Address' },
  { id: 'emergency', label: 'Emergency contacts' },
  { id: 'reporting', label: 'Reporting' },
  { id: 'more', label: 'More details' },
]

/** The part of the rail each field lives in, so a refusal opens the part that holds it. */
export const SECTION_OF_FIELD: Record<FieldKey, SectionId> = {
  name_suffix: 'personal', first_name: 'personal', middle_name: 'personal', last_name: 'personal', email: 'personal', mobile: 'personal', birthdate: 'personal', gender: 'personal',
  location_id: 'work', department_id: 'work', allocated_standards: 'work', user_profile_id: 'work', grade: 'work', employee_no: 'work', joined_date: 'work', total_experience: 'work', status: 'work',
  country_code: 'address', state: 'address', city: 'address', address: 'address', address_2: 'address', pincode: 'address',
  reporting_manager_id: 'reporting', reporting_method: 'reporting',
}

/**
 * Which part of the rail shows the organisation's own questions placed in each of the six places Field settings offers for an employee (`config/fields.php` > tbluser >
 * sections). Employment and Attendance are about work, so they sit in Work (the old sheet kept job role, number and joining date under Personal Details, and had an
 * Attendance part that is gone); Reporting & bank sits with Reporting; anything placed nowhere in particular is More details.
 */
const SECTION_OF_PLACE: Record<string, SectionId> = {
  personal: 'personal',
  employment: 'work',
  address: 'address',
  reporting_bank: 'reporting',
  attendance: 'work',
  additional: 'more',
}

/**
 * An organisation's own "emergency contact" question. The Emergency contacts section holds the real, structured list (name, relationship, number), so the loose question is not asked a second
 * time under More details. Only one that is not required is hidden: a required question that nobody can see would make every save fail. Its stored answers are left alone.
 */
export const isEmergencyQuestion = (field: { label: string; key: string; required: boolean }): boolean =>
  !field.required && /emergenc/i.test(`${field.label} ${field.key}`)

export const sectionOfPlace = (place: string | null | undefined): SectionId => SECTION_OF_PLACE[place ?? 'additional'] ?? 'more'

/** M, F or O as the server stores it, from whatever the record holds; '' when none is recorded (and it stays that way until somebody chooses). */
export function genderCode(value: unknown): '' | 'M' | 'F' | 'O' {
  const word = String(value ?? '').trim().toLowerCase()
  if (word === 'm' || word === 'male') return 'M'
  if (word === 'f' || word === 'female') return 'F'
  if (word === 'o' || word === 'other') return 'O'
  return ''
}

/** The first job role id of what the record holds (the column can hold a comma list; the first is the one the directory shows). */
function roleOf(employee: DrawerEmployee): string {
  const first = String(employee.allocated_standards ?? '').split(',')[0].trim()
  return first && first !== '0' ? first : String(employee.jobrole_id || '')
}

/** What every field holds when the record is loaded. Nothing is invented: a gender that is not recorded is '', a country that is not recorded is ''. */
export function formOf(employee: DrawerEmployee): ProfileForm {
  const nameParts = (employee.full_name || '').split(' ')

  return {
    name_suffix: employee.name_suffix || '',
    first_name: employee.first_name || nameParts[0] || '',
    middle_name: employee.middle_name || '',
    last_name: employee.last_name || (nameParts.length > 1 ? nameParts.slice(1).join(' ') : ''),
    email: employee.email || '',
    mobile: employee.mobile || '',
    // A birthdate is three numbers, not an instant: no timezone round trip (lib/date-only.ts).
    birthdate: toDateOnly(employee.birthdate),
    gender: genderCode(employee.gender),
    location_id: String(employee.location_id || ''),
    department_id: String(employee.department_id || ''),
    allocated_standards: roleOf(employee),
    user_profile_id: String(employee.user_profile_id || ''),
    // The code of the step of the grade ladder the person holds; '' for none, and for a text that names no step (it is shown beside the Grade box, and only replaced when a grade is chosen).
    grade: employee.grade_code || '',
    employee_no: employee.employee_no || '',
    joined_date: toDateOnly(employee.joined_date),
    total_experience: employee.total_experience != null ? String(employee.total_experience) : '',
    // The directory shows the word ("Active"); the server takes the code (`0` or `1`, `in:0,1`).
    status: statusCode(employee.status),
    country_code: String(employee.country_code || '').toUpperCase(),
    state: employee.state || '',
    city: employee.city || '',
    address: employee.address || '',
    address_2: employee.address_2 || '',
    pincode: employee.pincode || '',
    reporting_manager_id: String(employee.reporting_manager_id || ''),
    reporting_method: employee.reporting_method || '',
  }
}

/** What a field is compared as: the words without the spaces around them, so adding a space to the end of a name is not a change. */
const compared = (value: string) => value.trim()

/** The fields whose value differs from the one they were loaded with. */
export function changedKeys(baseline: ProfileForm, form: ProfileForm): FieldKey[] {
  return FIELD_KEYS.filter((key) => compared(form[key]) !== compared(baseline[key]))
}

/** What a save sends: only the changed fields, each as the words without the spaces around them. Empty when nothing changed. */
export function payloadOf(baseline: ProfileForm, form: ProfileForm): Partial<Record<FieldKey, string>> {
  const payload: Partial<Record<FieldKey, string>> = {}
  for (const key of changedKeys(baseline, form)) {
    const value = compared(form[key])
    payload[key] = key === 'country_code' ? value.toUpperCase() : value
  }
  return payload
}

/** A job role as the form needs it to check the pair: its id and the department it belongs to (both as text). */
export type RoleLink = { id: string; department_id: string }

export type FieldErrors = Partial<Record<FieldKey, string>>

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const MAX = { suffix: 20, name: 100, email: 191, mobile: 20, employee_no: 50, line: 191, place: 100, method: 100, pin: 12 } as const

/** Two letters or nothing: the country a PIN is checked against. A person whose country is not recorded is checked as India, the way the place lists start. */
export const effectiveCountry = (form: Pick<ProfileForm, 'country_code'>): string => compared(form.country_code) || 'IN'

/** The reason a PIN code is wrong for its country, or null. India: six digits (the same sentence the organisation's own PIN questions use); elsewhere: up to 12 characters. */
export function pinProblem(country: string, pin: string): string | null {
  const text = compared(pin)
  if (text === '') return null
  if (country.toUpperCase() === 'IN') return presetProblem('pincode', text)
  return text.length > MAX.pin ? 'PIN code can be up to 12 characters.' : null
}

/**
 * What is wrong with the fields a person CHANGED, one sentence each, worded for them. A field they did not touch is never checked: a stored value this screen would call
 * wrong (an old phone number with a letter in it) must not stop an unrelated save. The server checks everything again; this only says so before the round trip.
 */
export function problemsOf(baseline: ProfileForm, form: ProfileForm, roles: ReadonlyArray<RoleLink> = [], today: string = todayDateOnly()): FieldErrors {
  const changed = new Set(changedKeys(baseline, form))
  const problems: FieldErrors = {}
  const text = (key: FieldKey) => compared(form[key])
  const flag = (key: FieldKey, sentence: string) => { if (changed.has(key) && problems[key] === undefined) problems[key] = sentence }

  if (text('name_suffix').length > MAX.suffix) flag('name_suffix', 'A suffix can be up to 20 characters.')

  if (changed.has('first_name') && text('first_name') === '') flag('first_name', 'Enter a first name.')
  if (changed.has('last_name') && text('last_name') === '') flag('last_name', 'Enter a last name.')
  for (const key of ['first_name', 'middle_name', 'last_name'] as const) {
    if (text(key).length > MAX.name) flag(key, 'Names can be up to 100 characters.')
  }

  if (changed.has('email')) {
    if (text('email') === '') flag('email', 'Enter an email address.')
    else if (!EMAIL.test(text('email'))) flag('email', 'Enter a valid email address.')
    else if (text('email').length > MAX.email) flag('email', 'Email addresses can be up to 191 characters.')
  }

  if (text('mobile').length > MAX.mobile) flag('mobile', 'A mobile number can be up to 20 characters.')

  if (changed.has('birthdate') && text('birthdate') !== '' && !(text('birthdate') < today)) flag('birthdate', 'Date of birth must be before today.')

  if (text('employee_no').length > MAX.employee_no) flag('employee_no', 'An employee number can be up to 50 characters.')

  if (changed.has('total_experience')) {
    const problem = experienceError(form.total_experience)
    if (problem) flag('total_experience', problem)
  }

  if (text('address').length > MAX.line) flag('address', 'An address line can be up to 191 characters.')
  if (text('address_2').length > MAX.line) flag('address_2', 'An address line can be up to 191 characters.')
  if (text('state').length > MAX.place) flag('state', 'A state can be up to 100 characters.')
  if (text('city').length > MAX.place) flag('city', 'A city can be up to 100 characters.')
  if (changed.has('pincode')) {
    const problem = pinProblem(effectiveCountry(form), form.pincode)
    if (problem) flag('pincode', problem)
  }

  if (text('reporting_method').length > MAX.method) flag('reporting_method', 'A reporting method can be up to 100 characters.')

  // The server refuses a job role of another department when both arrive together, so say it here, beside the role. A department with no job roles at all leaves nothing to
  // choose, so the person is not stopped there: the server takes a department change on its own. The sentence belongs to the role even when only the DEPARTMENT was changed (the
  // fix is to pick another role), so it is set directly and not through `flag`, which ignores a field nobody touched.
  if ((changed.has('allocated_standards') || changed.has('department_id')) && text('allocated_standards') !== '' && text('department_id') !== '') {
    const role = roles.find((entry) => entry.id === text('allocated_standards'))
    const departmentHasRoles = roles.some((entry) => entry.department_id === text('department_id'))
    if (role && departmentHasRoles && role.department_id !== text('department_id')) {
      problems.allocated_standards = 'Choose a job role from the selected department, or change the department.'
    }
  }

  return problems
}

/** The first section, in the order of the rail, that holds one of these problems. */
export function firstSectionWith(problems: FieldErrors): SectionId | null {
  const order = SECTIONS.map((section) => section.id)
  const sections = (Object.keys(problems) as FieldKey[]).map((key) => SECTION_OF_FIELD[key])
  return order.find((id) => sections.includes(id)) ?? null
}
