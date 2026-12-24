/**
 * What the Job role tab works out from what the server sent, with no screen in it, so each rule is proved on its own (lib/organization/employee-job-role-model.test.ts):
 * which job role a person has, how the role's own responsibilities text is split into lines, how the tasks are grouped and searched, how a task's readiness is worded, and how
 * the levels of responsibility are offered and explained.
 *
 * Nothing here decides a level or a verdict. Readiness and the level of responsibility are the server's answers; this file only words them.
 */
import { describeLevel } from '@/lib/competency/level-display'
import { engineStateLabel } from '@/lib/competency/engine-state'
import type { Employee } from '@/types/employee'
import type { ReferenceData } from '@/services/organization/employee-directory'
import type { EmployeeProfileFullResponse, RoleTaskRow } from '@/services/organization/employee-profile-service'
import type { ResponsibilityLevel as LibraryLevel } from '@/services/competency/libraries'
import type { TaskReadinessCompetency, TaskReadinessRow, TaskReadinessState } from '@/services/competency/task-readiness'

/** What a screen says for a person who has no job role: the one thing to do about it is in the Profile. */
export const NO_ROLE = 'No job role is assigned yet. Choose one in Profile, Work.'

/** How many of the role's own responsibilities are listed before "Show all". */
export const RESPONSIBILITIES_SHOWN = 5

/** A role with more tasks than this gets a search box. */
export const TASK_SEARCH_ABOVE = 12

/** The name a function group has when a task was filed under no critical work function. */
export const GENERAL_TASKS = 'General tasks'

const text = (value: unknown): string => (typeof value === 'string' ? value.trim() : typeof value === 'number' ? String(value) : '')

/* ── the person's job role ──────────────────────────────────────────────────────────────────────────────────────────────── */

export type RoleView = {
  /** The role's name, '' when it cannot be told. */
  name: string
  /** The department to print beside it, '' when there is none. */
  department: string
  /** True when the person has a job role at all (a name, or an id the person is allocated). */
  hasRole: boolean
}

/**
 * The person's job role. The name is the role record's own (`usersJobroleComponent`), else the one the edit payload resolved, else the one the reference list gives for the id, else
 * the one the directory row carries; the department is the person's own, else what the payload resolved, else the role's.
 */
export function roleOf(employee: Employee, profileData: EmployeeProfileFullResponse | null, referenceData: ReferenceData | null): RoleView {
  const data = (profileData?.data ?? {}) as Record<string, unknown>
  const roleId = Number(employee.jobrole_id ?? 0)
  const listed = roleId > 0 ? referenceData?.job_roles?.find((role) => Number(role.id) === roleId)?.name : ''

  const name = text(profileData?.usersJobroleComponent?.jobrole) || text(data.userJobrole) || text(listed) || text(employee.jobRole)
  const department = text(employee.department_name) || text(data.userDepartment) || text(profileData?.usersJobroleComponent?.department)
  const allocated = Number(data.allocated_standards ?? 0)

  return { name, department, hasRole: name !== '' || roleId > 0 || allocated > 0 }
}

/**
 * The role's own responsibilities as separate lines. The text is free text the organisation wrote: a line each, or bullets (• - * and numbers are taken off the front), or
 * a few HTML tags from an older editor. Blank lines go; nothing is rewritten, and nothing is linked to a task or a work function (decisions D9 and D13).
 */
export function responsibilityLines(value: string | null | undefined): string[] {
  let body = String(value ?? '')
  if (body.trim() === '') return []

  body = body
    .replace(/\r\n?/g, '\n')
    .replace(/<\/(?:li|p|div)>|<br\s*\/?>/gi, '\n')
    .replace(/<\/?[a-z][a-z0-9]*(?:\s[^>]*)?>/gi, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&amp;/gi, '&')

  // Bullets written inline ("• one • two") are lines too.
  const parts = /[•●▪◦]/.test(body) ? body.split(/[•●▪◦]/) : body.split('\n')

  return parts
    .flatMap((part) => part.split('\n'))
    .map((line) => line.replace(/^\s*(?:[-*–·]|\d{1,2}[.)])\s+/, '').replace(/\s+/g, ' ').trim())
    .filter((line) => line !== '')
}

/* ── tasks, grouped by critical work function ───────────────────────────────────────────────────────────────────────────── */

export type TaskGroup = { name: string; tasks: RoleTaskRow[] }

/** The tasks of the role, one group for each critical work function, in the order each function first appears. A task with no name is not a task and is left out. */
export function groupTasks(tasks: ReadonlyArray<RoleTaskRow> | null | undefined): TaskGroup[] {
  const groups = new Map<string, RoleTaskRow[]>()
  for (const task of tasks ?? []) {
    if (text(task?.task) === '') continue
    const name = text(task.critical_work_function) || GENERAL_TASKS
    const list = groups.get(name) ?? []
    list.push(task)
    groups.set(name, list)
  }
  return Array.from(groups, ([name, list]) => ({ name, tasks: list }))
}

