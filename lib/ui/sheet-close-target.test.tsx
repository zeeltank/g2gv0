import assert from 'node:assert/strict'
import { afterEach, describe, it } from 'node:test'
import { disposeAll, kit } from '../scaffolds/dom-test-kit'

/**
 * WS-081: the Close X of every drawer was a 16 x 16 px button (`right-4 top-4` around a `size-4` icon), below the 40 px touch target on a phone. The button is now a
 * 40 px box placed so that the icon keeps exactly its place and size: the icon's centre was 16 + 8 = 24 px from the right and top edges, and a 40 px box 4 px
 * (`right-1 top-1`) from them has its centre at 4 + 20 = 24 px. Only the clickable (and focus-ring) area grows.
 */

afterEach(disposeAll)

describe('Sheet close button', () => {
  it('is a 40 px target around an icon that keeps its 16 px size and its place', async () => {
    const k = await kit()
    const { Sheet, SheetContent, SheetTitle } = await import('../../components/ui/sheet')

    await k.render(k.h(Sheet, { open: true }, k.h(SheetContent, null, k.h(SheetTitle, null, 'A drawer'))))
    const close = k.all('button').find((button) => button.textContent === 'Close')
    assert.ok(close, 'the drawer has a Close button')

    const box = close.className.split(/\s+/)
    for (const token of ['size-10', 'right-1', 'top-1', 'inline-flex', 'items-center', 'justify-center']) {
      assert.ok(box.includes(token), `the Close button keeps \`${token}\`: a 40 px box whose centre is where the icon's centre always was`)
    }
    assert.ok(!box.includes('right-4') && !box.includes('top-4'), 'the old 16 px offsets are gone: they would push the centre out to 36 px')
    const icon = close.querySelector('svg')
    assert.ok(icon, 'the X icon is still drawn')
    assert.ok(icon.getAttribute('class')?.split(/\s+/).includes('size-4'), 'the icon itself stays 16 px, so the drawer looks the same')
  })
})
