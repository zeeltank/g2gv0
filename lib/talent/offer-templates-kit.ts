import { failure, type Call } from './my-talent-kit'

/**
 * Test support for the offer letter template tests: fixtures in the shapes of hp_erp Docs/talent-management/OFFER-TEMPLATES-CONTRACT.md, and a small stand-in for
 * the back end that answers the way the controller does (`{ status: 1, message, data }`; 403 for a caller who may only read; 422 with per-field messages).
 * It is a fixture, not a copy of the controller: the real one has its own tests. Imported only by tests.
 */

export type { Call }

export interface TemplateRecord {
  id: number
  title: string
  body: string
  status: 'active' | 'archived'
  sort_order: number | null
  used_by_offers: number
  updated_at: string | null
  created_by_name: string | null
}

/** The single source of the contract's placeholder list (OfferLetterMarkup::PLACEHOLDERS). */
export const PLACEHOLDER_KEYS = [
  ['candidate_name', 'Candidate name', 'Asha Rao'],
  ['position', 'Position', 'Mathematics Teacher'],
  ['salary', 'Salary', '9,60,000 a year'],
  ['start_date', 'Start date', '4 Jan 2027'],
  ['deadline', 'Reply by', '20 Dec 2026'],
  ['offer_expires', 'Offer expires', '27 Dec 2026'],
  ['manager_name', 'Manager name', 'Meera Shah'],
  ['company_name', 'Company name', 'Future Varsity'],
  ['company_address', 'Company address', 'Surat'],
  ['company_phone', 'Company phone', '0261 000 0000'],
  ['company_email', 'Company email', 'hr@example.test'],
  ['company_website', 'Company website', 'example.test'],
  ['company_cin', 'Company registration number', 'U00000GJ2000PTC000000'],
  ['signer_name', 'Signer name', 'Priya Nair'],
  ['today', 'Today', '22 Dec 2026'],
  ['reference', 'Reference', 'OFF-2026-0001'],
] as const

export const PLACEHOLDERS = PLACEHOLDER_KEYS.map(([key, label, sample]) => ({ key, token: `{${key}}`, label, sample }))

/** Ids are four digits on purpose: a screen that wrote one into the page would be easy to spot in its text. */
export const TEACHER: TemplateRecord = {
  id: 7031,
  title: 'Teacher offer letter',
  body: '# Offer of employment\n\nDear {candidate_name},\n\nWe are pleased to offer you the position of {position}.',
  status: 'active',
  sort_order: 1,
  used_by_offers: 3,
  updated_at: '2027-01-12 09:30:00',
  created_by_name: 'Meera Shah',
}

export const VISITING: TemplateRecord = {
  id: 9054,
  title: 'Visiting faculty',
  body: 'Dear {candidate_name},\n\nThank you for agreeing to visit.',
  status: 'archived',
  sort_order: 2,
  used_by_offers: 0,
  updated_at: '2026-12-02T10:00:00Z',
  created_by_name: null,
}

export const SINGLE: TemplateRecord = {
  id: 1107,
  title: 'Support staff',
  body: 'Welcome aboard.',
  status: 'active',
  sort_order: 3,
  used_by_offers: 1,
  updated_at: '2026-12-31 18:00:00',
  created_by_name: 'Dev Patel',
}

const envelope = (data: unknown, message = 'Success', status = 200) => ({ __status: status, status: 1, message, data })

const rowOf = (record: TemplateRecord) => ({
  id: record.id,
  title: record.title,
  status: record.status,
  sort_order: record.sort_order,
  used_by_offers: record.used_by_offers,
  updated_at: record.updated_at,
  created_by_name: record.created_by_name,
})

const showOf = (record: TemplateRecord) => ({
  id: record.id,
  title: record.title,
  body: record.body,
  status: record.status,
  sort_order: record.sort_order,
  updated_at: record.updated_at,
})

const unknownIn = (body: string) =>
  Array.from(new Set(Array.from(body.matchAll(/\{([A-Za-z0-9_]+)\}/g)).map((match) => match[1]))).filter((name) => !PLACEHOLDER_KEYS.some(([key]) => key === name))

const escapeHtml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

export const NOT_ALLOWED = 'You do not have permission to perform this action.'

/** The letter a preview answers with: a whole document, so a test can tell it from the page. */
export const letterOf = (body: string) => `<!doctype html><html><body><article>${escapeHtml(body)}</article></body></html>`

