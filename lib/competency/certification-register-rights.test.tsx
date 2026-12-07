import assert from 'node:assert/strict'
import { afterEach, describe, it, mock } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { routerHarness } from '../signals/router-harness'
import type { CertificationDetail, CertificationItem } from '../../services/competency/certifications'

/**
 * THE CERTIFICATION REGISTER SHOWS EACH ROLE ONLY WHAT THE SERVER LETS IT DO (UI-1, 7 Dec 2026; owner decisions 3 and 6), on the REAL screen.
 *
 * The register is read by the people who read records (administrator, HR, executive, auditor, reporting manager, department head) and written only by the record owners (administrator, HR
 * manager, HR executive): `subject:record_owners` on every write route. Until now an executive or an auditor was drawn the Add menu, the bulk menu, the row checkboxes, Verify and Reject, the
 * attach and note buttons and a Delete, and every one came back refused. These cases render the real register for an executive (reads, never writes) and for an HR manager (both), with only the
 * service calls replaced by fakes in the shape the back end sends, and count the writes that reached the service.
 */

afterEach(async () => {
  mock.restoreAll()
  await disposeAll()
})

const row = (over: Partial<CertificationItem> = {}): CertificationItem => ({
  id: 7, name: 'ISO 27001 Lead Auditor', user_id: 63, employee_name: 'Asha Rao', employee_initials: 'AR', employee_no: 'E-63', department_id: 1, department: 'Engineering', jobrole: 'Full Stack Developer',
  issuing_body: 'BSI', certification_type: 'Industry Certification', credential_id: 'ISO-1', competency_id: null, requirement_id: null, status: 'valid', status_label: 'Active',
  compliance: 'Compliant', compliance_key: 'compliant', compliance_reason: 'Valid', verification_status: 'pending', submitted_by_holder: true,
  issued_date: '2025-01-01', expiry_date: '2027-01-01', issued_date_label: '1 Jan 2025', expiry_date_label: '1 Jan 2027', days_to_expiry: 300, notes: null, created_at: '2025-01-02', ...over,
})

async function mountRegister(role: string) {
  const k = await kit()
  const router = await routerHarness('', '/module/talent-management/certifications')
  // `require`, not `import()`: the screen's own hooks load the CommonJS build of these two, and a second copy would be a second context (as in archived-picker.test.tsx).
  /* eslint-disable @typescript-eslint/no-require-imports */
  const { QueryClient, QueryClientProvider } = require('@tanstack/react-query') as typeof import('@tanstack/react-query')
  const { AuthContext } = require('../../components/auth/gtg-auth') as typeof import('../../components/auth/gtg-auth')
  /* eslint-enable @typescript-eslint/no-require-imports */
  k.w.localStorage.setItem('userData', JSON.stringify({ token: 'test', sub_institute_id: 6, user_id: 28, syear: 2026 }))
  const { certificationService } = await import('../../services/competency/certifications')
  const { sidebarService } = await import('../../services/navigation/sidebar')
  const { CmCertifications } = await import('../../components/domain/competency/cm-certifications')

  const writes: string[] = []
  mock.method(sidebarService, 'getMenu', (async () => ({ status_code: 1, message: 'ok', data: [] })) as never)
  mock.method(certificationService, 'list', (async () => ({ status: 1, data: [row()], pagination: { page: 1, per_page: 10, total: 1, last_page: 1 } })) as never)
  mock.method(certificationService, 'metrics', (async () => ({
    status: 1, data: { total: 1, compliant_employees: 1, employees_evaluated: 1, compliant_percent: 100, expiring_soon: 0, expiring_window_days: 90, expired: 0, pending_verification: 1, revoked: 0, verified: 0, requirements: 0 },
  })) as never)
  mock.method(certificationService, 'filterOptions', (async () => ({ status: 1, data: { departments: [], certification_types: [], issuing_bodies: [], jobroles: [], statuses: [], compliance: [], expiry_windows: [], verification: [] } })) as never)
  mock.method(certificationService, 'get', (async () => ({ status: 1, data: { ...row(), employee: null, requirement: null } as CertificationDetail })) as never)
  mock.method(certificationService, 'remove', (async () => { writes.push('remove'); return { status: 1, message: 'Deleted' } }) as never)
  mock.method(certificationService, 'update', (async () => { writes.push('update'); return { status: 1, message: 'Saved' } }) as never)
  mock.method(certificationService, 'bulk', (async () => { writes.push('bulk'); return { status: 1, message: 'Done' } }) as never)

  // gcTime 0: a cached query keeps a five-minute timer alive, and the test process would wait for it.
  const client = new QueryClient({ defaultOptions: { queries: { retry: false, gcTime: 0 } } })
  await k.render(router.wrap(k.h(
    QueryClientProvider, { client },
    k.h(AuthContext.Provider, { value: { user: { id: '28', email: 'a@b.c', name: 'Person', role } } as never }, k.h(CmCertifications, null)),
  )))
  await k.tick(60)
  return { k, writes }
}

