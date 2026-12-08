import { isHrAdmin, type Role } from '@/types/role'
import { profileActionRights } from './profile-actions'

/**
 * WHICH WRITE CONTROLS PLANS AND PATHS AND THE CERTIFICATION REGISTER SHOW (UI-1, 7 Dec 2026; owner decision 3).
 *
 * A control the server would refuse is not drawn. This adds no rule: it asks the two helpers every other screen already asks.
 *   - `profileActionRights` (lib/competency/profile-actions.ts) is the server's two tiers written out role by role: `assignPlan` is `subject:people_managers`
 *     (plans, plan actions, learning assignments) and `addCredential` is `subject:record_owners` (credentials, their documents, the bulk actions).
 *   - `isHrAdmin` (types/role.ts) is what the framework, the weights and the engine switches use for the writes that sit behind the matrix lock (career paths and certification
 *     requirements): the matrix itself is not sent to the browser, so the HR and administrator roles are the nearest thing the screen can know, and the server still refuses the rest.
 * The server stays the authority: a role that is shown a button and then refused still reads the server's own sentence.
 */
export interface PlanWorkspaceRights {
  /** Create, edit and delete a plan; add, edit and delete its actions. */
  managePlans: boolean
  /** Assign a course to people, change an assignment's status, remove one. */
  assignLearning: boolean
  /** Create, edit and delete a career path. */
  manageCareerPaths: boolean
}

export function planWorkspaceRights(role: Role | null | undefined): PlanWorkspaceRights {
  const managers = profileActionRights(role).assignPlan
  return { managePlans: managers, assignLearning: managers, manageCareerPaths: isHrAdmin(role) }
}

export interface CertificationRights {
  /** Add, edit, verify, reject, revoke, delete, attach a document, add a note, set requirements, issue the certificate. */
  write: boolean
}

export function certificationRights(role: Role | null | undefined): CertificationRights {
  return { write: profileActionRights(role).addCredential }
}
