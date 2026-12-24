import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll } from '../scaffolds/dom-test-kit'
import { screenKit, type Call, type Responder } from '../leads/screen-kit'
import { settle, textOf, typeInto } from '../fields/dom-helpers'
import { buttonNamed, byLabel, DIRECTORY_PATH, PERSON, press, ROW, sentenceBeside } from './employee-drawer-kit'
import type { AccountDocument } from '../../services/account'

/**
 * The two forms the drawer opens besides the Profile: Documents (add, view, remove) and Transfer. The rules are pure and proved on their own; the screens are proved as a
 * person meets them, with only the network replaced.
 */

let active: { restore: () => void } | null = null

afterEach(async () => {
  active?.restore()
  active = null
  await disposeAll()
})

async function open(respond: Responder) {
  const screen = await screenKit({ pathname: DIRECTORY_PATH, respond })
  active = screen
  return screen
}

const envelope = (data: unknown) => ({ status: 1, message: 'ok', data })
const is = (call: Call, suffix: string) => call.path.endsWith(suffix)

describe('what a new document needs', async () => {
  const { documentProblems, DOCUMENTS_REFUSED } = await import('../../components/domain/organization/edit-employee/documents-tab')
  const file = new File(['x'], 'cv.pdf', { type: 'application/pdf' })

  it('wants a type, a title of 3 to 191 characters and a file', () => {
    assert.deepEqual(documentProblems({ type: '', title: '', file: null }), {
      type: 'Choose what kind of document it is.', title: 'Give the document a title.', file: 'Choose a file.',
    })
    assert.equal(documentProblems({ type: 'resume', title: 'ab', file }).title, 'A title needs at least 3 characters.')
    assert.equal(documentProblems({ type: 'resume', title: 'x'.repeat(192), file }).title, 'A title can be up to 191 characters.')
    assert.deepEqual(documentProblems({ type: 'resume', title: '  Résumé  ', file }), {})
    assert.equal(documentProblems({ type: 'resume', title: '   ', file }).title, 'Give the document a title.', 'spaces are not a title')
  })

  it('says the person has no access in the product’s own words', () => {
    assert.equal(DOCUMENTS_REFUSED, "You do not have access to this person's documents.")
  })
})

describe('what a transfer needs', async () => {
  const { transferProblems, FUTURE_DATE } = await import('../../components/domain/organization/employee-transfer-dialog')

  it('wants a reason, and says so in the server’s own sentence', () => {
    assert.deepEqual(transferProblems({ effectiveDate: '2026-12-23', reason: '' }, '2026-12-23'), { reason: 'Say why they are being moved.' })
    assert.deepEqual(transferProblems({ effectiveDate: '2026-12-23', reason: '   ' }, '2026-12-23'), { reason: 'Say why they are being moved.' })
    assert.deepEqual(transferProblems({ effectiveDate: '2026-12-23', reason: 'Moved to the Surat campus' }, '2026-12-23'), {})
  })

  it('accepts today and any day before it, and refuses a day after it', () => {
    assert.equal(FUTURE_DATE, 'The effective date cannot be in the future.')
    assert.equal(transferProblems({ effectiveDate: '2026-12-23', reason: 'x' }, '2026-12-23').effective_date, undefined)
    assert.equal(transferProblems({ effectiveDate: '2026-01-05', reason: 'x' }, '2026-12-23').effective_date, undefined)
    assert.equal(transferProblems({ effectiveDate: '2026-12-24', reason: 'x' }, '2026-12-23').effective_date, FUTURE_DATE)
    assert.equal(transferProblems({ effectiveDate: '', reason: 'x' }, '2026-12-23').effective_date, undefined, 'no date means today')
  })
})

