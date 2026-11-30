import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { opportunity } from './opportunity-fixtures'
import { REASONS } from './signal-fixtures'
import { dateRows, istDateTime, sourceIdentity } from './signal-card-model'
import type { Opportunity } from '@/services/signals/opportunities'

/**
 * The signal card, for every source, in one structure: five pills, the organisation, the Overview, two boxes (Why it matters / What to do, each opening on
 * its own), a folded Contact details section, Evidence and details (a native details, as it always was) and the actions. A missing or malformed field is
 * simply not drawn and never crashes.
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
  const article = () => k.one('article') as HTMLElement
  const details = () => Array.from(article().querySelectorAll('details')).find((d) => d.querySelector('summary')?.textContent === 'Evidence and details') as HTMLDetailsElement
  const openDetails = async () => {
    await k.act(async () => { details().open = true; details().dispatchEvent(new Event('toggle')) })
    await k.tick(20)
  }
  const toggle = (id: string) => k.one(`[data-testid="toggle-${id}"]`) as HTMLButtonElement
  const panelOf = (btn: HTMLElement) => article().ownerDocument.getElementById(btn.getAttribute('aria-controls')!) as HTMLElement
  return { k, changed, article, details, openDetails, toggle, panelOf }
}

const card = {
  organisation_line: 'Example School District, Surat',
  needs_line: 'The district asks for bids on a school management system',
  headline: 'unused headline',
  context: 'A notice invites sealed bids across 14 schools.',
  so_what: 'A funded tender is open now, so the window to bid is short.',
  what_to_do: 'Call the district IT head this week.',
} as never

const OFFERS = [
  { offer_id: 'S1', offer_name: 'Scholar Learn', match_score: 87, rationale: 'Covers fee and attendance.' },
  { offer_id: 'S2', offer_name: 'Scholar Fees', match_score: 61, rationale: null },
] as never

/** A signal with a value behind every pill and box. */
function rich(over: Partial<Opportunity> = {}): Opportunity {
  return opportunity({
    strength: 'hot',
    buying_intent: 'strong',
    card,
    matched_offers: OFFERS,
    likely_stakeholder: 'District IT head',
    entry_point: 'The tender desk',
    what_we_could_sell: 'A school management suite',
    partner_route_note: 'Through the state partner',
    recommended_action: 'Send a proposal.',
    signal_family: { code: 'digitisation', label: 'Digitisation project', examples: 'x' },
    source_published_at: '2026-11-18',
    date_info: { status: 'source_date_only', date: '2026-11-18' },
    assessment: {
      region: { requested: 'Gujarat', status: 'confirmed', matched: 'Surat, Gujarat', basis: 'the source names it' },
      evidence_class: 'strong_indicator',
      evidence: { quote_verified: true, read_as: 'page_text', date_provenance: 'visible_absolute', source_published_at: '2026-11-18' },
      fit: { total: 71, band: 'High', components: { product: { score: 20, max: 25, why: 'asks for a school management system' } } },
      product_fit: { name: 'Scholar Learn', what_it_does: 'runs the school day', reason: 'the tender asks for it' },
      sales_pull: [{ category: 'fees', label: 'Fee collection', rationale: 'asks for it', basis: 'observed' }],
      unverified: ['Whether funding is approved'],
      provenance: { public_fact: { quote: 'invites sealed bids for the supply of a school management system', source_url: 'https://district-notices.example/tenders/42', source_title: 'Tender notice 42' } },
    } as never,
    contact: {
      status: 'partial', name: null, designation: null, company: 'Example School District', email: null, phone: null, website: null, linkedin: null, location: [],
      email_source: null, phone_source: null, verified: false, message: 'Only the organisation is known.',
      contacts: [{ name: 'A Sharma', designation: 'Principal', department: 'Admin', contact_source: 'found', email: 'a@x.org', phone: null, linkedin: null, source_url: 'https://x.org/team', email_source_url: 'https://x.org/team', phone_source_url: null, verification: 'unverified' }],
      research: { state: 'found', searched_at: null, can_search: true },
    } as never,
    ...over,
  })
}

