import { strict as assert } from 'node:assert'
import { describe, it } from 'node:test'
import { clockText, cutCaption, cutLines, initialOf, lineCount, linkCard } from './composer-preview'

describe('the length of a video as a player writes it', () => {
  it('minutes and seconds, with hours only when there are some, and nothing when the length is not known', () => {
    assert.equal(clockText(5_000), '0:05')
    assert.equal(clockText(272_000), '4:32')
    assert.equal(clockText(600_000), '10:00')
    assert.equal(clockText(3_723_000), '1:02:03')
    assert.equal(clockText(59_600), '1:00', 'rounded to the nearest second, like a player')
    assert.equal(clockText(0), '0:00')
    assert.equal(clockText(null), '')
    assert.equal(clockText(undefined), '')
    assert.equal(clockText(-5), '')
    assert.equal(clockText(Number.NaN), '')
  })
})

describe('how Facebook and LinkedIn cut a text after a number of lines', () => {
  it('leaves a short text alone', () => {
    assert.deepEqual(cutLines('One line.', 5, 60), { shown: 'One line.', cut: false })
    assert.deepEqual(cutLines('a\nb\nc\nd\ne', 5, 60), { shown: 'a\nb\nc\nd\ne', cut: false })
  })

  it('counts every line break, and a blank line, as a line', () => {
    const result = cutLines('a\n\nb\n\nc\n\nd', 5, 60)
    assert.equal(result.cut, true)
    assert.equal(result.shown, 'a\n\nb\n\nc', 'five lines were used: a, blank, b, blank, c')
  })

  it('counts the lines a long paragraph wraps to, and cuts inside it at a space', () => {
    const paragraph = 'word '.repeat(60).trim()
    const result = cutLines(paragraph, 3, 40)
    assert.equal(result.cut, true)
    assert.ok(Array.from(result.shown).length <= 120)
    assert.ok(result.shown.endsWith('word'))
    assert.deepEqual(cutLines('x'.repeat(120), 3, 40), { shown: 'x'.repeat(120), cut: false }, 'exactly three lines fit')
    assert.equal(cutLines('x'.repeat(121), 3, 40).cut, true)
  })

  it('drops the blank lines left at the cut, so "see more" follows the last words', () => {
    assert.equal(cutLines('one\ntwo\n\n\nfour', 4, 60).shown, 'one\ntwo')
  })
})

describe('how Instagram cuts a caption', () => {
  it('leaves a short caption alone', () => {
    assert.deepEqual(cutCaption('Open day on Saturday', 125), { shown: 'Open day on Saturday', cut: false })
    assert.deepEqual(cutCaption('a'.repeat(125), 125), { shown: 'a'.repeat(125), cut: false })
  })

  it('cuts after 125 characters, at a space when one is close', () => {
    const text = `${'word '.repeat(40)}end`
    const result = cutCaption(text, 125)
    assert.equal(result.cut, true)
    assert.ok(Array.from(result.shown).length <= 125)
    assert.ok(result.shown.endsWith('word'), result.shown.slice(-10))
    const solid = cutCaption('a'.repeat(300), 125)
    assert.equal(Array.from(solid.shown).length, 125)
    assert.equal(solid.cut, true)
  })

  it('counts an emoji as one character', () => {
    const result = cutCaption('😀'.repeat(130), 125)
    assert.equal(Array.from(result.shown).length, 125)
    assert.equal(result.cut, true)
  })
})

describe('the small things in a preview', () => {
  it('takes the avatar letter from the account name', () => {
    assert.equal(initialOf('acme schools'), 'A')
    assert.equal(initialOf('  Zeel'), 'Z')
    assert.equal(initialOf('😀 Fun'), '😀')
    assert.equal(initialOf('   '), '?')
  })

  it('shows what a link card can know: the site and a title from the address', () => {
    assert.deepEqual(linkCard('https://www.example.com/open-day-2027'), { host: 'example.com', title: 'Open day 2027' })
    assert.deepEqual(linkCard('https://example.com/blog/Annual_report.html?x=1'), { host: 'example.com', title: 'Annual report' })
    assert.deepEqual(linkCard('https://example.com/'), { host: 'example.com', title: 'example.com' })
    assert.deepEqual(linkCard('https://example.com/a%20b'), { host: 'example.com', title: 'A b' })
    assert.equal(linkCard('not a link'), null)
    assert.equal(linkCard('ftp://example.com/x'), null)
    assert.equal(linkCard(''), null)
  })

  it('counts lines', () => {
    assert.equal(lineCount(''), 0)
    assert.equal(lineCount('one'), 1)
    assert.equal(lineCount('one\ntwo\n\nfour'), 4)
  })
})
