import assert from 'node:assert/strict'
import { ok } from './ok'
import { readdirSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

/**
 * A doc is written by one person and read by everybody, so nothing on the Releases screen may turn text into markup. This test reads the source of every file the screen is made of
 * (its page, its components, its logic and its tests) and fails if any of them holds a way to do that. It reads the source, because a behaviour test can only show that the cases
 * somebody thought of are safe, and this shows that the way in does not exist.
 *
 * The needles are built from pieces so that this file does not hold the words it looks for, and so that it is itself part of what is scanned.
 */

const ROOT = path.resolve(__dirname, '..', '..')
const FOLDERS = ['components/domain/releases', 'app/platform-services/releases', 'lib/releases']

const NEEDLES: Array<[string, RegExp]> = [
  ['the React property that takes raw markup', new RegExp(['danger', 'ouslySetInner', 'HTML'].join(''))],
  ['an element\'s inner markup', new RegExp(['inner', 'HTML'].join(''))],
  ['an element\'s outer markup', new RegExp(['outer', 'HTML'].join(''))],
  ['insertion of markup next to an element', new RegExp(['insertAdjacent', 'HTML'].join(''))],
  ['writing markup into the document', new RegExp(['document', '\\.wri', 'te\\('].join(''))],
  ['running text as code', new RegExp(['\\bev', 'al\\b'].join(''))],
  ['building a function from text', new RegExp(['\\bnew\\s+Func', 'tion\\s*\\('].join(''))],
]

function sourceFiles(folder: string): string[] {
  const found: string[] = []

  for (const entry of readdirSync(path.join(ROOT, folder), { withFileTypes: true })) {
    const relative = `${folder}/${entry.name}`

    if (entry.isDirectory()) found.push(...sourceFiles(relative))
    else if (/\.(ts|tsx)$/.test(entry.name)) found.push(relative)
  }

  return found
}

/** What is wrong with a piece of source text: the names of the needles it holds. */
const problems = (text: string): string[] => NEEDLES.filter(([, needle]) => needle.test(text)).map(([name]) => name)

describe('no file of the Releases screen can turn text into markup', () => {
  const files = FOLDERS.flatMap(sourceFiles)

  it('reads the whole screen: its page, its components, its logic and its tests', () => {
    ok(files.length >= 30, `${files.length} files read`)

    for (const expected of ['app/platform-services/releases/page.tsx', 'components/domain/releases/safe-markdown.tsx', 'components/domain/releases/release-editor.tsx', 'lib/releases/markdown.ts', 'lib/releases/no-raw-html.test.ts']) {
      ok(files.includes(expected), `${expected} is among the files read`)
    }
  })

  it('finds every kind of needle in text that holds one, so a pass below means something', () => {
    const planted: Array<[string, string]> = [
      ['the React property that takes raw markup', `<div ${['danger', 'ouslySetInner', 'HTML'].join('')}={{ __html: x }} />`],
      ['an element\'s inner markup', `node.${['inner', 'HTML'].join('')} = text`],
      ['an element\'s outer markup', `node.${['outer', 'HTML'].join('')} = text`],
      ['insertion of markup next to an element', `node.${['insertAdjacent', 'HTML'].join('')}('beforeend', text)`],
      ['writing markup into the document', `${['document', '.wri', 'te('].join('')}text)`],
      ['running text as code', `${['ev', 'al'].join('')}(text)`],
      ['building a function from text', `${['new Func', 'tion('].join('')}'return 1')`],
    ]

    for (const [name, text] of planted) assert.deepEqual(problems(text), [name], name)

    assert.deepEqual(problems('the evaluation of retrieval and a medieval review'), [], 'a longer word that contains the letters is not code')
  })

  for (const file of files) {
    it(`${file} holds none of them`, () => {
      assert.deepEqual(problems(readFileSync(path.join(ROOT, file), 'utf8')), [])
    })
  }
})
