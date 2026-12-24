import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { says } from '../agent/assertions'
import { cleanup, outreachKit } from './outreach-screen-kit'
import type { ImportRowsResponse } from '../../services/signals/outreach-types'

/** The Import list dialog on the Companies view: a file, a check of what would be added, then the real import. The Outreach API is a fake that records each call. */

const FILE = 'Organisation,Contact Person,E-mail,Mobile No.,City,Remarks\nRiverdale School,Meera Patel,meera@riverdale.example,9876543210,Surat,vip\nLakeside Academy,,,,Vadodara,\n'

const answer = (dryRun: boolean, over: Partial<ImportRowsResponse['data']['summary']> = {}): ImportRowsResponse => ({
  status: 1,
  dry_run: dryRun,
  data: {
    summary: { rows: 2, companies_created: 2, companies_existing: 0, people_created: 1, people_duplicate: 0, skipped: 0, failed: 0, ...over },
    rows: [{ row: 1, status: 'added' }, { row: 2, status: 'added' }],
  },
})

async function open(overrides: Parameters<typeof outreachKit>[0] = {}) {
  const s = await outreachKit(overrides)
  const { OutreachCompanies } = await import('../../components/domain/signals/outreach/outreach-companies')
  await s.mount(s.k.h(OutreachCompanies, { service: s.service, messageDeps: s.messageDeps }))
  await s.press(s.button('Import list'))
  return s
}

async function choose(s: Awaited<ReturnType<typeof open>>, text: string) {
  const input = s.dialog()!.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [new File([text], 'customers.csv', { type: 'text/csv' })], configurable: true })
  await s.k.act(async () => { input.dispatchEvent(new s.k.w.Event('change', { bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 80)) })
}

describe('Companies: Import list', () => {
  afterEach(cleanup)

  it('sits next to Add company and opens a dialog that says nothing is sent', async () => {
    const s = await open()
    assert.ok(s.button('Add company'), 'the Add company button is still there')
    const dialog = s.dialog()!
    says(dialog.textContent, 'Import a customer list')
    says(dialog.textContent, 'Nothing is sent to anyone')
    assert.equal(s.calls.importRows.length, 0)
  })

  it('matches the columns by their words, lets the person see them, and sends nothing until the file is checked', async () => {
    const s = await open()
    await choose(s, FILE)
    const dialog = s.dialog()!
    says(dialog.textContent, 'customers.csv: 2 rows')
    const select = (label: string) => dialog.querySelector(`select[aria-label='What "${label}" is']`) as HTMLSelectElement
    assert.equal(select('Organisation').value, 'company')
    assert.equal(select('Contact Person').value, 'name')
    assert.equal(select('E-mail').value, 'email')
    assert.equal(select('Mobile No.').value, 'phone')
    assert.equal(select('City').value, 'city')
    assert.equal(select('Remarks').value, '')
    assert.equal(s.calls.importRows.length, 0)
  })

  it('checks the file first (stores nothing), shows the sentence, then imports for real and reloads the list', async () => {
    const s = await open({ overrides: { importRows: async (_rows, dryRun) => answer(dryRun) } })
    await choose(s, FILE)
    await s.press(s.button('Check the file', s.dialog()!))

    assert.equal(s.calls.importRows.length, 1)
    assert.equal(s.calls.importRows[0].dryRun, true)
    assert.deepEqual(s.calls.importRows[0].rows, [
      { company: 'Riverdale School', name: 'Meera Patel', email: 'meera@riverdale.example', phone: '9876543210', city: 'Surat' },
      { company: 'Lakeside Academy', city: 'Vadodara' },
    ])
    says(s.dialog()!.textContent, 'Ready to add 2 new companies and 1 new person.')
    says(s.dialog()!.textContent, 'Nothing is saved yet.')

    const before = s.calls.companies.length
    await s.press(s.button('Import now', s.dialog()!), 40)
    assert.equal(s.calls.importRows.length, 2)
    assert.equal(s.calls.importRows[1].dryRun, false)
    says(s.dialog()!.textContent, 'Added 2 new companies and 1 new person.')
    says(s.k.one('[data-notice="success"]')!.textContent, 'Imported 2 new companies and 1 new person.')
    assert.equal(s.calls.companies.length, before + 1, 'the list was read again')
  })

  it('lists the rows the server refused with their reason, as in the spreadsheet, and offers them to fix', async () => {
    const failing: ImportRowsResponse = {
      status: 1, dry_run: true,
      data: { summary: { rows: 2, companies_created: 1, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed: 1 }, rows: [{ row: 1, status: 'added' }, { row: 2, status: 'failed', reason: 'This does not look like a usable email address.', field: 'email' }] },
    }
    const s = await open({ overrides: { importRows: async () => failing } })
    await choose(s, FILE)
    await s.press(s.button('Check the file', s.dialog()!))
    says(s.dialog()!.textContent, 'Row 3: This does not look like a usable email address.')
    says(s.dialog()!.textContent, '1 row need')
    assert.ok(s.button('Download the rows to fix', s.dialog()!))
  })

  it('cannot check a file with no company column, and says so', async () => {
    const s = await open()
    await choose(s, 'Name,Email\nMeera,m@x.org\n')
    says(s.dialog()!.textContent, 'Choose which column holds the company name.')
    assert.equal((s.button('Check the file', s.dialog()!) as HTMLButtonElement).disabled, true)
    assert.equal(s.calls.importRows.length, 0)
  })

  it('says why in words when the server fails, and keeps the file so the person can try again', async () => {
    const s = await open({ overrides: { importRows: async () => { throw new Error('boom') } } })
    await choose(s, FILE)
    await s.press(s.button('Check the file', s.dialog()!))
    assert.ok(s.dialog()!.querySelector('[role="alert"]'))
    assert.equal((s.button('Check the file', s.dialog()!) as HTMLButtonElement).disabled, false)
  })
})
