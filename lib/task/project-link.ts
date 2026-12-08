/**
 * The project link of a task, as the calendar and the Assign Task form send and report it (Track F, 8 Dec 2026).
 *
 * The Calendar used to create a task and THEN link it to its project in a second request an Employee cannot make (403), and the modal swallowed that 403 into its green success banner.
 * Now the link rides in the same request as the task (`POST /my-tasks/quick`) or is its own write (`PUT /my-tasks/{id}/project`), and every refusal becomes a sentence that is shown in
 * the error colour. Everything here is pure, so each decision is tested without a browser or a server.
 */

const NO_REASON = 'the server did not say why'

/** The status code an ApiError (or any thrown object that carries one) holds, or null. */
export function statusOf(reason: unknown): number | null {
  const status = (reason as { status?: unknown } | null | undefined)?.status
  return typeof status === 'number' && Number.isFinite(status) ? status : null
}

function messageOf(reason: unknown): string {
  if (typeof reason === 'string') return reason
  const message = (reason as { message?: unknown } | null | undefined)?.message
  return typeof message === 'string' ? message : ''
}

/**
 * Why something was refused, in words that can sit after a colon: the server's own sentence without its final full stop.
 * The transport's stand-in for a body it could not read ("API Error: 500 ...") and a failed fetch are not advice, so they are named for what they are.
 */
export function reasonText(reason: unknown): string {
  const raw = messageOf(reason).trim()
  if (!raw) return NO_REASON
  if (/^API Error: \d{3}\b/.test(raw)) return 'the server had a problem'
  if (reason instanceof TypeError && /fetch|network/i.test(raw)) return 'the server could not be reached'
  return raw.replace(/[.\s]+$/, '') || NO_REASON
}

const capitalise = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1)
const endSentence = (text: string): string => (/[.!?]$/.test(text) ? text : `${text}.`)

/** A project or workstream id as a form holds it ('' = none) as the whole positive number the API wants; null for none; a throw for anything else. */
function toId(value: string | number | null | undefined, what: string): number | null {
  if (value === null || value === undefined || value === '') return null
  const id = typeof value === 'number' ? value : /^[1-9]\d*$/.test(value) ? Number(value) : Number.NaN
  if (!Number.isSafeInteger(id) || id < 1) throw new Error(`That ${what} could not be identified, so nothing was changed.`)
  return id
}

/**
 * The body of `PUT /my-tasks/{id}/project`. No project means null, which is the unlink, so an id that is not a number must stop HERE: sending it as null would take the task out of its
 * project instead of failing. A workstream cannot outlive its project.
 */
export function linkIds(
  projectId: string | number | null | undefined,
  workstreamId?: string | number | null,
): { project_id: number | null; workstream_id: number | null } {
  const project = toId(projectId, 'project')
  if (project === null) return { project_id: null, workstream_id: null }
  return { project_id: project, workstream_id: toId(workstreamId, 'workstream') }
}

/** The project fields that ride in the quick-add request: nothing at all when no project is chosen, so the request is exactly what it was before. */
export function quickAddProjectFields(
  projectId: string | number | null | undefined,
  workstreamId?: string | number | null,
): { project_id?: number; workstream_id?: number | null } {
  const ids = linkIds(projectId, workstreamId)
  return ids.project_id === null ? {} : { project_id: ids.project_id, workstream_id: ids.workstream_id }
}

/** Added after the sentence while the window stays open after a failed link, so the person knows Save will try the link again (and will not make the task twice). */
export const LINK_RETRY_HINT = 'Press Save to try the project again, or close this window and set the project from the task itself.'

/**
 * The task exists; the project link did not take. Says both, names the project and gives the server's reason.
 * `failed` of `total` is for a recurring series that made several tasks; `removing` is for taking a task OUT of a project.
 */
export function linkFailureSentence({ projectName, reason, failed = 1, total = 1, removing = false }: {
  projectName?: string | null
  reason: unknown
  failed?: number
  total?: number
  removing?: boolean
}): string {
  const name = projectName?.trim() || 'the project'
  const head = total <= 1 ? 'The task was' : failed >= total ? `The ${total} tasks were` : `${failed} of the ${total} tasks were`
  return `${head} saved but could not be ${removing ? 'taken out of' : 'put in'} ${name}: ${reasonText(reason)}.`
}

/** The task is in its project; only the dependencies on other tasks failed. */
export function dependencyFailureSentence({ projectName, reason }: { projectName?: string | null; reason: unknown }): string {
  const name = projectName?.trim() || 'the project'
  return `The task was saved and put in ${name}, but its dependencies could not be set: ${reasonText(reason)}. Add them from the task's Edit screen.`
}

/**
 * The sentence for a quick add that did not go through.
 * A 4xx is the server declining BEFORE it wrote anything, and says so ("The task was not created."). Anything else (a 500, a dropped connection) does not tell us, so the sentence does
 * not claim it either: it sends the person to My Tasks to look before they add it a second time.
 */
export function quickAddRefusal(reason: unknown): string {
  const status = statusOf(reason)
  const said = capitalise(endSentence(reasonText(reason)))
  if (status !== null && status >= 400 && status < 500) {
    return /not created\.?$/i.test(said) ? said : `${said} The task was not created.`
  }
  return `${said} It may not have been saved: check My Tasks before adding it again.`
}

/** What a parent screen is told beside a message when something went wrong after the task was saved. */
export interface SaveOutcome {
  linkFailed?: boolean
}

/** Green only for a success. A message that carries a failed link is an error, in the error colour and with the alert role. */
export function createdBanner(text: string, outcome?: SaveOutcome | null): { tone: 'success' | 'error'; text: string } {
  return { tone: outcome?.linkFailed ? 'error' : 'success', text }
}
