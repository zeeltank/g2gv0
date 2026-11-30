import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { opportunity } from './opportunity-fixtures'
import { REASONS } from './signal-fixtures'
import { compactModel, dateRows, istDateTime, sourceIdentity } from './signal-card-model'
import type { Opportunity } from '@/services/signals/opportunities'

/**
 * The canonical signal card: every source renders through the same compact card; "View full signal" opens sections A to H inline; a missing or malformed
 * field says "Not available" / "Not verified" and never crashes. Rendered for real in a fake browser; no backend.
 */

const service = (calls: string[] = []) => ({
  decide: async () => { throw new Error('no decision here') },
  get: async (id: number) => { calls.push(`get:${id}`); return { status: 1, data: opportunity({ id }) } },
  history: async (id: number) => { calls.push(`history:${id}`); return { status: 1, data: [] } },
  promote: async () => { throw new Error('no lead here') },
}) as never

async function draw(o: Opportunity, over: Record<string, unknown> = {}) {
  const k = await kit()
  const { SignalCard } = await import('@/components/domain/signals/scholar-signals-view')
  const changed: Opportunity[] = []
  await k.render(k.h(SignalCard, { o, reasons: REASONS, service: service(), onChanged: (n: Opportunity) => changed.push(n), ...over }))
  return { k, changed, toggle: () => k.one('[data-testid="toggle-full-signal"]') as HTMLButtonElement, article: () => k.one('article') as HTMLElement }
}

/** One fixture per source, as the server presents them (found_via / ai_source / entered_manually / research_run_id / import_source). */
const SOURCES: Array<{ name: string; kind: string; label: string; over: Partial<Opportunity> }> = [
  { name: 'LinkedIn connector', kind: 'linkedin', label: 'LinkedIn', over: { found_via: { kind: 'connector', platform: 'linkedin', label: 'LinkedIn' }, research_run_id: null } },
  { name: 'Facebook connector', kind: 'facebook', label: 'Facebook', over: { found_via: { kind: 'connector', platform: 'facebook_page', label: 'Facebook' }, research_run_id: null } },
  { name: 'Instagram connector', kind: 'instagram', label: 'Instagram', over: { found_via: { kind: 'connector', platform: 'instagram_business', label: 'Instagram' }, research_run_id: null } },
  { name: 'YouTube connector', kind: 'youtube', label: 'YouTube', over: { found_via: { kind: 'connector', platform: 'youtube', label: 'YouTube' }, research_run_id: null } },
  { name: 'public web page connector', kind: 'web_page', label: 'Web page connector', over: { found_via: { kind: 'connector', platform: 'public_web_page', label: 'Web page connector' }, research_run_id: null } },
  { name: 'Claude delivery', kind: 'ai', label: 'Claude', over: { ai_source: 'claude', found_via: { kind: 'connector', platform: 'ai_claude', label: 'Claude' }, research_run_id: null } },
  { name: 'GPT delivery', kind: 'ai', label: 'GPT', over: { ai_source: 'gpt', found_via: { kind: 'connector', platform: 'ai_gpt', label: 'GPT' }, research_run_id: null } },
  { name: 'DeepSeek delivery', kind: 'ai', label: 'DeepSeek', over: { ai_source: 'deepseek', found_via: { kind: 'connector', platform: 'ai_deepseek', label: 'DeepSeek' }, research_run_id: null } },
  { name: 'Gemini delivery', kind: 'ai', label: 'Gemini', over: { ai_source: 'gemini', found_via: { kind: 'connector', platform: 'ai_gemini', label: 'Gemini' }, research_run_id: null } },
  { name: 'ingested URL', kind: 'url', label: 'Web page', over: { found_via: { kind: 'ingestion', platform: null, label: 'Web page' }, ingestion_source_id: 5, research_run_id: null } },
  { name: 'ingested document', kind: 'document', label: 'Document', over: { found_via: { kind: 'ingestion', platform: null, label: 'Document' }, ingestion_source_id: 6, research_run_id: null } },
  { name: 'web research', kind: 'research', label: 'Web research', over: { found_via: null, research_run_id: 81 } },
  { name: 'API / CSV import', kind: 'import', label: 'crm-export.csv', over: { found_via: null, research_run_id: null, import_source: 'crm-export.csv' } },
  { name: 'manual entry', kind: 'manual', label: 'Added by hand', over: { found_via: null, research_run_id: null, entered_manually: true, import_source: 'manual-entry', captured_on: '2026-11-02' } },
]