export function fakeBackend(seed: TemplateRecord[], options: { canWrite?: boolean; now?: string } = {}) {
  const state = {
    records: seed.map((record) => ({ ...record })),
    nextId: 2000,
    /** An auditor may read; a write (and the preview) is refused with 403. */
    canWrite: options.canWrite ?? true,
    now: options.now ?? '2027-02-01 08:00:00',
  }

  const find = (id: number) => state.records.find((record) => record.id === id)

  function respond(call: Call): unknown {
    const at = call.path.indexOf('/talent/admin/offer-templates')
    if (at === -1) return undefined
    const path = call.path.slice(at + '/talent/admin/offer-templates'.length)
    const body = (call.body ?? {}) as { title?: string; body?: string }

    const write = call.method !== 'GET'
    if (write && !state.canWrite) return failure(403, NOT_ALLOWED)

    if (call.method === 'GET' && path === '') {
      const ordered = [...state.records].sort((a, b) => (a.status === b.status ? 0 : a.status === 'active' ? -1 : 1))
      return envelope(ordered.map(rowOf))
    }
    if (call.method === 'GET' && path === '/placeholders') return envelope(PLACEHOLDERS)

    const byId = /^\/(\d+)(\/archive|\/restore)?$/.exec(path)
    if (call.method === 'GET' && byId && !byId[2]) {
      const found = find(Number(byId[1]))
      return found ? envelope(showOf(found)) : failure(404, 'That template could not be found.')
    }

    if (call.method === 'POST' && path === '/preview') {
      const text = String(body.body ?? '')
      return envelope({ html: letterOf(text), unknown_placeholders: unknownIn(text) })
    }

    if (call.method === 'POST' && path === '') {
      const taken = state.records.some((record) => record.title.toLowerCase() === String(body.title ?? '').toLowerCase())
      if (taken) return failure(422, 'The given data was invalid.', { title: ['Another template already has that title.'] })
      const unknown = unknownIn(String(body.body ?? ''))
      if (unknown.length > 0) return failure(422, 'The given data was invalid.', { body: [`These details are not known: ${unknown.map((name) => `{${name}}`).join(', ')}.`] })
      const record: TemplateRecord = {
        id: state.nextId++,
        title: String(body.title),
        body: String(body.body),
        status: 'active',
        sort_order: null,
        used_by_offers: 0,
        updated_at: state.now,
        created_by_name: 'Test Person',
      }
      state.records.push(record)
      return envelope(showOf(record), 'Template created.', 201)
    }

    if (call.method === 'PUT' && byId && !byId[2]) {
      const found = find(Number(byId[1]))
      if (!found) return failure(404, 'That template could not be found.')
      const taken = state.records.some((record) => record.id !== found.id && record.title.toLowerCase() === String(body.title ?? found.title).toLowerCase())
      if (taken) return failure(422, 'The given data was invalid.', { title: ['Another template already has that title.'] })
      const unknown = unknownIn(String(body.body ?? found.body))
      if (unknown.length > 0) return failure(422, 'The given data was invalid.', { body: [`These details are not known: ${unknown.map((name) => `{${name}}`).join(', ')}.`] })
      if (body.title !== undefined) found.title = body.title
      if (body.body !== undefined) found.body = body.body
      found.updated_at = state.now
      return envelope(showOf(found), 'Template updated.')
    }

    if (call.method === 'POST' && byId && byId[2]) {
      const found = find(Number(byId[1]))
      if (!found) return failure(404, 'That template could not be found.')
      found.status = byId[2] === '/archive' ? 'archived' : 'active'
      found.updated_at = state.now
      return envelope(showOf(found))
    }

    return failure(404, `No such route: ${call.method} ${path}`)
  }

  return { state, respond }
}

/* ------------------------------------------------------------------ *
 * The screen in the fake browser
 * ------------------------------------------------------------------ */

export type PanelScreen = Awaited<ReturnType<typeof openPanel>>

/**
 * The real panel (the real hooks, service, API client, side sheet, selector and confirm dialog) in the fake browser, with only `fetch` replaced.
 * `respond` answers first, so a test can fail one call and leave the rest to the stand-in back end.
 */
export async function openPanel(
  options: { records?: TemplateRecord[]; canWrite?: boolean; respond?: (call: Call) => unknown | Promise<unknown>; settle?: number; role?: string } = {},
) {
  const { myTalentScreen } = await import('./my-talent-kit')
  const backend = fakeBackend(options.records ?? [TEACHER, VISITING, SINGLE], { canWrite: options.canWrite })
  const screen = await myTalentScreen({
    respond: async (call) => {
      const own = options.respond ? await options.respond(call) : undefined
      return own !== undefined ? own : backend.respond(call)
    },
  })
  const { OfferTemplatesPanel } = await import('../../components/domain/talent/administration/offer-templates-panel')
  // An administrator unless a test says otherwise: the panel offers writing only to the roles the server lets write.
  await screen.mount(screen.k.h(OfferTemplatesPanel, null), options.settle ?? 60, options.role ?? 'administrator')
  return { screen, backend, k: screen.k }
}

/** What a person does on the open screen, in their words. */
export async function helpers(opened: { screen: { calls: Call[] }; k: Awaited<ReturnType<typeof openPanel>>['k'] }) {
  const { textOf, typeInto } = await import('../fields/dom-helpers')
  const { k } = opened
  const text = () => textOf(k.w.document.body)
  const button = (label: string) => k.all('button').find((candidate) => textOf(candidate) === label)
  const labelled = (label: string) => {
    const found = k.all('label').find((candidate) => textOf(candidate) === label) as HTMLLabelElement | undefined
    return found ? k.one(`[id="${found.htmlFor}"]`) : null
  }
  const calls = (method: string, suffix: string) =>
    opened.screen.calls.filter((call) => call.method === method && call.path.endsWith(suffix))
  const title = () => labelled('Title') as HTMLInputElement
  const letter = () => labelled('Letter text') as HTMLTextAreaElement
  const dialog = () => k.one('[role="alertdialog"]')
  const sheet = () => k.one('[role="dialog"]')
  const frame = () => k.one('iframe') as HTMLIFrameElement | null

  return {
    text,
    button,
    labelled,
    calls,
    title,
    letter,
    dialog,
    sheet,
    frame,
    textOf,
    /** Types into a box the way a person does. */
    type: (element: Element, value: string) => typeInto(k, element, value),
    /** Presses a button by its words and lets the answer arrive. */
    press: async (label: string, wait = 60) => {
      const found = button(label)
      if (!found) throw new Error(`There is no "${label}" button on the page: ${text().slice(0, 300)}`)
      await k.click(found)
      await k.tick(wait)
    },
    /** Selects part of the letter text, as dragging across it would. */
    select: (from: number, to: number = from) => {
      const box = letter()
      box.focus()
      box.setSelectionRange(from, to)
    },
  }
}
