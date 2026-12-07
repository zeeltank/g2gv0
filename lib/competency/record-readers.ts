import type { Role } from '@/types/role'

/**
 * WHO READS EVERYBODY'S RECORDS (QF22 / QF23 / QF24, 5 Dec 2026; gap GAP9).
 *
 * The development-plan list and its cards, the certification register, the Dashboard's organisation-wide numbers, the approvals queue and the assessment campaigns are answered only to the people who
 * read people records: App\Support\SubjectAuthority::RECORD_READERS on the server - administrator, HR Manager, HR Executive, executive, auditor, reporting manager, department head. Everybody else
 * gets a 403 from the server, so the screens that show that data send an employee elsewhere instead of letting them meet it (a screen that fires requests it knows will be refused looks broken).
 *
 * Mirrors the server's list role by role (a test compares them); when the server's tier changes, this is the file that changes with it.
 */
export const RECORD_READER_ROLES: Role[] = ['administrator', 'hr_manager', 'hr_executive', 'executive', 'auditor', 'reporting_manager', 'department_head']

export function readsEveryone(role: Role | null | undefined): boolean {
  return !!role && RECORD_READER_ROLES.includes(role)
}

/**
 * What a guarded screen does with the person looking at it: true = show the screen, false = tell them where their own page is, null = wait (show nothing and start nothing).
 *
 * A reader never waits for the menu. Somebody who is about to be pointed at their own page does, because until the sidebar has loaded every access link resolves to the home page and the
 * screen would flash a message with no way out (or send them home) before settling.
 */
export function recordReadersGate(role: Role | null | undefined, menuLoading: boolean): boolean | null {
  if (!role) return null
  if (readsEveryone(role)) return true
  return menuLoading ? null : false
}

/** Where an employee is sent / pointed instead (access links resolved against the sidebar; they fall back to the home dashboard if the profile cannot see them). */
export const MY_CAPABILITY_LINK = '/module/talent-management/my-capability'
export const MY_ASSESSMENT_LINK = '/module/lms/learning/my-assessment'
export const MY_CERTIFICATIONS_LINK = '/module/talent-management/my-certifications'