/** How many tasks the groups hold in all. */
export const taskCount = (groups: ReadonlyArray<TaskGroup>): number => groups.reduce((sum, group) => sum + group.tasks.length, 0)

/** The groups that match a search: a group whose own name matches keeps every task; any other keeps the tasks whose words match. An empty search keeps everything. */
export function searchGroups(groups: ReadonlyArray<TaskGroup>, query: string): TaskGroup[] {
  const needle = query.trim().toLowerCase()
  if (needle === '') return [...groups]
  return groups.flatMap((group) => {
    if (group.name.toLowerCase().includes(needle)) return [group]
    const tasks = group.tasks.filter((task) => text(task.task).toLowerCase().includes(needle))
    return tasks.length > 0 ? [{ name: group.name, tasks }] : []
  })
}

/* ── readiness, in words ────────────────────────────────────────────────────────────────────────────────────────────────── */

export const READINESS_ORDER: ReadonlyArray<TaskReadinessState> = ['cleared', 'not_cleared', 'unknown', 'unmapped']

export const READINESS_LABEL: Record<TaskReadinessState, string> = {
  cleared: 'Cleared',
  not_cleared: 'Not cleared',
  unknown: 'Not assessed',
  unmapped: 'Not mapped',
}

/** One sentence for each state: what it says about the person and what it does not. */
export const READINESS_HINT: Record<TaskReadinessState, string> = {
  cleared: 'Every competency this task needs is measured and at or above the role’s target.',
  not_cleared: 'At least one competency this task needs is measured below the role’s target.',
  unknown: 'Nothing is known to be short, but something has not been assessed or has no target set.',
  unmapped: 'No competencies are mapped to this task yet, so readiness cannot be assessed.',
}

/** The tasks of a group the person is not cleared for, by what the server said. */
export function notClearedIn(group: TaskGroup, readiness: ReadonlyMap<number, TaskReadinessRow> | undefined): number {
  if (!readiness) return 0
  return group.tasks.filter((task) => readiness.get(task.id)?.state === 'not_cleared').length
}

/**
 * What the job role card counts, in one unit: the tasks that are listed under the role's critical work functions. A task is "mapped" when the server holds a readiness row for it
 * that is not "unmapped"; a task the server sent no row for is counted as not mapped. So `mapped + notMapped` is always `total`, and `cleared + notCleared + notAssessed` is always
 * `mapped`. The server's own `counts` block is deliberately not used: it counts every task of the role's standard, which can be a larger set than the tasks listed, and the two
 * numbers then contradict each other on screen.
 */
export type TaskStats = { total: number; mapped: number; notMapped: number; cleared: number; notCleared: number; notAssessed: number }

type Verdicts = ReadonlyMap<number, { state: TaskReadinessState }>

/** The counts for these tasks, or null while the server's verdicts are not known (still loading, refused, or not on this server). */
export function taskStats(tasks: ReadonlyArray<{ id: number }>, verdicts: Verdicts | null | undefined): TaskStats | null {
  if (!verdicts) return null
  let cleared = 0
  let notCleared = 0
  let notAssessed = 0
  for (const task of tasks) {
    const state = verdicts.get(task.id)?.state
    if (state === 'cleared') cleared += 1
    else if (state === 'not_cleared') notCleared += 1
    else if (state === 'unknown') notAssessed += 1
  }
  const mapped = cleared + notCleared + notAssessed
  return { total: tasks.length, mapped, notMapped: tasks.length - mapped, cleared, notCleared, notAssessed }
}

/** How much of the tasks is mapped, as a whole percentage from 0 to 100 (0 for no tasks). */
export const mappedPercent = (stats: Pick<TaskStats, 'total' | 'mapped'>): number => (stats.total === 0 ? 0 : Math.round((stats.mapped / stats.total) * 100))

export type RoleSummary = { functions: number; tasks: number; responsibilities: number; stats: TaskStats | null }

/** The four numbers at the top of the job role card, all worked out from the same listed tasks. */
export function roleSummary(groups: ReadonlyArray<TaskGroup>, responsibilities: ReadonlyArray<string>, verdicts: Verdicts | null | undefined): RoleSummary {
  const tasks = groups.flatMap((group) => group.tasks)
  return { functions: groups.length, tasks: tasks.length, responsibilities: responsibilities.length, stats: taskStats(tasks, verdicts) }
}

/** What each number on the job role card counts, one short sentence each (shown in the tooltip, not on the card). */
export const COUNT_HELP: Record<'functions' | 'tasks' | 'responsibilities' | 'mapped', string> = {
  functions: 'Critical work functions: the main areas of work the role covers.',
  tasks: 'Tasks: every task listed under those functions.',
  responsibilities: 'Responsibilities: what the role is accountable for. They are not linked to tasks.',
  mapped: 'Mapped to competencies: tasks with at least one competency attached. Mapped and not mapped always add up to the tasks.',
}