describe('the canonical signal card: every source, one compact format', () => {
  afterEach(disposeAll)

  for (const s of SOURCES) {
    it(`${s.name}: organisation, headline, priority, product, buyer type, source chip with its kind, event date, and nothing long`, async () => {
      const o = opportunity({ buyer_type: 'Government school', location: 'Surat, Gujarat', ...s.over })
      assert.equal(sourceIdentity(o).kind, s.kind)
      const { k, article } = await draw(o)
      const text = article().textContent!
      assert.ok(text.includes('Example School District'), 'organisation')
      assert.ok(text.includes('District office invites bids for a school management system'), 'headline')
      assert.ok(text.includes('Surat, Gujarat'), 'location line')
      assert.equal(k.one('[data-testid="card-priority"]')!.textContent, 'High priority')
      assert.equal(k.one('[data-chip="product"]')!.textContent, 'Scholar')
      assert.equal(k.one('[data-chip="buyer"]')!.textContent, 'Government school')
      const chip = k.one('[data-chip="source"]')!
      assert.equal(chip.getAttribute('data-source-kind'), s.kind)
      assert.equal(chip.textContent, s.label)
      assert.equal(chip.querySelector('svg') !== null, true, 'the source has an icon')
      assert.equal(k.one('[data-chip="event"]')!.textContent, 'Event 12 Oct 2026')
      // the compact card carries none of the long material
      assert.equal(k.one('[data-testid="signal-expanded"]'), null)
      assert.equal(k.one('[data-testid="signal-contact"]'), null, 'contact details are not on the compact card')
      assert.ok(!/Evidence & source|Contact intelligence|Dates & tracking/.test(text))
      assert.ok(!text.includes('sealed bids for the supply'), 'no verbatim evidence in the compact view')
    })
  }

  it('the compact card keeps every existing action and the Find contacts button, and says nothing of contacts', async () => {
    const o = opportunity({ contact: { status: 'not_available', name: null, designation: null, company: null, email: null, phone: null, website: null, linkedin: null, location: [], email_source: null, phone_source: null, contacts: [], research: { state: 'not_searched', searched_at: null, can_search: true }, verified: false, message: 'Not available' } })
    const { k, article } = await draw(o)
    const labels = Array.from(article().querySelectorAll('button')).map((b) => b.textContent)
    for (const want of ['Find contacts', 'Contacted', 'Reviewed', 'Not relevant…', 'Convert to lead', 'View full signal']) assert.ok(labels.includes(want), `${want} is offered (${labels.join(' | ')})`)
    assert.equal(k.one('[data-testid="signal-contact"]'), null)
  })

  it('a chip whose value is missing is hidden, and a priority that is not High/Medium/Low is not shown', async () => {
    const o = opportunity({ product_master_name: null, relevant_offer_name: null, product_name: null, buyer_type: null, buyer_segment: null, event_date: null, priority: 'Urgent' as never, location: null })
    const { k } = await draw(o)
    assert.equal(k.one('[data-chip="product"]'), null)
    assert.equal(k.one('[data-chip="buyer"]'), null)
    assert.equal(k.one('[data-chip="event"]'), null)
    assert.equal(k.one('[data-testid="card-priority"]'), null)
    assert.equal(k.one('[data-testid="card-location"]'), null)
  })
})

