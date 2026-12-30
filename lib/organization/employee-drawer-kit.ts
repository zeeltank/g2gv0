import assert from 'node:assert/strict'
import type { Call, Responder } from '../leads/screen-kit'
import { settle, textOf, type Kit } from '../fields/dom-helpers'
import type { ResolvedField } from '../fields/types'
import type { DrawerEmployee } from '../../components/domain/organization/edit-employee/profile/employee-model'
import type { Lists } from '../../components/domain/organization/edit-employee/profile/lists-model'
import type { RoleLink } from '../../components/domain/organization/edit-employee/profile/profile-model'
import type { Employee } from '../../types/employee'

/**
 * What the employee drawer's tests share: one invented person, the lists the pickers are drawn from, the way an organisation's own question is written, and a small
 * stand-in for the Profile (the hook the shell calls once, and the tab it hands the result to) so the tab can be driven without the drawer around it.
 *
 * Not a test file (the runner picks up only `*.test.ts(x)`). Everything invented: names, numbers and the tenant belong to nobody.
 */

export const DIRECTORY_PATH = '/module/organizational-management/user-management/employee-directory'

/** The row the directory list holds for the person: the thinnest of the three places the drawer reads from. */
export const ROW: Employee = {
  id: 7, full_name: 'Meera Shah', email: 'meera@example.test', mobile: '9876543210', department_name: 'Science', jobRole: 'Teacher', designation: '', address: '', image: '',
  occupation: '', status: 'Active', lastActivity: '', join_Date: '', profile_name: 'HR Manager', skills: [], status_code: 1, department_id: 1, jobrole_id: null,
  user_profile_id: 3, employee_no: 'E-7',
}

/** The same person as the drawer builds them once the details have been read. */
export const PERSON: DrawerEmployee = {
  ...ROW, first_name: 'Meera', middle_name: null, last_name: 'Shah', gender: 'F', birthdate: '1990-04-12', joined_date: '2024-06-03', city: 'Surat', state: 'Gujarat',
  pincode: '395007', country_code: 'IN', address: '12 Example Street', total_experience: '6.5',
}

export const LISTS: Lists = {
  locations: [{ id: 1, name: 'Surat' }],
  departments: [{ id: 1, name: 'Science', location_id: 1 }, { id: 2, name: 'Commerce', location_id: 1 }],
  roles: [{ id: '5', name: 'Teacher', department_id: '1' }, { id: '6', name: 'Accountant', department_id: '2' }],
  userProfiles: [{ id: '3', name: 'HR Manager' }],
  managers: [{ id: '9', name: 'Ravi Shah', employee_no: 'E-9' }],
  grades: [],
}

/** A grade ladder as Master Setup saves it (G1 Trainee, G2 Executive, G3 Manager), for the tests of the Grade box. */
export const GRADES = [
  { code: 'g1', grade: 'G1', designation: 'Trainee' },
  { code: 'g2', grade: 'G2', designation: 'Executive' },
  { code: 'g3', grade: 'G3', designation: 'Manager' },
]

export const LISTS_WITH_GRADES: Lists = { ...LISTS, grades: GRADES }

export const ROLE_LINKS: RoleLink[] = LISTS.roles.map(({ id, department_id }) => ({ id, department_id }))

/** One of the organisation's own questions, as the server resolves it for this screen. */
export const field = (id: number, label: string, section: string, over: Partial<ResolvedField> = {}): ResolvedField => ({
  id, key: `q${id}`, label, type: 'text', required: false, editable: true, masked: false, help_text: null, section, options: [], number_min: null, number_max: null, preset: null,
  reason: 'Yours: made by this organisation.', value: null, ...over,
})

export const resolved = (fields: ResolvedField[], canManage = false) => ({ success: true, message: 'ok', data: { entity: 'tbluser', surface: 'edit', can_manage: canManage, fields } })

/** A responder that answers the organisation's own questions and hands every other request to `rest`. */
export function answering(fields: ResolvedField[] = [], canManage = false, rest?: Responder): Responder {
  return (call: Call) => {
    if (call.path.endsWith('/field-settings/resolve/tbluser/edit')) return resolved(fields, canManage)
    return rest?.(call)
  }
}

/** The requests that wrote the person through the directory's own save. */
export const savesOf = (calls: Call[]): Call[] => calls.filter((call) => call.method === 'PUT' && /\/employees-management\/\d+$/.test(call.path))

/** The box a label belongs to (the label's own `for`), or null when no such label is drawn. */
export function byLabel(k: Kit, label: string): HTMLInputElement | null {
  const tag = k.all('label').find((candidate) => textOf(candidate).replace(/\*$/, '').trim() === label)
  const id = tag?.getAttribute('for')
  return id ? (k.one(`[id="${id}"]`) as HTMLInputElement | null) : null
}

/** The sentences a box points at with `aria-describedby`, as a person hears them. */
export function sentenceBeside(k: Kit, element: HTMLElement | null): string {
  return (element?.getAttribute('aria-describedby') ?? '').split(' ').filter(Boolean).map((id) => textOf(k.one(`[id="${id}"]`))).join(' ').trim()
}

export const buttonNamed = (k: Kit, name: string): HTMLButtonElement | undefined =>
  k.all('button').find((candidate) => textOf(candidate) === name) as HTMLButtonElement | undefined

/** Presses the button of this name and lets what follows finish. */
export async function press(k: Kit, name: string): Promise<void> {
  const found = buttonNamed(k, name)
  assert.ok(found, `the button "${name}" is drawn`)
  await k.click(found)
  await settle(k, 8)
}

/** Opens a part of the Profile's rail by its name. */
export async function openPart(k: Kit, name: string): Promise<void> {
  const found = k.all('nav[aria-label="Parts of the profile"] button').find((candidate) => textOf(candidate).replace(/, needs attention$/, '') === name)
  assert.ok(found, `the part "${name}" is in the list on the left`)
  await k.click(found)
  await settle(k, 6)
}

/** The names of the parts the rail lists, in order. */
export const partsOf = (k: Kit): string[] => k.all('nav[aria-label="Parts of the profile"] button').map((button) => textOf(button).replace(/, needs attention$/, ''))

export type HarnessProps = {
  employee: DrawerEmployee
  canEdit?: boolean
  roles?: RoleLink[]
  lists?: Lists
  onSaved?: (message: string) => Promise<void> | void
  onNotice?: (message: string) => void
}

/**
 * The Profile as the shell uses it: the draft hook called once, its result handed to the tab. Imported from inside the test (after the fake browser is installed), so the
 * components load once, in the order the repository's other screen tests use.
 */
export async function profileHarness() {
  const { useProfileDraft } = await import('../../components/domain/organization/edit-employee/profile/use-profile-draft')
  const { ProfileTab } = await import('../../components/domain/organization/edit-employee/profile/profile-tab')
  const { h } = await import('../scaffolds/h')

  return function ProfileHarness(props: HarnessProps) {
    const draft = useProfileDraft({ employee: props.employee, canEdit: props.canEdit ?? true, roles: props.roles ?? ROLE_LINKS, onSaved: props.onSaved })
    return h(ProfileTab, {
      employee: props.employee,
      draft,
      lists: props.lists ?? LISTS,
      loading: false,
      loadProblem: null,
      onRetry: () => undefined,
      onNotice: props.onNotice ?? (() => undefined),
    })
  }
}