describe('Documents tab', () => {
  const TYPES = { personnel: { resume: 'Résumé', id_proof: 'ID proof' }, organization: {} }
  const row = (id: number, title: string, over: Partial<AccountDocument> = {}): AccountDocument => ({
    id, title, document_type: 'resume', category: 'personnel', original_file_name: 'cv.pdf', mime_type: 'application/pdf', size: 340 * 1024, visibility: 'private',
    processing_status: 'done', source_system: null, document_date: null, created_at: '2026-12-23 09:30:00', ...over,
  })

  async function mount(rows: AccountDocument[] | { refused: number }, props: { canEdit?: boolean; libraryHref?: string | null } = {}) {
    const screen = await open((call) => {
      if (!is(call, '/employees-management/7/documents')) return undefined
      return Array.isArray(rows) ? { status: 1, data: rows, document_types: TYPES } : { status: 0, message: 'This action is unauthorized.', __status: rows.refused }
    })
    const { DocumentsTab } = await import('../../components/domain/organization/edit-employee/documents-tab')
    await screen.mount(
      screen.k.h(DocumentsTab, { employee: PERSON, canEdit: props.canEdit ?? true, libraryHref: props.libraryHref ?? null, onNotice: () => undefined }),
      60,
    )
    await settle(screen.k, 6)
    return screen
  }

  it('lists the files with their type, title, day and size, and asks the server for files only', async () => {
    const screen = await mount([row(1, 'Résumé 2026'), row(2, 'Passport scan', { document_type: 'id_proof', size: 1.5 * 1024 * 1024, created_at: '2026-11-02 18:00:00' })])
    const text = screen.k.bodyText()

    assert.match(text, /Résumé 2026/)
    assert.match(text, /23 Dec 2026/)
    assert.match(text, /340 KB/)
    assert.match(text, /ID proof/)
    assert.match(text, /2 Nov 2026/)
    assert.match(text, /1\.5 MB/)
    assert.equal(screen.to('/documents')[0].query.get('kind'), 'files', 'certificates have their own tab')
  })

  it('lets HR add and remove, and lets anybody else only view and download', async () => {
    const hr = await mount([row(1, 'Résumé 2026')], { canEdit: true })
    assert.ok(buttonNamed(hr.k, 'Add document'))
    assert.ok(hr.k.one('button[aria-label="Remove Résumé 2026"]'))
    assert.ok(hr.k.one('button[aria-label="View Résumé 2026"]'))
    assert.ok(hr.k.one('button[aria-label="Download Résumé 2026"]'))
    await disposeAll()
    active?.restore()

    const other = await mount([row(1, 'Résumé 2026')], { canEdit: false })
    assert.equal(buttonNamed(other.k, 'Add document'), undefined)
    assert.equal(other.k.one('button[aria-label="Remove Résumé 2026"]'), null)
    assert.ok(other.k.one('button[aria-label="View Résumé 2026"]'))
  })

  it('says there are none, in one sentence that fits who is looking', async () => {
    const hr = await mount([], { canEdit: true })
    assert.match(hr.k.bodyText(), /No documents on file yet\./)
    await disposeAll()
    active?.restore()

    const other = await mount([], { canEdit: false })
    assert.match(other.k.bodyText(), /No documents on file\./)
  })

  it('draws a link to the Document Library only for somebody who may open it', async () => {
    const withLink = await mount([], { libraryHref: '/documents' })
    const link = withLink.k.all('a').find((candidate) => textOf(candidate) === 'Open in Document Library')
    assert.ok(link)
    assert.equal(link.getAttribute('href'), '/documents')
    await disposeAll()
    active?.restore()

    const without = await mount([], { libraryHref: null })
    assert.equal(without.k.all('a').some((candidate) => textOf(candidate) === 'Open in Document Library'), false)
  })

  it('says the person has no access in the product’s words, and offers another try', async () => {
    const screen = await mount({ refused: 403 })
    assert.match(screen.k.bodyText(), /You do not have access to this person's documents\./)
    assert.doesNotMatch(screen.k.bodyText(), /unauthorized/)
    assert.ok(buttonNamed(screen.k, 'Try again'))
  })

  it('names what is missing beside each box, and sends nothing, when Add is pressed on an empty form', async () => {
    const screen = await mount([])
    await press(screen.k, 'Add document')
    assert.equal(screen.k.one('button[aria-expanded="true"]')?.textContent, 'Add document')

    await press(screen.k, 'Add')

    assert.equal(sentenceBeside(screen.k, byLabel(screen.k, 'Title')), 'Give the document a title.')
    assert.equal(sentenceBeside(screen.k, byLabel(screen.k, 'File')), 'Choose a file.')
    assert.match(screen.k.bodyText(), /Choose what kind of document it is\./)
    assert.equal(screen.calls.filter((call) => call.method === 'POST').length, 0)

    await typeInto(screen.k, byLabel(screen.k, 'Title') as Element, 'Résumé 2026')
    assert.equal(sentenceBeside(screen.k, byLabel(screen.k, 'Title')), '', 'the sentence goes away as soon as the box is changed')
  })

  it('closes the form without sending anything when it is cancelled', async () => {
    const screen = await mount([])
    await press(screen.k, 'Add document')
    await typeInto(screen.k, byLabel(screen.k, 'Title') as Element, 'Résumé 2026')
    await press(screen.k, 'Cancel')

    assert.equal(byLabel(screen.k, 'Title'), null)
    assert.equal(screen.calls.filter((call) => call.method === 'POST').length, 0)
  })
})

describe('Transfer dialog', () => {
  async function mount(respond?: Responder) {
    const screen = await open((call) => (call.method === 'POST' && is(call, '/employees-management/7/transfer') ? respond?.(call) : undefined))
    const { EmployeeTransferDialog } = await import('../../components/domain/organization/employee-transfer-dialog')
    const { getLaravelContext } = await import('../../lib/laravel-context')
    const log: { transferred: string[]; cancelled: number } = { transferred: [], cancelled: 0 }
    await screen.mount(
      screen.k.h(EmployeeTransferDialog, {
        employee: { ...ROW, location_id: 1, location_name: 'Surat' },
        locations: [{ id: 1, name: 'Surat' }, { id: 2, name: 'Vadodara' }],
        departments: [{ id: 1, name: 'Science', location_id: 1 }, { id: 2, name: 'Commerce', location_id: 2 }],
        context: getLaravelContext(),
        onCancel: () => { log.cancelled += 1 },
        onTransferred: (message: string) => { log.transferred.push(message) },
      }),
      60,
    )
    await settle(screen.k, 6)
    return { ...screen, log, posts: () => screen.calls.filter((call) => call.method === 'POST') }
  }

  it('asks for a reason beside the box, and sends nothing, when Transfer is pressed without one', async () => {
    const s = await mount()
    const reason = s.k.one('#transfer-reason') as HTMLElement
    assert.ok(reason, 'the reason box is drawn')

    await press(s.k, 'Transfer')

    assert.equal(s.posts().length, 0)
    assert.equal(sentenceBeside(s.k, reason), 'Say why they are being moved.')
    assert.equal(reason.getAttribute('aria-invalid'), 'true')
  })

  it('sends the chosen center and department, today’s date and the reason, and tells the drawer in the server’s words', async () => {
    const s = await mount(() => ({ status: 1, message: 'Transferred Meera Shah.', data: {} }))
    await typeInto(s.k, s.k.one('#transfer-reason') as Element, '  Moved to the Surat campus ')
    await press(s.k, 'Transfer')

    assert.equal(s.posts().length, 1)
    const body = s.posts()[0].body as Record<string, unknown>
    assert.equal(body.to_location_id, 1, 'the person’s own center, until another is chosen')
    assert.equal(body.to_department_id, 1)
    assert.equal(body.reason, 'Moved to the Surat campus')
    assert.match(String(body.effective_date), /^\d{4}-\d{2}-\d{2}$/)
    assert.deepEqual(s.log.transferred, ['Transferred Meera Shah.'])
  })

  it('shows the server’s sentence for a refusal beside the box it names', async () => {
    const s = await mount(() => ({ status: 0, message: 'The given data was invalid.', errors: { reason: ['That reason is too short.'] }, __status: 422 }))
    await typeInto(s.k, s.k.one('#transfer-reason') as Element, 'x')
    await press(s.k, 'Transfer')

    assert.equal(sentenceBeside(s.k, s.k.one('#transfer-reason')), 'That reason is too short.')
    assert.deepEqual(s.log.transferred, [])
  })
})