describe('the canonical signal card: View full signal / Show less', () => {
  afterEach(disposeAll)

  it('opens inline on the same card (aria-expanded, no navigation), shows sections A to H, and closes again', async () => {
    const { k, toggle, article } = await draw(opportunity())
    assert.equal(toggle().getAttribute('aria-expanded'), 'false')
    assert.equal(toggle().textContent, 'View full signal')
    const before = k.all('article').length
    await k.click(toggle())
    await k.tick(20)
    assert.equal(toggle().getAttribute('aria-expanded'), 'true')
    assert.equal(toggle().textContent, 'Show less')
    assert.equal(k.all('article').length, before, 'the same card, not a new page or a second card')
    const headings = Array.from(article().querySelectorAll('[data-testid="signal-expanded"] h3')).map((h) => h.textContent)
    for (const letter of ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']) assert.ok(headings.some((h) => h?.startsWith(`${letter} ·`)), `section ${letter} (${headings.join(' | ')})`)
    assert.equal(toggle().getAttribute('aria-controls'), article().querySelector('[data-testid="signal-expanded"]')!.parentElement!.id)

    await k.click(k.one('[data-testid="show-less"]')!)
    await k.tick(10)
    assert.equal(k.one('[data-testid="signal-expanded"]'), null)
    assert.equal(toggle().getAttribute('aria-expanded'), 'false')
  })

  it('reads the decision history on the first open only', async () => {
    const calls: string[] = []
    const { k, toggle } = await draw(opportunity({ id: 9 }), { service: service(calls) })
    assert.deepEqual(calls, [])
    await k.click(toggle()); await k.tick(20)
    await k.click(toggle()); await k.tick(10)
    await k.click(toggle()); await k.tick(20)
    assert.deepEqual(calls, ['history:9'])
  })

  it('the source link has an href and opens in a new tab; the quote is shown as the source\'s own wording', async () => {
    const { k, toggle, article } = await draw(opportunity())
    await k.click(toggle()); await k.tick(20)
    const links = Array.from(article().querySelectorAll('a')).filter((a) => a.getAttribute('href') === 'https://district-notices.example/tenders/42')
    assert.ok(links.length >= 1)
    for (const a of links) { assert.equal(a.getAttribute('target'), '_blank'); assert.match(a.getAttribute('rel') ?? '', /noopener/) }
    assert.match(article().textContent!, /“invites sealed bids for the supply and rollout/)
  })

  it('a javascript: source address is never a link', async () => {
    const o = opportunity({ source_url: 'javascript:alert(1)', primary_source: null, card: undefined, assessment: null })
    const { k, toggle, article } = await draw(o)
    await k.click(toggle()); await k.tick(20)
    assert.equal(Array.from(article().querySelectorAll('a')).some((a) => (a.getAttribute('href') ?? '').startsWith('javascript')), false)
  })

  it('confirmed, inference and hypothesis read differently, and our reading sits in its own labelled box', async () => {
    const seen: string[] = []
    for (const level of ['confirmed', 'inference', 'hypothesis'] as const) {
      const { k, toggle, article } = await draw(opportunity({ claim_level: level }))
      await k.click(toggle()); await k.tick(20)
      const badge = article().querySelector('[data-claim]')!
      assert.equal(badge.getAttribute('data-claim'), level)
      seen.push(badge.textContent!)
      assert.ok(article().querySelector('[data-testid="our-reading"]')!.textContent!.includes('Our reading, not stated in the source'))
      if (level !== 'confirmed') assert.ok(!/Confirmed/.test(badge.textContent!), `${level} is not shown as confirmed`)
      await disposeAll()
    }
    assert.equal(new Set(seen).size, 3)
  })

  it('suggestions are labelled as suggestions, not facts', async () => {
    const { k, toggle, article } = await draw(opportunity({ likely_stakeholder: 'Head of IT', entry_point: 'Principal', soft_marketing_angle: 'Offer a demo' }))
    await k.click(toggle()); await k.tick(20)
    const f = article().querySelector('[data-section="F"]')!
    assert.match(f.textContent!, /Suggestions from our analysis, not verified facts/)
    assert.match(f.textContent!, /Head of IT/)
    assert.match(f.textContent!, /Principal/)
  })
})

describe('the canonical signal card: contacts', () => {
  afterEach(disposeAll)
  const person = (over: Record<string, unknown>) => ({ name: null, designation: null, email: null, phone: null, linkedin: null, source_url: null, email_source_url: null, phone_source_url: null, verification: 'unverified', ...over })
  const withContacts = (contacts: unknown[]) => opportunity({ contact: { status: 'partial', name: null, designation: null, company: 'X', email: null, phone: null, website: null, linkedin: null, location: [], email_source: null, phone_source: null, contacts, research: { state: 'found', searched_at: null, can_search: true }, verified: false, message: 'm' } as never })

  it('lists several contacts (two people with the same name stay two), with department, consent and verification', async () => {
    const o = withContacts([
      person({ name: 'A Sharma', designation: 'Principal', department: 'Admin', email: 'a@x.org', consent_status: 'unknown', contact_source: 'found' }),
      person({ name: 'A Sharma', designation: 'IT Head', department: 'IT', phone: '+919876543210', consent_status: 'granted', email_opt_out: true, researched_at: '2026-11-02T08:12:00+00:00' }),
    ])
    const { k, toggle } = await draw(o)
    await k.click(toggle()); await k.tick(20)
    const found = k.all('[data-testid="found-contact"]')
    assert.equal(found.length, 2)
    assert.match(found[0].textContent!, /Admin/)
    assert.match(found[0].textContent!, /Consent: Not recorded/)
    assert.match(found[0].textContent!, /Unverified/)
    assert.match(found[1].textContent!, /Consent: granted/)
    assert.match(found[1].textContent!, /Opted out of email/)
    assert.match(found[1].textContent!, /2 Nov 2026, 1:42 pm IST/)
    assert.match(found[0].textContent!, /Phone\s*Not Available/)
  })

  it('Find contacts works from the compact card and from the contact section, with one shared state', async () => {
    const asked: number[] = []
    const { SignalCard } = await import('@/components/domain/signals/scholar-signals-view')
    const k = await kit()
    const o = withContacts([])
    const { signalReviewService } = await import('@/services/signal-review/signal-review-service')
    const original = signalReviewService.researchContacts
    ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = async (id: number) => { asked.push(id); return { status: 1, message: 'Searching public sources.' } }
    try {
      // the hook captured the real function at render, so replace before rendering
      await k.render(k.h(SignalCard, { o, reasons: REASONS, service: service(), onChanged: () => {} }))
      await k.click(k.one('[data-testid="find-contacts-compact"]')!)
      await k.tick(10)
      assert.deepEqual(asked, [o.id])
      assert.match(k.bodyText(), /Searching public sources\./)
      await k.click(k.one('[data-testid="toggle-full-signal"]')!); await k.tick(20)
      await k.click(k.one('[data-testid="find-contacts"]')!); await k.tick(10)
      assert.deepEqual(asked, [o.id, o.id])
    } finally {
      ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = original
    }
  })

  it('a signal with no contact block still opens, and says contact details are not available', async () => {
    const { k, toggle, article } = await draw(opportunity({ contact: undefined }))
    await k.click(toggle()); await k.tick(20)
    assert.match(article().querySelector('[data-section="D"]')!.textContent!, /not available/i)
  })
})

describe('the canonical signal card: missing and malformed records', () => {
  afterEach(disposeAll)

  it('a bare record (no card face, no assessment, nulls everywhere) renders compact and expanded with "Not available"', async () => {
    const bare = { id: 1, company_id: 1, company_name: null, title: null, review_status: 'New', confirmed_facts: null, unverified_claims: 'oops', matched_offers: 'x', contact: { contacts: 'bad' } } as unknown as Opportunity
    const { k, toggle, article } = await draw(bare)
    assert.match(article().textContent!, /Organisation not named/)
    assert.match(article().textContent!, /Untitled signal/)
    await k.click(toggle()); await k.tick(20)
    assert.match(article().textContent!, /Not available/)
    assert.doesNotMatch(article().textContent!, /undefined|null|NaN|Invalid Date/)
  })

  it('dates: IST for moments, a plain day for event dates; an unparseable date is Not available, never today', async () => {
    assert.equal(istDateTime('2026-11-02T13:42:00+05:30'), '2 Nov 2026, 1:42 pm IST')
    assert.equal(istDateTime('2026-11-02T20:30:00Z'), '3 Nov 2026, 2:00 am IST', 'a UTC evening is the next IST morning')
    assert.equal(istDateTime('not a date'), null)
    const rows = Object.fromEntries(dateRows(opportunity({ first_discovered_at: '2026-11-02T13:42:00+05:30', created_at: '2026-11-05T09:00:00+05:30', event_date: '2026-10-12', last_verified_at: 'junk' })).map((r) => [r.key, r.value]))
    assert.equal(rows.generated, '2 Nov 2026, 1:42 pm IST', 'generation date comes from first_discovered_at')
    assert.equal(rows.event, '12 Oct 2026')
    assert.equal(rows.ingested, '5 Nov 2026, 9:00 am IST')
    assert.notEqual(rows.generated, rows.event)
    assert.equal(rows.last_verified, null)
  })

  it('the expanded card shows the generation date apart from the event date, in IST, and no invented import history', async () => {
    const { k, toggle, article } = await draw(opportunity({ created_at: '2026-11-05T09:00:00+05:30' }))
    await k.click(toggle()); await k.tick(20)
    const g = article().querySelector('[data-section="G"]')!.textContent!
    assert.match(g, /Signal generated2 Nov 2026, 1:42 pm IST/)
    assert.match(g, /Source event date12 Oct 2026/)
    const h = article().querySelector('[data-section="H"]')!.textContent!
    assert.match(h, /Not recorded: no re-import log is kept yet/)
    assert.match(h, /Processing statusNot recorded on the signal/)
  })

  it('compactModel never throws on junk', () => {
    for (const junk of [{}, { card: null }, { company_name: 5, title: {} }, { location: ['a'] }] as unknown[]) {
      const m = compactModel(junk as Partial<Opportunity>)
      assert.equal(typeof m.headline, 'string')
    }
  })
})
