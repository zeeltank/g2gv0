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

async function choose(s: Awaited<ReturnType<typeof open>>, text: string, name = 'customers.csv') {
  const input = s.dialog()!.querySelector('input[type="file"]') as HTMLInputElement
  Object.defineProperty(input, 'files', { value: [new File([text], name, { type: name.endsWith('.csv') ? 'text/csv' : '' })], configurable: true })
  await s.k.act(async () => { input.dispatchEvent(new s.k.w.Event('change', { bubbles: true })); await new Promise((resolve) => setTimeout(resolve, 80)) })
}

describe('Companies: Import list', () => {
  afterEach(cleanup)

  it('sits next to Add company and opens a dialog that says nothing is sent', async () => {
    const s = await open()
    assert.ok(s.button('Add company'), 'the Add company button is still there')
    const dialog = s.dialog()!
    says(dialog.textContent, 'Import a customer list')
    says(dialog.textContent, 'nothing is sent to anyone')
    assert.equal(s.calls.importRows.length, 0)
  })

  it('matches the columns by their words, lets the person see them, and sends nothing until the file is checked', async () => {
    const s = await open()
    await choose(s, FILE)
    const dialog = s.dialog()!
    says(dialog.textContent, 'customers.csv: 2 rows')
    says(dialog.textContent, 'Found: Company (Organisation)')
    const change = Array.from(dialog.querySelectorAll('button')).find((b) => b.textContent === 'Change columns')!
    await s.k.act(async () => { change.click() })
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
    says(s.dialog()!.textContent, 'Choose which column holds the company name')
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

  it('says plainly that nothing is chosen, and sends no scope, when no filter is set', async () => {
    const s = await open()
    await choose(s, FILE)
    says(s.dialog()!.textContent, 'Nothing is chosen in the Product, Sub-product, ICP, Country, State or City filters')
    await s.press(s.button('Check the file', s.dialog()!))
    assert.deepEqual(s.calls.importRows[0].scope, {})
  })

  it('shows what the file will be filed under and sends the chosen place on the check and on the import', async () => {
    const s = await open({ search: 'country=India&state=Gujarat&city=Surat' })
    await choose(s, FILE)
    says(s.dialog()!.textContent, 'This file will be saved under what you chose on this screen')
    says(s.dialog()!.textContent, 'Place: Surat, Gujarat, India')
    says(s.dialog()!.textContent, 'A row that has its own state or city keeps it')
    await s.press(s.button('Check the file', s.dialog()!))
    await s.press(s.button('Import now', s.dialog()!), 40)
    assert.deepEqual(s.calls.importRows.map((call) => call.scope), [{ country: 'India', state: 'Gujarat', city: 'Surat' }, { country: 'India', state: 'Gujarat', city: 'Surat' }])
  })

  it('sends a big file in parts of 500, shows the whole file as one answer, and numbers the failed rows by their place in the file', async () => {
    const big = 'Company,Email\n' + Array.from({ length: 1200 }, (_, i) => `Co ${i + 1},c${i + 1}@x.org`).join('\n') + '\n'
    const s = await open({
      overrides: {
        importRows: async (rows, dryRun) => ({
          status: 1, dry_run: dryRun,
          data: {
            summary: { rows: rows.length, companies_created: rows.length - 1, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed: 1 },
            rows: rows.map((_, i) => (i === 0 ? { row: 1, status: 'failed' as const, reason: 'Bad row.' } : { row: i + 1, status: 'added' as const })),
          },
        }),
      },
    })
    await choose(s, big)
    says(s.dialog()!.textContent, '1,200 rows')
    await s.press(s.button('Check the file', s.dialog()!), 80)

    assert.deepEqual(s.calls.importRows.map((call) => call.rows.length), [500, 500, 200])
    says(s.dialog()!.textContent, 'Ready to add 1,197 new companies')
    says(s.dialog()!.textContent, '3 rows need fixing')
    says(s.dialog()!.textContent, 'Row 2: Bad row.')
    says(s.dialog()!.textContent, 'Row 502: Bad row.')
    says(s.dialog()!.textContent, 'Row 1002: Bad row.')
    says(s.dialog()!.textContent, 'checked in parts')
  })

  it('refuses a file of more than 20,000 rows in words and keeps the screen as it was', async () => {
    const huge = 'Company\n' + Array.from({ length: 20001 }, (_, i) => `Co ${i}`).join('\n') + '\n'
    const s = await open()
    await choose(s, huge)
    says(s.dialog()!.textContent, 'A file can have up to 20,000 rows. This one has 20,001.')
    assert.equal(s.dialog()!.querySelector('section[aria-label="Match your columns"]'), null)
    assert.equal(s.calls.importRows.length, 0)
  })

  it('when a later part fails, keeps what the earlier parts saved, says where it stopped, and tells the person to upload the same file again', async () => {
    const big = 'Company\n' + Array.from({ length: 1200 }, (_, i) => `Co ${i + 1}`).join('\n') + '\n'
    let real = 0
    const s = await open({
      overrides: {
        importRows: async (rows, dryRun) => {
          if (!dryRun && ++real === 2) throw new Error('server went away')
          return { status: 1, dry_run: dryRun, data: { summary: { rows: rows.length, companies_created: rows.length, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed: 0 }, rows: rows.map((_, i) => ({ row: i + 1, status: 'added' as const })) } }
        },
      },
    })
    await choose(s, big)
    await s.press(s.button('Check the file', s.dialog()!), 80)
    await s.press(s.button('Import now', s.dialog()!), 80)
    const text = s.dialog()!.textContent
    says(text, 'The first 500 of 1,200 rows were saved')
    says(text, 'Upload the same file again to continue')
    says(text, 'Added 500 new companies')
    assert.equal(real, 2, 'it stopped at the part that failed')
  })

  it('waits and sends a part again when the server says too many requests', async () => {
    const big = 'Company\n' + Array.from({ length: 700 }, (_, i) => `Co ${i + 1}`).join('\n') + '\n'
    let refused = 0
    const s = await outreachKit({
      overrides: {
        importRows: async (rows, dryRun) => {
          if (!dryRun && refused < 2) { refused++; throw Object.assign(new Error('Too Many Attempts.'), { status: 429 }) }
          return { status: 1, dry_run: dryRun, data: { summary: { rows: rows.length, companies_created: rows.length, companies_existing: 0, people_created: 0, people_duplicate: 0, skipped: 0, failed: 0 }, rows: rows.map((_, i) => ({ row: i + 1, status: 'added' as const })) } }
        },
      },
    })
    const { ImportListDialog } = await import('../../components/domain/signals/outreach/import-list-dialog')
    await s.mount(s.k.h(ImportListDialog, { open: true, onOpenChange: () => {}, service: s.service, onImported: () => {}, retryDelayMs: 1 }))
    await choose(s as Awaited<ReturnType<typeof open>>, big)
    await s.press(s.button('Check the file', s.dialog()!), 80)
    await s.press(s.button('Import now', s.dialog()!), 120)
    says(s.dialog()!.textContent, 'Added 700 new companies')
    assert.equal(s.dialog()!.querySelector('[role="alert"]'), null)
  })

  it('offers CSV and Excel files, and says in words what to do with an old .xls or a file that is not a spreadsheet', async () => {
    const s = await open()
    const input = s.dialog()!.querySelector('input[type="file"]') as HTMLInputElement
    assert.match(input.getAttribute('accept') ?? '', /\.csv/)
    assert.match(input.getAttribute('accept') ?? '', /\.xlsx/)
    says(s.dialog()!.textContent, 'CSV or Excel (.xlsx) file')

    await choose(s, 'x', 'old.xls')
    says(s.dialog()!.querySelector('[role="alert"]')!.textContent, 'Old Excel files (.xls) cannot be read')
    assert.equal(s.dialog()!.querySelector('section[aria-label="Match your columns"]'), null)

    await choose(s, 'x', 'photo.png')
    says(s.dialog()!.querySelector('[role="alert"]')!.textContent, 'Choose a CSV or an Excel (.xlsx) file')
    assert.equal(s.calls.importRows.length, 0)
  })
})
