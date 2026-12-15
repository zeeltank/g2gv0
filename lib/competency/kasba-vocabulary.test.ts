import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'
import ts from 'typescript'

/**
 * One KASBA vocabulary (FO4, 5 Dec 2026; owner point 8, decision DEC1).
 *
 * The five kinds are Knowledge, Ability, Skill, Behaviour and Attitude: KASBA. The words "KASA" (four kinds, Skill left out), "KAAB", "KASAB", "KSAAB" and "KABA" were never the model - they are what the
 * old screens and prompts said before a Skill became one of the five. This reads the screens, the chat action, the AI prompts and the AI example datasets that carried the old wording and fails if it comes back.
 *
 * WHAT IT CHECKS, and what it leaves alone on purpose (words only - no route, table, column or scale was renamed):
 *   A. Anything a person or the AI reads (string literals and JSX text in the front end, quoted strings in the back end): the word "kasa" in any case is refused, EXCEPT inside a route or an identifier
 *      (`/competency/library/kasa/{type}`, `create_kasa_entry`, `kasa_type` - no spaces, and a slash or underscore) and the typed trigger phrases below.
 *   B. Comments and code in these files: the capitalised spellings KASA / KAAB / KASAB / KSAAB / KABA. Code names that merely contain it (`KASA_TYPES`, `KasaTabId`, `isKasaTab`) are routes' and types' legacy
 *      names and are not words, so `\b` does not match them.
 * Not scanned, because they are not ours to reword: the legacy `/get-kaba` route and the `s_user_kaba` table (their own files), the CSV importer's old "Type (KASA)" heading (it exists so old files still import),
 * and the Competency Library files (another track's).
 */

const FRONT = join(__dirname, '..', '..')
const BACK = join(FRONT, '..', 'hp_erp')

const FRONT_FILES = [
  'components/domain/competency/libraries/library-detail-modal.tsx',
  'components/domain/competency/libraries/library-config.ts',
  'components/domain/competency/libraries/library-form.tsx',
  'components/domain/competency/libraries/library-tab.tsx',
  'components/domain/competency/cm-libraries-taxonomy.tsx',
  'services/competency/libraries.ts',
  'services/competency/skill-detail.ts',
  'lib/chat-actions/g2g/actions-capability-library.ts',
  'lib/ai/prompts/job-role-competency.ts',
  'lib/ai/conversation/intent-classifier.service.ts',
]

const BACK_FILES = [
  'app/Domain/AI/Examples/Sources/CapabilitySources.php',
  'app/Http/Controllers/Api/Competency/LibraryController.php',
]

/** Trigger phrases people typed to the chat before the rename. They are matched, never shown, so they keep working. */
const TYPED_TRIGGERS = new Set(['create kasa entry', 'add kasa entry', 'new kasa entry'])
/** The response key the job role detail answers under (`detail.kasa`, `s.kasa` on the screen). Renaming it is an API change, not a wording change. */
const RESPONSE_KEYS = new Set(['kasa'])

const OLD_SPELLINGS = /\b(KASA|KAAB|KASAB|KSAAB|KABA)\b/
const ANY_CASE_KASA = /\bkasa\b/i

const lf = (text: string) => text.replace(/\r\n/g, '\n')

/** Every string literal and every piece of JSX text of a TypeScript file - what can reach a screen or a model. Comments and identifiers are not in it. */
function frontendText(file: string, source: string): string[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith('x') ? ts.ScriptKind.TSX : ts.ScriptKind.TS)
  const found: string[] = []
  const visit = (node: ts.Node) => {
    if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node) || ts.isTemplateHead(node) || ts.isTemplateMiddle(node) || ts.isTemplateTail(node) || ts.isJsxText(node)) {
      found.push(node.text)
    }
    ts.forEachChild(node, visit)
  }
  visit(sf)
  return found
}

/** Quoted strings of a PHP file, comments removed first (a `//` only starts a comment after whitespace, so `https://` inside a string survives). */
function backendText(source: string): string[] {
  const noComments = source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/[^\n]*/g, '$1').replace(/(^|\s)#[^\n]*/g, '$1')
  return (noComments.match(/'(?:[^'\\]|\\.)*'|"(?:[^"\\]|\\.)*"/g) ?? []).map((quoted) => quoted.slice(1, -1))
}

