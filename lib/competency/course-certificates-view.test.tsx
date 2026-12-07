import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { LearningCertificate } from '../../services/lms/learning'

/**
 * The course-certificates section of My Certifications, rendered for real and clicked (QF15, owner point 22).
 *
 * The data is the real shape of user 28's two course certificates on dev (5 Dec): ids 3 and 2, active, no expiry, each with a verification code. The page used to show
 * only the credential register, whose empty state told a person holding two certificates that "Certifications are issued and recorded by HR".
 */

afterEach(disposeAll)

const cert = (over: Partial<LearningCertificate> = {}): LearningCertificate => ({
  user_id: 28, learner_name: 'Scholar Clone', employee_no: null, days_to_expiry: null, id: 3, course_id: 31, skill_id: null, certificate_number: 'CERT-2026-0003',
  course_title: 'Back-End Design and Development', name: null, description: null, tags: null, verification_code: 'k3j9x2', supersedes: null, superseded_by: null,
  reissued_at: null, issued_at: '2026-10-12 06:42:06', expires_at: null, status: 'active', display_image: null, subject_category: null, skill_title: null,
  expiry_state: 'active', ...over,
})
const USER_28 = [
  cert(),
  cert({ id: 2, certificate_number: 'CERT-2026-0002', course_title: 'ML Pipeline Engineering', verification_code: 'p7q1w5', issued_at: '2026-10-09 11:03:10' }),
]

async function mount(over: { loading?: boolean; error?: string | null; items?: LearningCertificate[] } = {}) {
  const k = await kit()
  const { CourseCertificatesView } = await import('../../components/domain/competency/course-certificates-view')
  const downloads: number[] = []
  const flags = { retried: 0 }
  await k.render(k.h(CourseCertificatesView, {
    loading: over.loading ?? false,
    error: over.error ?? null,
    items: over.items ?? USER_28,
    onRetry: () => { flags.retried++ },
    onDownload: (id: number) => { downloads.push(id) },
  }))
  return { k, downloads, flags }
}

const cards = (k: Awaited<ReturnType<typeof kit>>) => k.all('[data-testid="course-certificate"]')
const flat = (el: Element | null) => (el?.textContent ?? '').replace(/\s+/g, ' ').trim()

describe('course certificates - user 28\'s real two', () => {
  it('shows both, newest first as sent, each with its number, validity, status and verification code', async () => {
    const { k } = await mount()
    const c = cards(k)
    assert.equal(c.length, 2)
    assert.match(flat(c[0]), /Back-End Design and Development/)
    assert.match(flat(c[0]), /Issued 12 Oct 2026/)
    assert.match(flat(c[0]), /CERT-2026-0003/)
    assert.match(flat(c[0]), /Does not expire/)
    assert.match(flat(c[0]), /Valid/)
    assert.match(flat(c[0]), /k3j9x2/)
    assert.match(flat(c[1]), /ML Pipeline Engineering/)
    assert.match(flat(c[1]), /Issued 9 Oct 2026/)
  })

  it('every certificate has a "Download PDF" button named after it, and it asks for THAT certificate', async () => {
    const { k, downloads } = await mount()
    const buttons = k.all('button').filter((b) => b.textContent?.trim() === 'Download PDF')
    assert.equal(buttons.length, 2)
    assert.equal(buttons[0].getAttribute('aria-label'), 'Download PDF of Back-End Design and Development')
    await k.click(buttons[1])
    await k.click(buttons[0])
    assert.deepEqual(downloads, [2, 3])
  })

  it('a replaced certificate says so; one with an expiry says how long is left', async () => {
    const { k } = await mount({
      items: [
        cert({ id: 7, status: 'superseded', superseded_by: 8 }),
        cert({ id: 8, expires_at: '2027-01-05 00:00:00', days_to_expiry: 31, expiry_state: 'expiring' }),
      ],
    })
    assert.match(flat(cards(k)[0]), /Replaced by a newer certificate/)
    assert.match(flat(cards(k)[1]), /Expires 5 Jan 2027 · 31 days left/)
    assert.match(flat(cards(k)[1]), /Expiring soon/)
  })

  it('the status badge is coloured by its tone: valid green, expiring amber, replaced muted, problem red', async () => {
    const { k } = await mount({
      items: [
        cert({ id: 1 }),
        cert({ id: 2, expires_at: '2027-01-05 00:00:00', days_to_expiry: 31, expiry_state: 'expiring' }),
        cert({ id: 3, status: 'superseded', superseded_by: 4 }),
        cert({ id: 4, status: 'revoked' }),
      ],
    })
    const badge = (i: number) => (cards(k)[i].querySelector('div.rounded-full')?.className ?? '')
    // UI-3 (7 Dec) made the badge text readable (50 percent family colour mixed with the foreground), so the tone is read from the FAMILY token in the classes, not from a text-<family> class
    assert.match(badge(0), /success/)
    assert.match(badge(1), /warning/)
    assert.match(badge(2), /muted-foreground/)
    assert.match(badge(3), /destructive/)
    assert.doesNotMatch(badge(0), /warning|destructive/, 'a valid certificate is not drawn in another tone')
    assert.doesNotMatch(badge(3), /success|warning/, 'a problem is not drawn in another tone')
  })

  it('a certificate without a verification code does not show an empty "Verification code" line', async () => {
    const { k } = await mount({ items: [cert({ verification_code: null })] })
    assert.doesNotMatch(flat(cards(k)[0]), /Verification code/)
  })
})

describe('course certificates - the other states', () => {
  it('none yet: says so and what earns one - it no longer claims HR records certificates', async () => {
    const { k } = await mount({ items: [] })
    assert.equal(cards(k).length, 0)
    assert.match(k.bodyText(), /No course certificates yet/)
    assert.match(k.bodyText(), /When you finish every lesson of a course/)
    assert.doesNotMatch(k.bodyText(), /issued and recorded by HR/)
  })

  it('error: the message and a Retry that calls back', async () => {
    const { k, flags } = await mount({ error: 'Network down', items: [] })
    assert.match(k.bodyText(), /Could not load your course certificates/)
    assert.match(k.bodyText(), /Network down/)
    await k.click(k.withText('Retry')!)
    assert.equal(flags.retried, 1)
  })

  it('loading shows placeholders and neither the cards nor the "none yet" message', async () => {
    const { k } = await mount({ loading: true, items: [] })
    assert.equal(cards(k).length, 0)
    assert.doesNotMatch(k.bodyText(), /No course certificates yet/)
  })

  it('the section never prints a web address or a token', async () => {
    const { k } = await mount()
    assert.doesNotMatch(k.bodyText(), /https?:\/\/|token=/)
  })
})
