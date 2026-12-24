/**
 * What the owners' editor decides without drawing anything: the form's shape, how it becomes a request, what is checked before one is sent, which status changes it offers and what each
 * one says in its confirmation. Pure functions, tested without a browser (`editor.test.ts`).
 *
 * The server is the judge of everything here (CONTRACT.md sections 3 and 4): it enforces the lengths, the transitions and the revision. These rules exist so that the form can say what is
 * wrong before it sends, and so that it only offers what the server will accept. A rule that is here and not on the server would be a rule the server does not have, so every limit below is
 * one the contract states.
 */
import { isValidVersion } from './version'
import type {
  CreateReleaseInput,
  DocInput,
  LineInput,
  LineKind,
  ModuleOption,
  ReleaseDetailWithDocs,
  ReleaseStatus,
  UpdateReleaseInput,
} from '@/services/releases/types'

/** The lengths and counts the server enforces. The live database does not enforce lengths, so the server does it in code, and so does this form. */
export const LIMITS = {
  title: 160,
  summary: 500,
  reason: 255,
  lineTitle: 200,
  detail: 600,
  adminAction: 255,
  refs: 255,
  docTitle: 200,
  docBody: 200_000,
  lines: 300,
  docs: 80,
} as const

export interface LineDraft {
  /** Only for React and for moving the row: never sent. */
  key: string
  id: number | null
  kind: LineKind
  /** A module link, or '' for "no module". */
  module_link: string
  title: string
  detail: string
  admin_action: string
  refs: string
}

export interface DocDraft {
  key: string
  id: number | null
  /** The address of a doc that exists. It is sent back so that renaming a doc does not change its address. A new doc has none and the server makes one from the title. */
  slug: string | null
  title: string
  module_link: string
  body: string
}

export interface ReleaseDraft {
  version: string
  title: string
  summary: string
  /** `YYYY-MM-DD`, or ''. */
  release_date: string
  items: LineDraft[]
  docs: DocDraft[]
}

let counter = 0
const newKey = (prefix: string): string => `${prefix}-new-${(counter += 1)}`

export const blankLine = (kind: LineKind = 'new'): LineDraft => ({ key: newKey('line'), id: null, kind, module_link: '', title: '', detail: '', admin_action: '', refs: '' })

export const blankDoc = (): DocDraft => ({ key: newKey('doc'), id: null, slug: null, title: '', module_link: '', body: '' })

export const blankDraft = (version = ''): ReleaseDraft => ({ version, title: '', summary: '', release_date: '', items: [], docs: [] })

/** The form's starting values from a release read with its doc bodies. */
export function draftOf(release: ReleaseDetailWithDocs): ReleaseDraft {
  return {
    version: release.version,
    title: release.title,
    summary: release.summary ?? '',
    release_date: release.release_date ?? '',
    items: release.items.map((line) => ({
      key: `line-${line.id}`,
      id: line.id,
      kind: line.kind,
      module_link: line.module_link ?? '',
      title: line.title,
      detail: line.detail ?? '',
      admin_action: line.admin_action ?? '',
      refs: line.refs ?? '',
    })),
    docs: release.docs.map((doc) => ({
      key: `doc-${doc.id}`,
      id: doc.id,
      slug: doc.slug,
      title: doc.title,
      module_link: doc.module_link ?? '',
      body: doc.body,
    })),
  }
}

// ── Pull request numbers ────────────────────────────────────────────────────────────────────

const REF = /^(hp_erp|g2gv0)#[0-9]{1,6}$/

/** Pull request numbers as the server stores them: separated by single spaces, none twice. People type commas and line breaks too. */
export function normaliseRefs(text: string): string {
  return [...new Set(text.split(/[\s,;]+/).filter(Boolean))].join(' ')
}

/** The entries of a pull-request field that are not written like `hp_erp#677` or `g2gv0#472`. */
export const badRefs = (text: string): string[] => normaliseRefs(text).split(' ').filter((ref) => ref !== '' && !REF.test(ref))

// ── Draft to request ────────────────────────────────────────────────────────────────────────

const orNull = (text: string): string | null => (text.trim() === '' ? null : text.trim())

