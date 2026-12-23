import type { Role } from '@/types/role'

/**
 * The Talent screens have two audiences.
 *
 * People who run hiring, onboarding, performance and exits (HR, recruiters, managers, executives, auditors) get the management centers. An ordinary
 * employee gets screens that are about THEM and only them: their own onboarding, their own reviews and goals, the internal jobs they may apply for,
 * and their own resignation. This one rule decides which of the two a signed-in person sees, so that every Talent screen asks the same question
 * (the owner's decision of 21 Dec 2026: "employees must have proper screens").
 *
 * It is a presentation choice, not a permission: the server decides what each person may read or write (self-scoped endpoints under /api/me/talent,
 * and the role gates on the management endpoints). Hiding a tab here never grants or removes access.
 */
export function isTalentEmployeeMode(role: Role | null | undefined): boolean {
  return role === 'employee'
}
