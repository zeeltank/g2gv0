/**
 * Master setup: every word a person reads, in one place.
 *
 * Plain words, sentence case, no exclamation marks, no trailing period on a short label. The maker's vocabulary never appears: nothing about the engine, a ledger, a version, an
 * accrual, LOP (say "unpaid"), a resolver, a payload, a scope, a tenant, an id, null, JSON, an API, an endpoint or a migration. `copy.test.ts` reads this file and, in
 * lib/master-setup/vocabulary.test.tsx, the words the screens draw, and fails if one of them gets in.
 *
 * What is NOT here: the server's own sentences ("Everyone gets 21 days on 1 April each year."), the names of leave types, departments, months, categories and people, and the
 * examples a new rule starts from. Those come from the server and are shown as they arrive, so the screen teaches itself in the server's grammar.
 *
 * Unslop (CC BY 4.0, Damir Sokolovsky, github.com/heydamir/unslop) shaped the copy pass: sentence case, no hype, no greeting, a reference for every change.
 */

import type { ChipId } from '@/lib/master-setup/status'
import type { FailureKind } from '@/lib/master-setup/failure'

/** "one", "one and two", "one, two and three". */
export function joinWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''

  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

/** A day count as people say it: "21 days", "1 day", "1.5 days". */
export function daysText(value: number): string {
  const rounded = Math.round(value * 100) / 100

  return `${rounded} ${rounded === 1 ? 'day' : 'days'}`
}

