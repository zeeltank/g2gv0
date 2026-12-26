import assert from 'node:assert/strict'
import { failure, type Call } from './my-talent-kit'

/**
 * Test support for the bulk-action tests (assign recruiter, tags, e-mail on Talent > Recruitment > Candidates): fixtures in the shapes of
 * hp_erp Docs/talent-management/BULK-ACTIONS-CONTRACT.md, and a small stand-in for the back end that answers the way the server does (`{ status: 1, message, data }`;
 * 403 for a caller who may not; a 422 that is ONE sentence with no field name; the application list carrying `recruiter_id`, `recruiter_name` and `tags`).
 * It is a fixture, not a copy of the controller: the real one has its own tests. NOTHING IS EVER SENT: the stand-in only records what it was asked to send, and
 * every address is on the reserved `.invalid` domain. Imported only by tests.
 */

export type { Call }

/**
 * Asserts that a lookup found nothing. A plain boolean on purpose: a failed `assert.equal(node, null)` would try to print the whole DOM graph of the node and
 * run the test process out of memory, which reports a crash instead of the one line that says what was wrong.
 */
export function absent(found: unknown, message?: string) {
  assert.ok(found === null || found === undefined, message)
}

/** Ids are four digits on purpose: a screen that wrote one into the page would be easy to spot in its text. */
export interface AppRow {
  id: number
  job_id: number
  first_name: string
  last_name: string
  email: string
  mobile: string
  status: string
  created_at: string
  recruiter_id?: number | null
  recruiter_name?: string | null
  tags?: string[]
}

export const KAVYA: AppRow = { id: 5101, job_id: 3, first_name: 'Kavya', last_name: 'Iyer', email: 'kavya@candidates.invalid', mobile: '9000000001', status: 'Pending Review', created_at: '2026-12-01 10:00:00', recruiter_id: null, recruiter_name: null, tags: ['Strong fit', 'Hold'] }
export const RAVI: AppRow = { id: 5102, job_id: 3, first_name: 'Ravi', last_name: 'Menon', email: 'ravi@candidates.invalid', mobile: '9000000002', status: 'Pending Review', created_at: '2026-12-02 10:00:00', recruiter_id: 7041, recruiter_name: 'Asha Rao', tags: [] }
export const TARA: AppRow = { id: 5103, job_id: 3, first_name: 'Tara', last_name: 'Joshi', email: 'tara@candidates.invalid', mobile: '9000000003', status: 'Pending Review', created_at: '2026-12-03 10:00:00', recruiter_id: null, recruiter_name: null, tags: ['Strong fit'] }
/** A candidate who gave no e-mail address. */
export const NOMAIL: AppRow = { id: 5104, job_id: 3, first_name: 'Nila', last_name: 'Verma', email: '', mobile: '9000000004', status: 'Pending Review', created_at: '2026-12-04 10:00:00', recruiter_id: null, recruiter_name: null, tags: [] }

export const ROSTER = [
  { user_id: 7041, name: 'Asha Rao', role: 'Recruiter' },
  { user_id: 7042, name: 'Meera Shah', role: 'HR Manager' },
]

export const TAGS_IN_USE = [
  { tag: 'Strong fit', count: 4 },
  { tag: 'Hold', count: 2 },
]

/** Created the job posting: on a server that has no assignments yet, the screen prints this person as every candidate's recruiter. */
export const JOB_CREATOR = { id: 4000, name: 'Hema Rao' }

export const NOT_ALLOWED = 'You do not have permission to perform this action.'
export const MAIL_GATE_REASON = 'E-mail is turned off for this organisation.'

const envelope = (data: unknown, message = 'Success', status = 200) => ({ __status: status, status: 1, message, data })

interface Options {
  applications?: AppRow[]
  /** False leaves `recruiter_id`, `recruiter_name` and `tags` out of the application rows, as a server that has not been given the columns does. */
  withFields?: boolean
  mailOpen?: boolean
  /** False answers 403 to every bulk write and to the two lists, as a caller without the right is answered. */
  canWrite?: boolean
}