/** One fixture per source, as the server presents them (found_via / ai_source / entered_manually / research_run_id / import_source). */
const SOURCES: Array<{ name: string; kind: string; over: Partial<Opportunity> }> = [
  { name: 'LinkedIn connector', kind: 'linkedin', over: { found_via: { kind: 'connector', platform: 'linkedin', label: 'LinkedIn' }, research_run_id: null } },
  { name: 'Facebook connector', kind: 'facebook', over: { found_via: { kind: 'connector', platform: 'facebook_page', label: 'Facebook' }, research_run_id: null } },
  { name: 'Instagram connector', kind: 'instagram', over: { found_via: { kind: 'connector', platform: 'instagram_business', label: 'Instagram' }, research_run_id: null } },
  { name: 'YouTube connector', kind: 'youtube', over: { found_via: { kind: 'connector', platform: 'youtube', label: 'YouTube' }, research_run_id: null } },
  { name: 'public web page connector', kind: 'web_page', over: { found_via: { kind: 'connector', platform: 'public_web_page', label: 'Web page connector' }, research_run_id: null } },
  { name: 'Claude delivery', kind: 'ai', over: { ai_source: 'claude', found_via: { kind: 'connector', platform: 'ai_claude', label: 'Claude' }, research_run_id: null } },
  { name: 'GPT delivery', kind: 'ai', over: { ai_source: 'gpt', found_via: { kind: 'connector', platform: 'ai_gpt', label: 'GPT' }, research_run_id: null } },
  { name: 'DeepSeek delivery', kind: 'ai', over: { ai_source: 'deepseek', found_via: { kind: 'connector', platform: 'ai_deepseek', label: 'DeepSeek' }, research_run_id: null } },
  { name: 'Gemini delivery', kind: 'ai', over: { ai_source: 'gemini', found_via: { kind: 'connector', platform: 'ai_gemini', label: 'Gemini' }, research_run_id: null } },
  { name: 'ingested URL', kind: 'url', over: { found_via: { kind: 'ingestion', platform: null, label: 'Web page' }, ingestion_source_id: 5, research_run_id: null } },
  { name: 'ingested document', kind: 'document', over: { found_via: { kind: 'ingestion', platform: null, label: 'Document' }, ingestion_source_id: 6, research_run_id: null } },
  { name: 'web research', kind: 'research', over: { found_via: null, research_run_id: 81 } },
  { name: 'API / CSV import', kind: 'import', over: { found_via: null, research_run_id: null, import_source: 'crm-export.csv' } },
  { name: 'manual entry', kind: 'manual', over: { found_via: null, research_run_id: null, entered_manually: true, import_source: 'manual-entry', captured_on: '2026-11-02' } },
]

const pillTexts = (pills: Element) => Array.from(pills.children).map((c) => c.textContent!.trim())
const before = (a: Element, b: Element) => Boolean(a.compareDocumentPosition(b) & 4) // b follows a

describe('the signal card: the same structure for every source', () => {
  afterEach(disposeAll)

  for (const s of SOURCES) {
    it(`${s.name}: pills, entity, Overview, two boxes, Contact details, Evidence and details, actions, in that order`, async () => {
      const o = rich(s.over)
      assert.equal(sourceIdentity(o).kind, s.kind)
      const { k, article, details } = await draw(o)
      const pills = k.one('[data-testid="card-pills"]')!
      const entity = k.one('[data-testid="card-entity"]')!
      const overview = article().querySelector('h3')!
      const why = k.one('[data-testid="box-why-it-matters"]')!
      const todo = k.one('[data-testid="box-what-to-do"]')!
      const contact = k.one('[data-testid="contact-details-section"]')!
      const decide = article().querySelector('[role="group"][aria-label="Decide on this signal"]')!
      const chain = [pills, entity, overview, why, todo, contact, details(), decide]
      chain.forEach((el, i) => { if (i > 0) assert.ok(before(chain[i - 1], el), `item ${i} follows item ${i - 1}`) })
      assert.equal(overview.textContent, 'Overview')
      assert.equal(pills.children.length, 5)
    })
  }
})

