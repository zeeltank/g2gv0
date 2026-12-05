import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import { hasProductMatch, productMatchOf } from './product-match'
import type { Opportunity } from '../../services/signals/opportunities'

/** The product match of a signal: product_key is primary, an older record falls back to business_fit, a signal naming no product is never given a match. */

const products = [{ value: 'scholarclone', label: 'ScholarClone', business_fit: 'scholar' }, { value: 'g2g', label: 'G2G', business_fit: 'g2g' }]
const sig = (over: Partial<Opportunity> = {}): Opportunity => ({ id: 3, company_name: 'Example School', ...over } as unknown as Opportunity)

describe('product match model', () => {
  it('names the product from its own product_key, with the offer and the stored reason', () => {
    const v = productMatchOf(sig({
      product_key: 'g2g', business_fit: 'scholar', product_match_basis: 'product_key', offer_id: 'OFF-1', relevant_offer_name: 'Fee Suite',
      matched_offers: [{ offer_id: 'OFF-1', offer_name: 'Fee Suite', match_score: 80, rationale: 'both mention fee collection', matched_need_codes: ['N01'], readiness_status: null, readiness_at_match: null, is_deliverable: true, match_status: 'Matched' }],
    }), products)
    assert.equal(v.basis, 'product_key')
    assert.equal(v.productName, 'G2G', 'the key wins over the conflicting business_fit')
    assert.equal(v.offerName, 'Fee Suite')
    assert.ok(v.reasons.some((r) => r.includes('both mention fee collection')))
    assert.ok(v.reasons.some((r) => r.includes('N01')))
  })

  it('falls back to business_fit for an older record and says so', () => {
    const v = productMatchOf(sig({ product_key: null, business_fit: 'scholar', product_match_basis: 'business_fit' }), products)
    assert.equal(v.basis, 'business_fit')
    assert.equal(v.productName, 'ScholarClone')
    assert.ok(v.reasons[0].includes('older record'))
  })

  it('gives a signal that names no product no match and no reasons', () => {
    const v = productMatchOf(sig({ product_key: null, business_fit: 'multiple', product_match_basis: null, matched_offers: [] }), products)
    assert.equal(v.basis, 'none')
    assert.equal(v.productName, null)
    assert.deepEqual(v.reasons, [])
    assert.equal(hasProductMatch(v), false)
  })
})

describe('product match panel and badge', () => {
  afterEach(disposeAll)

  it('shows product, offer, basis and reasons inside the expandable section', async () => {
    const k = await kit()
    const { ProductMatchPanel } = await import('../../components/domain/signals/product-match-panel')
    await k.render(k.h(ProductMatchPanel, { products, o: sig({ product_key: 'scholarclone', product_match_basis: 'product_key', relevant_offer_name: 'Fee Suite' }) }))
    assert.equal(k.one('[data-testid="product-match-product"]')?.textContent, 'ScholarClone')
    assert.equal(k.one('[data-testid="product-match-offer"]')?.textContent, 'Fee Suite')
    assert.equal(k.one('[data-testid="product-match-basis"]')?.textContent, 'Product')
    assert.match(k.one('[data-testid="product-match-reasons"]')?.textContent ?? '', /saved for this product/)
  })

  it('says Not matched for a signal with no product, and the badge renders nothing', async () => {
    const k = await kit()
    const { ProductMatchPanel, ProductMatchBadge } = await import('../../components/domain/signals/product-match-panel')
    const none = sig({ product_key: null, business_fit: null, product_match_basis: null })
    await k.render(k.h(ProductMatchPanel, { products, o: none }))
    assert.match(k.one('[data-testid="product-match-none"]')?.textContent ?? '', /not matched to a product/)
    assert.equal(k.one('[data-testid="product-match-offer"]'), null)
    await k.render(k.h(ProductMatchBadge, { products, o: none }))
    assert.equal(k.one('[data-testid="product-match-badge"]'), null)
  })

  it('shows the small badge with product, offer and first reason for a saved signal', async () => {
    const k = await kit()
    const { ProductMatchBadge } = await import('../../components/domain/signals/product-match-panel')
    await k.render(k.h(ProductMatchBadge, { products, o: sig({
      product_key: 'g2g', product_match_basis: 'product_key', relevant_offer_name: 'Fee Suite',
      matched_offers: [{ offer_id: 'OFF-1', offer_name: 'Fee Suite', match_score: 70, rationale: 'shared words: fee, school', matched_need_codes: [], readiness_status: null, readiness_at_match: null, is_deliverable: true, match_status: null }],
    }) }))
    const t = k.one('[data-testid="product-match-badge"]')?.textContent ?? ''
    for (const part of ['G2G', 'Fee Suite', 'shared words: fee, school']) assert.ok(t.includes(part), part)
  })
})
