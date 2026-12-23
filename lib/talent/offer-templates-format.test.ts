import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import {
  cycleHeading,
  insertAtCursor,
  insertDivider,
  toggleBold,
  toggleBulletList,
  toggleItalic,
  toggleNumberedList,
  type TextSelection,
} from '../../components/domain/talent/administration/offer-templates-format'

/**
 * The letter text toolbar: pure functions, a selection in and a text and selection out.
 *
 * A selection is written the way it looks in the text box: «a range» between guillemets, or ¦ for a cursor. The expected value is written the same way, so a test
 * reads as "this, with this selected, becomes that, with that selected" and a wrong selection fails as loudly as a wrong text.
 */

const OPEN = '«'
const CLOSE = '»'
const CURSOR = '¦'

function at(markup: string): TextSelection {
  const cursor = markup.indexOf(CURSOR)
  if (cursor >= 0) return { text: markup.replace(CURSOR, ''), start: cursor, end: cursor }
  const from = markup.indexOf(OPEN)
  const to = markup.indexOf(CLOSE)
  assert.ok(from >= 0 && to > from, `the test's own markup needs « » or ¦: ${markup}`)
  return { text: markup.replace(OPEN, '').replace(CLOSE, ''), start: from, end: to - 1 }
}

function show({ text, start, end }: TextSelection): string {
  if (start === end) return text.slice(0, start) + CURSOR + text.slice(end)
  return text.slice(0, start) + OPEN + text.slice(start, end) + CLOSE + text.slice(end)
}

const run = (tool: (selection: TextSelection) => TextSelection, markup: string) => show(tool(at(markup)))

describe('Bold', () => {
  it('puts ** around the selected words and keeps the words selected', () => {
    assert.equal(run(toggleBold, 'Dear «Asha», welcome'), 'Dear **«Asha»**, welcome')
  })

  it('with nothing selected, writes the marks around a word to type over, so the button always does something', () => {
    assert.equal(run(toggleBold, 'Dear ¦'), 'Dear **«bold text»**')
    assert.equal(run(toggleBold, '¦'), '**«bold text»**')
    assert.equal(run(toggleBold, 'a ¦ b'), 'a **«bold text»** b')
  })

  it('keeps the spaces at the ends of the selection outside the marks (a mark with a space against it is not bold)', () => {
    assert.equal(run(toggleBold, 'x«  hello  »y'), 'x  **«hello»**  y')
  })

  it('does nothing to a selection of only spaces', () => {
    assert.equal(run(toggleBold, 'a« »b'), 'a« »b')
  })

  it('takes the marks off again: pressed twice on the same words it gives the text back', () => {
    const once = toggleBold(at('say «hello» now'))
    assert.equal(show(once), 'say **«hello»** now')
    assert.equal(show(toggleBold(once)), 'say «hello» now')
  })

  it('takes the marks off when the selection includes them', () => {
    assert.equal(run(toggleBold, 'say «**hello**» now'), 'say «hello» now')
  })

  it('does not double the marks on text that is already bold', () => {
    const out = toggleBold(at('«**hello**»')).text
    assert.equal(out, 'hello')
    assert.ok(!out.includes('****'))
  })

  it('wraps each line of a multi-line selection on its own, because marks never run across a line break', () => {
    assert.equal(run(toggleBold, '«one\ntwo»'), '«**one**\n**two**»')
    assert.equal(run(toggleBold, 'x\n«one\n\ntwo»\ny'), 'x\n«**one**\n\n**two**»\ny')
  })

  it('on several lines of which some are bold already, makes them all bold and doubles nothing', () => {
    assert.equal(run(toggleBold, '«**one**\ntwo»'), '«**one**\n**two**»')
  })

  it('on several lines that are all bold, takes the marks off all of them', () => {
    assert.equal(run(toggleBold, '«**one**\n**two**»'), '«one\ntwo»')
  })

  it('wraps a detail like any other words', () => {
    assert.equal(run(toggleBold, 'Dear «{candidate_name}»,'), 'Dear **«{candidate_name}»**,')
  })

  it('treats offsets outside the text, and a selection written backwards, as the text allows', () => {
    assert.equal(show(toggleBold({ text: 'abc', start: -4, end: 99 })), '**«abc»**')
    assert.equal(show(toggleBold({ text: 'abc', start: 3, end: 1 })), 'a**«bc»**')
  })
})

describe('Italic', () => {
  it('puts _ around the selected words, and takes them off again', () => {
    const once = toggleItalic(at('a «word» b'))
    assert.equal(show(once), 'a _«word»_ b')
    assert.equal(show(toggleItalic(once)), 'a «word» b')
  })

  it('with nothing selected, writes the marks around a word to type over', () => {
    assert.equal(run(toggleItalic, 'Hi ¦'), 'Hi _«italic text»_')
  })

  it('takes the marks off a selection that includes them', () => {
    assert.equal(run(toggleItalic, '«_word_»'), '«word»')
  })

  it('leaves bold alone: italic goes around the bold marks instead of changing them', () => {
    assert.equal(run(toggleItalic, '«**word**»'), '_«**word**»_')
  })

  it('does not mistake the underscore inside a detail for an italic mark', () => {
    assert.equal(run(toggleItalic, 'Dear {candidate_«name»}'), 'Dear {candidate__«name»_}')
  })

  it('wraps each line of a multi-line selection on its own', () => {
    assert.equal(run(toggleItalic, '«one\ntwo»'), '«_one_\n_two_»')
  })
})