describe('the signal card: top pills', () => {
  afterEach(disposeAll)

  it('exactly five pills, in order, from the signal\'s own fields', async () => {
    const { k } = await draw(rich())
    assert.deepEqual(pillTexts(k.one('[data-testid="card-pills"]')!), ['Hot', 'Buying: strong signs', 'Region: Surat, Gujarat', 'Needs decision', 'Published 18 Nov 2026'])
    assert.ok(k.one('[data-testid="card-pills"] svg'), 'the hot pill keeps its flame')
  })

  it('the evidence class, the signal family and the claim tag and priority are not in the top row, but the evidence class text is still inside Evidence and details', async () => {
    const { k, article, details, openDetails } = await draw(rich({ claim_level: 'confirmed', priority: 'High' }))
    const pills = k.one('[data-testid="card-pills"]')!.textContent!
    assert.doesNotMatch(pills, /Page text read|Digitisation project|Confirmed|High priority|Our estimate/)
    assert.equal(k.one('[data-testid="card-claim"]'), null)
    assert.equal(k.one('[data-testid="card-priority"]'), null)
    await openDetails()
    // the evidence panel and the source line carry what was read and how sure the finding is
    assert.match(details().textContent!, /Evidence at a glance/)
    assert.match(details().textContent!, /page read/)
    assert.match(details().textContent!, /Confirmed: the source itself says this/)
    assert.doesNotMatch(article().querySelector('[data-testid="card-pills"]')!.textContent!, /page read/)
  })

  it('a pill whose data is absent is not drawn: no strength, intent or region leaves only the status and the date', async () => {
    const { k } = await draw(opportunity({ strength: undefined, buying_intent: undefined, assessment: null, source_published_at: null, date_info: { status: 'source_date_only', date: '2026-10-03' } }))
    assert.deepEqual(pillTexts(k.one('[data-testid="card-pills"]')!), ['Needs decision', 'Published 3 Oct 2026'])
  })

  it('an unconfirmed region keeps the original wording; a source with no date says so', async () => {
    const { k } = await draw(rich({ source_published_at: null, date_info: { status: 'undated', date: null }, assessment: { region: { requested: 'Gujarat', status: 'unconfirmed', matched: null, basis: 'x' } } as never }))
    assert.deepEqual(pillTexts(k.one('[data-testid="card-pills"]')!), ['Hot', 'Buying: strong signs', 'Region not named in source', 'Needs decision', 'Date unknown'])
  })

  it('the published pill reads the assessment\'s publication day when the row has none of its own', async () => {
    const { k } = await draw(rich({ source_published_at: null, date_info: undefined }))
    assert.equal(pillTexts(k.one('[data-testid="card-pills"]')!).at(-1), 'Published 18 Nov 2026')
  })
})

describe('the signal card: entity and Overview', () => {
  afterEach(disposeAll)

  it('the entity name is the heading right under the pills: organisation_line, else company_name', async () => {
    const a = await draw(rich())
    const h = a.k.one('[data-testid="card-entity"]')!
    assert.equal(h.tagName, 'H2')
    assert.equal(h.textContent, 'Example School District, Surat')
    assert.ok(before(a.k.one('[data-testid="card-pills"]')!, h))
    await disposeAll()
    const b = await draw(opportunity())
    assert.equal(b.k.one('[data-testid="card-entity"]')!.textContent, 'Example School District')
  })

  it('"Overview" is a heading, with the signal\'s statement and its context under it', async () => {
    const { k, article } = await draw(rich())
    const h = article().querySelector('h3')!
    assert.equal(h.textContent, 'Overview')
    assert.equal(k.one('[data-testid="card-headline"]')!.textContent, 'The district asks for bids on a school management system')
    assert.equal(k.one('[data-testid="card-summary"]')!.textContent, 'A notice invites sealed bids across 14 schools.')
    assert.ok(before(h, k.one('[data-testid="card-headline"]')!))
  })

  it('without a card face the statement is the title, and there is no summary line', async () => {
    const { k } = await draw(opportunity())
    assert.equal(k.one('[data-testid="card-headline"]')!.textContent, 'District office invites bids for a school management system')
    assert.equal(k.one('[data-testid="card-summary"]'), null)
  })
})