export function lineInput(line: LineDraft): LineInput {
  return {
    ...(line.id === null ? {} : { id: line.id }),
    kind: line.kind,
    module_link: orNull(line.module_link),
    title: line.title.trim(),
    detail: orNull(line.detail),
    admin_action: orNull(line.admin_action),
    refs: orNull(normaliseRefs(line.refs)),
  }
}

export function docInput(doc: DocDraft): DocInput {
  return {
    ...(doc.id === null ? {} : { id: doc.id }),
    ...(doc.slug === null ? {} : { slug: doc.slug }),
    title: doc.title.trim(),
    module_link: orNull(doc.module_link),
    body: doc.body,
  }
}

const sameJson = (a: unknown, b: unknown): boolean => JSON.stringify(a) === JSON.stringify(b)

/** Whether the form differs from what it was opened with. Keys and the spaces around text do not count. */
export function isDirty(now: ReleaseDraft, opened: ReleaseDraft): boolean {
  const flat = (draft: ReleaseDraft) => ({
    version: draft.version.trim(),
    title: draft.title.trim(),
    summary: draft.summary.trim(),
    release_date: draft.release_date,
    items: draft.items.map(lineInput),
    docs: draft.docs.map(docInput),
  })

  return !sameJson(flat(now), flat(opened))
}

/**
 * The request that saves the form. `items` and `docs` are the full new lists when they changed and are left out when they did not (the server reads "absent" as "unchanged"), so a
 * change to the title does not rewrite every doc. `version` is sent only when it changed, because a published release may not be renumbered.
 */
export function updateInput(rev: number, now: ReleaseDraft, opened: ReleaseDraft): UpdateReleaseInput {
  const items = now.items.map(lineInput)
  const docs = now.docs.map(docInput)

  return {
    rev,
    ...(now.version.trim() === opened.version.trim() ? {} : { version: now.version.trim() }),
    title: now.title.trim(),
    summary: orNull(now.summary),
    release_date: orNull(now.release_date),
    ...(sameJson(items, opened.items.map(lineInput)) ? {} : { items }),
    ...(sameJson(docs, opened.docs.map(docInput)) ? {} : { docs }),
  }
}

export function createInput(draft: ReleaseDraft, copyDocsFrom: string): CreateReleaseInput {
  return {
    version: draft.version.trim(),
    title: draft.title.trim(),
    summary: orNull(draft.summary),
    release_date: orNull(draft.release_date),
    ...(copyDocsFrom ? { copy_docs_from: copyDocsFrom } : {}),
  }
}

// ── Rows that fold ──────────────────────────────────────────────────────────────────────────

/**
 * What a folded change still holds, in words: "Detail, action". A change shows its type, module and title on one line and keeps the detail, the action for administrators and the
 * pull requests behind "Details"; this is the short note on the folded row that says there is something behind it, so folding never hides text without saying so.
 */
export function rowCue(line: Pick<LineDraft, 'detail' | 'admin_action' | 'refs'>): string | null {
  const held = [line.detail.trim() && 'detail', line.admin_action.trim() && 'action', line.refs.trim() && 'pull requests'].filter(Boolean) as string[]

  return held.length > 0 ? `${held[0][0].toUpperCase()}${held[0].slice(1)}${held.slice(1).map((word) => `, ${word}`).join('')}` : null
}

/**
 * Which of a row's two move buttons the keyboard goes to after the row moved to position `to` of `count`. The one that was pressed, so that pressing it again keeps moving the row, until
 * the row has reached the end it was heading for: that button is then disabled, a disabled button cannot keep the keyboard, and the other one is the one that still works.
 */
export function buttonAfterMove(direction: -1 | 1, to: number, count: number): 'up' | 'down' {
  const reachedTheEnd = direction === -1 ? to <= 0 : to >= count - 1

  if (direction === -1) return reachedTheEnd ? 'down' : 'up'

  return reachedTheEnd ? 'up' : 'down'
}

/** The fields of a row that a folded row does not show: where an error has to open the row to be seen. */
const FOLDED_FIELDS: Record<'items' | 'docs', readonly string[]> = { items: ['detail', 'admin_action', 'refs'], docs: ['body'] }