describe('Heading', () => {
  it('writes # at the start of the line the cursor is on, and the cursor stays where it was in the words', () => {
    assert.equal(run(cycleHeading, 'Dear ¦Asha'), '# Dear ¦Asha')
    assert.equal(run(cycleHeading, 'Offer¦'), '# Offer¦')
  })

  it('pressed again makes it smaller (##), and once more takes the mark off', () => {
    const one = cycleHeading(at('Offer of employment¦'))
    assert.equal(one.text, '# Offer of employment')
    const two = cycleHeading(one)
    assert.equal(two.text, '## Offer of employment')
    const three = cycleHeading(two)
    assert.equal(three.text, 'Offer of employment')
  })

  it('works on every line the selection touches, and the first line with words decides the size', () => {
    assert.equal(run(cycleHeading, '«one\ntwo»'), '«# one\n# two»')
    assert.equal(run(cycleHeading, '«# one\ntwo»'), '«## one\n## two»')
  })

  it('leaves blank lines alone', () => {
    assert.equal(run(cycleHeading, '«one\n\ntwo»'), '«# one\n\n# two»')
  })

  it('does not touch the line a selection merely ends at the start of', () => {
    assert.equal(run(cycleHeading, '«one\n»two'), '«# one»\ntwo')
  })

  it('replaces a list mark instead of stacking marks', () => {
    assert.equal(run(cycleHeading, '- item¦'), '# item¦')
    assert.equal(run(cycleHeading, '«1. a\n2. b»'), '«# a\n# b»')
  })

  it('on an empty line, writes the mark to be typed after', () => {
    assert.equal(run(cycleHeading, '¦'), '# ¦')
    assert.equal(run(cycleHeading, 'one\n¦\ntwo'), 'one\n# ¦\ntwo')
  })

  it('does not take a # that is not followed by a space for a heading mark', () => {
    assert.equal(run(cycleHeading, '#hashtag¦'), '# #hashtag¦')
  })
})

describe('Bullet list', () => {
  it('puts "- " in front of the line, with the cursor kept in the words', () => {
    assert.equal(run(toggleBulletList, 'milk¦'), '- milk¦')
    assert.equal(run(toggleBulletList, 'mi¦lk'), '- mi¦lk')
  })

  it('puts one in front of every line with words in it, and none in front of a blank line', () => {
    assert.equal(run(toggleBulletList, '«tea\n\ncoffee\nmilk»'), '«- tea\n\n- coffee\n- milk»')
  })

  it('takes them off again when every line has one, and "* " counts as one', () => {
    assert.equal(run(toggleBulletList, '«- tea\n* coffee»'), '«tea\ncoffee»')
    const once = toggleBulletList(at('«tea\ncoffee»'))
    assert.equal(show(toggleBulletList(once)), '«tea\ncoffee»')
  })

  it('when only some lines have one, gives the rest one and never writes "- - "', () => {
    const out = toggleBulletList(at('«- tea\ncoffee»')).text
    assert.equal(out, '- tea\n- coffee')
    assert.ok(!out.includes('- - '))
  })

  it('changes a numbered line or a heading into a bullet', () => {
    assert.equal(run(toggleBulletList, '«1. a\n2. b»'), '«- a\n- b»')
    assert.equal(run(toggleBulletList, '## Title¦'), '- Title¦')
  })

  it('on an empty line, writes the mark to be typed after', () => {
    assert.equal(run(toggleBulletList, '¦'), '- ¦')
  })

  it('leaves the rest of the text exactly as it was', () => {
    assert.equal(run(toggleBulletList, 'Intro\n\n«tea»\n\nOutro'), 'Intro\n\n«- tea»\n\nOutro')
  })

  it('does not take **bold** at the start of a line for a bullet', () => {
    assert.equal(run(toggleBulletList, '**bold** line¦'), '- **bold** line¦')
  })
})

