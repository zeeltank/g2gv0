import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'
import type { ClassifiedContextDetails, Opportunity } from '../../services/signals/opportunities'
import type { ContextClassifier } from '../../components/domain/signals/signal-context'

/**
 * Source identity and Market Context on a card, and the "Assign Market Context" action. The source and the context are drawn apart; an unassigned signal is
 * never drawn as assigned; nothing is saved until the person has seen the details and confirmed.
 */

const PRODUCTS = [{ value: 'scholarclone', label: 'ScholarClone', business_fit: 'scholar' }]

const signal = (over: Partial<Opportunity> = {}): Opportunity => ({
  id: 7, company_name: 'Example School', title: 'Wants a fee system',
  source_type: 'llm', source_provider: 'claude', source_label: 'LLM · Claude', source_ref: 'delivery:3',
  context: { status: 'unassigned', id: null, product_key: null, offer_id: null, customer_model: null, regions: null },
  ...over,
} as unknown as Opportunity)

const assigned = (): Opportunity => signal({
  source_type: 'connector', source_provider: 'linkedin', source_label: 'Connector · LinkedIn', source_ref: null,
  context: { status: 'assigned', id: 'abc', product_key: 'scholarclone', offer_id: null, customer_model: 'b2b', regions: [{ country: 'India', state: 'Maharashtra' }] },
})

describe('source and context on a signal card', () => {
  afterEach(disposeAll)

  it('shows the source and the context apart, and an unassigned signal says so instead of showing a context', async () => {
    const k = await kit()
    const { SourceAndContextBadges } = await import('../../components/domain/signals/signal-context')
    await k.render(k.h(SourceAndContextBadges, { o: assigned(), products: PRODUCTS }))
    assert.equal(k.one('[data-testid="card-source"]')?.textContent, 'Connector · LinkedIn')
    assert.equal(k.one('[data-testid="card-context"]')?.textContent, 'B2B Customer Acquisition · ScholarClone · Maharashtra, India')

    await k.render(k.h(SourceAndContextBadges, { o: signal(), products: PRODUCTS }))
    assert.equal(k.one('[data-testid="card-source"]')?.textContent, 'LLM · Claude')
    assert.equal(k.one('[data-testid="card-context"]')?.textContent, 'Unassigned · Needs classification')
    assert.ok(!k.bodyText().includes('B2B Customer Acquisition'), 'nothing is shown as its context')
  })

  it('says All Products and All Regions when the context names neither, and flags a possible duplicate', async () => {
    const k = await kit()
    const { SourceAndContextBadges } = await import('../../components/domain/signals/signal-context')
    const o = signal({ context: { status: 'assigned', id: 'x', product_key: null, offer_id: null, customer_model: 'b2g', regions: null }, possible_duplicate_of: 3 })
    await k.render(k.h(SourceAndContextBadges, { o, products: PRODUCTS }))
    assert.equal(k.one('[data-testid="card-context"]')?.textContent, 'B2G - Government · All Products · All Regions')
    assert.ok(k.one('[data-testid="card-possible-duplicate"]'))
  })

  it('draws nothing for a source the server could not name (an old signal; the expanded details say Unknown source), and no assign action for an assigned one', async () => {
    const k = await kit()
    const { SourceAndContextBadges, ClassifyContextAction } = await import('../../components/domain/signals/signal-context')
    await k.render(k.h(SourceAndContextBadges, { o: signal({ source_label: null }), products: PRODUCTS }))
    assert.equal(k.one('[data-testid="card-source"]'), null)
    const classifier: ContextClassifier = { products: PRODUCTS, preview: async () => { throw new Error('no') }, save: async () => { throw new Error('no') } }
    await k.render(k.h(ClassifyContextAction, { o: assigned(), classifier, onChanged: () => {} }))
    assert.equal(k.one('[data-testid="classify-context"]'), null)
  })
})

describe('assigning a Market Context to an unassigned signal', () => {
  afterEach(disposeAll)

  const setSelect = async (k: Awaited<ReturnType<typeof kit>>, el: HTMLSelectElement, value: string) => {
    await k.act(async () => {
      const setter = Object.getOwnPropertyDescriptor(k.w.HTMLSelectElement.prototype, 'value')!.set!
      setter.call(el, value)
      el.dispatchEvent(new k.w.Event('change', { bubbles: true }))
    })
  }

  it('previews first, saves only on confirm, and hands the signal back with its new context', async () => {
    const k = await kit()
    const { ClassifyContextAction } = await import('../../components/domain/signals/signal-context')
    const calls: string[] = []
    const details: ClassifiedContextDetails = { id: 'ctx1', product_key: null, product_label: 'All Products', offer_id: null, customer_model: 'b2g', regions: null }
    const next = signal({ context: { status: 'assigned', id: 'ctx1', product_key: null, offer_id: null, customer_model: 'b2g', regions: null } })
    const classifier: ContextClassifier = {
      products: PRODUCTS,
      preview: async (id, body) => { calls.push(`preview:${id}:${body.customer_model}`); return details },
      save: async (id, body) => { calls.push(`save:${id}:${body.customer_model}`); return next },
    }
    let changed = null as Opportunity | null
    await k.render(k.h(ClassifyContextAction, { o: signal(), classifier, onChanged: (o: Opportunity) => { changed = o } }))

    await k.click(k.one('[data-testid="classify-context"]')!)
    assert.equal((k.withText('Review') as HTMLButtonElement | null)?.disabled, true, 'no customer type yet: nothing to review')
    await setSelect(k, k.one('#ctx-model-7') as HTMLSelectElement, 'b2g')
    await k.click(k.withText('Review')!)
    await k.tick(10)
    assert.deepEqual(calls, ['preview:7:b2g'], 'looking never saves')
    assert.ok(k.one('[data-testid="classify-preview"]')?.textContent?.includes('B2G - Government'))
    assert.ok(k.one('[data-testid="classify-preview"]')?.textContent?.includes('All Products'))

    await k.click(k.withText('Confirm and save')!)
    await k.tick(10)
    assert.deepEqual(calls, ['preview:7:b2g', 'save:7:b2g'])
    assert.equal(changed?.context?.status, 'assigned')
  })

  it('says why when the server refuses the context, and saves nothing', async () => {
    const k = await kit()
    const { ClassifyContextAction } = await import('../../components/domain/signals/signal-context')
    const classifier: ContextClassifier = {
      products: PRODUCTS,
      preview: async () => { throw Object.assign(new Error('That Market Context is not valid for this organisation.'), { status: 422 }) },
      save: async () => { throw new Error('must not be called') },
    }
    await k.render(k.h(ClassifyContextAction, { o: signal(), classifier, onChanged: () => { throw new Error('must not change') } }))
    await k.click(k.one('[data-testid="classify-context"]')!)
    await setSelect(k, k.one('#ctx-model-7') as HTMLSelectElement, 'b2b')
    await k.click(k.withText('Review')!)
    await k.tick(10)
    assert.ok(k.bodyText().includes('not valid for this organisation'))
    assert.equal(k.one('[data-testid="classify-preview"]'), null)
  })
})
