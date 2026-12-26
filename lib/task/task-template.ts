/**
 * Task templates of the Assign Task form (Chain C2 / W9, 25 Dec 2026): what a template holds, how the form fills one in, and how a saved one is read back.
 *
 * A template is a saved set of the fields that make a task worth repeating by hand: the title, the description, the priority, the key result and performance
 * wording, the monitoring points, how often it repeats and how far ahead it is due. It never holds a person: not the assignees, not the observer, and not an attachment.
 * Everything here is pure, so each rule is tested without a browser or a server.
 *
 * THE PRIORITY IS THE KEY, NEVER THE WORD. An organisation may call Urgent "P1"; the template keeps `Urgent`, the form shows P1, and a template saved before the word
 * changed still fills in the right level afterwards.
 */

/** The shape saved today. `v` is how a later shape will be told apart from this one. */
export interface TemplatePayload {
  v: 1
  title: string
  description: string
  /** The key of the priority (`Urgent`), never the word the organisation prints for it. */
  priority: string
  kra: string
  kpa: string
  observation_point: string
  department_id?: string
  job_role_id?: string
  /** Every how many days it repeats, or null when it does not. */
  repeat_days: number | null
  /** How many days after today it is due (the "Repeat until" date when it repeats), or null when no date was set. */
  due_in_days: number | null
}

export interface TaskTemplate {
  id: string
  name: string
  /** As stored: read it through `readTemplatePayload`. */
  payload: unknown
  /** The name of the person who saved it. */
  created_by: string | null
  created_at: string | null
}

/** What `GET /task-management/templates` answers. */
export interface TaskTemplatesData {
  templates: TaskTemplate[]
  /** Whether THIS viewer may delete a template: managers and administrators only. */
  can_delete: boolean
}

const MAX_DUE_DAYS = 3650

const asText = (value: unknown): string => (typeof value === 'string' ? value : typeof value === 'number' && Number.isFinite(value) ? String(value) : '')

function wholeNumber(value: unknown, min: number, max: number): number | null {
  const number = typeof value === 'number' ? value : typeof value === 'string' && /^-?\d+$/.test(value.trim()) ? Number(value.trim()) : Number.NaN
  return Number.isInteger(number) && number >= min && number <= max ? number : null
}

const pad = (value: number): string => String(value).padStart(2, '0')

/** `YYYY-MM-DD` of a day on the browser's calendar. */
export function dayText(date: Date): string {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** How many days from today to a `YYYY-MM-DD` day; null for no day, a day before today or one absurdly far away. */
export function dueInDays(dueDate: string, today: Date): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dueDate)) return null
  const [year, month, day] = dueDate.split('-').map(Number)
  const due = new Date(year, month - 1, day)
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate())
  const days = Math.round((due.getTime() - start.getTime()) / 86_400_000)
  return days >= 0 && days <= MAX_DUE_DAYS ? days : null
}

/** The day `days` after today, as `YYYY-MM-DD`. */
export function dayAfterToday(days: number, today: Date): string {
  const date = new Date(today.getFullYear(), today.getMonth(), today.getDate() + days)
  return dayText(date)
}

/** What the form holds, as the template stores it. A person is never part of it. */
export function buildTemplatePayload(form: {
  title: string
  description: string
  /** The held key, as the form sends it. */
  priority: string
  kra: string
  kpa: string
  observation: string
  departmentId: string
  jobRoleId: string
  /** The interval, when the form repeats; null when it does not. */
  repeatDays: number | null
  dueDate: string
  today: Date
}): TemplatePayload {
  return {
    v: 1,
    title: form.title.trim(),
    description: form.description.trim(),
    priority: form.priority,
    kra: form.kra.trim(),
    kpa: form.kpa.trim(),
    observation_point: form.observation.trim(),
    ...(form.departmentId ? { department_id: form.departmentId } : {}),
    ...(form.jobRoleId ? { job_role_id: form.jobRoleId } : {}),
    repeat_days: form.repeatDays,
    due_in_days: dueInDays(form.dueDate, form.today),
  }
}

/**
 * A stored payload read safely, or null when it is not one this version can use (no object, another `v`, no title). A server turns an empty string into null, so every text
 * field may come back null and is read as empty.
 */
