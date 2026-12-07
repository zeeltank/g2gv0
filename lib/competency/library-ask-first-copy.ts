import type { AskFirst } from './ask-first-copy'
import { ARCHIVE_EFFECT, ARCHIVE_UNDO, RESTORE_EFFECT } from './archive-wording'

/**
 * THE WORDS OF EVERY "ASK FIRST" QUESTION on the Competency Library and the Employee Profile (UI-2, 7 Dec 2026; owner decision 6).
 *
 * Same shape and same pattern as lib/competency/ask-first-copy.ts (the project's ConfirmDialog through `useConfirm`: Cancel takes the focus, the destructive button is not the default). Each
 * question names what will happen and to what, and says only what the server does (read in source, 7 Dec 2026):
 *   - removing evidence is a soft delete (`deleted_at`, `deleted_by`) with no restore on the profile screen;
 *   - removing an empty taxonomy group or category deletes its row; the server refuses a group that still holds categories and a category that still holds competencies, so only an EMPTY one
 *     can be removed and nothing is unfiled by it; it can be added again;
 *   - archiving a competency changes its review state to Archived and is undone by a restore (the words of both live in archive-wording.ts, where a test pins them).
 */
const quote = (text: string) => `“${text}”`

export function removeEvidenceQuestion(title: string): AskFirst {
  return {
    title: `Remove ${quote(title)}?`,
    description: 'The evidence item is removed from this person’s profile. There is no undo on this screen.',
    confirmLabel: 'Remove',
  }
}

export function removeTaxonomyGroupQuestion(name: string): AskFirst {
  return {
    title: `Remove the group ${quote(name)}?`,
    description: 'The group has no categories, so nothing is unfiled. You can add it again later.',
    confirmLabel: 'Remove',
  }
}

export function removeTaxonomyCategoryQuestion(name: string): AskFirst {
  return {
    title: `Remove the category ${quote(name)}?`,
    description: 'No competency is filed under it, so nothing is unfiled. You can add it again later.',
    confirmLabel: 'Remove',
  }
}

/** The skill categories editor: a category, or a sub-category of one. Both can be removed only while empty. */
export function removeSkillCategoryQuestion(name: string, parent?: string): AskFirst {
  return {
    title: parent ? `Remove the sub-category ${quote(name)}?` : `Remove the category ${quote(name)}?`,
    description: parent
      ? `It is empty and is removed from ${quote(parent)}. You can add it again later.`
      : 'It is empty, so nothing is lost. You can add it again later.',
    confirmLabel: 'Remove',
  }
}

/** Archive is the destructive one; restore destroys nothing, so its question uses the plain button (see `tone`). */
export interface ArchiveQuestion extends AskFirst {
  tone: 'destructive' | 'default'
}

export function archiveCompetencyQuestion(name: string, restoring: boolean): ArchiveQuestion {
  return restoring
    ? { title: `Restore ${quote(name)}?`, description: RESTORE_EFFECT, confirmLabel: 'Restore', tone: 'default' }
    : { title: `Archive ${quote(name)}?`, description: `${ARCHIVE_EFFECT} ${ARCHIVE_UNDO}`, confirmLabel: 'Archive', tone: 'destructive' }
}