/** The positions of the rows of `list` that have an error in a field their folded form hides. The editor opens those rows by itself. */
export function rowsWithHiddenErrors(errors: FieldErrors, list: 'items' | 'docs'): number[] {
  const found = new Set<number>()

  for (const path of Object.keys(errors)) {
    const match = /^(items|docs)\.(\d+)\.([a-z_]+)$/.exec(path)

    if (match && match[1] === list && FOLDED_FIELDS[list].includes(match[3])) found.add(Number(match[2]))
  }

  return [...found].sort((a, b) => a - b)
}

// ── Checks before sending ───────────────────────────────────────────────────────────────────

/** Messages by the path of the field they are about: "title", "items.2.refs", "docs.0.body". The server's own field errors use the same paths. */
export type FieldErrors = Record<string, string>

/** The server's `{field: [messages]}` as the first message of each field. */
export function firstMessages(errors: Record<string, string[]> | null | undefined): FieldErrors {
  const out: FieldErrors = {}

  for (const [path, messages] of Object.entries(errors ?? {})) {
    if (messages[0]) out[path] = messages[0]
  }

  return out
}

const tooLong = (what: string, max: number) => `${what} can be at most ${max.toLocaleString('en-GB')} characters`

/** What is wrong with the details alone, for a release that is being created. */
export function checkDetails(draft: ReleaseDraft): FieldErrors {
  const errors: FieldErrors = {}
  const version = draft.version.trim()

  if (!isValidVersion(version)) errors.version = 'Write the version as three numbers with dots, for example 1.2.0'
  if (draft.title.trim() === '') errors.title = 'Give the release a title'
  else if (draft.title.trim().length > LIMITS.title) errors.title = tooLong('The title', LIMITS.title)
  if (draft.summary.trim().length > LIMITS.summary) errors.summary = tooLong('The summary', LIMITS.summary)
  if (draft.release_date !== '' && !/^\d{4}-\d{2}-\d{2}$/.test(draft.release_date)) errors.release_date = 'Pick a date'

  return errors
}

/** What is wrong with the whole form: the details, every change and every doc. */
export function checkDraft(draft: ReleaseDraft): FieldErrors {
  const errors = checkDetails(draft)

  if (draft.items.length > LIMITS.lines) errors.items = `A release can list at most ${LIMITS.lines} changes`
  if (draft.docs.length > LIMITS.docs) errors.docs = `A release can have at most ${LIMITS.docs} docs`

  draft.items.forEach((line, index) => {
    const at = `items.${index}`

    if (line.title.trim() === '') errors[`${at}.title`] = 'Say what changed'
    else if (line.title.trim().length > LIMITS.lineTitle) errors[`${at}.title`] = tooLong('The title', LIMITS.lineTitle)
    if (line.detail.trim().length > LIMITS.detail) errors[`${at}.detail`] = tooLong('The detail', LIMITS.detail)
    if (line.admin_action.trim().length > LIMITS.adminAction) errors[`${at}.admin_action`] = tooLong('The action', LIMITS.adminAction)
    if (normaliseRefs(line.refs).length > LIMITS.refs) errors[`${at}.refs`] = tooLong('The pull requests', LIMITS.refs)
    else if (badRefs(line.refs).length > 0) errors[`${at}.refs`] = 'Write pull requests like hp_erp#677 or g2gv0#472'
  })

  draft.docs.forEach((doc, index) => {
    const at = `docs.${index}`

    if (doc.title.trim() === '') errors[`${at}.title`] = 'Give the doc a title'
    else if (doc.title.trim().length > LIMITS.docTitle) errors[`${at}.title`] = tooLong('The title', LIMITS.docTitle)
    if (doc.body.trim() === '') errors[`${at}.body`] = 'Write the doc, or remove it'
    else if (doc.body.length > LIMITS.docBody) errors[`${at}.body`] = tooLong('The doc', LIMITS.docBody)
  })

  return errors
}

// ── Status changes ──────────────────────────────────────────────────────────────────────────

export type StatusAction = 'schedule' | 'publish' | 'unschedule' | 'withdraw' | 'restore' | 'delete'

