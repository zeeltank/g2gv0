/**
 * What the archive and restore dialogs of the Competency Library promise (QF2b, gap GAP14).
 *
 * The dialogs used to say an archived competency is "hidden from active use" and that a restored one "will appear in pickers and reports again". Neither was true: archive
 * hid nothing from any picker, and a competency never left the reports. After QF2b the facts are:
 *  - an archived competency is NOT OFFERED when someone picks a competency (the pickers leave it out);
 *  - everything that already uses it keeps it - role requirements, course and task links, plans, ratings - and its name still shows there;
 *  - it STILL COUNTS in gap results, until the gap is changed (FO11, after the approval decision) - so the dialog says "for now" and does not promise otherwise;
 *  - the archive records the review state it had (Approved, Pending, Rejected, or never submitted), and a restore puts that state back; a competency archived before
 *    this change has no record and goes back to "Not submitted".
 * Kept in one place so a test can pin each sentence and nobody re-adds a promise the product does not keep.
 */

export const ARCHIVE_EFFECT =
  'It will no longer be offered when someone picks a competency for a role, a course or a task. Everything that already uses it keeps it, and it still counts in gap results for now.'

export const ARCHIVE_UNDO =
  'You can restore it at any time. Its review state is recorded, so a restore gives it back.'

export const RESTORE_EFFECT =
  'It will be offered again when someone picks a competency. Its review state goes back to what it was before it was archived, or to Not submitted if that was not recorded.'
