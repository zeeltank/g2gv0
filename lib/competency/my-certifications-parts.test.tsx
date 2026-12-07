import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { MyCertificationItem } from '../../services/competency/my-certifications'

/**
 * THE FIGURES AND THE EXPIRY LINE OF "MY CERTIFICATIONS" (UI-1, 7 Dec 2026; owner decisions 2 and 7, audit UX5).
 *
 * The expiry line was `text-amber-600` (3.19 to 1 against white) and the figures were `<Card onClick>`: reachable only with a mouse, and coloured by a square the audit measured at 2 to 3. Now the
 * line is in the foreground colour with a warning dot, and a figure that filters the list is a real button that says whether it is pressed.
 */

afterEach(disposeAll)

const credential = (over: Partial<MyCertificationItem> = {}): MyCertificationItem => ({
  id: 7, name: 'ISO 27001 Lead Auditor', issuing_body: 'BSI', certification_type: 'Industry Certification', credential_id: 'ISO-1', competency_id: null,
  status: 'valid', status_label: 'Active', compliance: 'Compliant', compliance_key: 'compliant', compliance_reason: 'Valid', verification_status: 'verified',
  issued_date: '2025-01-01', expiry_date: '2027-01-01', issued_date_label: '1 Jan 2025', expiry_date_label: '1 Jan 2027', days_to_expiry: 300, notes: null, documents: [], ...over,
})

async function expiry(item: MyCertificationItem) {
  const k = await kit()
  const { ExpiryLine } = await import('../../components/domain/competency/my-certifications')
  await k.render(k.h(ExpiryLine, { item, windowDays: 90 }))
  const span = k.all('span').find((s) => s.getAttribute('data-expiring') || s.textContent) as HTMLElement
  return { k, span, text: (k.bodyText() || '').replace(/\s+/g, ' ').trim(), html: k.w.document.body.innerHTML }
}

describe('the expiry line', () => {
  it('sets a credential inside the window in the foreground colour with a warning dot, and never in amber', async () => {
    const { span, text, html } = await expiry(credential({ days_to_expiry: 60, expiry_date_label: '5 Feb 2027' }))
    assert.equal(span.getAttribute('data-expiring'), 'soon')
    assert.match(text, /5 Feb 2027 · 60 days left/)
    assert.ok(html.includes('bg-warning'), 'a dot that carries the meaning')
    assert.ok(!/amber|orange/.test(html), 'no amber or orange class')
    assert.ok(/text-foreground/.test(html))
  })

  it('leaves a credential outside the window, an expired one and an open-ended one as they were', async () => {
    const far = await expiry(credential({ days_to_expiry: 300 }))
    assert.ok(!far.html.includes('bg-warning'), 'outside the window: no dot')
    assert.match(far.text, /300 days left/)
    await disposeAll()
    const past = await expiry(credential({ days_to_expiry: -3 }))
    assert.match(past.text, /expired 3 days ago/)
    assert.ok(past.html.includes('text-destructive'))
    await disposeAll()
    const open = await expiry(credential({ expiry_date: null, expiry_date_label: null, days_to_expiry: null }))
    assert.match(open.text, /Does not expire/)
  })
})

describe('a figure of the page', () => {
  it('is a button that says whether it is pressed when it filters the list, and a plain card when it does not', async () => {
    const k = await kit()
    const { SummaryTile } = await import('../../components/domain/competency/my-certifications')
    const clicks: string[] = []
    await k.render(k.h(SummaryTile, { dot: 'bg-success', label: 'Compliant', value: 2, hint: 'Valid and in date', loading: false, active: true, onClick: () => clicks.push('compliant') }))
    const button = k.one('button')
    assert.ok(button, 'a real button')
    assert.equal(button.getAttribute('aria-pressed'), 'true')
    assert.match(button.textContent ?? '', /Compliant/)
    await k.click(button)
    assert.deepEqual(clicks, ['compliant'])

    await k.render(k.h(SummaryTile, { dot: 'bg-success', label: 'Compliant', value: null, hint: 'Valid and in date', loading: false }))
    assert.equal(k.one('button'), null, 'nothing to press')
    assert.match(k.bodyText(), /—/, 'an unknown count is a dash, not two hyphens')
    assert.ok(!k.bodyText().includes('--'))
  })
})
