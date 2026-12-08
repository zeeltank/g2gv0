import type { Role } from '@/types/role'

/**
 * WHO MAY READ HR'S PRIVATE NOTE ABOUT A PERSON (P1, 7 Dec 2026; owner decision 2; GAP25). It is the back end's rule, written out role by role (read in
 * EmployeeCompetencyProfileController::notes, App\Support\SubjectAuthority and App\Support\RoleKey):
 *
 *   somebody ELSE's profile   the HR-elevated tier reads it: administrator, HR Manager, HR Executive, executive, auditor. Nobody else can even open another person's profile.
 *   your OWN profile          only the people who can file a note about anybody: administrator, HR Manager, HR Executive. Everybody else is refused (403) - the note was written about
 *                             them by HR and is not theirs to read - so the card is not drawn and the request is not made.
 *
 * The server stays the authority; this only keeps a card (and a request that would be refused) from being drawn for somebody who can never use it. Pure, so each role is tested without
 * mounting the screen.
 */
const NOTE_WRITERS: Role[] = ['administrator', 'hr_manager', 'hr_executive']
const NOTE_READERS_OF_OTHERS: Role[] = [...NOTE_WRITERS, 'executive', 'auditor']

export interface NotesViewer {
  role: Role | null | undefined
  /** The signed-in person's id. */
  viewerId: string | number | null | undefined
  /** The person whose profile is open. Unknown is treated as the viewer's own, the stricter case. */
  subjectId: string | number | null | undefined
}

export function mayReadProfileNotes({ role, viewerId, subjectId }: NotesViewer): boolean {
  if (!role) return false
  const own = subjectId == null || subjectId === '' || (viewerId != null && String(viewerId) === String(subjectId))
  return (own ? NOTE_WRITERS : NOTE_READERS_OF_OTHERS).includes(role)
}
