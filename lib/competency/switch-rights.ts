import { isHrAdmin, type Role } from '@/types/role'

/**
 * WHO MAY CHANGE THE CAPABILITY ENGINE'S SWITCHES AND THE GROUP WEIGHTS (P1, 7 Dec 2026; owner decision 1).
 *
 * An HR Manager or an administrator - not an HR Executive. It is the same rule the back end enforces by name (App\Support\Competency\SwitchOwnership: an HR Executive is refused with a 403
 * even when Role and Permissions grants the edit right), written once here so the engine switches, the role-fit switch and the group weights cannot disagree about it. The server stays the
 * authority: a role shown a control and then refused still reads the server's own sentence; this only keeps a control from being offered to somebody who can never use it.
 *
 * There is no screen for the plan-closing switch yet (the back end's `GET /competency/plan-settings` already says `can_edit: false` for an HR Executive); when one is built it asks here too.
 */
export function mayChangeSwitches(role: Role | null | undefined): boolean {
  return isHrAdmin(role) && role !== 'hr_executive'
}