export function fakeBulkBackend(options: Options = {}) {
  const state = {
    applications: (options.applications ?? [KAVYA, RAVI, TARA]).map((row) => ({ ...row, tags: [...(row.tags ?? [])] })),
    withFields: options.withFields ?? true,
    mailOpen: options.mailOpen ?? true,
    canWrite: options.canWrite ?? true,
    /** What the stand-in was asked to send: never sent anywhere. */
    mails: [] as Array<{ application_id: number; subject: string; body: string }>,
    /** The e-mail batches it remembers (the server keeps them for 24 hours): the same reference with the same message is answered from here and mails nothing. */
    batches: new Map<string, { fingerprint: string; answer: Record<string, unknown> }>(),
  }

  const rowOf = (row: AppRow) => {
    if (state.withFields) return { ...row, tags: [...(row.tags ?? [])] }
    const { recruiter_id: _id, recruiter_name: _name, tags: _tags, ...plain } = row
    void _id
    void _name
    void _tags
    return plain
  }
  const kanbanOf = (row: AppRow) => ({
    candidate_id: row.id,
    first_name: row.first_name,
    last_name: row.last_name,
    email: row.email,
    mobile: row.mobile,
    status: row.status,
    stage: 'Applied',
    job_id: row.job_id,
    position: 'Mathematics Teacher',
    created_at: row.created_at,
  })

  const idsOf = (body: unknown): number[] => ((body as { application_ids?: number[] })?.application_ids ?? []).map(Number)

  function respond(call: Call): unknown {
    const { method, path } = call
    const body = (call.body ?? {}) as Record<string, unknown>

    if (method === 'GET' && path.endsWith('/job-postings')) return { status: 1, data: [{ id: 3, title: 'Mathematics Teacher', department_id: 1, location: 'Surat', employment_type: 'Full-time', positions: 1, status: 'Active', created_by: JOB_CREATOR.id }] }
    // The people the screen can name by user id: the job's creator, who is what a server without assignments shows as the recruiter.
    if (method === 'GET' && path.endsWith('/interview-panel/users')) return { status: true, data: [{ id: JOB_CREATOR.id, name: JOB_CREATOR.name }] }
    if (method === 'GET' && path.endsWith('/job-applications')) return { status: 1, data: state.applications.map(rowOf) }
    if (method === 'GET' && path.endsWith('/candidate')) return { success: true, data: state.applications.map(kanbanOf), stage_counts: { Applied: state.applications.length, Screened: 0, Assessment: 0, Interview: 0, Offer: 0, Hired: 0 }, total: state.applications.length }

    if (method === 'GET' && path.endsWith('/talent/recruiters')) return state.canWrite ? envelope(ROSTER) : failure(403, NOT_ALLOWED)
    if (method === 'GET' && path.endsWith('/talent/application-tags')) return state.canWrite ? envelope(TAGS_IN_USE) : failure(403, NOT_ALLOWED)

    if (method === 'GET' && path.includes('/talent/applications/bulk/email/')) {
      if (!state.canWrite) return failure(403, NOT_ALLOWED)
      const known = state.batches.get(decodeURIComponent(path.slice(path.lastIndexOf('/') + 1)))
      return known ? envelope({ ...known.answer, replayed: false, state: 'finished' }) : failure(404, 'No batch with this reference was found. A batch is kept for 24 hours.')
    }

    if (method !== 'POST' || !path.includes('/talent/applications/bulk/')) return undefined
    if (!state.canWrite) return failure(403, NOT_ALLOWED)
    const ids = idsOf(body)
    const known = (id: number) => state.applications.find((row) => row.id === id)

    if (path.endsWith('/bulk/recruiter')) {
      const wanted = body.recruiter_id
      const person = wanted === null ? null : ROSTER.find((candidate) => candidate.user_id === wanted)
      if (wanted !== null && !person) return failure(422, 'Choose an active Recruiter or HR Manager from your hiring team.')
      const skipped = ids.filter((id) => !known(id)).map((id) => ({ application_id: id, reason: 'Candidate not found.' }))
      let updated = 0
      for (const id of ids) {
        const row = known(id)
        if (!row) continue
        row.recruiter_id = person ? person.user_id : null
        row.recruiter_name = person ? person.name : null
        updated += 1
      }
      return envelope({ updated, skipped }, 'Recruiter updated.')
    }

    if (path.endsWith('/bulk/tags')) {
      const add = (body.add as string[] | undefined) ?? []
      const remove = (body.remove as string[] | undefined) ?? []
      const skipped: Array<{ application_id: number; reason: string }> = []
      let updated = 0
      for (const id of ids) {
        const row = known(id)
        if (!row) {
          skipped.push({ application_id: id, reason: 'Candidate not found.' })
          continue
        }
        const tags = row.tags ?? []
        const kept = tags.filter((tag) => !remove.some((gone) => gone.toLowerCase() === tag.toLowerCase()))
        const fresh = add.filter((tag) => !kept.some((have) => have.toLowerCase() === tag.toLowerCase()))
        if (kept.length + fresh.length > 10) {
          skipped.push({ application_id: id, reason: 'This candidate already has the most tags allowed.' })
          continue
        }
        row.tags = [...kept, ...fresh]
        updated += 1
      }
      return envelope({ updated, skipped }, 'Tags updated.')
    }

    if (path.endsWith('/bulk/email')) {
      const subject = String(body.subject ?? '')
      const text = String(body.body ?? '')
      const batchId = typeof body.batch_id === 'string' && body.batch_id !== '' ? body.batch_id : null
      const fingerprint = JSON.stringify([ids, subject, text])
      const remembered = batchId ? state.batches.get(batchId) : undefined
      if (remembered) {
        if (remembered.fingerprint !== fingerprint) return failure(409, 'This reference was already used for a different e-mail. Please close this window and try again.')
        return envelope({ ...remembered.answer, replayed: true }, 'This batch had already been processed, so nothing was sent again.')
      }
      const unknown = Array.from(new Set(Array.from(`${subject} ${text}`.matchAll(/\{([A-Za-z0-9_]+)\}/g)).map((match) => match[1]))).filter((name) => !['candidate_name', 'position', 'company_name'].includes(name))
      if (unknown.length > 0) return failure(422, `These details are not known: ${unknown.map((name) => `{${name}}`).join(', ')}. You can use {candidate_name}, {position} and {company_name}.`)
      const results = ids.map((id) => {
        const row = known(id)
        if (!row) return { application_id: id, name: 'Unknown candidate', result: 'not_sent', reason: 'Candidate not found.' }
        const name = `${row.first_name} ${row.last_name}`
        if (!state.mailOpen) return { application_id: id, name, result: 'not_sent', reason: MAIL_GATE_REASON }
        if (!row.email) return { application_id: id, name, result: 'not_sent', reason: 'No valid e-mail address.' }
        state.mails.push({ application_id: id, subject, body: text })
        return { application_id: id, name, result: 'sent', reason: null }
      })
      const tally = (kind: string) => results.filter((row) => row.result === kind).length
      const answer = { batch_id: batchId ?? 'batch-0001', counts: { sent: tally('sent'), not_sent: tally('not_sent'), failed: tally('failed') }, mail_open: state.mailOpen, results, logged: true, replayed: false, not_attempted: [] }
      if (batchId) state.batches.set(batchId, { fingerprint, answer })
      return envelope(answer, 'Done.')
    }

    return failure(404, `No such route: ${method} ${path}`)
  }

  return { state, respond }
}