describe('the signal card: Why it matters and What to do', () => {
  afterEach(disposeAll)

  it('two boxes in one grid that is two columns from sm up and one column below, each able to shrink', async () => {
    const { k } = await draw(rich())
    const why = k.one('[data-testid="box-why-it-matters"]')!
    const todo = k.one('[data-testid="box-what-to-do"]')!
    assert.equal(why.parentElement, todo.parentElement)
    assert.match(why.parentElement!.className, /grid/)
    assert.match(why.parentElement!.className, /sm:grid-cols-2/)
    assert.doesNotMatch(why.parentElement!.className, /(^| )grid-cols-[2-9]/)
    for (const b of [why, todo]) assert.match(b.className, /min-w-0/)
    assert.match(why.className, /bg-muted\/40/)
    assert.match(todo.className, /bg-primary\/5/)
  })

  it('collapsed: why it matters, the product fit and its percent on the left; the next step and who to approach on the right', async () => {
    const { k, toggle, panelOf } = await draw(rich())
    const why = k.one('[data-testid="box-why-it-matters"]')!.textContent!
    assert.match(why, /A funded tender is open now/)
    assert.match(why, /Fits: Scholar Learn — runs the school day\. the tender asks for it/)
    assert.equal(k.one('[data-testid="card-match-percent"]')!.textContent, '87% fit')
    const todo = k.one('[data-testid="box-what-to-do"]')!.textContent!
    assert.match(todo, /Call the district IT head this week\./)
    assert.match(todo, /Approach: District IT head/)
    for (const id of ['why-it-matters', 'what-to-do']) {
      const b = toggle(id)
      assert.equal(b.getAttribute('aria-expanded'), 'false')
      assert.equal(panelOf(b).hidden, true)
    }
  })

  it('each box opens and closes on its own: opening one leaves the other closed', async () => {
    const { k, toggle, panelOf } = await draw(rich())
    const left = toggle('why-it-matters')
    const right = toggle('what-to-do')
    await k.click(left)
    assert.equal(left.getAttribute('aria-expanded'), 'true')
    assert.equal(right.getAttribute('aria-expanded'), 'false')
    assert.equal(panelOf(left).hidden, false)
    assert.equal(panelOf(right).hidden, true)
    await k.click(right)
    assert.equal(right.getAttribute('aria-expanded'), 'true')
    assert.equal(left.getAttribute('aria-expanded'), 'true')
    await k.click(left)
    assert.equal(left.getAttribute('aria-expanded'), 'false')
    assert.equal(right.getAttribute('aria-expanded'), 'true', 'closing the left box does not close the right')
    assert.notEqual(left.getAttribute('aria-controls'), right.getAttribute('aria-controls'))
    assert.ok(left.querySelector('svg'), 'a chevron')
  })

  it('opened: the left box adds the matched offers (up to three, with their rationale) and what is pulling; the right adds entry point, what to sell, partner route, check-first and the recommended action', async () => {
    const { k, toggle, panelOf } = await draw(rich())
    const left = panelOf(toggle('why-it-matters')).textContent!
    assert.match(left, /Scholar Learn/); assert.match(left, /87% fit/); assert.match(left, /Covers fee and attendance\./)
    assert.match(left, /Scholar Fees/); assert.match(left, /61% fit/)
    assert.match(left, /Fee collection/)
    const right = panelOf(toggle('what-to-do')).textContent!
    assert.match(right, /Entry point: The tender desk/)
    assert.match(right, /What we could sell: A school management suite/)
    assert.match(right, /Partner route: Through the state partner/)
    assert.match(right, /Check first/); assert.match(right, /Whether funding is approved/)
    assert.match(right, /Recommended action: Send a proposal\./)
    await k.click(toggle('what-to-do'))
    assert.equal(toggle('what-to-do').getAttribute('aria-expanded'), 'true')
  })

  it('the recommended action is not repeated when it is the same as the next step', async () => {
    const { toggle, panelOf } = await draw(rich({ recommended_action: 'Call the district IT head this week.' }))
    assert.doesNotMatch(panelOf(toggle('what-to-do')).textContent!, /Recommended action/)
  })

  it('a box with nothing more to show has no chevron; nothing is invented', async () => {
    const { k, article } = await draw(opportunity({ matched_offers: [], recommended_action: null as never, relevant_offer_name: null, assessment: null }))
    assert.equal(k.one('[data-testid="toggle-why-it-matters"]'), null)
    assert.equal(k.one('[data-testid="toggle-what-to-do"]'), null)
    assert.doesNotMatch(article().textContent!, /undefined|null|NaN/)
  })

  it('the keyboard works: the chevrons are real buttons in the tab order', async () => {
    const { toggle } = await draw(rich())
    for (const id of ['why-it-matters', 'what-to-do']) {
      const b = toggle(id)
      assert.equal(b.tagName, 'BUTTON')
      assert.equal(b.getAttribute('type'), 'button')
      assert.ok(b.getAttribute('aria-label'))
      assert.equal(b.tabIndex, 0)
    }
  })
})