/**
 * The line under a task for one competency it needs: the level the person has and the level the role asks for. A level that is not measured reads "Not assessed", never 0, and a
 * level between two whole levels is written with one decimal (the way the rest of the product writes it, lib/competency/level-display).
 */
export function competencyLine(competency: Pick<TaskReadinessCompetency, 'level' | 'required'>): string {
  const reached = describeLevel(competency.level)
  const level = reached ? `Level ${reached.number}` : 'Not assessed'
  const target = competency.required !== null && competency.required !== undefined ? `target ${competency.required}` : 'no target set'
  return `${level}, ${target}`
}

/** "40% measured" when the level speaks for only part of the competency, else ''. */
export function partlyMeasured(competency: Pick<TaskReadinessCompetency, 'level' | 'coverage'>): string {
  return competency.level !== null && competency.coverage > 0 && competency.coverage < 1 ? `${Math.round(competency.coverage * 100)}% measured` : ''
}

/** The word for a reading that is neither met nor short ("Unverified", "Stale: re-check first"), or ''. */
export function unreliableWord(competency: Pick<TaskReadinessCompetency, 'state' | 'reason'>): string {
  return competency.state === 'unknown' && (competency.reason === 'unverified' || competency.reason === 'stale') ? engineStateLabel(competency.reason) ?? '' : ''
}

/* ── level of responsibility ────────────────────────────────────────────────────────────────────────────────────────────── */

export const LEVEL_NUMBERS: ReadonlyArray<number> = [1, 2, 3, 4, 5, 6, 7]

/** "You can keep up to 20 responsibilities." */
export const limitSentence = (max: number): string => `You can keep up to ${max} responsibilities.`

export type LevelOption = { value: string; label: string }

/** What the level picker offers: "Not set", then the seven levels with their names (the numbers alone when the server sent no names). */
export function levelOptions(levels: ReadonlyArray<{ number: number; name: string }> | null | undefined): LevelOption[] {
  const named = new Map((levels ?? []).map((level) => [level.number, text(level.name)]))
  const numbers = (levels ?? []).length > 0 ? Array.from(new Set((levels ?? []).map((level) => level.number))).sort((a, b) => a - b) : [...LEVEL_NUMBERS]
  return [
    { value: '', label: 'Not set' },
    ...numbers.map((number) => ({ value: String(number), label: named.get(number) ? `Level ${number} · ${named.get(number)}` : `Level ${number}` })),
  ]
}

export type LevelCard = { number: number; name: string }

/** The levels the cards show: the server's own list when it sent one, else 1 to 7, each with its name ('' when it has none). */
export function levelCards(levels: ReadonlyArray<{ number: number; name: string }> | null | undefined): LevelCard[] {
  const named = new Map((levels ?? []).map((level) => [level.number, text(level.name)]))
  const numbers = (levels ?? []).length > 0 ? Array.from(new Set((levels ?? []).map((level) => level.number))).sort((a, b) => a - b) : [...LEVEL_NUMBERS]
  return numbers.map((number) => ({ number, name: named.get(number) ?? '' }))
}

/** The level a picker's value stands for: a whole number from 1 to 7, or null for "Not set". */
export function levelOfChoice(value: string): number | null {
  const number = Number(value)
  return value !== '' && Number.isInteger(number) && number >= 1 && number <= 7 ? number : null
}

/** The picker's value for the level the server holds. */
export const choiceOfLevel = (level: number | null | undefined): string => (level === null || level === undefined ? '' : String(level))

/** The library's wording with the standard's name taken out ("in SFIA") and the spaces closed up; '' when nothing is left. */
export function cleanText(value?: string | null): string {
  return value?.replace(/in SFIA/g, '').replace(/\s{2,}/g, ' ').trim() || ''
}

export type LevelMeaning = {
  phrase: string
  essence: string
  groups: Array<{ name: string; attributes: Array<{ name: string; description: string }> }>
}

/** What one level means, from the library's ladder: its phrase and essence, and each attribute that has a description. Null when the ladder has no such level. */
export function meaningOf(ladder: ReadonlyArray<LibraryLevel> | null | undefined, number: number): LevelMeaning | null {
  const level = (ladder ?? []).find((entry) => Number(entry.level) === number)
  if (!level) return null
  return {
    phrase: cleanText(level.guiding_phrase),
    essence: cleanText(level.essence),
    groups: (level.groups ?? [])
      .map((group) => ({
        name: text(group.name),
        attributes: (group.attributes ?? [])
          .map((attribute) => ({ name: cleanText(attribute.name), description: cleanText(attribute.overall_description) }))
          .filter((attribute) => attribute.description !== ''),
      }))
      .filter((group) => group.attributes.length > 0),
  }
}
