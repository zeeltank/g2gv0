import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { normaliseAnswer, validateAnswer } from './validate'

/**
 * The shared truth table of answer validation, run through the browser's copy of the rules.
 *
 * `validation-vectors.json` is written by the domain track (hp_erp `Docs/platform-services/field-settings/_evidence/vectors/validation-vectors.json`) and run by
 * the PHP validators too; this is the copy the front end tests against. Its messages are part of the contract: the browser says what the server would say.
 *
 * What the browser does not run: a case marked `phpOnly`, and a case whose answer is checked against a legacy `pattern` (a free-form expression written for PHP,
 * which the server runs with a time limit and which the wire shapes of a field do not carry). The cases that name a pattern on a type that ignores it do run.
 */

interface Expansion {
  prefix?: string
  repeat: string
  times: number
  suffix?: string
}

interface Case {
  id: string
  def: { type: string; options?: Array<{ value: string; label?: string; active?: boolean }>; numberMin?: string; numberMax?: string; preset?: string; pattern?: string }
  input: unknown
  valid: boolean
  message?: string
  normalised?: unknown
  phpOnly?: boolean
}

const FILE = path.join(process.cwd(), 'lib', 'fields', 'validation-vectors.json')
const SOURCE = path.join(process.cwd(), '..', 'hp_erp', 'Docs', 'platform-services', 'field-settings', '_evidence', 'vectors', 'validation-vectors.json')
const vectors = JSON.parse(readFileSync(FILE, 'utf8')) as { cases: Case[] }

/** `{ prefix, repeat, times, suffix }` is written out; anything else is the literal it is. */
function expand(value: unknown): unknown {
  if (value !== null && typeof value === 'object' && !Array.isArray(value) && 'repeat' in value && 'times' in value) {
    const { prefix = '', repeat, times, suffix = '' } = value as Expansion
    return prefix + repeat.repeat(times) + suffix
  }
  return value
}

/** The definition a case describes, as the browser knows a field. */
function fieldOf(def: Case['def']) {
  return {
    type: def.type,
    preset: def.preset ?? null,
    number_min: def.numberMin ?? null,
    number_max: def.numberMax ?? null,
    options: (def.options ?? []).map((option) => ({ value: option.value, label: option.label ?? option.value, active: option.active ?? true })),
  }
}

/** The server runs a legacy pattern on text and textarea; nothing else reads it. */
const runsAPattern = (item: Case) => (item.def.type === 'text' || item.def.type === 'textarea') && typeof item.def.pattern === 'string' && item.def.pattern !== ''
const skipped = (item: Case) => item.phpOnly === true || runsAPattern(item)

describe('the shared validation vectors', () => {
  it('are the file the domain track wrote: the copy here is the same bytes while that file is reachable', () => {
    if (!existsSync(SOURCE)) return
    const hash = (file: string) => createHash('sha256').update(readFileSync(file)).digest('hex')
    assert.equal(hash(FILE), hash(SOURCE), 'the vectors changed: copy `validation-vectors.json` again, and look at what the new cases ask of lib/fields/validate.ts')
  })

  it('are many, so that running them means something, and the browser runs nearly all of them', () => {
    const run = vectors.cases.filter((item) => !skipped(item))
    assert.ok(vectors.cases.length >= 150, `${vectors.cases.length} cases`)
    assert.ok(run.length >= 150, `only ${run.length} run`)
    assert.equal(new Set(vectors.cases.map((item) => item.id)).size, vectors.cases.length, 'every case has its own name')
  })

  it('leave out only cases about the legacy pattern, and say so', () => {
    const left = vectors.cases.filter(skipped)
    assert.ok(left.length > 0)
    for (const item of left) {
      assert.ok(item.phpOnly === true || runsAPattern(item), item.id)
      assert.match(item.id, /pattern/, `${item.id} is not about a pattern`)
    }
    console.log(`# validation vectors: ${vectors.cases.length - left.length} run, ${left.length} left to the server (${left.filter((item) => item.phpOnly).length} marked phpOnly, ${left.filter((item) => !item.phpOnly).length} legacy patterns)`)
  })

  for (const item of vectors.cases.filter((candidate) => !skipped(candidate))) {
    it(item.id, () => {
      const field = fieldOf(item.def)
      const input = expand(item.input)

      if (item.valid) {
        assert.equal(validateAnswer(field, input), null, 'validate says it is fine')
        assert.equal(normaliseAnswer(field, input), expand(item.normalised) ?? null, 'and writes it down the way the server does')
      } else {
        assert.equal(validateAnswer(field, input), item.message, 'validate says what the server says')
      }
    })
  }
})