describe('the signal card: Contact details', () => {
  afterEach(disposeAll)

  it('has its own chevron in its header row with the title and the status, and is folded by default', async () => {
    const { k, toggle, panelOf } = await draw(rich())
    const section = k.one('[data-testid="contact-details-section"]')!
    assert.match(section.textContent!, /Contact details/)
    assert.equal(k.one('[data-testid="contact-status"]')!.textContent, 'Partly found')
    const b = toggle('contact-details')
    assert.equal(b.getAttribute('aria-expanded'), 'false')
    assert.equal(panelOf(b).hidden, true)
    assert.ok(section.contains(b))
    // the two boxes are not affected by it, and it is not affected by them
    await k.click(toggle('why-it-matters'))
    assert.equal(b.getAttribute('aria-expanded'), 'false')
    await k.click(b)
    assert.equal(b.getAttribute('aria-expanded'), 'true')
    assert.equal(toggle('what-to-do').getAttribute('aria-expanded'), 'false')
    assert.equal(k.all('[data-testid="signal-contact"]').length, 1)
  })

  it('opened: every row, "Not Available" for the missing ones, who was found with Unverified, department and where it came from, and the research state', async () => {
    const { k, toggle, panelOf } = await draw(rich())
    await k.click(toggle('contact-details'))
    const t = panelOf(toggle('contact-details')).textContent!
    for (const label of ['Phone', 'Email', 'Contact', 'Designation', 'Company', 'Website', 'LinkedIn', 'Location']) assert.match(t, new RegExp(label), label)
    assert.ok((t.match(/Not Available/g) ?? []).length >= 6, 'missing rows say Not Available')
    assert.match(t, /Example School District/)
    assert.match(t, /Found on the public web \(1\)/)
    const found = k.one('[data-testid="found-contact"]')!.textContent!
    assert.match(found, /A Sharma/); assert.match(found, /Principal/); assert.match(found, /Unverified/)
    assert.match(found, /Admin/); assert.match(found, /Added: found by search/)
    assert.match(found, /a@x\.org/)
    assert.match(found, /source/)
    assert.match(t, /Found on the public web\. Not checked/)
    assert.match(t, /Only the organisation is known\./)
  })

  it('shows a stored phone and email with "Unverified · source" labels and source links', async () => {
    const o = rich({ contact: { status: 'complete', name: 'B Rao', designation: 'Clerk', company: 'X', email: 'b@x.org', phone: '+919876543210', website: 'https://x.org', linkedin: null, location: { city: 'Surat', state: 'Gujarat', country: 'India' }, email_source: { label: 'School website', url: 'https://x.org/c' }, phone_source: { label: 'Tender notice', url: 'https://x.org/t' }, contacts: [], research: { state: 'found', searched_at: null, can_search: true }, verified: false, message: 'm' } as never })
    const { k, toggle } = await draw(o)
    await k.click(toggle('contact-details'))
    assert.equal((k.one('[data-testid="contact-email"]') as HTMLAnchorElement).getAttribute('href'), 'mailto:b@x.org')
    assert.equal((k.one('[data-testid="contact-phone"]') as HTMLAnchorElement).getAttribute('href'), 'tel:+919876543210')
    const t = k.one('[data-testid="signal-contact"]')!.textContent!
    assert.match(t, /Unverified · School website · source/)
    assert.match(t, /Unverified · Tender notice · source/)
    assert.match(t, /Surat, Gujarat, India/)
    assert.match(k.one('[data-testid="contact-status"]')!.textContent!, /Phone and email found/)
  })

  it('Find contacts asks for the search and shows its message; Check for results reloads the signal', async () => {
    const asked: number[] = []
    const calls: string[] = []
    const { signalReviewService } = await import('@/services/signal-review/signal-review-service')
    const original = signalReviewService.researchContacts
    ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = async (id: number) => { asked.push(id); return { status: 1, message: 'Searching public sources.' } }
    try {
      const o = rich({ id: 7 })
      const { k, toggle, changed } = await draw(o, { service: service(calls) })
      await k.click(toggle('contact-details'))
      await k.click(k.one('[data-testid="find-contacts"]')!)
      await k.tick(10)
      assert.deepEqual(asked, [7])
      assert.match(k.one('[data-testid="contact-notice"]')!.textContent!, /Searching public sources\./)
      await k.click(k.one('[data-testid="refresh-contacts"]')!)
      await k.tick(10)
      assert.ok(calls.includes('get:7'), 'the signal was read again')
      assert.equal(changed.length, 1)
      assert.equal(k.all('[data-testid="find-contacts"]').length, 1, 'one Find contacts button on the card, inside Contact details')
    } finally {
      ;(signalReviewService as unknown as Record<string, unknown>).researchContacts = original
    }
  })

  it('no Find contacts button when the server says searching is not possible', async () => {
    const o = rich()
    ;(o.contact as { research: { can_search: boolean } }).research = { state: 'not_set_up', can_search: false } as never
    const { k, toggle } = await draw(o)
    await k.click(toggle('contact-details'))
    assert.equal(k.one('[data-testid="find-contacts"]'), null)
  })

  it('a signal with no contact block still renders, with one line, and no chevron or buttons for it', async () => {
    const { k, article } = await draw(rich({ contact: undefined }))
    assert.match(k.one('[data-testid="contact-none"]')!.textContent!, /not available yet/)
    assert.equal(k.one('[data-testid="toggle-contact-details"]'), null)
    assert.equal(k.one('[data-testid="find-contacts"]'), null)
    assert.equal(article().textContent!.match(/not available yet/g)!.length, 1)
    assert.ok(k.one('[data-testid="box-why-it-matters"]'), 'the rest of the card is there')
  })
})