export type Backend = ReturnType<typeof fakeBulkBackend>

/** A held request: the test releases it when it wants the answer to arrive. */
export function hold(releases: Array<() => void>) {
  let release!: () => void
  const promise = new Promise<void>((resolve) => {
    release = resolve
  })
  releases.push(release)
  return { promise, release }
}

/* ------------------------------------------------------------------ *
 * What a person does on the open screen, in their words
 * ------------------------------------------------------------------ */

export type Screen = Awaited<ReturnType<typeof import('./my-talent-kit').myTalentScreen>>

export async function helpers(screen: Screen) {
  const { textOf, typeInto } = await import('../fields/dom-helpers')
  const { k } = screen
  const text = () => textOf(k.w.document.body)
  const buttons = () => k.all('button')
  const button = (label: string) => buttons().find((candidate) => textOf(candidate) === label)
  const inAlert = (label: string) => k.all('[role="alertdialog"] button').find((candidate) => textOf(candidate) === label)
  const labelled = (label: string) => {
    const found = k.all('label').find((candidate) => textOf(candidate) === label) as HTMLLabelElement | undefined
    return found ? k.one(`[id="${found.htmlFor}"]`) : null
  }
  const calls = (method: string, suffix: string) => screen.calls.filter((call) => call.method === method && call.path.endsWith(suffix))
  const writes = () => screen.calls.filter((call) => call.method !== 'GET')

  const press = async (label: string, wait = 60) => {
    const found = button(label)
    if (!found) throw new Error(`There is no "${label}" button on the page: ${text().slice(0, 400)}`)
    await k.click(found)
    await k.tick(wait)
  }
  const pressInAlert = async (label: string, wait = 60) => {
    const found = inAlert(label)
    if (!found) throw new Error(`There is no "${label}" button in the confirm: ${textOf(k.one('[role="alertdialog"]')).slice(0, 400)}`)
    await k.click(found)
    await k.tick(wait)
  }
  /**
   * The selector with this name. The filter row names its dropdowns by their label ("Job", "Stage", "Source", "Recruiter") and a bulk dialog has a "Recruiter" of its own, so when a dialog is open
   * the one inside it is meant (the row behind a modal cannot be reached by a person either); with no dialog open it is the first one on the page.
   */
  const selectorNamed = (selector: string) => {
    const named = k.all('button[role="combobox"]').filter((candidate) => candidate.getAttribute('aria-label') === selector)
    return named.find((candidate) => candidate.closest('[role="dialog"], [role="alertdialog"]')) ?? named[0]
  }
  /** Opens the selector with this name and picks the option with this label, the way a pointer does. */
  const choose = async (selector: string, option: string) => {
    const trigger = selectorNamed(selector)
    if (!trigger) throw new Error(`There is no "${selector}" selector on the page.`)
    await k.click(trigger)
    await k.tick(20)
    const found = k.all('[role="option"]').find((candidate) => textOf(candidate) === option)
    if (!found) throw new Error(`"${option}" is not offered: ${k.all('[role="option"]').map((candidate) => textOf(candidate)).join(' | ')}`)
    await k.act(async () => {
      found.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true }))
    })
    await k.tick(220) // the closed list stays in the page for 150 ms (its exit animation)
  }
  const optionsOf = async (selector: string) => {
    const trigger = selectorNamed(selector)
    if (!trigger) throw new Error(`There is no "${selector}" selector on the page.`)
    await k.click(trigger)
    await k.tick(20)
    const labels = k.all('[role="option"]').map((candidate) => textOf(candidate))
    await k.click(trigger)
    await k.tick(220)
    return labels
  }

  /**
   * The "More filters" popover of the filter row: opened if it is not open yet. The fields in it are native controls (a label above each), not the app's own selector, so they are driven here
   * the way `lib/dashboard-kit/filter-row.test.tsx` drives them: the box's own value setter, then a `change` event.
   */
  const morePopover = async () => {
    const open = () => k.one('[aria-label="More filters"][role="dialog"]')
    if (open()) return open()!
    const trigger = k.all('button').find((candidate) => (candidate.getAttribute('aria-label') ?? '').startsWith('More filters'))
    if (!trigger) throw new Error('There is no "More filters" button on the page.')
    await k.click(trigger)
    await k.tick(20)
    const popover = open()
    if (!popover) throw new Error('"More filters" did not open.')
    return popover
  }
  const moreBox = async (field: string) => {
    const popover = await morePopover()
    const label = Array.from(popover.querySelectorAll('label')).find((candidate) => textOf(candidate) === field)
    const box = label ? popover.querySelector(`[id="${(label as HTMLLabelElement).htmlFor}"]`) : null
    if (!box) throw new Error(`There is no "${field}" field in More filters: ${textOf(popover).slice(0, 300)}`)
    return box as HTMLSelectElement
  }
  /** The names of the fields in "More filters", in the order drawn. */
  const moreFieldNames = async () => Array.from((await morePopover()).querySelectorAll('label')).map((label) => textOf(label))
  /** The choices of a "More filters" dropdown, "All" first. */
  const optionsOfMore = async (field: string) => Array.from((await moreBox(field)).options).map((option) => textOf(option))
  /** The choice a "More filters" dropdown shows now. */
  const moreValue = async (field: string) => textOf((await moreBox(field)).selectedOptions[0])
  /** Picks the choice with this label in a "More filters" dropdown, and leaves the popover open (it is closed by pressing "More filters" again, or Escape). */
  const chooseMore = async (field: string, option: string) => {
    const box = await moreBox(field)
    const found = Array.from(box.options).find((candidate) => textOf(candidate) === option)
    if (!found) throw new Error(`"${option}" is not offered by ${field}: ${Array.from(box.options).map((candidate) => textOf(candidate)).join(' | ')}`)
    await k.act(async () => {
      Object.getOwnPropertyDescriptor(k.w.HTMLSelectElement.prototype, 'value')!.set!.call(box, found.value)
      box.dispatchEvent(new k.w.Event('change', { bubbles: true }))
    })
    await k.tick(20)
  }
  /** Closes the "More filters" popover, if it is open. */
  const closeMore = async () => {
    if (!k.one('[aria-label="More filters"][role="dialog"]')) return
    const trigger = k.all('button').find((candidate) => (candidate.getAttribute('aria-label') ?? '').startsWith('More filters'))
    if (trigger) await k.click(trigger)
    await k.tick(220)
  }

  /** The whole field a box belongs to: the nearest ancestor with a label of its own. A sentence is "beside" a box when this contains it. */
  const fieldOf = (control: Element | null): Element | null => {
    for (let node = control?.parentElement ?? null; node; node = node.parentElement) {
      if (Array.from(node.children).some((child) => child.tagName === 'LABEL')) return node
    }
    return null
  }
  /** True when the sentence is printed inside the field of this box. A plain boolean: a failed assert.equal on two DOM nodes would try to print both and run out of memory. */
  const besideBox = (sentence: Element | undefined | null, control: Element | null) => Boolean(sentence && fieldOf(control)?.contains(sentence))

  return {
    text,
    fieldOf,
    besideBox,
    button,
    inAlert,
    labelled,
    calls,
    writes,
    press,
    pressInAlert,
    choose,
    optionsOf,
    chooseMore,
    moreFieldNames,
    optionsOfMore,
    moreValue,
    closeMore,
    textOf,
    dialog: () => k.one('[role="dialog"]'),
    alertDialog: () => k.one('[role="alertdialog"]'),
    /** Types into a box the way a person does. */
    type: (element: Element, value: string) => typeInto(k, element, value),
  }
}

