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
import type { HiringStageKey } from '@/types/master-setup'

/** "one", "one and two", "one, two and three". */
export function joinWords(items: readonly string[]): string {
  if (items.length <= 1) return items[0] ?? ''

  return `${items.slice(0, -1).join(', ')} and ${items[items.length - 1]}`
}

const plural = (count: number, one: string, many: string) => (count === 1 ? one : many)

/**
 * "a" or "an" before a word, by how it is SPOKEN: "an Urgent task", "a High task". A word is read by its first letter (a, e, i, o, u); a letter and digits such as "P1" is read by the NAME of
 * its letter, so "S1", "F1", "M1", "L1", "N1", "R1", "X1" (and "A1", "E1", "H1", "I1", "O1") take "an" and every other letter ("P1", "B2", "U1") takes "a". The server writes its own sentences by the same rule.
 */
const article = (word: string) => {
  const trimmed = word.trim()
  const first = trimmed.charAt(0).toLowerCase()
  const spoken = /^\p{L}\d+$/u.test(trimmed) ? 'aefhilmnorsx' : 'aeiou'

  return first !== '' && spoken.includes(first) ? 'an' : 'a'
}
const capitalised = (word: string) => word.charAt(0).toUpperCase() + word.slice(1)

/** What a change to leave rules leaves alone; the bar and the confirm say it in these words. */
const APPROVED_UNCHANGED = 'Approved leave is not changed.'

/** A day count as people say it: "21 days", "1 day", "1.5 days". */
export function daysText(value: number): string {
  const rounded = Math.round(value * 100) / 100

  return `${rounded} ${rounded === 1 ? 'day' : 'days'}`
}

/** Days in a list as people say them: "90 days", "90, 60 and 30 days", "1 day". */
export function daysListText(days: readonly number[]): string {
  return `${joinWords(days.map((day) => String(Math.round(day * 100) / 100)))} ${days.length === 1 && days[0] === 1 ? 'day' : 'days'}`
}

/** What the server calls the state of a credential, in the words of a sentence ("expiring" is "expiring soon"). A state it has no word for is shown as the server sent it, in lower case. */
const CREDENTIAL_STATES: Readonly<Record<string, string>> = {
  compliant: 'compliant',
  expiring: 'expiring soon',
  'expiring soon': 'expiring soon',
  'non compliant': 'not compliant',
  'non-compliant': 'not compliant',
}