const labels = (k: Awaited<ReturnType<typeof kit>>) => k.all('button').map((b) => (b.getAttribute('aria-label') ?? b.textContent ?? '').trim())

async function openRowMenu(k: Awaited<ReturnType<typeof kit>>) {
  const trigger = k.all('button').find((b) => b.getAttribute('aria-label') === 'Actions for ISO 27001 Lead Auditor')
  assert.ok(trigger, 'the row has its actions menu')
  await k.act(async () => { trigger.dispatchEvent(new k.w.MouseEvent('pointerdown', { bubbles: true, cancelable: true, button: 0, ctrlKey: false })) })
  await k.tick(20)
  return k.all('[role="menuitem"]').map((i) => i.textContent?.trim() ?? '')
}

async function openFirstRow(k: Awaited<ReturnType<typeof kit>>) {
  await k.click(k.all('button').find((b) => b.textContent?.trim() === 'ISO 27001 Lead Auditor')!)
  await k.tick(60)
}

describe('an executive, who reads the register and writes nothing', () => {
  it('is drawn no Add menu, no bulk menu, no row checkboxes, and a row menu with the view only', async () => {
    const { k } = await mountRegister('executive')
    assert.match(k.bodyText(), /ISO 27001 Lead Auditor/, 'the register itself is there')
    const names = labels(k)
    assert.ok(!names.includes('Add'), 'no Add menu')
    assert.ok(!names.some((n) => /Bulk actions/.test(n)), 'no bulk menu')
    assert.equal(k.all('input[type="checkbox"]').length, 0, 'no checkboxes: they only select rows for the bulk menu')
    assert.ok(names.includes('Export'), 'Export is a read and stays')
    assert.deepEqual(await openRowMenu(k), ['View certificate'])
  })

  it('opens the panel with no Verify, Reject, attach or note controls', async () => {
    const { k } = await mountRegister('executive')
    await openFirstRow(k)
    assert.match(k.bodyText(), /Linked competency/, 'the detail is open')
    const names = labels(k)
    for (const write of ['Verify', 'Reject', 'Attach document', 'Add note']) assert.ok(!names.includes(write), `no "${write}"`)
  })
})

describe('an HR manager, who writes', () => {
  it('is drawn the Add menu, the bulk menu, the checkboxes and every item of the row menu', async () => {
    const { k } = await mountRegister('hr_manager')
    const names = labels(k)
    assert.ok(names.includes('Add'))
    assert.ok(names.some((n) => /Bulk actions/.test(n)))
    assert.ok(k.all('input[type="checkbox"]').length >= 2, 'a header checkbox and one per row')
    assert.deepEqual(await openRowMenu(k), ['View certificate', 'Edit', 'Set active', 'Set expiring', 'Set expired', 'Mark verified', 'Reject', 'Revoke', 'Delete'])
  })

  it('opens the panel with Verify, Reject, attach and note', async () => {
    const { k } = await mountRegister('hr_manager')
    await openFirstRow(k)
    const names = labels(k)
    for (const write of ['Verify', 'Reject', 'Attach document', 'Add note']) assert.ok(names.includes(write), `"${write}" is offered`)
  })

  it('does not delete on the click: the question comes first, Cancel changes nothing and the destructive button deletes once', async () => {
    const { k, writes } = await mountRegister('hr_manager')
    await openRowMenu(k)
    await k.click(k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Delete')!)
    await k.tick(40)
    assert.match(k.one('[role="alertdialog"]')?.textContent ?? '', /Delete “ISO 27001 Lead Auditor”\?/)
    assert.deepEqual(writes, [], 'nothing was sent by the click')
    await k.click(k.withText('Cancel')!)
    await k.tick(40)
    assert.deepEqual(writes, [], 'Cancel changes nothing')

    await openRowMenu(k)
    await k.click(k.all('[role="menuitem"]').find((i) => i.textContent?.trim() === 'Delete')!)
    await k.tick(40)
    await k.click(k.withText('Delete', '[role="alertdialog"] button')!)
    await k.tick(60)
    assert.deepEqual(writes, ['remove'], 'one delete, after the answer')
  })
})
