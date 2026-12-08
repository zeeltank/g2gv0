/**
 * THE WORDS OF EVERY "ASK FIRST" QUESTION on Plans and Paths and the certification register (UI-1, 7 Dec 2026; owner decision 6).
 *
 * Each question names what will happen and to what, and says only what the server does (read in source, 7 Dec 2026): a deleted credential and a removed document are soft deletes
 * with no restore on this screen; Revoke sets the status to revoked; removing a requirement clears only the link on the credentials people hold ("Held credentials keep their
 * history"); removing a plan action recalculates the plan's progress. The shape is the one `useConfirm` takes.
 */
export interface AskFirst {
  title: string
  description: string
  confirmLabel: string
}

const quote = (text: string) => `“${text}”`
const credentials = (n: number) => `${n} ${n === 1 ? 'credential' : 'credentials'}`

/** `target` is the credential's name for one row, or how many credentials are selected for the bulk menu. */
export function deleteCredentialQuestion(target: string | number): AskFirst {
  const named = typeof target === 'string'
  return {
    title: named ? `Delete ${quote(target)}?` : `Delete ${credentials(target)}?`,
    description: named
      ? `${quote(target)} is removed from the register. There is no undo on this screen.`
      : `${credentials(target)} ${target === 1 ? 'is' : 'are'} removed from the register. There is no undo on this screen.`,
    confirmLabel: 'Delete',
  }
}

export function revokeCredentialQuestion(target: string | number): AskFirst {
  const named = typeof target === 'string'
  return {
    title: named ? `Revoke ${quote(target)}?` : `Revoke ${credentials(target)}?`,
    description: named
      ? `${quote(target)} is marked as revoked and no longer counts as a valid credential. You can set another status on it later.`
      : `${credentials(target)} ${target === 1 ? 'is' : 'are'} marked as revoked and no longer ${target === 1 ? 'counts' : 'count'} as valid. You can set another status later.`,
    confirmLabel: 'Revoke',
  }
}

export function removeRequirementQuestion(name: string): AskFirst {
  return {
    title: `Remove the requirement ${quote(name)}?`,
    description: 'It is no longer asked of anyone. Credentials people already hold keep their history; only their link to this requirement is cleared.',
    confirmLabel: 'Remove',
  }
}

export function removeDocumentQuestion(title: string): AskFirst {
  return {
    title: `Remove ${quote(title)}?`,
    description: 'The document is removed from this credential and no longer counts as evidence for it. There is no undo on this screen.',
    confirmLabel: 'Remove',
  }
}

export function deletePlanActionQuestion(title: string): AskFirst {
  return {
    title: `Delete the action ${quote(title)}?`,
    description: 'It is removed from the plan and the plan’s progress is recalculated from the actions that remain.',
    confirmLabel: 'Delete',
  }
}

export function deletePlanQuestion(title: string, employee: string | null): AskFirst {
  return {
    title: `Delete ${quote(title)}?`,
    description: `This removes the plan from ${employee ? `${employee}’s` : 'their'} profile.`,
    confirmLabel: 'Delete',
  }
}

export function deletePathQuestion(name: string, linkedPlans: number): AskFirst {
  return {
    title: `Delete ${quote(name)}?`,
    description: linkedPlans > 0
      ? `The career path is removed and ${linkedPlans} ${linkedPlans === 1 ? 'plan will be unlinked' : 'plans will be unlinked'} from it.`
      : 'The career path is removed.',
    confirmLabel: 'Delete',
  }
}

export function removeAssignmentQuestion(course: string, employee: string | null): AskFirst {
  return {
    title: `Remove ${quote(course)}?`,
    description: `The course is removed from ${employee ? `${employee}’s` : 'their'} learning assignments.`,
    confirmLabel: 'Remove',
  }
}
