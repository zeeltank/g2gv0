import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import { codeOf, designBreaches } from './my-test-kit'

/**
 * Rules about the SOURCE of the offer template screen, the ones a behaviour test cannot see because they are about what is absent: no injected HTML, one sandboxed
 * frame, none of the look the owner ruled out, and the tab that shows the panel.
 */

const FILES = [
  'services/talent/offer-templates.ts',
  'hooks/use-offer-templates.ts',
  'components/domain/talent/administration/offer-templates-panel.tsx',
  'components/domain/talent/administration/offer-templates-editor.tsx',
  'components/domain/talent/administration/offer-templates-preview.tsx',
  'components/domain/talent/administration/offer-templates-format.ts',
]

const root = join(__dirname, '..', '..')
const raw = (file: string) => readFileSync(join(root, file), 'utf8')

describe('no markup is ever injected', () => {
  it('uses none of the ways of putting a string into the page as HTML, in code or in comments', () => {
    for (const file of FILES) {
      const source = raw(file)
      assert.doesNotMatch(source, /dangerouslySetInnerHTML/, `${file}`)
      assert.doesNotMatch(source, /\.(?:inner|outer)HTML\b/, `${file}`)
      assert.doesNotMatch(source, /insertAdjacentHTML|document\.write|createContextualFragment|DOMParser/, `${file}`)
      assert.doesNotMatch(codeOf(file), /\beval\s*\(|new Function\s*\(/, `${file}`)
    }
  })

  it('shows the letter in exactly one frame, with an empty sandbox, the document as srcDoc, no address and a title', () => {
    const frames = FILES.flatMap((file) => Array.from(codeOf(file).matchAll(/<iframe\b[\s\S]*?\/>/g)).map((match) => ({ file, tag: match[0] })))
    assert.equal(frames.length, 1, 'one frame in all of these files')
    const { file, tag } = frames[0]
    assert.ok(file.endsWith('offer-templates-preview.tsx'))
    assert.match(tag, /\bsandbox=""/)
    assert.doesNotMatch(tag, /allow-|allow=|sandbox=\{/)
    assert.match(tag, /\bsrcDoc=\{/)
    assert.doesNotMatch(tag, /\bsrc=/)
    assert.match(tag, /\btitle="[^"]+"/)
  })
})

describe('how it is written', () => {
  it('has none of the looks the owner ruled out, and none of the breaches the Talent screens are held to', () => {
    // The shared gate's "italics" test is a bare word match, and this screen is about italic text: "italic words" in its help line and "italic text" in the
    // word the Italic button writes are prose, not styling. That one rule is therefore run here on the CLASS NAMES only, and every other rule runs as it is.
    const WORD_RULE = 'an uppercase or tracked label, a heavy weight or italics'
    assert.deepEqual(designBreaches(FILES).filter((breach) => !breach.endsWith(WORD_RULE)), [])
    for (const file of FILES) {
      const code = codeOf(file)
      assert.doesNotMatch(code, /\buppercase\b|\btracking-(?:wide|wider|widest)\b|\bfont-(?:black|extrabold|bold)\b/, `${file}`)
      assert.doesNotMatch(code, /(?:className|class)\s*=\s*(?:"[^"]*|\{[^}]*)(?<![\w-])italic(?![\w-])/, `${file}: an italic class`)
    }
  })

  it('talks to the server only through the shared API client, and never reads the token itself', () => {
    const service = codeOf('services/talent/offer-templates.ts')
    assert.match(service, /from '@\/services\/core'/)
    assert.doesNotMatch(service, /\bfetch\s*\(|localStorage|sessionStorage|readLaravelSession|getLaravelContext|withLaravelParams/)
  })

  it('sends no subject: no user, organisation or creator is written anywhere in the request code', () => {
    assert.doesNotMatch(codeOf('services/talent/offer-templates.ts'), /user_id|employee_id|sub_institute_id|organization_id|created_by\b(?!_name)/)
  })

  it('has no browser dialog and no timer that is not cleared', () => {
    for (const file of FILES) assert.doesNotMatch(codeOf(file), /\bwindow\.(?:alert|confirm|prompt)\b|\balert\(|\bprompt\(/)
    const preview = codeOf('components/domain/talent/administration/offer-templates-preview.tsx')
    assert.equal((preview.match(/setTimeout\(/g) ?? []).length, (preview.match(/clearTimeout\(/g) ?? []).length)
  })
})

describe('Administration > Templates', () => {
  const center = codeOf('components/domain/talent/administration/admin-center.tsx')

  it('shows the panel on the Templates tab, and no longer says the tab is not available', () => {
    assert.match(center, /import \{ OfferTemplatesPanel \} from '\.\/offer-templates-panel'/)
    assert.match(center, /activeTab === 'templates'\s*\?\s*\(\s*<OfferTemplatesPanel \/>/)
    assert.doesNotMatch(center, /Templates: not available yet/)
  })

  it('has no tab left that says it is not available: Integrations and Configuration are gone from the page (25 Dec 2026)', () => {
    assert.doesNotMatch(center, /Integrations: not available yet/)
    assert.doesNotMatch(center, /Configuration: not available yet/)
  })
})