export type Ui = Awaited<ReturnType<typeof helpers>>

/* ------------------------------------------------------------------ *
 * A dialog on its own, and the whole screen
 * ------------------------------------------------------------------ */

export interface Ticked {
  id: string
  name: string
  tags: string[]
}

/** A ticked candidate, or `n` of them, named in words. */
export const ticked = (...rows: AppRow[]): Ticked[] => rows.map((row) => ({ id: String(row.id), name: `${row.first_name} ${row.last_name}`, tags: [...(row.tags ?? [])] }))
export const many = (count: number): Ticked[] => Array.from({ length: count }, (_, index) => ({ id: String(8000 + index), name: `Candidate ${index + 1}`, tags: [] }))

type DialogKind = 'recruiter' | 'tags' | 'email'

export async function mountDialog(
  kind: DialogKind,
  candidates: Ticked[],
  options: { backend?: Backend; respond?: (call: Call) => unknown | Promise<unknown>; settle?: number } = {},
) {
  const { myTalentScreen } = await import('./my-talent-kit')
  const backend = options.backend ?? fakeBulkBackend()
  const screen = await myTalentScreen({
    role: 'recruiter',
    respond: async (call) => {
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  const closed = { count: 0 }
  const onClose = () => {
    closed.count += 1
  }
  const parts =
    kind === 'recruiter'
      ? (await import('../../components/domain/talent/recruitment/bulk-recruiter-dialog')).BulkRecruiterDialog
      : kind === 'tags'
        ? (await import('../../components/domain/talent/recruitment/bulk-tag-dialog')).BulkTagDialog
        : (await import('../../components/domain/talent/recruitment/bulk-email-dialog')).BulkEmailDialog
  await screen.mount(screen.k.h(parts, { candidates, onClose }), options.settle ?? 80, 'recruiter')
  return { screen, backend, k: screen.k, ui: await helpers(screen), closed }
}

/** The real Recruitment screen on the Candidates tab (opened with `?tab=candidates`: the screen's own first tab is Requisitions), in the table view, with only `fetch` replaced. */
export async function mountScreen(options: { backend?: Backend; respond?: (call: Call) => unknown | Promise<unknown>; settle?: number } = {}) {
  const { myTalentScreen } = await import('./my-talent-kit')
  const backend = options.backend ?? fakeBulkBackend()
  const screen = await myTalentScreen({
    role: 'administrator',
    pathname: '/module/talent-management/recruitment',
    search: 'tab=candidates',
    respond: async (call) => {
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  const { RecruitmentCenter } = await import('../../components/domain/talent/recruitment/recruitment-center')
  await screen.mount(screen.k.h(RecruitmentCenter, null), options.settle ?? 150, 'administrator')
  const ui = await helpers(screen)
  return { screen, backend, k: screen.k, ui }
}