describe('the signal card: Evidence and details', () => {
  afterEach(disposeAll)

  it('is a native details with a summary, folded by default, after Contact details, with no chevron button of its own', async () => {
    const { k, details } = await draw(rich())
    const d = details()
    assert.equal(d.tagName, 'DETAILS')
    assert.equal(d.open, false)
    assert.equal(d.querySelector('summary')!.textContent, 'Evidence and details')
    assert.equal(d.querySelector('button'), null, 'no arrow button in it')
    assert.equal(d.querySelector('summary')!.querySelector('svg'), null, 'the native triangle is the only arrow')
    assert.equal(d.querySelector('summary')!.parentElement, d)
    assert.match(d.className, /group rounded-xl border border-border\/60 px-3 py-2/)
    assert.ok(before(k.one('[data-testid="contact-details-section"]')!, d))
  })

  it('holds the source line, the evidence, the fit and the decision history, which is read once, only when it is opened', async () => {
    const calls: string[] = []
    const { k, details, openDetails } = await draw(rich({ id: 9, strength_reason: 'A tender is open.', days_left: 4 }), { service: service(calls) })
    assert.deepEqual(calls, [])
    await openDetails()
    const t = details().textContent!
    assert.match(t, /Tender notice 42|Source/)
    assert.match(t, /Published 18 Nov 2026 \(from the page text\) · page read/)
    assert.match(t, /Evidence at a glance/)
    assert.match(t, /Why hot: A tender is open\./)
    assert.match(t, /The source's wording and date/)
    assert.match(t, /invites sealed bids for the supply of a school management system/)
    assert.match(t, /Fit & score/)
    assert.match(t, /Decision history/)
    assert.match(t, /4 days left/)
    assert.deepEqual(calls, ['history:9'])
    await k.act(async () => { details().open = false; details().dispatchEvent(new Event('toggle')) })
    await openDetails()
    assert.deepEqual(calls, ['history:9'], 'opening it again does not ask again')
  })

  it('keeps the source link and the how-it-was-found notes that used to be in the footer', async () => {
    const { details, openDetails } = await draw(rich({ found_via: { kind: 'connector', platform: 'linkedin', label: 'LinkedIn' }, entered_manually: true, captured_on: '2026-11-02', source_url: 'https://www.linkedin.com/posts/x' }))
    await openDetails()
    const links = Array.from(details().querySelectorAll('a')).map((a) => a.getAttribute('href'))
    assert.ok(links.includes('https://district-notices.example/tenders/42') || links.includes('https://www.linkedin.com/posts/x'))
    assert.match(details().textContent!, /From LinkedIn connector/)
    assert.match(details().textContent!, /Added by hand on 2 Nov 2026/)
  })

  it('shows the original "not recorded" wording rather than hiding the rows', async () => {
    const { details, openDetails } = await draw(opportunity({ source_url: null, primary_source: null, assessment: null, date_info: undefined, event_date: null, source_published_at: null }))
    await openDetails()
    assert.match(details().textContent!, /No publication date on the source/)
    assert.match(details().textContent!, /No wording from the source was kept for this signal\./)
    assert.match(details().textContent!, /Not recorded/)
  })
})

describe('the signal card: actions', () => {
  afterEach(disposeAll)

  it('keeps every existing action, after Evidence and details, with no extra Find contacts button outside Contact details', async () => {
    const { k, article, details } = await draw(rich())
    const labels = Array.from(article().querySelectorAll('button')).map((b) => b.textContent)
    for (const want of ['Contacted', 'Reviewed', 'Not relevant…', 'Convert to lead']) assert.ok(labels.includes(want), `${want} is offered (${labels.join(' | ')})`)
    const group = article().querySelector('[role="group"][aria-label="Decide on this signal"]')!
    assert.ok(before(details(), group))
    assert.equal(k.one('[data-testid="find-contacts-compact"]'), null)
  })

  it('an action still works: Convert to lead asks first', async () => {
    const { k, article } = await draw(rich())
    await k.click(Array.from(article().querySelectorAll('button')).find((b) => b.textContent === 'Convert to lead')!)
    await k.tick(20)
    assert.ok(k.all('[role="alertdialog"], [role="dialog"]').some((d) => d.textContent?.includes('Convert this signal to a lead?')))
  })
})

describe('the signal card: missing and malformed records', () => {
  afterEach(disposeAll)

  it('a bare record (no card face, no assessment, nulls everywhere) renders and does not crash', async () => {
    const bare = { id: 1, company_id: 1, company_name: null, title: null, review_status: 'New', confirmed_facts: null, unverified_claims: 'oops', matched_offers: 'x', contact: { contacts: 'bad' }, assessment: { unverified: 'bad', sales_pull: 'bad' } } as unknown as Opportunity
    const { article, openDetails, k, toggle } = await draw(bare)
    await openDetails()
    await k.click(toggle('contact-details'))
    assert.doesNotMatch(article().textContent!, /undefined|NaN|Invalid Date/)
    assert.ok(article().querySelector('details'))
  })

  it('a malformed matched offer list, pull list or strength does not crash', async () => {
    const odd = rich({ matched_offers: [null, { offer_id: 'z' }] as never, strength: 'bogus' as never, buying_intent: 'bogus' as never })
    const { article } = await draw(odd)
    assert.ok(article().querySelector('h2'))
  })

  it('dates: IST for moments, a plain day for event dates; an unparseable date is null, never today', () => {
    assert.equal(istDateTime('2026-11-02T13:42:00+05:30'), '2 Nov 2026, 1:42 pm IST')
    assert.equal(istDateTime('2026-11-02T20:30:00Z'), '3 Nov 2026, 2:00 am IST', 'a UTC evening is the next IST morning')
    assert.equal(istDateTime('not a date'), null)
    const rows = Object.fromEntries(dateRows(opportunity({ first_discovered_at: '2026-11-02T13:42:00+05:30', created_at: '2026-11-05T09:00:00+05:30', event_date: '2026-10-12', last_verified_at: 'junk' })).map((r) => [r.key, r.value]))
    assert.equal(rows.generated, '2 Nov 2026, 1:42 pm IST')
    assert.equal(rows.event, '12 Oct 2026')
    assert.equal(rows.last_verified, null)
  })
})
