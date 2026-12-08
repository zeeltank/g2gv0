import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { emptyCourseRegisterText, registerCourseRow } from './course-certificate-register'
import type { RegisterCourseCertificate } from '../../services/competency/certifications'

/**
 * The register's second tab - "Course certificates" (PL4d, 7 Dec 2026; DEC7 = A) - and the question HR is asked when it rejects a credential (PL4a), rendered for real.
 *
 * The rows follow dev (SELECT, 7 Dec): organisation 6 holds two Learning certificates, both active, none with an end date, each with a verification code.
 */

afterEach(disposeAll)

const cert = (over: Partial<RegisterCourseCertificate> = {}): RegisterCourseCertificate => ({
  id: 3, user_id: 28, learner_name: 'Scholar Clone', employee_no: 'E28', course_id: 31, certificate_number: 'CERT-2026-0003', course_title: 'Back-End Design and Development',
  name: null, title: 'Back-End Design and Development', issued_at: '2026-10-12 06:42:06', expires_at: null, days_to_expiry: null, expiry_state: 'active', status: 'active',
  superseded_by: null, verification_code: 'k3j9x2', ...over,
})
const REAL = [cert(), cert({ id: 2, certificate_number: 'CERT-2026-0002', course_title: 'ML Pipeline Engineering', title: 'ML Pipeline Engineering', verification_code: 'p7q1w5', issued_at: '2026-10-09 11:03:10' })]
const flat = (text: string | null | undefined) => (text ?? '').replace(/\s+/g, ' ').trim()

describe('the wording of one row', () => {
  it('is the person\'s own page wording (QF15) plus who it belongs to', () => {
    const row = registerCourseRow(cert())
    assert.equal(row.title, 'Back-End Design and Development')
    assert.equal(row.person, 'Scholar Clone')
    assert.equal(row.employeeNo, 'E28')
    assert.equal(row.number, 'CERT-2026-0003')
    assert.equal(row.issuedText, 'Issued 12 Oct 2026')
    assert.equal(row.expiryText, 'Does not expire')
    assert.equal(row.statusLabel, 'Valid')
    assert.equal(row.tone, 'success')
    assert.equal(row.verificationCode, 'k3j9x2')
  })

  it('a replaced, an expiring and an expired certificate say so; an account with no name is named by its number, never blank', () => {
    assert.equal(registerCourseRow(cert({ status: 'superseded', superseded_by: 9 })).statusLabel, 'Replaced by a newer certificate')
    const soon = registerCourseRow(cert({ expires_at: '2027-01-20 00:00:00', days_to_expiry: 44, expiry_state: 'expiring' }))
    assert.equal(soon.statusLabel, 'Expiring soon')
    assert.equal(soon.expiryText, 'Expires 20 Jan 2027 · 44 days left')
    assert.equal(registerCourseRow(cert({ expires_at: '2026-12-01 00:00:00', days_to_expiry: -6, expiry_state: 'expired' })).expiryText, 'Expired 6 days ago')
    assert.equal(registerCourseRow(cert({ learner_name: null })).person, 'User 28')
  })

  it('the three empty sentences are different: nothing yet, nothing found, and no Learning area', () => {
    assert.equal(emptyCourseRegisterText('', true).title, 'No course certificates yet')
    assert.match(emptyCourseRegisterText('', true).description, /do not wait for HR to verify them/)
    assert.equal(emptyCourseRegisterText('zzz', true).title, 'No course certificate matches your search')
    assert.match(emptyCourseRegisterText(' zzz ', true).description, /Nothing matches "zzz"/)
    assert.equal(emptyCourseRegisterText('', false).title, 'The Learning area is not set up here')
  })
})

