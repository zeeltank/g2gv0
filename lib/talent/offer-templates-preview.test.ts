import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'

import { LETTER_PAGE_HEIGHT, LETTER_PAGE_WIDTH, pageScale } from '../../components/domain/talent/administration/offer-templates-preview'

test('the preview frame keeps the real page width of the letter (A4 at 96 dpi), so it wraps like the PDF', () => {
  assert.equal(LETTER_PAGE_WIDTH, 794)
  assert.equal(LETTER_PAGE_HEIGHT, 1123)
})

test('the page is scaled down to the width of its pane, and never enlarged', () => {
  assert.equal(pageScale(397), 0.5)
  assert.equal(pageScale(794), 1)
  assert.equal(pageScale(1600), 1, 'a wide pane does not blow the page up')
})

test('an unmeasured pane (width 0) shows the page at full size instead of collapsing it', () => {
  assert.equal(pageScale(0), 1)
})

test('the scaled frame is still a sandboxed frame fed through srcDoc, never injected markup', () => {
  const source = readFileSync(new URL('../../components/domain/talent/administration/offer-templates-preview.tsx', import.meta.url), 'utf8')
  assert.match(source, /<iframe[^>]*\bsandbox=""/s, 'the iframe element itself carries an empty sandbox (the comment above it does not count)')
  assert.match(source, /<iframe[^>]*\bsrcDoc=\{html\}/s)
  assert.doesNotMatch(source, /dangerouslySetInnerHTML/)
})
