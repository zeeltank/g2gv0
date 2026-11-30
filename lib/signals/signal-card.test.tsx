import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { opportunity } from './opportunity-fixtures'
import { REASONS } from './signal-fixtures'
import { compactModel, dateRows, istDateTime, productMatch, sourceIdentity } from './signal-card-model'
import type { Opportunity } from '@/services/signals/opportunities'

/**
 * The canonical signal card: ONE short card for every source, showing five things (name and overview, product and percent, evidence link/date/platform,
 * contacts, next step); a missing or malformed field is simply not rendered and never crashes. The decision history is one collapsed line.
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
  const openHistory = async () => {
    const d = k.one('[data-testid="history-details"]') as HTMLDetailsElement
    await k.act(async () => { d.open = true; d.dispatchEvent(new Event('toggle')) })
    await k.tick(20)
  }
  return { k, changed, openHistory, article: () => k.one('article') as HTMLElement }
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

describe('the short signal card: every source, one format', () => {
  afterEach(disposeAll)

  for (const s of SOURCES) {
    it(`${s.name}: name, overview, and evidence shows ONLY link, date and platform (${s.label})`, async () => {
      const o = opportunity({ buyer_type: 'Government school', location: 'Surat, Gujarat', ...s.over })
      assert.equal(sourceIdentity(o).kind, s.kind)
      const { k, article } = await draw(o)
      const text = article().textContent!
      assert.ok(text.includes('Example School District'), 'organisation')
      assert.ok(text.includes('Surat, Gujarat'), 'location under the name')
      assert.equal(k.one('[data-testid="card-headline"]')!.textContent, 'District office invites bids for a school management system')
      assert.ok(k.one('[data-testid="card-summary"]')!.textContent!.length > 0, 'a short overview')
      assert.equal(k.one('[data-testid="card-priority"]')!.textContent, 'High priority')
      const platform = k.one('[data-testid="card-platform"]')!
      assert.equal(platform.getAttribute('data-source-kind'), s.kind)
      assert.equal(platform.textContent, s.label)
      assert.equal(platform.querySelector('svg') !== null, true, 'the platform has its icon')
      assert.equal(k.one('[data-testid="card-date"]')!.textContent, '12 Oct 2026')
      const link = k.one('[data-testid="card-source-link"]') as HTMLAnchorElement
      assert.equal(link.getAttribute('href'), 'https://district-notices.example/tenders/42')
      assert.equal(link.getAttribute('target'), '_blank')
      assert.match(link.getAttribute('rel') ?? '', /noopener/)
      assert.ok(!text.includes('sealed bids for the supply'), 'no quote')
      assert.doesNotMatch(text, /Page text read|Evidence level|Found via|Connector:|Evidence & source|Contact intelligence|Buyer & organisation|Government school/)
    })
  }

  it('shows the name and a short overview (clamped to two lines)', async () => {
    const { k } = await draw(opportunity())
    assert.match(k.one('[data-testid="card-headline"]')!.textContent!, /District office invites bids/)
    assert.match(k.one('[data-testid="card-summary"]')!.className, /line-clamp-2/)
  })

  it('a short tag tells a stated fact from an estimate: Confirmed, or Our estimate for an inference or a hypothesis', async () => {
    const seen: Record<string, string> = {}
    for (const level of ['confirmed', 'inference', 'hypothesis'] as const) {
      const { k } = await draw(opportunity({ claim_level: level }))
      const tag = k.one('[data-testid="card-claim"]')!
      assert.equal(tag.getAttribute('data-claim'), level)
      seen[level] = tag.textContent!
      await disposeAll()
    }
    assert.equal(seen.confirmed, 'Confirmed')
    assert.equal(seen.inference, 'Our estimate')
    assert.equal(seen.hypothesis, 'Our estimate')
    assert.notEqual(seen.confirmed, seen.inference, 'an estimate never reads as confirmed')
  })

  it('no claim tag when the level is unknown or malformed', async () => {
    for (const level of [null, undefined, 'bogus'] as const) {
      const { k } = await draw(opportunity({ claim_level: level as never }))
      assert.equal(k.one('[data-testid="card-claim"]'), null)
      await disposeAll()
    }
  })

  it('product with the percent from matched_offers[0]', async () => {
    const o = opportunity({ matched_offers: [{ offer_id: 'S1', offer_name: 'Scholar Learn', match_score: 87, matched_need_codes: [], readiness_status: null, readiness_at_match: null, is_deliverable: true, match_status: null, rationale: null }] as never })
    const { k } = await draw(o)
    assert.match(k.one('[data-testid="card-product"]')!.textContent!, /Scholar Learn/)
    assert.equal(k.one('[data-testid="card-match-percent"]')!.textContent, '87% match')
    assert.equal(k.one('[data-testid="card-fit-total"]'), null, 'the percent wins, no second number')
  })

  it('no recorded percent: the product name and the recorded fit total only, never an invented percent', async () => {
    const { k, article } = await draw(opportunity())
    assert.match(k.one('[data-testid="card-product"]')!.textContent!, /Scholar/)
    assert.equal(k.one('[data-testid="card-match-percent"]'), null)
    assert.match(k.one('[data-testid="card-fit-total"]')!.textContent!, /Fit score 71/)
    assert.doesNotMatch(article().textContent!, /%/)
    const bare = opportunity({ assessment: null, matched_offers: [{ offer_id: 'S1', offer_name: 'Scholar Learn', match_score: null }] as never })
    assert.deepEqual({ ...productMatch(bare) }, { name: 'Scholar Learn', percent: null, fitTotal: null, fitMax: null, fitBand: null })
    await disposeAll()
    const again = await draw(bare)
    assert.equal(again.k.one('[data-testid="card-match-percent"]'), null)
    assert.doesNotMatch(again.article().textContent!, /%/)
  })

  it('no product at all: no product row', async () => {
    const { k } = await draw(opportunity({ product_master_name: null, relevant_offer_name: null, product_name: null, matched_offers: [] }))
    assert.equal(k.one('[data-testid="card-product"]'), null)
  })

  it('missing evidence pieces are not rendered: the date falls back to the published day, and with nothing recorded the evidence line is gone', async () => {
    const a = await draw(opportunity({ event_date: null, source_published_at: '2026-10-03' }))
    assert.equal(a.k.one('[data-testid="card-date"]')!.textContent, '3 Oct 2026')
    await disposeAll()
    const b = await draw(opportunity({ event_date: null, source_published_at: null, source_url: null, primary_source: null, assessment: null, card: undefined, found_via: null, research_run_id: null }))
    assert.equal(b.k.one('[data-testid="card-evidence"]'), null)
  })

  it('a javascript: source address is never a link', async () => {
    const o = opportunity({ source_url: 'javascript:alert(1)', primary_source: null, card: undefined, assessment: null })
    const { k, article } = await draw(o)
    assert.equal(k.one('[data-testid="card-source-link"]'), null)
    assert.equal(Array.from(article().querySelectorAll('a')).some((a) => (a.getAttribute('href') ?? '').startsWith('javascript')), false)
  })

  it('the next step is what_to_do, else the soft angle, else the recommended action, and hidden when missing', async () => {
    const a = await draw(opportunity({ card: { what_to_do: 'Call the principal' } as never, soft_marketing_angle: 'Offer a demo' }))
    assert.match(a.k.one('[data-testid="card-next-step"]')!.textContent!, /Call the principal/)
    await disposeAll()
    const b = await draw(opportunity({ soft_marketing_angle: 'Offer a demo' }))
    assert.match(b.k.one('[data-testid="card-next-step"]')!.textContent!, /Offer a demo/)
    await disposeAll()
    const c = await draw(opportunity())
    assert.match(c.k.one('[data-testid="card-next-step"]')!.textContent!, /Send a proposal/)
    await disposeAll()
    const d = await draw(opportunity({ recommended_action: null }))
    assert.equal(d.k.one('[data-testid="card-next-step"]'), null)
  })

  it('there is no View full signal button and none of the removed sections, chips or notes', async () => {
    const { k, article } = await draw(opportunity({ buyer_type: 'Government school', industry: 'Education', website: 'https://school.example', likely_stakeholder: 'Head of IT', entry_point: 'Principal', trigger_summary: 'Tender open', days_left: 4 }))
    const text = article().textContent!
    assert.equal(k.one('[data-testid="toggle-full-signal"]'), null)
    assert.equal(k.one('[data-testid="signal-expanded"]'), null)
    assert.equal(article().querySelector('[aria-expanded]'), null)
    assert.doesNotMatch(text, /View full signal|Show less|Buyer & organisation|Evidence & source|Contact intelligence|Recommended actions|Buying trigger|Why it matters|Industry|ICP|days left|Government school|Head of IT|Event 12 Oct/)
    assert.equal(k.one('[data-chip]'), null)
    assert.ok(!text.includes('sealed bids for the supply'), 'no quote')
    assert.doesNotMatch(text, /Page text read|Search snippet|Confirmed by the source|Inference/)
  })

  it('keeps every existing action and the Find contacts button', async () => {
    const o = opportunity({ contact: { status: 'not_available', name: null, designation: null, company: null, email: null, phone: null, website: null, linkedin: null, location: [], email_source: null, phone_source: null, contacts: [], research: { state: 'not_searched', searched_at: null, can_search: true }, verified: false, message: 'Not available' } })
    const { article } = await draw(o)
    const labels = Array.from(article().querySelectorAll('button')).map((b) => b.textContent)
    for (const want of ['Find contacts', 'Contacted', 'Reviewed', 'Not relevant…', 'Convert to lead']) assert.ok(labels.includes(want), `${want} is offered (${labels.join(' | ')})`)
  })

  it('an action still works: Convert to lead asks first', async () => {
    const { k, article } = await draw(opportunity())
    await k.click(Array.from(article().querySelectorAll('button')).find((b) => b.textContent === 'Convert to lead')!)
    await k.tick(20)
    assert.ok(k.all('[role="alertdialog"], [role="dialog"]').some((d) => d.textContent?.includes('Convert this signal to a lead?')))
  })

  it('a missing priority, product or location is not rendered, and a priority that is not High/Medium/Low is not shown', async () => {
    const o = opportunity({ product_master_name: null, relevant_offer_name: null, product_name: null, event_date: null, priority: 'Urgent' as never, location: null })
    const { k } = await draw(o)
    assert.equal(k.one('[data-testid="card-product"]'), null)
    assert.equal(k.one('[data-testid="card-priority"]'), null)
    assert.equal(k.one('[data-testid="card-location"]'), null)
  })
})

describe('the short signal card: decision history', () => {
  afterEach(disposeAll)

  it('is one collapsed line, and is read only when opened (and only once)', async () => {
    const calls: string[] = []
    const { k, openHistory } = await draw(opportunity({ id: 9 }), { service: service(calls) })
    const d = k.one('[data-testid="history-details"]') as HTMLDetailsElement
    assert.equal(d.open, false)
    assert.equal(d.querySelector('summary')!.textContent, 'Decision history')
    assert.deepEqual(calls, [])
    await openHistory()
    d.open = false
    await openHistory()
    assert.deepEqual(calls, ['history:9'])
  })
})

describe('the short signal card: contacts', () => {
  afterEach(disposeAll)
  const person = (over: Record<string, unknown>) => ({ name: null, designation: null, email: null, phone: null, linkedin: null, source_url: null, email_source_url: null, phone_source_url: null, verification: 'unverified', ...over })
  const withContacts = (contacts: unknown[]) => opportunity({ contact: { status: 'partial', name: null, designation: null, company: 'X', email: null, phone: null, website: null, linkedin: null, location: [], email_source: null, phone_source: null, contacts, research: { state: 'found', searched_at: null, can_search: true }, verified: false, message: 'm' } as never })

  it('shows a person with only the fields they have, and the verification badge', async () => {
    const { k } = await draw(withContacts([person({ name: 'A Sharma', designation: 'Principal', email: 'a@x.org', linkedin: 'https://linkedin.com/in/a', verification: 'verified' })]))
    const found = k.all('[data-testid="found-contact"]')
    assert.equal(found.length, 1)
    const t = found[0].textContent!
    assert.match(t, /A Sharma/); assert.match(t, /Principal/); assert.match(t, /a@x\.org/); assert.match(t, /LinkedIn/); assert.match(t, /Verified/)
    assert.doesNotMatch(t, /Phone|Not Available|Not recorded|Consent/)
  })

  it('shows at most 2 contacts, primary first, with "+N more"', async () => {
    const { k } = await draw(withContacts([person({ name: 'P1', email: 'p1@x.org' }), person({ name: 'P2', email: 'p2@x.org' }), person({ name: 'Primary', email: 'pr@x.org', is_primary: true }), person({ name: 'P4', phone: '+919876543210' })]))
    const found = k.all('[data-testid="found-contact"]')
    assert.equal(found.length, 2)
    assert.match(found[0].textContent!, /Primary/)
    assert.match(found[1].textContent!, /P1/)
    assert.equal(k.one('[data-testid="contacts-more"]')!.textContent, '+2 more')
  })

  it('exactly two contacts: no "+N more"', async () => {
    const { k } = await draw(withContacts([person({ name: 'P1', email: 'a@x.org' }), person({ name: 'P2', email: 'b@x.org' })]))
    assert.equal(k.one('[data-testid="contacts-more"]'), null)
  })

  it('a contact with no email, phone or LinkedIn says so once, with Unverified', async () => {
    const { k } = await draw(withContacts([person({ name: 'B Rao', designation: 'Clerk' })]))
    const t = k.all('[data-testid="found-contact"]')[0].textContent!
    assert.match(t, /No direct contact details found/)
    assert.match(t, /Unverified/)
    assert.doesNotMatch(t, /Not Available|Not recorded|Phone|Email/)
  })

  it('no contacts: one "not available yet" line, and the Find contacts button', async () => {
    const { k, article } = await draw(withContacts([]))
    assert.equal(k.all('[data-testid="found-contact"]').length, 0)
    assert.match(k.one('[data-testid="contact-none"]')!.textContent!, /not available yet/)
    assert.equal(article().textContent!.match(/not available yet/g)!.length, 1)
    assert.ok(k.one('[data-testid="find-contacts-compact"]'))
  })

  it('a signal with no contact block shows the same single line and no Find contacts button', async () => {
    const { k } = await draw(opportunity({ contact: undefined }))
    assert.match(k.one('[data-testid="contact-none"]')!.textContent!, /not available yet/)
    assert.equal(k.one('[data-testid="find-contacts-compact"]'), null)
  })

  it('Find contacts asks for the search and shows its message', async () => {
    const asked: number[] = []
    const { SignalCard } = await import('@/components/domain/signals/scholar-signals-view')
    const k = await kit()
    const o = withContacts([])
    const { signalReviewService } = await import('@/services/signal-review/signal-review-service')
    const original = signalReviewService.researchContacts
    ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = async (id: number) => { asked.push(id); return { status: 1, message: 'Searching public sources.' } }
    try {
      await k.render(k.h(SignalCard, { o, reasons: REASONS, service: service(), onChanged: () => {} }))
      await k.click(k.one('[data-testid="find-contacts-compact"]')!)
      await k.tick(10)
      assert.deepEqual(asked, [o.id])
      assert.match(k.bodyText(), /Searching public sources\./)
    } finally {
      ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = original
    }
  })
})

describe('the short signal card: missing and malformed records', () => {
  afterEach(disposeAll)

  it('a bare record (no card face, no assessment, nulls everywhere) renders with no placeholders and does not crash', async () => {
    const bare = { id: 1, company_id: 1, company_name: null, title: null, review_status: 'New', confirmed_facts: null, unverified_claims: 'oops', matched_offers: 'x', contact: { contacts: 'bad' } } as unknown as Opportunity
    const { article } = await draw(bare)
    assert.match(article().textContent!, /Organisation not named/)
    assert.match(article().textContent!, /Untitled signal/)
    assert.doesNotMatch(article().textContent!, /Not available|Not recorded|undefined|null|NaN|Invalid Date/)
  })

  it('dates: IST for moments, a plain day for event dates; an unparseable date is null, never today', async () => {
    assert.equal(istDateTime('2026-11-02T13:42:00+05:30'), '2 Nov 2026, 1:42 pm IST')
    assert.equal(istDateTime('2026-11-02T20:30:00Z'), '3 Nov 2026, 2:00 am IST', 'a UTC evening is the next IST morning')
    assert.equal(istDateTime('not a date'), null)
    const rows = Object.fromEntries(dateRows(opportunity({ first_discovered_at: '2026-11-02T13:42:00+05:30', created_at: '2026-11-05T09:00:00+05:30', event_date: '2026-10-12', last_verified_at: 'junk' })).map((r) => [r.key, r.value]))
    assert.equal(rows.generated, '2 Nov 2026, 1:42 pm IST')
    assert.equal(rows.event, '12 Oct 2026')
    assert.equal(rows.last_verified, null)
  })

  it('compactModel and productMatch never throw on junk', () => {
    for (const junk of [{}, { card: null }, { company_name: 5, title: {} }, { location: ['a'] }, { matched_offers: 'x' }, { matched_offers: [null] }] as unknown[]) {
      assert.equal(typeof compactModel(junk as Partial<Opportunity>).headline, 'string')
      productMatch(junk as Partial<Opportunity>)
    }
  })
})
