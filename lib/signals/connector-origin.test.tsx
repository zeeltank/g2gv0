import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { Opportunity } from '../../services/signals/opportunities'

/** The connector origin block of an expanded Market Signals card: connector, platform, account, original URL and the three dates kept apart. */

const base = (over: Partial<Opportunity> = {}): Opportunity => ({
  id: 9, company_name: 'Example School', source_label: 'Connector · LinkedIn', qualification: 'strong',
  ...over,
} as unknown as Opportunity)

describe('connector origin on an expanded signal', () => {
  afterEach(disposeAll)

  it('shows the connector, platform, account, original URL and the published, received and synced dates apart', async () => {
    const k = await kit()
    const { ConnectorOriginPanel } = await import('../../components/domain/signals/signal-card-details')
    await k.render(k.h(ConnectorOriginPanel, { o: base({ connector: {
      connector_id: 4, name: 'Our LinkedIn', platform: 'linkedin', platform_label: 'LinkedIn', account: 'Our LinkedIn account',
      original_url: 'https://www.linkedin.com/posts/abc', published_at: '2026-11-10T08:00:00+00:00', received_at: '2026-11-27T09:30:00+00:00', synced_at: '2026-11-27T09:45:00+00:00',
    } }) }))
    const text = k.one('[data-testid="connector-origin"]')?.textContent ?? ''
    for (const part of ['Our LinkedIn', 'LinkedIn', 'Our LinkedIn account', 'https://www.linkedin.com/posts/abc', 'Published', 'Received', 'Last synced']) assert.ok(text.includes(part), part)
    assert.match(text, /10 Nov 2026/)
    assert.match(text, /27 Nov 2026/)
    assert.equal(k.one('a[href="https://www.linkedin.com/posts/abc"]')?.getAttribute('rel'), 'noreferrer')
  })

  it('says Not available for a value the server did not store, and says Unknown source when there is no source at all', async () => {
    const k = await kit()
    const { ConnectorOriginPanel } = await import('../../components/domain/signals/signal-card-details')
    await k.render(k.h(ConnectorOriginPanel, { o: base({ connector: { connector_id: null, name: null, platform: 'x_account', platform_label: 'X', account: null, original_url: null, published_at: null, received_at: null, synced_at: null } }) }))
    assert.match(k.one('[data-testid="connector-origin"]')?.textContent ?? '', /Not available/)
    await k.render(k.h(ConnectorOriginPanel, { o: base({ connector: null, source_label: null }) }))
    assert.match(k.one('[data-testid="origin-unknown"]')?.textContent ?? '', /Unknown source/)
    await k.render(k.h(ConnectorOriginPanel, { o: base({ connector: null, source_label: 'LLM · Claude' }) }))
    assert.equal(k.one('[data-testid="connector-origin"]'), null, 'an LLM signal gets no connector block')
    assert.equal(k.one('[data-testid="origin-unknown"]'), null)
  })
})
