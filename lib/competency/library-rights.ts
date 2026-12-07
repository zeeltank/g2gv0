import { isHrAdmin, type Role } from '@/types/role'

/**
 * WHICH WRITE CONTROLS THE COMPETENCY LIBRARY SHOWS (UI-2, 7 Dec 2026; owner decision 3: a control the server would refuse is not drawn).
 *
 * It adds no rule. Every write on the library sits behind the matrix lock `capgate:/module/capability-intelligence/competency-library@add|edit|delete` (routes/api.php), which the browser does
 * not receive; the nearest thing the screen can know is the administrator and HR roles, the question `isHrAdmin` answers and the one the proficiency-levels editor on this same screen already asks.
 * Reading, exporting one competency and the per-browser saved views stay for everybody. The server stays the authority.
 */
export interface CompetencyLibraryRights {
  /** Create, edit, clone, archive and restore, import, submit for approval, file under a category, and the two taxonomy managers. */
  write: boolean
}

export function competencyLibraryRights(role: Role | null | undefined): CompetencyLibraryRights {
  return { write: isHrAdmin(role) }
}