export function credentialStateWord(state: string): string {
  const key = state.trim().toLowerCase().replace(/_+/g, ' ')

  return CREDENTIAL_STATES[key] ?? key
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
  phoneWho: (who: string, people: number | null, from: string, change = false) => `${who}${people === null ? '' : ` (${people})`} · ${change ? 'change from' : 'from'} ${from}`,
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
  differenceNote: (before: number, after: number, reason: string) => `Changes from ${daysText(before)} to ${daysText(after)}. ${reason}`,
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
  approvedUnchanged: APPROVED_UNCHANGED,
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
  confirmSaveBody: (people: number, day: string, note: string = APPROVED_UNCHANGED) => `${people} ${plural(people, 'person', 'people')}, from ${day}. ${note}`,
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
  kindGrade: 'A grade',
  kindCategory: 'A category',
  kindPerson: 'One person',
  departmentWho: (name: string) => `the ${name} department`,
  // The same words the server uses for a saved rule ("grade G2"), so a rule that is only a draft reads the same as the rule that is saved.
  gradeWho: (grade: string) => `grade ${grade}`,
  pickDepartment: 'Department',
  pickGrade: 'Grade',
  pickCategory: 'Category',
  pickPerson: 'Person',
  choose: 'Choose',
  addExceptionButton: 'Add exception',
  needEveryoneFirst: 'Save the rule for everyone first. Then you can add exceptions.',
  noMoreDepartments: 'Every department already has an exception.',
  noMoreGrades: 'Every grade already has an exception.',
  noGradeList: 'To make an exception for a grade, first write the list of grades under Designations and grades.',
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

  // Probation and notice: how long a new joiner's probation lasts and how much notice someone gives
  probationGroup: 'Probation',
  probationMonthsLabel: 'Months of probation for a new joiner',
  probationNoDefault: 'No default',
  probationHint: 'Leave empty if HR types the dates',
  noticeGroup: 'Notice period',
  noticeDaysLabel: 'Days of notice',
  noticeHint: 'Fills in the last working day when an exit is registered. HR can still change it there.',
  probationNothingSaved: (days: number) => `Nothing is saved yet. Until you save, a new joiner has no probation length and the notice period is ${daysText(days)}.`,
  useTheseValues: 'Use these values',
  probationNothingToSet: 'Nothing can be set here yet.',
  probationSaveNote: 'Probation and notice dates already set are not changed.',
  probationExample: (joining: string, ends: string) => `Someone who joins on ${joining} is on probation until ${ends}.`,
  probationExampleNone: (joining: string) => `Someone who joins on ${joining} has no probation dates filled in. HR types them.`,
  noticeExample: (noticeDate: string, lastDay: string) => `Someone who gives notice on ${noticeDate} leaves on ${lastDay}.`,
  probationExampleFor: (name: string, joining: string, ends: string) => `${name}, joining on ${joining}, is on probation until ${ends}.`,
  probationExampleNoneFor: (name: string, joining: string) => `${name}, joining on ${joining}, has no probation dates filled in. HR types them.`,
  noticeExampleFor: (name: string, noticeDate: string, lastDay: string) => `${name}, giving notice on ${noticeDate}, leaves on ${lastDay}.`,

  // Task priorities and deadlines: how fast each priority is meant to be done, counted in working hours
  taskSlaWorkGroup: 'Working hours',
  taskSlaWorkHint: 'A task made before opening counts from opening. A task made after closing counts from the next working day.',
  taskSlaOpens: 'Opens',
  taskSlaCloses: 'Closes',
  taskSlaOpensLabel: 'Time the working day opens',
  taskSlaClosesLabel: 'Time the working day closes',
  taskSlaFinishGroup: 'Time to finish',
  taskSlaFinishHint: 'Counted in working hours. Weekly offs and holidays come from the Holiday calendar.',
  taskSlaLevel: { urgent: 'Urgent', high: 'High', medium: 'Medium', low: 'Low' } as Record<'urgent' | 'high' | 'medium' | 'low', string>,
  // ... the word each priority goes by: optional, the same for the whole organisation, and only what people read (the stored word is not changed)
  taskSlaWordsGroup: 'Words for the priorities',
  taskSlaWordsHint: (max: number) => `Give a priority a word of your own, up to ${max} characters. Leave a box empty to keep the standard word.`,
  taskSlaWordsNote: 'Reports, exports and answers use these words too. The stored word is not changed.',
  taskSlaWordLabel: (standard: string) => `Word for ${standard}`,
  taskSlaHoursLabel: (level: string) => `Working hours to finish ${article(level)} ${level} task`,
  taskSlaNoDue: 'No automatic due time',
  taskSlaUnit: 'working hours',
  taskSlaNothingSaved: (opens: string, closes: string) => `Nothing is saved yet. Until you save, the working day is ${opens} to ${closes} and no task gets an automatic due time.`,
  taskSlaNothingToSet: 'Nothing can be set here yet.',
  taskSlaSaveNote: 'Tasks already made are not changed.',
  taskSlaWhen: (day: string, time: string) => `${day} at ${time}`,
  taskSlaExample: (level: string, made: string, due: string) => `${capitalised(article(level))} ${level} task made on ${made} is due on ${due}.`,
  taskSlaExampleFor: (person: string, level: string, made: string, due: string) => `${capitalised(article(level))} ${level} task made for ${person} on ${made} is due on ${due}.`,
  // ... and the one switch for tickets: the same working hours count the time a ticket may wait for its first reply
  taskSlaTicketsGroup: 'Ticket response time',
  taskSlaTicketsHint: 'How the time a ticket may wait for its first reply, and the time it may take to finish, are counted. Tickets already made are counted the new way too.',
  taskSlaTicketsRow: 'Response time',
  taskSlaTicketsSwitch: 'Count support ticket response time in working hours only',
  taskSlaTicketsHelp: 'Weekly offs and holidays are skipped, as for tasks. It covers the reply time and the finish time.',
  taskSlaTicketExample: (hours: number | string, made: string, due: string) => `A support ticket with a ${hours}-hour response made on ${made} is due on ${due}.`,

  // Capability scale and scoring: how a test score becomes a level from 1 to 5
  capabilityScoreGroup: 'Score to level',
  capabilityScoreHint: 'Each box is the lowest score that gives that level. A higher level needs a higher score.',
  capabilityLevelFrom: (level: number) => `Level ${level} from`,
  capabilityPercentLabel: (level: number) => `Lowest score for Level ${level}, in percent`,
  capabilityUnitPercent: '% or more',
  capabilityBelow: 'Below Level 2 is Level 1',
  capabilityMinLabel: 'Scored questions needed before a level is proposed',
  capabilityMinHint: 'With fewer scored questions, no level is proposed.',
  capabilityMinUnit: (count: number) => plural(count, 'question', 'questions'),
  capabilityNothingSaved: (scale: string, count: number) =>
    `Nothing is saved yet. Until you save, Levels 5, 4, 3 and 2 start at ${scale}, and a level is proposed after ${count} scored ${plural(count, 'question', 'questions')}.`,
  capabilityNothingToSet: 'Nothing can be set here yet.',
  capabilitySaveNote: 'Ratings already given are not changed.',
  capabilityNamesNote: 'Level names are set in Frameworks and requirements, under Levels.',
  capabilityNamesOpen: 'Open Levels in a new tab',
  capabilityExample: (percent: string, level: number) => `A score of ${percent} is Level ${level}.`,
  capabilityExampleMin: (count: number) => `With fewer than ${count} scored ${plural(count, 'question', 'questions')}, no level is proposed.`,

  // Performance rating scale: how many points a new review cycle is rated on
  ratingGroup: 'Rating scale',
  ratingPointsLabel: "Points on a new review cycle's rating scale",
  ratingPointsHint: (min: number, max: number) => `Use a whole number from ${min} to ${max}. Each review cycle can still choose its own.`,
  ratingPointsUnit: (count: number) => plural(count, 'point', 'points'),
  ratingNothingSaved: (count: number) => `Nothing is saved yet. Until you save, a new review cycle is rated on ${count} ${plural(count, 'point', 'points')}.`,
  ratingNothingToSet: 'Nothing can be set here yet.',
  ratingSaveNote: 'Review cycles already made are not changed.',
  ratingExample: (rating: string, label: string) => `A rating of ${rating} is ${label}.`,
  ratingExampleOutOf: (rating: string, points: number, label: string) => `A rating of ${rating} out of ${points} is ${label}.`,

  // Credential reminders: when a credential reads as expiring soon, and how many days before it lapses people are reminded
  credentialGroup: 'Credential reminders',
  credentialExpiringLabel: 'Show as expiring soon this many days before it lapses',
  credentialExpiringHint: (min: number, max: number) => `Use a whole number from ${min} to ${max}.`,
  credentialDaysUnit: (count: number) => plural(count, 'day', 'days'),
  credentialRemindersLabel: 'Remind people this many days before',
  credentialRemindersHint: (min: number, max: number, most: number) =>
    `Use whole numbers from ${min} to ${max}, largest first, up to ${most} reminders. A requirement with its own reminder day keeps it.`,
  credentialReminderBox: (position: number) => `Remind people this many days before, reminder ${position}`,
  credentialAddReminder: 'Add a reminder',
  credentialRemove: 'Remove',
  credentialRemoveReminder: (position: number) => `Remove reminder ${position}`,
  credentialNothingSaved: (expiring: number, reminders: readonly number[]) =>
    `Nothing is saved yet. Until you save, a credential reads as expiring soon ${daysText(expiring)} before it lapses, and people are reminded ${daysListText(reminders)} before.`,
  credentialNothingToSet: 'Nothing can be set here yet.',
  credentialSaveNote: 'Reminders already sent are not changed.',
  credentialExample: (daysLeft: number, state: string, reminder: number | null) =>
    `A credential with ${daysText(daysLeft)} left reads as ${credentialStateWord(state)}. ${reminder === null ? 'No reminder applies yet.' : `The ${reminder}-day reminder applies to it.`}`,

  // Hiring stages: the word recruiters and reports use for each step of hiring. The steps, their order and what each one means are fixed.
  hiringGroup: 'Words for each step',
  hiringGroupHint: (max: number) =>
    `The steps and their order stay the same. Give a step your own word, or leave its box empty to keep the standard word. A word can have up to ${max} characters, and no two steps can share one.`,
  hiringMeaning: {
    applied: 'Someone has applied',
    screened: 'The application was looked at and is going on',
    assessment: 'A test is set or taken',
    interview: 'An interview is booked or done',
    offer: 'An offer has been made',
    hired: 'The person has been hired',
    rejected: 'The application was turned down',
  } as Record<HiringStageKey, string>,
  hiringWordLabel: (step: string) => `Word for ${step}`,
  hiringNothingSaved: (words: string) => `Nothing is saved yet. Until you save, the steps are called ${words}.`,
  hiringNothingToSet: 'Nothing can be set here yet.',
  hiringSaveNote: 'Only the words change. No application moves.',
  hiringOrderTitle: 'The steps, in order',
  hiringExample: (status: string, word: string) => `A candidate marked ${status} is in ${word}.`,

  // Outreach limits: how many messages one contact may get, and when messages may not be sent
  outreachGroup: 'Sending limits',
  outreachDailyLabel: 'Most messages in a day',
  outreachDailyHint: (min: number, max: number) => `Leave empty to use the system's number. Use a whole number from ${min} to ${max}.`,
  outreachDailyEmpty: 'System',
  outreachContactLabel: 'Most messages per contact in 7 days',
  outreachContactHint: (min: number, max: number) =>
    `Leave empty for no limit. Use a whole number from ${min} to ${max}. Messages from Outreach and from CRM email are counted together.`,
  outreachContactEmpty: 'No limit',
  outreachUnit: (count: number) => plural(count, 'message', 'messages'),
  outreachQuietLabel: 'Do not send between',
  outreachQuietHint: "Leave both times empty for no quiet hours. The hours follow your organisation's own clock and may go past midnight, like 9:00 PM to 8:00 AM.",
  outreachFromLabel: 'Do not send from',
  outreachToLabel: 'Do not send until',
  outreachAnd: 'and',
  outreachClear: 'Clear',
  outreachClearLabel: 'Clear the quiet hours',
  outreachStartFrom: (label: string) => `Start from an example: ${label}`,
  outreachNothingSaved: "Nothing is saved yet. Until you save, a contact has no limit on messages, messages can be sent at any hour, and the daily limit is the system's own number.",
  outreachNothingToSet: 'Nothing can be set here yet.',
  outreachSaveNote: 'Messages already sent are not changed.',
  outreachExampleOpen: (time: string) => `At ${time} a message can be sent.`,
  outreachExampleHeld: (time: string, until: string | null) => (until ? `At ${time} a message waits until ${until}.` : `At ${time} a message is not sent.`),

  // Interview rules: how interview scorecards are asked for, read and changed, how reminders are paced, and how long an outside guest can open an interview. The label and the help of each
  // setting are the server's own words for it; what is here is what the screen adds.
  interviewGroupScorecards: 'Scorecards',
  interviewGroupReminders: 'Reminders',
  interviewGroupGuests: 'Outside guests',
  interviewBoundsHint: (min: number, max: number) => `Use a whole number from ${min} to ${max}.`,
  interviewUnit: (unit: string | null, count: number) => (unit === null || unit === '' ? '' : count === 1 ? unit.replace(/s$/, '') : unit),
  interviewAlwaysWarning: "Everyone on the panel will see each other's ratings before they write their own. That is known to make people copy each other, so the ratings stop being independent.",
  interviewNothingSaved: 'Nothing is saved yet. Until you save, everyone works with the rules shown here.',
  interviewNothingToSet: 'Nothing can be set here yet.',
  interviewSaveNote: 'Scorecards already submitted and reminders already sent are not changed.',

  // Document numbers: how invoices, quotes and sales orders are numbered, a random code or the organisation's own numbered series
  numberingModeLabel: 'Numbering',
  numberingRandom: 'Random code',
  numberingSeries: 'Numbered series',
  numberingRandomHint: (noun: string) => `Each new ${noun} gets a random code, as it does now.`,
  numberingSeriesHint: (noun: string) => `Each new ${noun} gets the next number of your own series. It counts 1, 2, 3 and so on, for your organisation alone.`,
  numberingPrefixLabel: 'Starts with',
  numberingPrefixBox: (kind: string) => `${kind} start with`,
  numberingPrefixHint: (max: number, example: string) => `Letters, digits and dashes, up to ${max}, written in capitals, like ${example}. Each kind of document needs its own.`,
  numberingDigitsLabel: 'Number of digits',
  numberingDigitsBox: (noun: string) => `Digits in ${article(noun)} ${noun} number`,
  numberingDigitsHint: (min: number, max: number) => `Use a whole number from ${min} to ${max}. The number is filled with zeros up to this many digits: with 5 digits, number 42 is 00042.`,
  numberingDigitsUnit: (count: number) => plural(count, 'digit', 'digits'),
  numberingYearLabel: 'Start again each financial year',
  numberingYearOnHint: 'The financial year is part of the number, like 2026-27, and the count starts at 1 again each year.',
  numberingYearOffHint: 'The number has no year, and the count never starts again.',
  numberingYes: 'Yes',
  numberingNo: 'No',
  numberingSeparatorGroup: 'Separator',
  numberingSeparatorLabel: 'Between the parts',
  numberingSeparatorHint: 'Goes between the parts of a number, like INV/2026-27/00042 or INV-2026-27-00042. Only a numbered series uses it. It is the same for invoices, quotes and sales orders.',
  numberingSlash: 'Slash (/)',
  numberingDash: 'Dash (-)',
  numberingStartFrom: (label: string) => `Start from an example: ${label}`,
  numberingExamplesNote: 'This is an example. You can change everything in it before you save.',
  numberingNothingSaved: 'Nothing is saved yet. Until you save, every invoice, quote and sales order gets a random code, as it does now.',
  numberingNothingToSet: 'Nothing can be set here yet.',
  numberingSaveNote: 'Documents already made keep their numbers.',
  numberingNext: (noun: string, number: string) => `Next ${noun} number: ${number}`,
  numberingFinancialYear: (year: string) => `This financial year is ${year}.`,

  // Quote and invoice terms: how many days a quote stays valid, and how many days after its date an invoice is due
  salesTermsGroup: 'Quote and invoice terms',
  salesTermsQuoteLabel: 'Quotes are valid for',
  salesTermsQuoteBox: 'Days a quote stays valid',
  salesTermsQuoteEmpty: 'No limit',
  salesTermsQuoteUnit: (count: number) => plural(count, 'day', 'days'),
  salesTermsQuoteHint: (min: number, max: number) => `Leave empty for no limit. Use a whole number from ${min} to ${max}.`,
  salesTermsExpiredNote: 'Quotes past their date are marked Expired by the daily check.',
  salesTermsPaymentLabel: 'Invoices are due after',
  salesTermsPaymentBox: 'Days after the invoice date an invoice is due',
  salesTermsPaymentEmpty: 'No due date',
  salesTermsPaymentUnit: (count: number) => `${plural(count, 'day', 'days')} after the invoice date`,
  salesTermsPaymentHint: (min: number, max: number) => `Leave empty for no due date unless one is typed. Use a whole number from ${min} to ${max}. 0 means the invoice is due on its own date.`,
  salesTermsNothingSaved: 'Nothing is saved yet. Until you save, a quote has no validity date and is never marked Expired, and an invoice has no due date unless one is typed.',
  salesTermsNothingToSet: 'Nothing can be set here yet.',
  salesTermsSaveNote: 'Quotes and invoices already made are not changed.',
  salesTermsQuoteExample: (made: string, till: string) => `A quote made on ${made} is valid till ${till}.`,
  salesTermsInvoiceExample: (dated: string, due: string) => `An invoice dated ${dated} is due on ${due}.`,
  salesTermsWaiting: (count: number) =>
    count === 1
      ? '1 open quote is already past its date. The daily check will mark it Expired after you save.'
      : `${count} open quotes are already past their date. The daily check will mark them Expired after you save.`,

  // Loss reasons: why a deal can be lost, and whether a reason must be given
  lossGroup: 'Reasons a deal can be lost',
  lossListLabel: 'Reasons',
  lossListHint: (most: number, longest: number) =>
    `Up to ${most} reasons, in the order people should see them. Each one can have up to ${longest} characters, and no two can be the same. Leave the list empty to use the standard reasons.`,
  lossBox: (position: number) => `Reason ${position}`,
  lossName: (position: number) => `reason ${position}`,
  lossMoveUp: (name: string) => `Move ${name} up`,
  lossMoveDown: (name: string) => `Move ${name} down`,
  lossRemove: 'Remove',
  lossRemoveReason: (name: string) => `Remove ${name}`,
  lossAdd: 'Add a reason',
  lossFull: (most: number) => `The list is full. ${most} reasons is the most.`,
  lossEmpty: (names: string) => `The list is empty, so a lost deal gets the standard reasons: ${names}.`,
  lossRequiredGroup: 'Choosing a reason',
  lossRequiredRow: 'Reason needed',
  lossRequiredSwitch: 'A reason is required before a deal can be marked Lost',
  lossRequiredOnHint: 'Nobody can mark a deal Lost without choosing one of the reasons above.',
  lossRequiredOffHint: 'A deal can be marked Lost with a reason written in words instead of one from the list.',
  lossStartFrom: (label: string) => `Start from an example: ${label}`,
  lossExamplesNote: 'This is an example. You can change every reason in it before you save.',
  lossNothingSaved: (names: string) => `Nothing is saved yet. Until you save, a lost deal gets one of the standard reasons (${names}), and choosing one is not required.`,
  lossNothingToSet: 'Nothing can be set here yet.',
  lossSaveNote: 'Deals moved by an import, the GTM sync or an automation are not checked for a reason.',
  lossListTitle: 'Reasons people will see',

  // Won and lost stages: which stage of the shared list means a deal was won, and which means it was lost
  outcomesGroup: 'Won and lost stages',
  outcomesWonLabel: 'Counts as won',
  outcomesWonBox: 'Stage that counts as won',
  outcomesWonHint: 'A deal that moves into this stage makes the company a customer.',
  outcomesLostLabel: 'Counts as lost',
  outcomesLostBox: 'Stage that counts as lost',
  outcomesLostHint: 'A deal that moves into this stage needs a reason. It has to be a different stage from the one that counts as won.',
  outcomesOpenNote: 'A deal in any other stage counts as open. The stages themselves are added and renamed in Field settings.',
  outcomesGone: (stage: string) => `${stage} is not in the list of stages now.`,
  outcomesNothingSaved: (won: string, lost: string) => `Nothing is saved yet. Until you save, a deal in ${won} counts as won and a deal in ${lost} counts as lost.`,
  outcomesNothingToSet: 'Nothing can be set here yet.',
  outcomesSaveNote: 'Reports and automations made before this change keep their own words. Deals already made are not moved.',
  outcomesCountsTitle: 'What changes for your deals',
  outcomesCountWon: (count: number) => `${count} ${plural(count, 'deal', 'deals')} would start to count as won`,
  outcomesCountLost: (count: number) => `${count} ${plural(count, 'deal', 'deals')} would start to count as lost`,
  outcomesCountOpen: (count: number) => `${count} ${plural(count, 'deal', 'deals')} would start to count as open`,
  outcomesNoChange: 'No deal would count differently.',

  // Designations and grades: the organisation's grades, in order, each with the designation that goes with it
  gradesGroup: 'Grades, in order',
  gradesListLabel: 'Grades',
  gradesListHint: (most: number, longest: number, designationLongest: number) =>
    `Up to ${most} grades, in the order of your ladder. A grade can have up to ${longest} characters, and no two can be the same. A designation is optional and can have up to ${designationLongest} characters. Leave the list empty to offer grades as they were typed.`,
  gradesColumnGrade: 'Grade',
  gradesColumnDesignation: 'Designation',
  gradesGradeBox: (position: number) => `Grade ${position}`,
  gradesDesignationBox: (name: string) => `Designation of ${name}`,
  gradesName: (position: number) => `grade ${position}`,
  gradesGradePlaceholder: 'Grade',
  gradesDesignationPlaceholder: 'Designation (optional)',
  gradesMoveUp: (name: string) => `Move ${name} up`,
  gradesMoveDown: (name: string) => `Move ${name} down`,
  gradesRemove: 'Remove',
  gradesRemoveGrade: (name: string) => `Remove ${name}`,
  gradesAdd: 'Add a grade',
  gradesFull: (most: number) => `The list is full. ${most} grades is the most.`,
  gradesEmpty: 'The list is empty, so grades are offered as they were typed.',
  gradesStartFrom: (label: string) => `Start from an example: ${label}`,
  gradesExamplesNote: 'This is an example. You can change every grade in it before you save.',
  gradesNothingSaved: 'Nothing is saved yet. Until you save, grades are offered as they were typed.',
  gradesNothingToSet: 'Nothing can be set here yet.',
  gradesSaveNote: "Nobody's grade changes. Grades are offered where internal jobs and promotions are set up.",
  gradesListTitle: 'Grades people will choose from',

  // Keeping time of documents: how many days a document is kept before it is marked for a person to look at
  retentionGroup: 'Keeping time of documents',
  retentionLabel: 'Mark a document for review this many days after it was added',
  retentionEmpty: 'No keeping time',
  retentionUnit: (count: number) => plural(count, 'day', 'days'),
  retentionHint: (min: number, max: number) => `Leave empty for no keeping time. Use a whole number from ${min} to ${max}.`,
  retentionNote: 'Nothing is deleted and nobody is told. A marked document just shows a note so a person can decide.',
  retentionNothingSaved: 'Nothing is saved yet. Until you save, no keeping time is set and no document is marked.',
  retentionUseThisValue: 'Use this value',
  retentionNothingToSet: 'Nothing can be set here yet.',
  retentionSaveNote: 'No document is deleted and nobody is told.',

  // Leaving the company: what a person can still open after their last working day, and how a day of pay and unserved notice are worked out for their final dues.
  // The label and the help of each box are the server's own words; these stand in when it sends none.
  leavingGroup: 'After the last working day',
  leavingGroupDues: 'Final dues',
  leavingLabel: {
    access_grace_days: 'Days a person can still open their payslips and documents after their last working day',
    payroll_ready_day: 'Payroll for a month is generated by day',
    day_of_pay_basis: "One day of pay is a month's pay divided by",
    recover_unserved_notice: 'A person who resigns and does not serve all their notice',
  } as Record<'access_grace_days' | 'payroll_ready_day' | 'day_of_pay_basis' | 'recover_unserved_notice', string>,
  leavingHelp: {
    access_grace_days:
      'On their last working day they work as usual. The day after, they can open only their own payslips and documents. When these days are over their login is switched off, and payroll and the attendance grid stop listing them (they list only people whose login is on), so keep the days long enough to run the payroll of the last month. Use 0 to switch the login off the day after the last working day.',
    payroll_ready_day: 'Payroll for a month is generated by this day of the next month. A login is not switched off before then, even when the days above are over sooner. Use 0 to look only at the days above.',
    day_of_pay_basis: 'The first choice is what payroll does today. This values one day in the draft final dues and in leave cash-in. Payroll itself is not changed: it pays by the days of the month.',
    recover_unserved_notice: "While this is not decided, the draft final dues says it needs HR's input and the total stays open. A person whose job is ended by the organisation is never charged.",
  } as Record<'access_grace_days' | 'payroll_ready_day' | 'day_of_pay_basis' | 'recover_unserved_notice', string>,
  leavingBoundsHint: (min: number, max: number) => `Use a whole number from ${min} to ${max}.`,
  leavingUnit: (count: number) => plural(count, 'day', 'days'),
  leavingPayrollDayUnit: 'of the next month',
  leavingNothingSaved: 'Nothing is saved yet. Until you save, everyone works with the rules shown here.',
  leavingNothingToSet: 'Nothing can be set here yet.',
  leavingSaveNote: 'A login that is already switched off is not turned back on.',

  // Leaving with unsaved rules
  leaveTitle: 'Leave without saving?',
  leaveBody: 'You changed rules that are not saved. Leaving discards them.',
  leaveConfirm: 'Discard changes',

  // Cash in days: the three settings of a paid leave type in Leave policy
  cashInDays: 'Cash in days',
  cashInSwitch: 'Days can be cashed in',
  cashInHint: 'People can ask to be paid for days they have not used.',
  cashKeepLabel: 'Days a person must keep',
  cashMostLabel: 'Most days to cash in at a time',
  cashMostHint: 'Leave empty for no limit',

  // Leave encashment: the page where a person asks to be paid for unused days, and where an approver decides
  cashTitle: 'Leave encashment',
  cashIntro: 'Turn days you have not used into pay. The days are set aside while a request waits for a decision.',
  cashLoading: 'Loading leave encashment…',
  cashFailedTitle: 'Leave encashment could not be loaded',
  cashCardTitle: 'Cash in leave',
  cashTypeLabel: 'Leave type',
  cashTypeOption: (name: string, balance: number) => `${name} (${daysText(balance)} left)`,
  cashDaysLabel: 'Days to cash in',
  cashDaysUpTo: (days: number) => `You can cash in up to ${daysText(days)}.`,
  cashDaysNone: 'No days of this leave can be cashed in right now.',
  cashKeepNote: (days: number) => `You must keep ${daysText(days)}.`,
  cashMostNote: (days: number) => `Most ${daysText(days)} at a time.`,
  cashDaysInvalid: 'Enter whole or half days, such as 2 or 2.5.',
  cashDaysTooMany: (days: number) => `Enter ${daysText(days)} or fewer.`,
  cashReasonLabel: 'Reason (optional)',
  cashMoneyLine: (amount: string, month: string) => `About ${amount} will be added to your pay for ${month}.`,
  cashSend: 'Send request',
  cashSending: 'Sending…',
  cashSent: 'Your request to cash in leave was sent.',
  cashEmptyTitle: 'Nothing to cash in yet',
  cashEmptyReason: 'No leave can be cashed in yet.',
  cashYourRequests: 'Your requests',
  cashNoRequests: 'You have not asked to cash in any leave yet.',
  cashRequestLine: (days: number, leave: string) => `${daysText(days)} of ${leave}`,
  cashAskedOn: (day: string) => `Asked on ${day}`,
  cashStatus: { pending: 'Waiting', approved: 'Approved', rejected: 'Rejected', cancelled: 'Cancelled' } as Record<'pending' | 'approved' | 'rejected' | 'cancelled', string>,
  cashPaidIn: (month: string) => `Paid with ${month} pay`,
  cashReasonLine: (reason: string) => `Reason: ${reason}`,
  cashDecisionNote: (note: string) => `Note: ${note}`,
  cashCancel: 'Cancel',
  cashCancelFor: (leave: string, days: number) => `Cancel the request for ${daysText(days)} of ${leave}`,
  cashCancelled: 'Your request was cancelled.',
  cashWaitingTitle: 'Waiting for you',
  cashWaitingLine: (name: string, days: number, leave: string) => `${name} asked to cash in ${daysText(days)} of ${leave}`,
  cashApprove: 'Approve',
  cashReject: 'Reject',
  cashApproveFor: (name: string, days: number, leave: string) => `Approve ${daysText(days)} of ${leave} for ${name}`,
  cashRejectFor: (name: string, days: number, leave: string) => `Reject ${daysText(days)} of ${leave} for ${name}`,
  cashApproved: (name: string) => `Approved for ${name}.`,
  cashRejected: (name: string) => `Rejected for ${name}.`,
  cashWorking: 'Working…',

  // The old leave screens, once the leave rules are on: they say where the days are set
  leavePolicyTab: 'Leave policy',
  managedInPolicy: 'Set in Leave policy',
  managedWhileOn: 'Leave days are set in Leave policy while it is on.',
  openLeavePolicy: 'Open Leave policy',
} as const
