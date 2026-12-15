import assert from 'node:assert/strict'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { join, relative } from 'node:path'
import { describe, it } from 'node:test'

/**
 * Source-level checks over every file the Communication screens own. There is no browser in this run, so what a person would read, and which handler a button calls,
 * is checked in the text of the files.
 */

const ROOT = join(__dirname, '..', '..')
const OWN_FOLDERS = ['app/platform-services/communication', 'components/domain/communication', 'services/communication', 'lib/communication']

function walk(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name)

    return statSync(path).isDirectory() ? walk(path) : [path]
  })
}

const files = OWN_FOLDERS.flatMap((folder) => walk(join(ROOT, folder))).filter((path) => /\.(ts|tsx)$/.test(path) && !/\.test\.tsx?$/.test(path))
const screens = files.filter((path) => path.endsWith('.tsx'))

/** Comments do not reach a person, and a comment may name the very word it warns about. A `//` after a colon is a web address, not a comment. */
function withoutComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"`\w])\/\/.*$/gm, '$1')
}

/** What a person can read: the text between tags, and every quoted string (labels, hints, titles, messages). */
function readableText(source: string): string[] {
  const code = withoutComments(source)
  const out: string[] = []

  for (const match of code.matchAll(/>([^<>{}\n]+)</g)) out.push(match[1])
  // The parts of a template string between `${` and `}` are code, not words.
  for (const match of code.matchAll(/'([^'\n]*)'|"([^"\n]*)"|`([^`\n]*)`/g)) out.push((match[1] ?? match[2] ?? match[3] ?? '').replace(/\$\{[^}]*\}/g, ''))

  return out.map((text) => text.trim()).filter(Boolean)
}

const name = (path: string) => relative(ROOT, path).replace(/\\/g, '/')

describe('the Communication files', () => {
  it('has files to check', () => {
    assert.ok(screens.length >= 10, `only ${screens.length} screens found`)
    assert.ok(files.some((path) => name(path) === 'services/communication/index.ts'))
  })

  it('never call toast(): the helper dispatches an event nobody listens to, so nothing would be shown', () => {
    for (const path of files) {
      const code = withoutComments(readFileSync(path, 'utf8'))

      assert.ok(!/\btoast\s*\(/.test(code), `${name(path)} calls toast(`)
      assert.ok(!/components\/ui\/toast/.test(code), `${name(path)} imports the toast helper`)
    }
  })

  it('put no technical word in what a person reads', () => {
    const banned: Array<[RegExp, string]> = [
      [/\bSMTP\b/, 'SMTP'],
      [/payload/i, 'payload'],
      [/idempot/i, 'idempotency'],
      [/\btick\b/i, 'tick'],
      [/webhook/i, 'webhook'],
      [/\bendpoint\b/i, 'endpoint'],
      [/\blease\b/i, 'lease'],
      [/\bcron\b/i, 'cron'],
      [/\bJSON\b/, 'JSON'],
    ]

    for (const path of screens) {
      for (const text of readableText(readFileSync(path, 'utf8'))) {
        for (const [pattern, word] of banned) {
          assert.ok(!pattern.test(text), `${name(path)} shows "${word}" in: ${text}`)
        }
      }
    }
  })

  it('hold no mock data and no placeholder text', () => {
    for (const path of files) {
      const code = withoutComments(readFileSync(path, 'utf8'))

      assert.ok(!/\bTODO\b|\bFIXME\b|lorem ipsum|Coming soon|under construction/i.test(code), `${name(path)} holds a placeholder`)
    }
  })

  it('format no instant with the browser: times arrive already formatted', () => {
    for (const path of files) {
      const code = withoutComments(readFileSync(path, 'utf8'))

      assert.ok(!/toLocale(Date|Time)?String|new Date\(|Intl\.DateTimeFormat/.test(code), `${name(path)} formats a time in the browser`)
    }
  })
})

describe('the wiring of the template editor', () => {
  const editor = readFileSync(join(ROOT, 'components/domain/communication/template-editor.tsx'), 'utf8')

  it('has a Reset to default button that runs the reset, and the reset calls the server to remove the override', () => {
    assert.ok(/Reset to default/.test(editor), 'no Reset to default button')
    assert.ok(/onClick=\{\(\) => void reset\(\)\}/.test(editor), 'the button does not call reset()')
    assert.ok(/async function reset\(\)/.test(editor), 'there is no reset handler')
    assert.ok(/await resetTemplate\(type\.key, channel, moduleKey\)/.test(editor), 'the reset does not call resetTemplate')
  })

  it('asks before it resets, and saves, tests and previews through the services', () => {
    assert.ok(/confirmLabel: 'Reset to default'/.test(editor), 'the reset does not ask first')
    for (const call of ['saveTemplate(', 'sendTemplateTest(', 'previewTemplate(', 'fetchTemplate(']) {
      assert.ok(editor.includes(call), `the editor never calls ${call}`)
    }
  })

  it('locks a mandatory type with the sentence the server uses', () => {
    assert.ok(/People cannot switch this off\./.test(editor))
    assert.ok(/disabled=\{mandatory\}/.test(editor))
  })
})
