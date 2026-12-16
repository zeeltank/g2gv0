/**
 * Field settings editor: every word a person reads, in one place.
 *
 * Plain words, sentence case, no exclamation marks, no trailing period on a short label, and none of the maker's vocabulary: no table names, no "slug", no
 * "stored value", no "regex", no "sort order", and never the word "Everyone" (it reads as "all staff"; a field offered to the platform is "All organisations").
 * `copy.test.ts` reads this file and fails if one of those words gets in.
 */

import type { FieldType } from '@/lib/fields/types'

/** "one", "one and two", "one, two and three". */
export function joinWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''
  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

export const TYPE_COPY: Record<FieldType, { title: string; hint: string }> = {
  text: { title: 'Short text', hint: 'a word or one line' },
  textarea: { title: 'Long text', hint: 'several lines' },
  number: { title: 'Number', hint: 'an amount you add up' },
  date: { title: 'Date', hint: 'pick a day' },
  yesno: { title: 'Yes / No', hint: 'one tick box' },
  dropdown: { title: 'Pick one', hint: 'choose from your list' },
  pickmany: { title: 'Pick several', hint: 'tick any that apply' },
  phone: { title: 'Phone number', hint: 'digits, may start with + or 0' },
  email: { title: 'Email address', hint: 'like name@company.com' },
}

/** The name of a type on an old definition that is no longer offered. */
export const LEGACY_TYPE_TITLE: Record<string, string> = {
  checkbox: 'Pick one (old)',
  file: 'File (old)',
}

export const ROLE_TITLE: Record<string, string> = {
  administrator: 'Administrator',
  hr_manager: 'HR manager',
  hr_executive: 'HR executive',
}

export const FORMAT_CHOICES: ReadonlyArray<{ value: string; title: string }> = [
  { value: '', title: 'Any text' },
  { value: 'pincode', title: 'PIN code, six digits' },
  { value: 'pan', title: 'PAN, like ABCDE1234F' },
]

