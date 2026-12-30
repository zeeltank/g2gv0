import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/**
 * WHERE INTELLIGENCE IS DRAWN ON THE THREE DASHBOARDS (30 Dec 2026), read from the source.
 *
 * A source test, on purpose: nothing can mount these dashboards in a test, because each pulls in its whole data layer (a dozen requests, the router, the sidebar, the charts). What has to
 * hold is small and is written in the files themselves, so it is checked there:
 *
 *   - the "Needs your attention" card is drawn once, on the home dashboard, and only for the roles that `showsAttentionCard` names (every role except the plain employee);
 *   - the personal Intelligence widget on the Me dashboard is drawn only where the card is not (the plain employee), so no dashboard asks the Intelligence service twice and no finding is on a
 *     page twice;
 *   - the HR dashboard draws neither (the card above it is the one place).
 *
 * Comments are taken out first, so a sentence that names a component is not counted as the component.
 */

const ROOT = join(__dirname, '..', '..', 'components', 'domain', 'main-dashboard')

/** The file's code with its block comments (JSX ones included) and whole-line comments removed. */
function code(relative: string): string {
  const source = readFileSync(join(ROOT, relative), 'utf8').replace(/\r\n/g, '\n')
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/^\s*\/\/.*$/gm, '')
}

const count = (text: string, needle: string) => text.split(needle).length - 1

describe('the home dashboard (main-dashboard.tsx)', () => {
  const main = code('main-dashboard.tsx')

  it('draws the card exactly once, and only under showsAttentionCard', () => {
    assert.equal(count(main, '<NeedsYourAttention'), 1, 'one card, not one per branch')
    assert.match(main, /showsAttentionCard\([^)]*\)\s*&&\s*<NeedsYourAttention\b/, 'it sits right under the role check')
    assert.match(main, /import \{ showsAttentionCard \} from '@\/lib\/intelligence-center\/attention'/)
  })

  it('does not draw the personal widget', () => {
    assert.equal(count(main, 'ContextualInsights'), 0)
  })
})

describe('the HR dashboard (hr-dashboard.tsx)', () => {
  const hr = code(join('hr', 'hr-dashboard.tsx'))

  it('draws neither the personal widget nor the card: the card above it is the one place', () => {
    assert.equal(count(hr, 'ContextualInsights'), 0)
    assert.equal(count(hr, 'NeedsYourAttention'), 0)
  })
})

describe('the Me dashboard (me-dashboard.tsx)', () => {
  const me = code(join('me', 'me-dashboard.tsx'))

  it('draws the personal widget once, and only where the card is not (under a negated showsAttentionCard)', () => {
    assert.equal(count(me, '<ContextualInsights'), 1)
    assert.match(me, /!\s*showsAttentionCard\([^)]*\)\s*&&\s*<ContextualInsights\b/, 'the plain employee only')
    assert.equal(count(me, 'NeedsYourAttention'), 0, 'the card is the home dashboard\'s, never drawn twice')
  })

  it('asks the widget for no filtering of its own: the server\'s answer for this person is what is listed', () => {
    assert.equal(count(me, 'hideAudiences'), 0)
    assert.equal(count(me, 'MANAGEMENT_AUDIENCES'), 0)
  })
})