/** A route or an identifier is not a word a reader sees: no spaces, and a slash or an underscore in it. */
const isRouteOrIdentifier = (text: string) => !/\s/.test(text) && /[/_]/.test(text)

function breaches(text: string[]): string[] {
  return text.filter((t) => ANY_CASE_KASA.test(t) && !isRouteOrIdentifier(t) && !RESPONSE_KEYS.has(t) && !TYPED_TRIGGERS.has(t.trim().toLowerCase()))
}

describe('one KASBA vocabulary: the old four-kind wording stays out of what people and the AI read', () => {
  for (const file of FRONT_FILES) {
    it(`front end: ${file}`, () => {
      const source = lf(readFileSync(join(FRONT, file), 'utf8'))

      assert.deepEqual(breaches(frontendText(file, source)), [], 'words a person or the AI reads still say KASA')
      assert.deepEqual(source.match(new RegExp(OLD_SPELLINGS.source, 'g')) ?? [], [], 'a comment or code still uses an old spelling of KASBA')
    })
  }

  for (const file of BACK_FILES) {
    const present = existsSync(join(BACK, file))

    it(`back end: ${file}${present ? '' : ' (hp_erp is not next to this repo here - skipped)'}`, { skip: !present }, () => {
      const source = lf(readFileSync(join(BACK, file), 'utf8'))

      assert.deepEqual(breaches(backendText(source)), [], 'words a person or the AI reads still say KASA')
      assert.deepEqual(source.match(new RegExp(OLD_SPELLINGS.source, 'g')) ?? [], [], 'a comment or code still uses an old spelling of KASBA')
    })
  }

  it('the matcher itself: it flags the old wording and leaves routes, identifiers and typed triggers alone', () => {
    assert.deepEqual(breaches(['KASA Attributes', 'Add a KASA entry', 'the four kasa tabs']), ['KASA Attributes', 'Add a KASA entry', 'the four kasa tabs'])
    assert.deepEqual(breaches(['/competency/library/kasa/knowledge', 'create_kasa_entry', 'kasa_type', 'chat_create_kasa_entry', 'create kasa entry', 'Add a KASBA entry', 'Knowledge']), [])
    assert.ok(OLD_SPELLINGS.test('a KASA tab') && OLD_SPELLINGS.test('KSAAB model') && !OLD_SPELLINGS.test('KASA_TYPES') && !OLD_SPELLINGS.test('KasaTabId') && !OLD_SPELLINGS.test('KASBA'))
  })

  it('what replaced it names the five kinds: the job role card and the screen subtitle say them in plain words (15 Dec 2026: no "KASBA" on screen), the chat action and the AI prompt keep the name', () => {
    const modal = lf(readFileSync(join(FRONT, 'components/domain/competency/libraries/library-detail-modal.tsx'), 'utf8'))
    const chat = lf(readFileSync(join(FRONT, 'lib/chat-actions/g2g/actions-capability-library.ts'), 'utf8'))
    const prompt = lf(readFileSync(join(FRONT, 'lib/ai/prompts/job-role-competency.ts'), 'utf8'))
    const screen = lf(readFileSync(join(FRONT, 'components/domain/competency/cm-libraries-taxonomy.tsx'), 'utf8'))

    // The tab that holds the role's knowledge, ability, behaviour and attitude items is no longer called "KASBA Attributes": a person reads "Other requirements" and its hint names the kinds.
    assert.match(modal, /label: 'Other requirements'.*hint: 'Knowledge, ability, behaviour and attitude\./)
    assert.doesNotMatch(modal, /label: 'KASBA Attributes'/)
    assert.match(chat, /label: 'Add a KASBA entry'/)
    assert.match(prompt, /five KASBA kinds/)
    assert.match(screen.replace(/\s+/g, ' '), /the knowledge, abilities, skills, behaviours and attitudes that competencies are built from/)
    assert.doesNotMatch(frontendText('cm-libraries-taxonomy.tsx', screen).join(' '), /KASBA/, 'no "KASBA" in what the screen says')
  })
})