describe('Numbered list', () => {
  it('numbers the lines 1. 2. 3.', () => {
    assert.equal(run(toggleNumberedList, '«a\nb\nc»'), '«1. a\n2. b\n3. c»')
    assert.equal(run(toggleNumberedList, 'a¦'), '1. a¦')
  })

  it('starts again at 1 after a blank line, because each block is its own list in the letter', () => {
    assert.equal(run(toggleNumberedList, '«a\nb\n\nc\nd»'), '«1. a\n2. b\n\n1. c\n2. d»')
  })

  it('takes the numbers off again when every line has one, whatever the number', () => {
    assert.equal(run(toggleNumberedList, '«1. a\n2. b»'), '«a\nb»')
    assert.equal(run(toggleNumberedList, '«3. a\n9. b»'), '«a\nb»')
    const once = toggleNumberedList(at('«a\nb»'))
    assert.equal(show(toggleNumberedList(once)), '«a\nb»')
  })

  it('numbers again from 1 when only some lines were numbered, without doubling the mark', () => {
    assert.equal(run(toggleNumberedList, '«1. a\nb»'), '«1. a\n2. b»')
  })

  it('changes a bullet into a number', () => {
    assert.equal(run(toggleNumberedList, '«- a\n- b»'), '«1. a\n2. b»')
  })

  it('does not take "2024. was a year" in the middle of words for a mark on a line that has none', () => {
    assert.equal(run(toggleNumberedList, 'In 2024. A year¦'), '1. In 2024. A year¦')
  })

  it('on an empty line, writes the mark to be typed after', () => {
    assert.equal(run(toggleNumberedList, '¦'), '1. ¦')
  })
})

describe('Divider', () => {
  it('puts --- on its own line after the line the cursor is on, with a blank line either side, and the cursor ready after it', () => {
    assert.equal(run(insertDivider, 'Hello¦'), 'Hello\n\n---\n\n¦')
    assert.equal(run(insertDivider, 'Hel¦lo\nWorld'), 'Hello\n\n---\n\n¦World')
  })

  it('replaces an empty line between two paragraphs with the divider, and does not pile up blank lines', () => {
    assert.equal(run(insertDivider, 'One\n¦\nTwo'), 'One\n\n---\n\n¦Two')
  })

  it('does not add a blank line that is already there', () => {
    assert.equal(run(insertDivider, 'One¦\n\nTwo'), 'One\n\n---\n\n¦Two')
  })

  it('on an empty text, is just the divider', () => {
    assert.equal(run(insertDivider, '¦'), '---\n\n¦')
  })

  it('goes after the last line of a selection', () => {
    assert.equal(run(insertDivider, '«a\nb»\nc'), 'a\nb\n\n---\n\n¦c')
  })

  it('always leaves a line with only three dashes', () => {
    const lines = insertDivider(at('Dear Asha,¦')).text.split('\n')
    assert.ok(lines.includes('---'))
  })
})

describe('Insert a detail', () => {
  it('puts the token at the cursor and leaves the cursor just after it', () => {
    assert.equal(run((s) => insertAtCursor(s, '{candidate_name}'), 'Dear ¦,'), 'Dear {candidate_name}¦,')
  })

  it('writes over a selection, as typing would', () => {
    assert.equal(run((s) => insertAtCursor(s, '{position}'), 'the «role» here'), 'the {position}¦ here')
  })

  it('works at the very start and the very end', () => {
    assert.equal(run((s) => insertAtCursor(s, '{today}'), '¦Hello'), '{today}¦Hello')
    assert.equal(run((s) => insertAtCursor(s, '{today}'), 'Hello¦'), 'Hello{today}¦')
    assert.equal(run((s) => insertAtCursor(s, '{today}'), '¦'), '{today}¦')
  })

  it('treats an offset past the end as the end', () => {
    assert.equal(show(insertAtCursor({ text: 'abc', start: 40, end: 40 }, '{x}')), 'abc{x}¦')
  })
})

describe('whatever is selected', () => {
  const tools: Array<[string, (selection: TextSelection) => TextSelection]> = [
    ['bold', toggleBold],
    ['italic', toggleItalic],
    ['heading', cycleHeading],
    ['bullet list', toggleBulletList],
    ['numbered list', toggleNumberedList],
    ['divider', insertDivider],
    ['insert', (s) => insertAtCursor(s, '{today}')],
  ]
  const texts = ['', 'a', '\n', 'one\ntwo', '\n\n\n', '- a\n* b\n1. c\n# d\n## e', '**x** _y_ {candidate_name}', '  \n  ', 'ends with newline\n', 'नमस्ते {position}']

  it('always answers a selection inside the text it returns, start never after end, and never throws', () => {
    for (const [name, tool] of tools) {
      for (const text of texts) {
        for (let start = 0; start <= text.length; start += 1) {
          for (let end = start; end <= text.length; end += 1) {
            const out = tool({ text, start, end })
            assert.ok(out.start >= 0 && out.start <= out.end && out.end <= out.text.length, `${name} on ${JSON.stringify(text)} [${start},${end}] gave ${JSON.stringify(out)}`)
          }
        }
      }
    }
  })

  it('never writes a carriage return or changes text outside the lines it was asked about', () => {
    for (const [name, tool] of tools) {
      const before = 'keep this\n\nchange «me»\n\nand keep this too'
      const out = tool(at(before)).text
      assert.ok(out.startsWith('keep this\n\n'), `${name} changed the text before the selection`)
      assert.ok(out.endsWith('and keep this too'), `${name} changed the text after the selection`)
      assert.ok(!out.includes('\r'))
    }
  })
})
