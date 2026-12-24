import assert from 'node:assert/strict'
import { ok } from './ok'
import { describe, it } from 'node:test'
import { compareVersions, formatVersion, highestVersion, isValidVersion, newestFirst, nextMajor, nextMinor, nextPatch, parseVersion, suggestVersions } from './version'

/** The corpus of the backend's `ReleaseVersionTest`, in ascending order. */
const ASCENDING = ['0.9.9', '1.0.0', '1.0.1', '1.9.0', '1.10.0', '1.10.1', '2.0.0', '10.0.0', '999999.999999.999999']

/** What PHP's `version_compare` says about two versions of this shape (digits only, three parts): the parts as numbers, left to right. */
const reference = (a: string, b: string): number => {
  const x = a.split('.').map(Number)
  const y = b.split('.').map(Number)

  for (let part = 0; part < 3; part += 1) {
    if (x[part] !== y[part]) return x[part] < y[part] ? -1 : 1
  }

  return 0
}

describe('what a version is', () => {
  it('accepts the corpus and reads its three parts', () => {
    for (const version of ASCENDING) ok(isValidVersion(version), version)

    assert.deepEqual(parseVersion('1.10.2'), { major: 1, minor: 10, patch: 2 })
    assert.equal(formatVersion({ major: 1, minor: 10, patch: 2 }), '1.10.2')
  })

  it('refuses everything the contract refuses, including text that only looks right', () => {
    const refused = [
      '01.0.0', '1.00.0', '1.0.00', '1.0', '1', '1.0.0.0', '1.0.0-rc.1', '1.0.0+build', ' 1.0.0', '1.0.0 ', '1.0.0\n', '\n1.0.0', '1.a.0', 'v1.0.0', '1.0.1000000', '', '   ',
      '１.０.０', '1,0,0', '-1.0.0', '1..0',
    ]

    for (const text of refused) assert.equal(isValidVersion(text), false, JSON.stringify(text))
  })
})

describe('the order of versions', () => {
  it('puts 1.10.0 above 1.9.0 and agrees with version_compare over every pair of the corpus', () => {
    for (const a of ASCENDING) {
      for (const b of ASCENDING) {
        assert.equal(Math.sign(compareVersions(a, b)), reference(a, b), `${a} against ${b}`)
        assert.equal(Math.sign(compareVersions(a, b)) + Math.sign(compareVersions(b, a)), 0, `${a} and ${b} are opposites`)
      }
    }

    ok(compareVersions('1.10.0', '1.9.0') > 0, '1.10.0 is above 1.9.0')
    assert.equal(compareVersions('2.0.0', '2.0.0'), 0)
  })

  it('sorts newest first and keeps rows that share a number in the order they came', () => {
    const rows = [{ version: '1.9.0', n: 1 }, { version: '1.10.0', n: 2 }, { version: '0.9.9', n: 3 }, { version: '1.10.0', n: 4 }]

    assert.deepEqual(newestFirst(rows).map((row) => row.n), [2, 4, 1, 3])
    assert.deepEqual(rows.map((row) => row.n), [1, 2, 3, 4], 'the list it was given is not changed')
  })

  it('never throws on text that is not a version: it sorts below every real version', () => {
    ok(compareVersions('nonsense', '0.0.1') < 0, 'text that is not a version is below a version')
    ok(compareVersions('0.0.1', 'nonsense') > 0, 'and a version is above it')
    assert.equal(compareVersions('a', 'a'), 0)
    assert.equal(highestVersion(['nonsense', '1.2.0', '1.10.0', '']), '1.10.0')
    assert.equal(highestVersion(['nonsense']), null)
    assert.equal(highestVersion([]), null)
  })
})

describe('the next number', () => {
  it('bumps the patch, the minor (which resets the patch) and the major (which resets both)', () => {
    assert.equal(nextPatch('1.4.9'), '1.4.10')
    assert.equal(nextMinor('1.4.9'), '1.5.0')
    assert.equal(nextMajor('1.4.9'), '2.0.0')
    assert.equal(nextPatch('0.0.0'), '0.0.1')
  })

  it('has no next number after a part that is already six nines, and none for text that is not a version', () => {
    assert.equal(nextPatch('1.0.999999'), null)
    assert.equal(nextMinor('1.999999.0'), null)
    assert.equal(nextMajor('999999.0.0'), null)
    assert.equal(nextPatch('1.0'), null)
    assert.equal(nextMajor(''), null)
  })

  it('suggests patch, minor and major after the highest version there is, and 1.0.0 when there is none', () => {
    assert.deepEqual(suggestVersions(['1.0.0', '1.2.3', '1.10.0', '0.9.0']), [
      { label: 'Patch', version: '1.10.1' },
      { label: 'Minor', version: '1.11.0' },
      { label: 'Major', version: '2.0.0' },
    ])
    assert.deepEqual(suggestVersions([]), [{ label: 'First version', version: '1.0.0' }])
    assert.deepEqual(suggestVersions(['nonsense']), [{ label: 'First version', version: '1.0.0' }])
  })

  it('suggests only numbers that no existing version has (each is above the highest)', () => {
    const existing = ['1.0.0', '1.0.1', '1.1.0', '2.0.0']

    for (const suggestion of suggestVersions(existing)) {
      ok(!existing.includes(suggestion.version), suggestion.version)
      ok(compareVersions(suggestion.version, '2.0.0') > 0, suggestion.version)
    }
  })

  it('drops a suggestion that would need a seventh digit', () => {
    assert.deepEqual(suggestVersions(['1.0.999999']).map((suggestion) => suggestion.label), ['Minor', 'Major'])
  })
})
