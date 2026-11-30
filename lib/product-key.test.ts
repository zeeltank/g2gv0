import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { serverProblems, suggestKey, validateNewProduct } from './product-key'

const read = (p: string) => readFileSync(join(__dirname, '..', p), 'utf8')

describe('new product key', () => {
  it('suggests a valid key from the name', () => {
    assert.equal(suggestKey('Payroll Cloud'), 'payroll_cloud')
    assert.equal(suggestKey('  HR & Talent Suite 2  '), 'hr_talent_suite_2')
    assert.equal(suggestKey('A very long product name that goes on and on').length <= 20, true)
    assert.equal(suggestKey('123 Go'), 'go')
    assert.deepEqual(validateNewProduct(suggestKey('Payroll Cloud'), 'Payroll Cloud'), {})
  })

  it('refuses invalid keys, reserved words and bad names before asking the server', () => {
    for (const k of ['', 'ab', 'Has Space', '1abc', 'a-b-c', 'x'.repeat(21)]) assert.ok(validateNewProduct(k, 'Name').key, k)
    assert.ok(validateNewProduct('all', 'Name').key)
    assert.ok(validateNewProduct('products', 'Name').key, 'a key of products would be the address of a Sub-product page (/portfolio/products/[id])')
    assert.ok(validateNewProduct('fine_key', '').label)
    assert.ok(validateNewProduct('fine_key', 'x'.repeat(51)).label)
  })

  it('shows the server\'s reasons next to the right field', () => {
    const r = serverProblems({ key: ['already used by a built-in product'], label: ['another product already has this name'], general: ['Not available'] })
    assert.equal(r.fields.key, 'already used by a built-in product')
    assert.equal(r.fields.label, 'another product already has this name')
    assert.deepEqual(r.general, ['Not available'])
    assert.deepEqual(serverProblems(undefined), { fields: { key: undefined, label: undefined }, general: [] })
  })
})

// RE-POINTED (S15 WPD2, 23 Nov 2026): portfolio-view.tsx and new-product-dialog.tsx are retired. "Add product" and "Add sub-product" are two buttons of the unified list
// (portfolio-list.tsx), and both open the one form drawer, whose "Add product" form makes a Product.
describe('New Product and the opportunity comparison are separate from what existed', () => {
  const list = read('components/domain/portfolio/portfolio-list.tsx')
  const drawer = read('components/domain/portfolio/product-form-drawer.tsx')

  it('Add product is its own administrator-only action and Add sub-product still adds a Sub-product', () => {
    assert.match(list, /\{can\.createProduct && <Button[^>]*onClick=\{\(\) => setDrawer\(\{ mode: 'create-product' \}\)\}/)
    assert.match(list, /\{can\.createSubProduct && <Button[^>]*onClick=\{\(\) => setDrawer\(\{ mode: 'create-sub-product', defaultProductId: productIdOf\(query\) \}\)\}/)
    assert.match(list, /Add product/)
    assert.match(list, /Add sub-product/)
    // The mode picks the form: a Product gets its own small form, everything else the Sub-product form.
    assert.match(drawer, /props\.mode === 'create-product'\s*\?\s*<AddProductForm/)
    assert.match(drawer, /<SubProductForm key=\{`sub-\$\{session\}`\} \{\.\.\.props\} \/>/)
  })

  // NARROWED: the old dialog also opened the new product's sub-products (`router.push(offersHref(key))`) once it was created; the list now reads again and says "Saved." (test map G3).
  it('creating a product calls only the product-creation API', () => {
    const addProduct = drawer.slice(drawer.indexOf('function AddProductForm'), drawer.indexOf('function SubProductForm'))
    assert.match(addProduct, /productRecordService\.create\(\{ kind: 'product', name: name\.trim\(\), key \}\)/)
    assert.doesNotMatch(addProduct, /portfolioService|productIcpService/)
  })

  it('the signal card offers the comparison, which only reads', () => {
    const card = read('components/domain/signals/scholar-signals-view.tsx')
    const panel = read('components/domain/signals/opportunity-icp-comparison.tsx')
    // CHANGED ON PURPOSE (card restored, 1 Dec 2026): the comparison sits in the card's Evidence and details, which moved to signal-card-details.tsx.
    assert.match(read('components/domain/signals/signal-card-details.tsx'), /<OpportunityIcpComparison opportunityId=\{o\.id\} \/>/)
    assert.match(card, /<EvidenceAndDetails /)
    assert.match(panel, /opportunitiesService\.getIcpComparison/)
    assert.doesNotMatch(panel, /\.act\(|promoteToCrm|post\(|put\(|patch\(/)
    assert.match(panel, /None stored/)
  })
})