describe('the Course certificates tab', () => {
  async function mount(over: Record<string, unknown> = {}) {
    const k = await kit()
    const { CourseCertificateRegisterView } = await import('../../components/domain/competency/course-certificate-register-view')
    const calls = { search: [] as string[], page: [] as number[], retry: 0 }
    await k.render(k.h(CourseCertificateRegisterView, {
      loading: false, error: null, items: REAL, pagination: { page: 1, per_page: 15, total: 2, last_page: 1 }, search: '', available: true,
      onSearch: (s: string) => calls.search.push(s), onPage: (p: number) => calls.page.push(p), onRetry: () => { calls.retry++ },
      ...over,
    }))
    return { k, calls }
  }
  const rows = (k: Awaited<ReturnType<typeof kit>>) => k.all('[data-testid="course-register-row"]').map((r) => flat(r.textContent))

  it('lists both certificates with the person, the course, the number, "Does not expire", the status and the verification code', async () => {
    const { k } = await mount()
    const list = rows(k)
    assert.equal(list.length, 2)
    assert.match(list[0], /Back-End Design and Development/)
    assert.match(list[0], /Scholar Clone · E28 · Issued 12 Oct 2026/)
    assert.match(list[0], /CERT-2026-0003/)
    assert.match(list[0], /Does not expire/)
    assert.match(list[0], /Valid/)
    assert.match(list[0], /k3j9x2/)
    assert.match(list[1], /ML Pipeline Engineering/)
    assert.match(flat(k.one('[data-testid="course-register"]')?.textContent), /do not wait for HR|HR does not verify them/)
  })

  it('is read-only: no download, no verify, no reject, no edit - the Learning download answers only HR and administrators', async () => {
    const { k } = await mount()
    const buttonTexts = k.all('button').map((b) => flat(b.textContent))
    for (const forbidden of [/download/i, /verify/i, /reject/i, /edit/i, /delete/i]) {
      assert.equal(buttonTexts.some((t) => forbidden.test(t)), false, String(forbidden))
    }
    assert.equal(k.all('a[href]').length, 0)
  })

  it('searching hands the typed text to the container; Clear search gives it back empty', async () => {
    const { k, calls } = await mount({ search: 'E42' })
    const input = k.one('input[aria-label="Search course certificates"]') as HTMLInputElement
    await k.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(input.constructor.prototype, 'value')?.set
      setter?.call(input, '  Negotiation ')
      input.dispatchEvent(new k.w.Event('input', { bubbles: true }))
    })
    await k.click(k.withText('Search') as Element)
    assert.deepEqual(calls.search, ['Negotiation'])
    await k.click(k.withText('Clear search') as Element)
    assert.deepEqual(calls.search, ['Negotiation', ''])
  })

  it('pages: Previous is off on page 1, Next goes to page 2, and the count says how many there are', async () => {
    const { k, calls } = await mount({ pagination: { page: 1, per_page: 15, total: 31, last_page: 3 } })
    assert.match(flat(k.one('[data-testid="course-register-pager"]')?.textContent), /Page 1 of 3 · 31 certificates/)
    assert.equal((k.one('button[aria-label="Previous page"]') as HTMLButtonElement).disabled, true)
    await k.click(k.one('button[aria-label="Next page"]') as Element)
    assert.deepEqual(calls.page, [2])
  })

  it('shows the honest empty sentence for each case, an error with Retry, and skeletons while loading', async () => {
    let m = await mount({ items: [], pagination: { page: 1, per_page: 15, total: 0, last_page: 1 } })
    assert.match(flat(m.k.bodyText()), /No course certificates yet/)
    await disposeAll()

    m = await mount({ items: [], search: 'zzz', pagination: { page: 1, per_page: 15, total: 0, last_page: 1 } })
    assert.match(flat(m.k.bodyText()), /No course certificate matches your search/)
    await disposeAll()

    m = await mount({ items: [], available: false })
    assert.match(flat(m.k.bodyText()), /The Learning area is not set up here/)
    await disposeAll()

    m = await mount({ error: 'Could not load course certificates.' })
    assert.match(flat(m.k.bodyText()), /Could not load course certificates/)
    await m.k.click(m.k.withText('Retry') as Element)
    assert.equal(m.calls.retry, 1)
    await disposeAll()

    m = await mount({ loading: true })
    assert.equal(rows(m.k).length, 0)
  })
})

describe('rejecting a credential asks why', () => {
  async function mount(count = 1, refuse: string | null = null) {
    const k = await kit()
    const { CredentialRejectDialog } = await import('../../components/domain/competency/credential-reject-dialog')
    const sent: string[] = []
    const flags = { closed: 0 }
    await k.render(k.h(CredentialRejectDialog, {
      open: true, onOpenChange: (open: boolean) => { if (!open) flags.closed++ }, count, saving: false,
      onSubmit: async (reason: string) => { sent.push(reason); return refuse ? { ok: false, message: refuse } : { ok: true, message: 'ok' } },
    }))
    const type = async (value: string) => {
      const box = k.one('#reject-reason') as HTMLTextAreaElement
      await k.act(async () => {
        const setter = Object.getOwnPropertyDescriptor(box.constructor.prototype, 'value')?.set
        setter?.call(box, value)
        box.dispatchEvent(new k.w.Event('input', { bubbles: true }))
      })
    }
    return { k, sent, flags, type, text: () => flat(k.bodyText()) }
  }

  it('without a reason nothing is sent and the dialog says why a reason is needed', async () => {
    const { k, sent, flags, text } = await mount()
    await k.click(k.withText('Reject') as Element)
    assert.match(text(), /Say why, so the person can fix it\./)
    assert.equal(sent.length, 0)
    assert.equal(flags.closed, 0)
  })

  it('sends the trimmed reason and closes; the sentence names where the person reads it', async () => {
    const { k, sent, flags, type, text } = await mount()
    assert.match(text(), /Reject this credential/)
    assert.match(text(), /The person sees this reason on their own My Certifications page/)
    await type('  The certificate belongs to a different person. ')
    await k.click(k.withText('Reject') as Element)
    assert.deepEqual(sent, ['The certificate belongs to a different person.'])
    assert.equal(flags.closed, 1)
  })

  it('more than 500 characters is refused here, the way the server refuses it', async () => {
    const { k, sent, type, text } = await mount()
    await type('x'.repeat(501))
    await k.click(k.withText('Reject') as Element)
    assert.match(text(), /Keep the reason to 500 characters or fewer\./)
    assert.equal(sent.length, 0)
  })

  it('several credentials: the title and the button say how many, and a refusal from the server stays on the page', async () => {
    const { k, flags, type, text } = await mount(3, 'A credential cannot be verified by the person who holds it.')
    assert.match(text(), /Reject 3 credentials/)
    await type('Scans are unreadable.')
    await k.click(k.withText('Reject 3') as Element)
    assert.match(text(), /A credential cannot be verified by the person who holds it\./)
    assert.equal(flags.closed, 0)
  })
})
