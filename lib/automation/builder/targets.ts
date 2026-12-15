/**
 * "Who": the friendly choices for the person a step reaches, and the words the server wants for them.
 *
 * The server's `to` is one word (`owner`, `subject`, `subject_manager`, `subject_department_head`, `team`, `department`) or a word and a value (`user:12`, `role:hr_manager`).
 * Which words a workflow may use depends on its scope, and the registry says so (`registry.scopes[].targets`); this file only gives each word a name a person understands,
 * and takes away the ones that would mean nothing for this workflow:
 *
 *   - "the person it is about", "their manager" and "their department head" need a run that is ABOUT a person (a personal workflow, or an event that names one). On a
 *     schedule for a department there is nobody to ask the manager of, and the server would refuse the step when it ran, not when it was saved;
 *   - "a specific person" and "everyone with a role" need the lists to pick from, so they are dropped when a list could not be loaded.
 *
 * Pure, no React. Tested in targets.test.ts.
 */
import { roleLabel } from './labels'

export type TargetWord = 'owner' | 'subject' | 'subject_manager' | 'subject_department_head' | 'team' | 'department' | 'user' | 'role'

const ORDER: readonly TargetWord[] = ['owner', 'subject', 'subject_manager', 'subject_department_head', 'team', 'department', 'user', 'role']

const KNOWN: ReadonlySet<string> = new Set(ORDER)

/** The words that mean "the person this run is about" or someone found through them. */
export const SUBJECT_WORDS: ReadonlySet<string> = new Set(['subject', 'subject_manager', 'subject_department_head'])

const LABEL: Readonly<Record<TargetWord, string>> = {
  owner: 'Me',
  subject: 'The person it is about',
  subject_manager: 'Their manager',
  subject_department_head: 'Their department head',
  team: 'My team',
  department: 'Everyone in the department',
  user: 'A specific person',
  role: 'Everyone with a role',
}

const HELP: Readonly<Record<TargetWord, string>> = {
  owner: 'The person who owns this workflow.',
  subject: 'The person each run is about.',
  subject_manager: 'The manager of the person each run is about.',
  subject_department_head: 'The head of the department of the person each run is about.',
  team: 'The people who report to you.',
  department: 'Everyone in the department you chose at the top, and its head.',
  user: 'One person you choose.',
  role: 'Everyone in the organisation who holds that role.',
}

export interface TargetChoice {
  word: TargetWord
  label: string
  help: string
  /** The word is not one this workflow can use any more, and is only here because it is already chosen. */
  unavailable?: boolean
}

export interface TargetOptions {
  /** `registry.scopes[].targets` for the workflow's scope. */
  allowed: readonly string[]
  /** Is a run about one person? See `triggerHasSubject`. */
  hasSubject: boolean
  /** Could the list of people be loaded? Without it "a specific person" cannot be chosen. */
  canPickPerson: boolean
  /** Is there a list of roles? */
  canPickRole: boolean
}

/** What can be chosen as "Who", in the order a person looks for it. */
/**
 * The scope's words narrowed to the ones THIS field allows. A field that names its own words (an approval can be decided by a person, a role, someone's manager or their
 * department head, and by nobody else) sends them in `options`; a field that names none (a notice, a task) keeps every word the scope has.
 */
export function restrictWords(allowed: readonly string[], limit: readonly string[] | null | undefined): string[] {
  return limit && limit.length > 0 ? allowed.filter((word) => limit.includes(word)) : [...allowed]
}

export function targetChoices(options: TargetOptions): TargetChoice[] {
  return ORDER.filter((word) => {
    if (!options.allowed.includes(word)) return false
    if (SUBJECT_WORDS.has(word) && !options.hasSubject) return false
    if (word === 'user' && !options.canPickPerson) return false
    if (word === 'role' && !options.canPickRole) return false

    return true
  }).map((word) => ({ word, label: LABEL[word], help: HELP[word] }))
}

/**
 * The choices, with the one already chosen kept in the list even when this workflow can no longer use it (so it never silently disappears and the person sees what is
 * wrong). Such a choice is marked `unavailable` and worded as such.
 */
export function targetChoicesWith(options: TargetOptions, current: string): TargetChoice[] {
  const choices = targetChoices(options)
  const word = parseTarget(current).word
  if (word === null || choices.some((c) => c.word === word)) return choices

  return [...choices, { word, label: `${LABEL[word]} (not available here)`, help: HELP[word], unavailable: true }]
}

export interface ParsedTarget {
  /** Null when the value is empty or not a word the server knows. */
  word: TargetWord | null
  /** The part after the colon: a person's number, a role's key. Empty for the words that have none. */
  param: string
}

export function parseTarget(value: string | null | undefined): ParsedTarget {
  const text = (value ?? '').trim()
  if (text === '') return { word: null, param: '' }
  const at = text.indexOf(':')
  const word = at === -1 ? text : text.slice(0, at)

  return KNOWN.has(word) ? { word: word as TargetWord, param: at === -1 ? '' : text.slice(at + 1) } : { word: null, param: text }
}

/** The server's word for a choice. "A specific person" with nobody picked yet is `user:`, which the server answers with "Choose who this reaches". */
export function composeTarget(word: TargetWord, param = ''): string {
  return word === 'user' || word === 'role' ? `${word}:${param}` : word
}

/** Changing the choice keeps what was picked when the word is the same, and clears it when it is not. */
export function changeTargetWord(current: string, word: TargetWord): string {
  const parsed = parseTarget(current)

  return composeTarget(word, parsed.word === word ? parsed.param : '')
}

/** A person's number from `user:12`, or null. */
export function personIdOf(value: string): number | null {
  const { word, param } = parseTarget(value)

  return word === 'user' && /^\d+$/.test(param) ? Number(param) : null
}

/** The role's key from `role:hr_manager`, or ''. */
export function roleKeyOf(value: string): string {
  const { word, param } = parseTarget(value)

  return word === 'role' ? param : ''
}

/** The choice and what was picked, in one phrase: "Me", "A specific person: Asha Rao", "Everyone with a role: HR manager". */
export function describeTarget(value: string, names: { person?: string | null } = {}): string {
  const { word, param } = parseTarget(value)
  if (word === null) return 'Nobody chosen yet'
  if (word === 'user') return names.person ? `${LABEL.user}: ${names.person}` : LABEL.user
  if (word === 'role') return param === '' ? LABEL.role : `${LABEL.role}: ${roleLabel(param)}`

  return LABEL[word]
}