export const COPY = {
  // The page body
  purpose: 'Add your own questions to a form, such as Add employee',
  forOrganisation: (name: string) => `For ${name}`,
  pickerLabel: 'Record',
  screensLabel: (record: string) => `Screens of ${record}`,
  noRights: 'You can look but not change. Ask your administrator.',
  loading: 'Loading custom fields',
  loadFailedTitle: 'The custom fields could not be loaded',
  retry: 'Try again',
  noRecords: 'Nothing can have custom fields yet.',
  moduleEmpty: (module: string) => `Forms in ${module} cannot have custom fields yet.`,
  screenEmpty: 'This screen has no place for custom fields yet.',
  emptyForm: 'Nothing added to this form yet.',
  actionFailedTitle: 'That did not work',
  actionFailed: 'Check your connection and try again.',

  // A section of the form
  addField: 'Add field',
  addFieldTo: (section: string) => `Add field to ${section}`,
  fieldsIn: (section: string) => `Your fields in ${section}`,
  builtInHeading: (section: string) => `Built in to ${section}`,
  builtInCount: (count: number) => `${count} built-in ${plural(count, 'field', 'fields')}`,
  builtInMore: (count: number) => `and ${count} more built in`,
  builtInRow: 'Built in',

  // A field row
  moveUp: (label: string) => `Move "${label}" up`,
  moveDown: (label: string) => `Move "${label}" down`,
  chipRequired: 'Required',
  chipSensitive: 'Sensitive',
  chipBranches: 'Branches',
  chipPlatform: 'Platform',
  chipHidden: 'Hidden',
  answersCount: (count: number) => `${count} saved ${plural(count, 'answer', 'answers')}`,

  // Hidden fields
  hiddenToggle: (count: number) => `Hidden (${count})`,
  hiddenIntro: 'Hidden fields show on no form. The answers already saved are kept.',
  showAgain: 'Show again',
  showAgainFor: (label: string) => `Show "${label}" again`,

  // Offered by the platform
  offeredTitle: 'Offered by the platform',
  offeredIntro: 'Switch on the ones you want. Each organisation decides whether to use a field, and its answers stay with that organisation.',
  switchLabel: (field: string, organisation: string) => `Use "${field}" in ${organisation}`,
  switchOn: 'On',
  switchOff: 'Off',

  // What is said after an action
  moved: (label: string, direction: 'up' | 'down', place: number, total: number) => `"${label}" moved ${direction}. It is now ${place} of ${total}.`,
  saved: (label: string, screens: string) => `Saved. "${label}" is now on ${screens}.`,
  savedNoScreens: (label: string) => `Saved. "${label}" is on the form.`,
  openScreen: (screen: string) => `Open ${screen}`,
  hiddenDone: (label: string, screens: string) => `"${label}" is hidden. It no longer shows on ${screens}.`,
  shownDone: (label: string, screens: string) => `"${label}" shows again on ${screens}.`,
  switchedOn: (label: string, organisation: string) => `"${label}" is on for ${organisation}.`,
  switchedOff: (label: string, organisation: string) => `"${label}" is off for ${organisation}.`,
  offeredDone: (label: string) => `Offered. "${label}" is now available to all organisations.`,
  offerDeclined: (label: string) => `Saved. "${label}" stays with this organisation.`,

  // The panel
  panelAddTitle: 'Add field',
  panelChangeTitle: 'Change field',
  panelViewTitle: 'Field',
  panelAddIntro: (screens: string) => (screens ? `It will show on ${screens}.` : 'It will show on the form.'),
  panelChangeIntro: (screens: string) => (screens ? `It shows on ${screens}.` : 'It shows on the form.'),
  panelHiddenNote: 'This field is hidden. It shows on no form until you show it again.',
  panelGroupNote: 'This field comes from your group. Only the group can change it.',
  panelPlatformNote: (organisation: string) => `The platform offers this field. You can switch it on or off for ${organisation} on the main screen, but only the platform can change it.`,
  panelViewNote: 'You can look but not change. Ask your administrator.',

  nameLabel: 'Name',
  nameHint: 'What people read on the form',
  nameCount: (count: number, max: number) => `${count} of ${max}`,
  nameRequired: 'Give the field a name.',
  nameTaken: (label: string, record: string) => `You already have a field called "${label}" on ${record}. Open it, or pick another name.`,
  openIt: (label: string) => `Open "${label}"`,

  typeLegend: 'Type',
  legacyType: (title: string) => `This field uses an older type: ${title}.`,
  typeLocked: 'The type cannot be changed once the field exists. To use another type, hide this field and add a new one.',

  requiredLabel: 'Required',
  requiredHint: 'People must answer it before they can save.',

  whoLegend: 'Who gets it',
  whoOnly: (organisation: string) => `Only ${organisation}`,
  whoBranches: (organisation: string, count: number) => `${organisation} and its ${count} ${plural(count, 'branch', 'branches')}`,
  whoAll: 'All organisations',
  whoAllNote: 'Each decides whether to use it. Their answers stay theirs.',
  whoLocked: 'This cannot be changed after the field is made.',
  whoOfferOnly: 'It can be offered to all organisations, but not changed in any other way.',

  previewLegend: 'How it looks on the form',
  previewName: 'Field name',

  moreToggle: 'More',
  helpLabel: 'Help text',
  helpHint: 'One line shown under the field',
  whereLabel: 'Where it shows',
  choicesLegend: 'Choices',
  choiceLabel: (number: number) => `Choice ${number}`,
  choiceRemove: (number: number) => `Remove choice ${number}`,
  choiceAdd: 'Add a choice',
  choicesNeeded: 'Add at least one choice.',
  choicesTwin: 'Each choice needs its own name.',
  choicesGone: 'A choice you remove stops being offered. Answers that already use it are kept.',
  minLabel: 'Smallest allowed',
  maxLabel: 'Largest allowed',
  minMaxOrder: 'The smallest cannot be bigger than the largest.',
  numberNeeded: 'Enter a number such as 5, -5 or 2.5.',
  formatLabel: 'Format',
  sensitiveLabel: 'Hide answers in lists and downloads',
  sensitiveHint: 'People who open the record still see them.',
  seeLegend: 'Who can see it',
  seeAnyone: 'Whoever can open the record, unless you tick roles here',
  changeLegend: 'Who can change it',
  changeAnyone: 'Whoever can edit the record, unless you tick roles here',

  save: 'Save and show',
  saving: 'Saving…',
  done: 'Done',
  cancel: 'Cancel',
  hideFromForms: 'Hide from forms',
  showFromHidden: 'Show again',

  hideTitle: (label: string) => `Hide "${label}"?`,
  hideBody: (screens: string, answers: number) =>
    `It stops showing on ${screens}. ${
      answers === 0
        ? 'No answers are saved in it yet.'
        : `The ${answers} ${plural(answers, 'answer', 'answers')} already saved ${plural(answers, 'is', 'are')} kept and ${plural(answers, 'comes', 'come')} back if you show it again.`
    }`,
  hideConfirm: 'Hide field',

  offerTitle: (label: string) => `Offer "${label}" to all organisations?`,
  offerBody: (organisations: number, clashes: number) =>
    `It becomes available to ${organisations} ${plural(organisations, 'organisation', 'organisations')}. Each decides whether to use it, and their answers stay theirs.${
      clashes > 0 ? ` ${clashes} already ${plural(clashes, 'has', 'have')} a field with this name and ${plural(clashes, 'keeps', 'keep')} ${plural(clashes, 'its', 'their')} own.` : ''
    }`,
  offerConfirm: 'Offer to all organisations',
} as const
