import type { AskFirst } from './ask-first-copy'

/**
 * THE WORDS OF THE "ASK FIRST" QUESTIONS ON THE COMPETENCY FRAMEWORK SCREENS (UI-3, 7 Dec 2026; owner decision 6).
 *
 * Same shape and same dialog as the Plans and Certifications questions (lib/competency/ask-first-copy.ts, the project's ConfirmDialog through `useConfirm`). Each question says what will
 * happen and to what, and says only what the server does (read in source, 7 Dec 2026): a framework delete is a soft delete of the framework row only (QF19: its competencies are not touched and
 * there is no restore on this screen); rejecting a mapping change sets that review's status to rejected, which moves it to the Rejected list; removing a role's requirement deletes the
 * `jobrole_competency_map` row (POST /competency/role-map syncs the role's whole list, so a row removed from the list is deleted when the list is saved).
 */
const quote = (text: string) => `“${text}”`

export function deleteFrameworkQuestion(name: string): AskFirst {
  return {
    title: `Delete the framework ${quote(name)}?`,
    description: 'It disappears from every list and cannot be brought back from this screen. The competencies filed under it are not deleted.',
    confirmLabel: 'Delete',
  }
}

export function rejectMappingChangeQuestion(role: string): AskFirst {
  return {
    title: `Reject the mapping change for ${quote(role)}?`,
    description: 'The change is marked as rejected and moves to the Rejected list. You can still read it there.',
    confirmLabel: 'Reject',
  }
}

/** A requirement that is already saved on the role. `lastOne` is the case the screen deletes straight away (a role cannot be saved with an empty list). */
export function removeRoleRequirementQuestion(competency: string, lastOne: boolean): AskFirst {
  return {
    title: `Remove ${quote(competency)} from this role?`,
    description: lastOne
      ? 'It is the only requirement on this role, so it is deleted straight away rather than when you save. A role with no requirements shows no gaps for anyone who holds it.'
      : 'It is taken off the list now and deleted from the role when you save the requirements. Until then you can leave without saving to keep it.',
    confirmLabel: 'Remove',
  }
}