export function readTemplatePayload(raw: unknown): TemplatePayload | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null
  const stored = raw as Record<string, unknown>
  if (stored.v !== 1) return null
  const title = asText(stored.title).trim()
  if (!title) return null
  const departmentId = asText(stored.department_id).trim()
  const jobRoleId = asText(stored.job_role_id).trim()
  return {
    v: 1,
    title,
    description: asText(stored.description),
    priority: asText(stored.priority).trim(),
    kra: asText(stored.kra),
    kpa: asText(stored.kpa),
    observation_point: asText(stored.observation_point),
    ...(departmentId ? { department_id: departmentId } : {}),
    ...(jobRoleId ? { job_role_id: jobRoleId } : {}),
    repeat_days: wholeNumber(stored.repeat_days, 1, 14),
    due_in_days: wholeNumber(stored.due_in_days, 0, MAX_DUE_DAYS),
  }
}

/** What applying a template changes in the form. There is no person in it: it has no field for an assignee or an observer. */
export interface TemplateFill {
  title: string
  description: string
  /** Only when it is a level the organisation offers; otherwise the form keeps the priority it has. */
  priority?: string
  kra: string
  kpa: string
  observation: string
  /** Only when the template had a due date. */
  dueDate?: string
  /** The interval to switch repeating on with; undefined leaves repeating as it is. */
  repeatDays?: number
  /** Department and job role (either may be empty), only when the form has none yet and no person: choosing them would clear the people already picked. */
  place?: { departmentId: string; jobRoleId: string }
  /** What was left out, for a sentence under the bar. */
  notes: string[]
}

/** The note when a template asked to repeat and the form cannot: `blocker` is the form's own sentence for why (lib/task/create-repeat.ts). */
export function repeatLeftOffNote(blocker: string): string {
  return `Repeat was left off. ${blocker}`
}

export function planTemplateFill(payload: TemplatePayload, form: {
  today: Date
  /** The keys of the priorities the organisation offers. */
  priorityKeys: string[]
  /** Why repeating is not available right now (a project, a customer, dependencies), or '' when it is. */
  repeatBlocker: string
  /** Whether the form already has a department, a job role, an assignee or an observer: picking a department or role would clear the people already chosen. */
  hasPlaceOrPeople: boolean
}): TemplateFill {
  const notes: string[] = []
  const fill: TemplateFill = {
    title: payload.title,
    description: payload.description,
    kra: payload.kra,
    kpa: payload.kpa,
    observation: payload.observation_point,
    notes,
  }
  if (payload.priority) {
    if (form.priorityKeys.includes(payload.priority)) fill.priority = payload.priority
    else notes.push('Its priority is no longer offered, so the priority was left as it is.')
  }
  if (payload.due_in_days !== null) fill.dueDate = dayAfterToday(payload.due_in_days, form.today)
  if (payload.repeat_days !== null) {
    if (form.repeatBlocker) notes.push(repeatLeftOffNote(form.repeatBlocker))
    else fill.repeatDays = payload.repeat_days
  }
  if ((payload.department_id || payload.job_role_id) && !form.hasPlaceOrPeople) {
    fill.place = { departmentId: payload.department_id ?? '', jobRoleId: payload.job_role_id ?? '' }
  }
  return fill
}

/**
 * Where a template's department and job role are in the form's directory (department name -> its job roles), or null when this organisation no longer has them.
 * The job role is the more exact answer and gives the department with it; a department alone is found by the id its job roles carry.
 */
export function resolvePlace(
  place: { departmentId: string; jobRoleId: string },
  directory: Record<string, Array<{ id: string; departmentId?: string }>>,
): { departmentName: string; jobRoleId: string } | null {
  if (place.jobRoleId) {
    for (const [departmentName, roles] of Object.entries(directory)) {
      const role = roles.find((candidate) => candidate.id === place.jobRoleId)
      if (role) return { departmentName, jobRoleId: role.id }
    }
  }
  if (place.departmentId) {
    for (const [departmentName, roles] of Object.entries(directory)) {
      if (roles[0]?.departmentId === place.departmentId) return { departmentName, jobRoleId: '' }
    }
  }
  return null
}

/** The sentence for a template name that cannot be saved, or '' when it can. */
export function templateNameProblem(name: string): string {
  const text = name.trim()
  if (!text) return 'Give the template a name.'
  if (text.length > 191) return 'The name can have at most 191 characters.'
  return ''
}