export const COPY = {
  // The page
  noSettingsTitle: 'Nothing to set up here yet',
  noSettings: 'No settings are open to you on this page yet.',
  toServices: 'Go to Platform services',
  loadingList: 'Loading your settings…',
  loadFailedTitle: 'The settings could not be loaded',
  retry: 'Try again',
  signInAgain: 'Sign in again',
  moduleFilter: 'Show settings for',
  allModules: 'All',
  noAreasHere: 'Nothing here is ready to set up on this screen yet.',
  alsoElsewhere: 'Also set up elsewhere',
  openElsewhere: (title: string) => `Open ${title}`,
  groupLabel: (module: string) => `${module} settings`,

  // A row of the list
  more: (count: number) => `+${count} more`,
  notSetUpLine: 'Nothing set yet',
  viewOnly: 'View only',
  changedBy: (by: string, day: string) => `Changed by ${by} on ${day}`,
  changedOn: (day: string) => `Changed on ${day}`,
  exceptions: (count: number) => `${count} ${plural(count, 'exception', 'exceptions')}`,
  nextChange: (day: string) => `Next change on ${day}`,
  openArea: (title: string) => `Open ${title}`,
  rowStrip: (title: string) => `Balance through the year for ${title}`,

  // The status chip
  chip: {
    not_set_up: 'Not set up',
    customised: 'Customised',
    not_live: 'Not turned on',
  } as Record<Exclude<ChipId, 'scheduled' | 'live'>, string>,
  chipScheduled: (day: string) => (day ? `Scheduled from ${day}` : 'Scheduled'),
  chipLive: (day: string) => (day ? `On from ${day}` : 'On'),

  // Why a read or a save could not be done: one sentence for each kind, never a status code
  failure: {
    signed_out: 'Your session has ended. Sign in again to continue.',
    forbidden: 'You do not have access to this. Ask your administrator.',
    not_found: 'This could not be found. It may have been removed.',
    invalid: 'This could not be saved.',
    busy: 'That was too fast. Wait a moment and try again.',
    network: 'The server could not be reached. Check your connection and try again.',
    other: 'That did not work. Try again in a moment.',
  } as Record<FailureKind, string>,

  // The area screen
  noScreen: 'This setting cannot be opened on this screen yet.',
  backToList: 'All settings',
  loadingArea: 'Loading…',
  areaFailedTitle: 'This setting could not be loaded',
  lookNotChange: 'You can look but not change. Ask your administrator.',
  appliesTo: (who: string, people: number | null) => (people === null ? `Applies to: ${who}` : `Applies to: ${who} (${people})`),
  appliesToOpen: 'Who this applies to',
  phoneWho: (who: string, people: number | null, from: string) => `${who}${people === null ? '' : ` (${people})`} · from ${from}`,
  history: 'History',
  everyone: 'everyone',
  close: 'Close',
  notLiveHint: 'Saved, but not in use yet. People still get leave the old way.',

  // Turning an area on and off
  turnOn: 'Turn on',
  turnOnFor: (people: number) => `Turn on for ${people} ${plural(people, 'person', 'people')}`,
  turnOnTitle: (title: string) => `Turn on ${title}`,
  turnOnIntro: 'From the day you choose, people get their leave from these rules.',
  turnOnStartsToday: 'It starts today. People begin with the days they have left now.',
  turnOnStartsTodayChoose: 'It starts today. Choose how people begin.',
  turnOnChecking: 'Checking what turning it on would do…',
  turnOnCheckFailed: 'What turning it on would do could not be worked out.',
  notReadyTitle: 'Not ready to turn on',
  openingChoiceTitle: 'How should people start?',
  openingTitle: 'What people start with',
  openingPerson: 'Person',
  openingLeave: 'Leave',
  openingLeft: 'Days left',
  openingLeftNow: 'Left now',
  openingByRules: 'By the new rules',
  openingUsed: 'Used',
  differencesTitle: 'Balances that change',
  differencesIntro: 'The new rules give these people a different balance from today.',
  differenceRow: (before: number, after: number) => `${daysText(before)} → ${daysText(after)}`,
  showAllRows: (count: number) => `Show all ${count}`,
  showFewerRows: 'Show fewer',
  turnedOn: (title: string, people: number, day: string) => `${title} is on for ${people} ${plural(people, 'person', 'people')} from ${day}.`,
  notNow: 'Not now',
  turnOff: 'Turn off',
  turnOffTitle: (title: string) => `Turn off ${title}?`,
  turnOffBody: (title: string) => `${title} stops being used and leave works the way it did before you turned it on. Your saved rules are kept.`,
  turnedOff: (title: string) => `${title} is off. Your saved rules are kept.`,

  // The rules
  leaveTypes: 'Leave types',
  typeNotSet: 'not set',
  unknownLeaveType: 'Another leave type',
  startFromExample: 'Start from an example',
  examplesNote: 'These are examples. You can change every number.',
  noRulesYet: (name: string) => `${name} has no rules yet.`,
  noLeaveTypes: 'Add a leave type in Leave types and holidays first. Then set its rules here.',
  daysArrive: 'Days arrive',
  arrivesYearly: 'Once a year',
  arrivesMonthly: 'Every month',
  startRules: (name: string) => `Set rules for ${name}`,
  everyoneGets: 'Everyone gets',
  daysOnThe: 'days on 1',
  daysEveryMonth: 'days every month',
  monthLabel: 'Month the leave year starts',
  daysLabel: 'Days',
  joiners: 'Joiners',
  joinNone: 'Full amount',
  joinMonth: 'Pro rata by month',
  joinDay: 'Pro rata by day',
  unusedDays: 'Unused days',
  unusedExpire: 'Expire',
  unusedCarry: 'Carry over',
  unusedKeep: 'Keep adding',
  upTo: 'up to',
  toAMaximumOf: 'to a maximum of',
  carryLimitLabel: 'Days that carry over',
  maxBalanceLabel: 'Most days a person can hold',
  carryExpiry: 'Carried days expire after',
  carryExpiryUnit: 'months',
  carryExpiryHint: 'Leave empty to keep them',
  carryExpiryNone: 'Never',
  runsOut: 'When days run out',
  runsBlock: 'Block the request',
  runsUnpaid: 'Extra days unpaid',
  runsNegative: 'Allow below zero',
  negativeLimitLabel: 'Days below zero allowed',
  paid: 'This leave is paid',
  paidOff: 'Days taken are not paid.',
  moreRules: 'More rules',
  moreRulesSet: (count: number) => (count === 0 ? 'none set' : `${count} set`),
  eligibility: 'Can be taken after',
  eligibilityUnit: 'months of service',
  minDays: 'Fewest days at once',
  maxDays: 'Most days at once',
  noLimit: 'No limit',
  noticeDays: 'Notice needed',
  noticeUnit: 'days',
  halfDay: 'Half days allowed',
  backdate: 'Back-dating allowed',
  backdateUnit: 'days back',
  unitDays: 'days',
  unitMonths: 'months',
  chooseNumber: 'Enter a number such as 5 or 2.5.',

  // What this does
  previewTitle: 'What this does',
  showFor: 'Show for',
  typicalPerson: 'A typical person',
  personPlaceholder: 'Search by name…',
  personSearching: 'Searching…',
  personNone: 'No one has that name',
  personFailed: 'People could not be searched. Try again.',
  personOption: (name: string, department: string | null) => (department ? `${name}, ${department}` : name),
  backToTypical: 'Back to a typical person',
  whyFollows: (name: string, appliesTo: string) => `${name} follows the rule for ${appliesTo}.`,
  whyNone: (name: string) => `No rule applies to ${name} yet.`,
  nowNew: (now: number, next: number) => `Now ${daysText(now)}, new ${daysText(next)}`,
  newBalance: (next: number) => `New ${daysText(next)}`,
  peopleTimes: (people: number, days: number) => `${people} ${plural(people, 'person', 'people')} × ${daysText(days)} a year`,
  previewChecking: 'Checking…',
  previewInvalid: 'Fix the rules marked on the left to see what this does.',
  previewFailed: 'What this does could not be worked out.',
  previewPickRule: 'Choose how days arrive to see what this does.',
  showMoreLines: (count: number) => `Show ${count} more`,
  showFewerLines: 'Show fewer',
  previewShow: 'Show what this does',
  previewHide: 'Hide what this does',
  previewSummary: (name: string, line: string) => `${name}: ${line}`,

  // The year strip
  stripTitle: 'Balance through the year',
  legendBalance: 'Balance',
  legendCarried: 'Carried over',
  legendUsed: 'Used',
  stripToday: 'Today',
  stripBalanceNow: (days: number) => `Balance today ${daysText(days)}`,
  stripUsed: (days: number) => `${daysText(days)} used`,
  stripGrant: (days: number, day: string) => `${daysText(days)} arrive on ${day}`,
  stripCarry: (days: number) => `${daysText(days)} carry over`,
  stripExpire: (days: number) => `${daysText(days)} expire`,
  stripTableCaption: 'Balance at the end of each month',
  stripMonth: 'Month',
  stripBalance: 'Balance',
  stripNoData: 'No balance to show yet',
  stripBeforeAfter: (before: string, after: string) => `Before: ${before}. After: ${after}.`,

  // The save bar
  barPeople: (people: number) => `${people} ${plural(people, 'person', 'people')}`,
  barFrom: 'from',
  approvedUnchanged: 'Approved leave is not changed.',
  whenNext: (day: string) => `Next leave year (${day})`,
  whenToday: 'Today',
  whenDate: 'Pick a date',
  whenLabel: 'From when',
  dateLabel: 'Day',
  dateNotBefore: 'Choose today or a later day.',
  cancel: 'Cancel',
  save: 'Save',
  saving: 'Saving…',
  checking: 'Checking…',
  nothingChanged: 'Nothing has changed',
  phoneBar: (people: number, day: string) => `${people} ${plural(people, 'person', 'people')} · from ${day}`,
  confirmSaveTitle: 'Save these rules?',
  confirmSaveBody: (people: number, day: string) => `${people} ${plural(people, 'person', 'people')}, from ${day}. Approved leave is not changed.`,
  confirmSave: 'Save',
  changeForEveryone: 'Change for everyone',
  changeForAll: (people: number) => `Change for all ${people}`,
  onlyFor: (who: string) => `Only for ${who}`,
  whoGetsChange: 'Who gets this change',
  savedLine: (who: string, day: string) => `Saved. The new rules apply to ${who} from ${day}.`,
  saveFailedTitle: 'This could not be saved',
  restored: 'The rules from that day are back in the form. Check them, then save.',

  // The groups a rule applies to
  appliesTitle: 'Who this applies to',
  appliesIntro: 'The rule for everyone applies unless a group has a rule of its own.',
  levelNow: 'Applies now',
  levelStarts: (day: string) => `Starts ${day}`,
  levelEnded: 'Ended',
  levelPeople: (people: number) => `${people} ${plural(people, 'person', 'people')}`,
  showWho: 'Show who',
  hideWho: 'Hide names',
  whoList: (names: readonly string[], rest: number) => (rest > 0 ? `${joinWords([...names, `${rest} more`])}` : joinWords(names)),
  editRule: 'Edit',
  editRuleFor: (who: string) => `Edit the rule for ${who}`,
  editingNow: (who: string) => `You are changing the rule for ${who}.`,
  endException: 'End exception',
  endTitle: (who: string) => `End the exception for ${who}?`,
  endBody: (who: string) => `${who} follows the rule for everyone again, from today. The exception stays in the history.`,
  endConfirm: 'End exception',
  endedLine: (who: string) => `The exception for ${who} has ended.`,
  addException: 'Add an exception',
  exceptionKind: 'Make an exception for',
  kindDepartment: 'A department',
  kindCategory: 'A category',
  kindPerson: 'One person',
  departmentWho: (name: string) => `the ${name} department`,
  pickDepartment: 'Department',
  pickCategory: 'Category',
  pickPerson: 'Person',
  choose: 'Choose',
  addExceptionButton: 'Add exception',
  needEveryoneFirst: 'Save the rule for everyone first. Then you can add exceptions.',
  noMoreDepartments: 'Every department already has an exception.',
  draftLevel: 'Not saved yet',
  removeDraft: 'Remove',
  draftAdded: (who: string) => `The form now shows a rule for ${who}. It is not saved yet.`,
  fromWhenTitle: 'From when',
  seeHistory: 'See history',

  // History
  historyTitle: 'History',
  historyIntro: 'Every change, newest first. A change is never edited, only followed by a new one.',
  historyEmpty: 'No changes have been saved yet.',
  historyLoadFailed: 'The history could not be loaded.',
  historyWhen: (day: string, by: string | null) => (by ? `${day}, ${by}` : day),
  historyFrom: (day: string) => `Applies from ${day}`,
  historyFirst: 'First saved',
  historyEnded: 'The exception ended. This group follows the rule for everyone again.',
  historyChange: (label: string, before: string | null, after: string | null) =>
    before === null ? `${label}: ${after ?? ''}` : after === null ? `${label}: removed (was ${before})` : `${label}: ${before} → ${after}`,
  historyNote: (note: string) => `Note: ${note}`,
  useAgain: 'Use this again',
  restoreFrom: (day: string) => `Use the rules from ${day} again`,
  seeYear: 'See the year',
  hideYear: 'Hide the year',
  yearBefore: 'Before',
  yearAfter: 'After',

  // Leaving with unsaved rules
  leaveTitle: 'Leave without saving?',
  leaveBody: 'You changed rules that are not saved. Leaving discards them.',
  leaveConfirm: 'Discard changes',

  // The old leave screens, once the leave rules are on: they say where the days are set
  leavePolicyTab: 'Leave policy',
  managedInPolicy: 'Set in Leave policy',
  managedWhileOn: 'Leave days are set in Leave policy while it is on.',
  openLeavePolicy: 'Open Leave policy',
} as const
