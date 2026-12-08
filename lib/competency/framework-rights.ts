import { isHrAdmin, type Role } from '@/types/role'

/**
 * WHICH WRITE CONTROLS THE COMPETENCY FRAMEWORK SCREEN DRAWS (UI-3, 7 Dec 2026; owner decision 3).
 *
 * Every write on the Framework screens (create, clone, edit, delete a framework; reword a level; approve or reject a mapping change; add a competency; save or remove a role's requirements)
 * sits behind the Role and Permissions matrix (`capgate:/module/capability-intelligence/competency-framework@add|edit|delete`) or `profile:admin,hr` (`/competency/role-map`). The matrix itself
 * is not sent to the browser, so the screen asks the one helper every other screen of this module already asks for the same locks: `isHrAdmin` (types/role.ts), which is what "Use for a role"
 * (hooks/use-framework-adoption.ts), the default levels (hooks/use-framework-default-levels.ts) and the career-path writes (lib/competency/write-rights.ts `manageCareerPaths`) use. This adds
 * no rule and widens none. The server stays the authority: a role that is drawn a button and then refused still reads the server's own sentence.
 *
 * The engine switches and the group weights are NOT decided here: they exclude the HR Executive too (lib/competency/switch-rights.ts `mayChangeSwitches`).
 */
export interface FrameworkRights {
  /** Create, clone, edit, delete a framework; reword a level; add a competency; approve or reject a mapping change; save or remove a role's requirements. */
  write: boolean
}

export function frameworkRights(role: Role | string | null | undefined): FrameworkRights {
  return { write: isHrAdmin((role ?? null) as Role | null) }
}