export interface StatusActionSpec {
  action: StatusAction
  /** The status it moves to; null for deleting. */
  to: ReleaseStatus | null
  label: string
  /** Scheduling needs a release date (the server says so with a 422). */
  needsDate?: boolean
  /** Withdrawing needs a reason. */
  needsReason?: boolean
}

/** The changes the server allows from each status (CONTRACT.md section 3), and nothing else: the screen offers only what can happen. */
export function allowedActions(status: ReleaseStatus): StatusActionSpec[] {
  switch (status) {
    case 'draft':
      return [
        { action: 'schedule', to: 'upcoming', label: 'Schedule', needsDate: true },
        { action: 'publish', to: 'published', label: 'Publish' },
        { action: 'delete', to: null, label: 'Delete draft' },
      ]
    case 'upcoming':
      return [
        { action: 'unschedule', to: 'draft', label: 'Back to draft' },
        { action: 'publish', to: 'published', label: 'Publish' },
      ]
    case 'published':
      return [{ action: 'withdraw', to: 'withdrawn', label: 'Withdraw', needsReason: true }]
    case 'withdrawn':
      return [{ action: 'restore', to: 'published', label: 'Restore' }]
    default:
      return []
  }
}

export interface ConfirmCopy {
  title: string
  /** One sentence that says who will see the change. */
  sentence: string
  confirmLabel: string
  destructive: boolean
}

/** What a status change says before it is made. `date` is the day as the screen writes it ("12 Jan"). */
export function confirmCopy(action: StatusAction, version: string, date = ''): ConfirmCopy {
  switch (action) {
    case 'schedule':
      return {
        title: `Schedule ${version}?`,
        sentence: `Everyone who can open Releases will see ${version} under Upcoming${date ? `, planned for ${date}` : ''}.`,
        confirmLabel: 'Schedule',
        destructive: false,
      }
    case 'publish':
      return {
        title: `Publish ${version}?`,
        sentence: `Everyone who can open Releases will see ${version} as soon as you publish it.`,
        confirmLabel: 'Publish',
        destructive: false,
      }
    case 'unschedule':
      return {
        title: `Move ${version} back to draft?`,
        sentence: `Only platform owners will see ${version} until it is scheduled or published again.`,
        confirmLabel: 'Move to draft',
        destructive: false,
      }
    case 'withdraw':
      return {
        title: `Withdraw ${version}?`,
        sentence: `Only platform owners will see ${version} until you restore it. Say why, so the next person knows.`,
        confirmLabel: 'Withdraw',
        destructive: true,
      }
    case 'restore':
      return {
        title: `Restore ${version}?`,
        sentence: `${version} will be visible to everyone again, with its first publish date.`,
        confirmLabel: 'Restore',
        destructive: false,
      }
    default:
      return {
        title: `Delete draft ${version}?`,
        sentence: `The draft, its changes and its docs are deleted for good. Nobody else has seen it.`,
        confirmLabel: 'Delete draft',
        destructive: true,
      }
  }
}

/** What a status change says once it has been made, for the line under the bar. */
export const DONE_TEXT: Record<StatusAction, string> = {
  schedule: 'Scheduled, and shown under Upcoming',
  publish: 'Published, and visible to everyone',
  unschedule: 'Moved back to draft, and hidden from readers',
  withdraw: 'Withdrawn, and hidden from readers',
  restore: 'Restored, and visible to everyone again',
  delete: 'Draft deleted',
}

// ── Modules ─────────────────────────────────────────────────────────────────────────────────

/**
 * The modules a change or a doc can be filed under: the ones the server lists, plus any module the form already uses that the list no longer has (a retired module keeps its history,
 * so a line filed under it must still show it, not silently become "no module").
 */
export function moduleChoices(listed: readonly ModuleOption[], used: ReadonlyArray<{ link: string; label?: string | null }>): ModuleOption[] {
  const seen = new Set(listed.map((module) => module.link))
  const extra: ModuleOption[] = []

  for (const { link, label } of used) {
    if (link && !seen.has(link)) {
      seen.add(link)
      extra.push({ link, label: label || link })
    }
  }

  return [...listed, ...extra]
}
