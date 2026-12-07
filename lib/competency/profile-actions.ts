import type { Role } from '@/types/role'

/**
 * WHICH WRITE BUTTONS THE EMPLOYEE PROFILE SHOWS A VIEWER (QF10, 5 Dec 2026; owner point 21).
 *
 * The screen drew an "Actions" menu (in the header AND again as a sidebar card) with four writes, to everybody, and the server refused all four for an Employee with "no permission".
 * Two of them never worked at all: "Add Competency" wrote the OLD skill matrix (nothing reads it), and "Request Assessment" made a row nothing can finish.
 *
 * The rule now: a button is shown only to the roles the SERVER lets use it. The lists below are the server's own gates, written out role by role (routes/api.php,
 * App\Support\SubjectAuthority, App\Support\RoleKey::ALIASES - read 5 Dec 2026), so the screen and the endpoint cannot disagree:
 *
 *   assign a plan             POST /competency/development-plans    subject:people_managers   administrator, hr_manager, hr_executive, reporting_manager, department_head
 *   add a credential          POST /competency/certifications       subject:record_owners     administrator, hr_manager, hr_executive
 *   add / remove evidence,    /competency/employee-profiles/{id}/   profile:admin,hr,manager  administrator, hr_manager, hr_executive, reporting_manager
 *   save the note             evidence and /notes                   (RoleKey 'manager' is hr_manager + reporting_manager - a department head is NOT in it)
 *
 * When the gate sweep (QF20-QF25, decision DEC22) moves these onto the Role & Permissions matrix, THIS file is the one that changes.
 *
 * Pure, so each role is tested without mounting the screen.
 */
const RECORD_OWNERS: Role[] = ['administrator', 'hr_manager', 'hr_executive']
const PEOPLE_MANAGERS: Role[] = [...RECORD_OWNERS, 'reporting_manager', 'department_head']
const PROFILE_WRITERS: Role[] = [...RECORD_OWNERS, 'reporting_manager']

export interface ProfileActionRights {
  assignPlan: boolean
  addCredential: boolean
  /** Adding evidence and removing it. */
  addEvidence: boolean
  editNotes: boolean
  /** True when the sidebar's "Quick actions" card has at least one action to offer; otherwise the card is not drawn. */
  anyQuickAction: boolean
}

export function profileActionRights(role: Role | null | undefined): ProfileActionRights {
  const has = (allowed: Role[]) => !!role && allowed.includes(role)
  const assignPlan = has(PEOPLE_MANAGERS)
  const addCredential = has(RECORD_OWNERS)
  return {
    assignPlan,
    addCredential,
    addEvidence: has(PROFILE_WRITERS),
    editNotes: has(PROFILE_WRITERS),
    anyQuickAction: assignPlan || addCredential,
  }
}
