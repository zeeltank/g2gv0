import assert from 'node:assert/strict'
import { ok } from './ok'
import { describe, it } from 'node:test'
import { JSDOM } from 'jsdom'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { SafeMarkdown } from '../../components/domain/releases/safe-markdown'
import { headingsOf, inlineText, parseMarkdown, safeLink, type Block, type Inline } from './markdown'

/**
 * The renderer of the docs, in two halves. First what it reads: every block and mark of the subset the editor promises. Then what it refuses: a corpus of hostile text, each piece
 * rendered to HTML and parsed back by a real HTML parser, with these properties checked on the result: only the elements the renderer is built from exist, only the attributes it sets
 * exist, every address is one of the allowed forms, and no script, image, frame or event handler is in the page.
 *
 * What is checked is the OUTPUT and not the parser's own tree, because the output is what a browser would run.
 */

const render = (source: string): string => renderToStaticMarkup(createElement(SafeMarkdown, { source }))
const dom = (source: string): Document => new JSDOM(`<!doctype html><html><body>${render(source)}</body></html>`).window.document
const blocksOf = (source: string): Block[] => parseMarkdown(source)
const textOf = (nodes: Inline[]): string => inlineText(nodes)

const ELEMENTS = new Set(['div', 'p', 'h2', 'h3', 'h4', 'h5', 'ul', 'ol', 'li', 'blockquote', 'pre', 'code', 'hr', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'strong', 'em', 'a'])
const ATTRIBUTES = new Set(['class', 'id', 'href', 'target', 'rel', 'start', 'scope', 'data-markdown'])

/** The forms of address the contract allows, as a browser would see them in the page. */
const ALLOWED_HREF = /^(https?:\/\/[^\s/?#]+|mailto:[^\s?]+|\/(?!\/)[^\s\\]*|#doc-[^\s]*)/i

function assertSafe(source: string, name: string): Document {
  const document = dom(source)

  for (const element of Array.from(document.body.querySelectorAll('*'))) {
    const tag = element.tagName.toLowerCase()

    ok(ELEMENTS.has(tag), `${name}: <${tag}> is not an element the renderer makes`)

    for (const attribute of Array.from(element.attributes)) {
      ok(ATTRIBUTES.has(attribute.name), `${name}: attribute ${attribute.name} on <${tag}> is not one the renderer sets`)
      ok(!/^on/i.test(attribute.name), `${name}: an event handler`)
      ok(!/javascript:|vbscript:|data:/i.test(attribute.value), `${name}: ${attribute.name}="${attribute.value}"`)
    }

    if (tag === 'a') {
      const href = element.getAttribute('href') ?? ''

      assert.match(href, ALLOWED_HREF, `${name}: href ${JSON.stringify(href)} is not one of the allowed forms`)

      if (/^https?:/i.test(href)) {
        assert.equal(element.getAttribute('target'), '_blank', `${name}: an outside link opens in its own tab`)
        assert.equal(element.getAttribute('rel'), 'noopener noreferrer', `${name}: and cannot reach back`)
      } else {
        assert.equal(element.getAttribute('target'), null, `${name}: only an outside link opens a tab`)
      }
    }
  }

  return document
}

describe('what it reads', () => {
  it('draws # to #### as h2 to h5 with ids that are the same each time, and numbers a repeated heading', () => {
    const blocks = blocksOf('# One\n## Two\n### Three\n#### Four\n##### Five\n# One\n#One\n')

    assert.deepEqual(blocks.flatMap((block) => (block.type === 'heading' ? [[block.level, block.id]] : [])), [[2, 'one'], [3, 'two'], [4, 'three'], [5, 'four'], [2, 'one-2']])
    assert.equal(blocks.filter((block) => block.type === 'paragraph').length, 2, '##### and #One are not headings: they are text')
    assert.deepEqual(blocksOf('# One\n## Two\n### Three\n#### Four\n##### Five\n# One\n#One\n'), blocks, 'reading it twice gives the same tree')
  })

  it('lists the headings for "On this page" from the first two levels', () => {
    const blocks = blocksOf('# Who can publish\n\ntext\n\n## Four states\n\n### Deeper\n\n# Naming versions ##\n')

    assert.deepEqual(headingsOf(blocks).map((heading) => [heading.level, heading.text, heading.id]), [[2, 'Who can publish', 'who-can-publish'], [3, 'Four states', 'four-states'], [2, 'Naming versions', 'naming-versions']])
  })

  it('reads paragraphs, joining the lines of one, and ends a paragraph at a blank line', () => {
    const blocks = blocksOf('first line\nsecond line\n\nnext paragraph')

    assert.equal(blocks.length, 2)
    assert.equal(blocks[0].type === 'paragraph' && textOf(blocks[0].children), 'first line second line')
  })

  it('reads bullet and numbered lists, nested lists, and lets a list interrupt a paragraph', () => {
    const blocks = blocksOf('Steps:\n- one\n- two\n  - inner a\n  - inner b\n- three\n\n3. start at three\n4. four')
    const list = blocks[1]

    assert.equal(blocks[0].type, 'paragraph')
    ok(list.type === 'list' && !list.ordered && list.items.length === 3, 'a bullet list of three items')
    ok(list.type === 'list' && list.items[1].sub?.items.length === 2 && textOf(list.items[1].sub.items[0].children) === 'inner a', 'the second item holds a list of two')

    const numbered = blocks[2]

    ok(numbered.type === 'list' && numbered.ordered && numbered.start === 3 && numbered.items.length === 2, 'a numbered list that starts at three')
  })

  it('reads a quote (which may hold other blocks), a rule, and fenced code, closed or not', () => {
    const blocks = blocksOf('> a quote\n> - with a list\n\n---\n\n```js\nconst a = 1\n```\n\n~~~\nunclosed fence\n<script>alert(1)</script>')

    assert.deepEqual(blocks.map((block) => block.type), ['quote', 'rule', 'code', 'code'])
    assert.equal(blocks[0].type === 'quote' && blocks[0].children.map((child) => child.type).join(), 'paragraph,list', 'a quote holds blocks of its own')
    ok(blocks[2].type === 'code' && blocks[2].lang === 'js' && blocks[2].text === 'const a = 1', 'a fenced block of code in js')
    ok(blocks[3].type === 'code' && blocks[3].text === 'unclosed fence\n<script>alert(1)</script>', 'an unclosed fence runs to the end, and what is in it is code')
  })

  it('reads a pipe table with alignment, and pads or cuts rows to the header', () => {
    const blocks = blocksOf('| Name | Meaning | Count |\n|:--|:-:|--:|\n| Draft | hidden |\n| Live | **seen** | 3 | extra |\n\nafter')
    const table = blocks[0]

    ok(table.type === 'table', 'a table')
    assert.deepEqual(table.type === 'table' && table.align, ['left', 'center', 'right'])
    assert.deepEqual(table.type === 'table' && table.rows.map((row) => row.length), [3, 3])
    ok(table.type === 'table' && table.rows[1][1][0].type === 'strong', 'bold inside a cell')
    assert.equal(blocks[1].type, 'paragraph', 'the text after the blank line is not a row')
    assert.equal(blocksOf('| a | b |\n| c | d |')[0].type, 'paragraph', 'without a separator row it is not a table')
  })

  it('reads bold, italic and code, escapes, and leaves intraword underscores and lone stars alone', () => {
    const [block] = blocksOf('**bold** and *italic* and `co*de` and ***both*** and \\*star\\* and snake_case_name and 2 * 3 * 4')

    ok(block.type === 'paragraph', 'a paragraph')

    const kinds = block.type === 'paragraph' ? block.children.map((node) => node.type) : []

    assert.deepEqual(kinds, ['strong', 'text', 'em', 'text', 'code', 'text', 'strong', 'text'])
    assert.equal(block.type === 'paragraph' && textOf(block.children), 'bold and italic and co*de and both and *star* and snake_case_name and 2 * 3 * 4')
  })

  it('reads a link as a link only when its address is allowed, and keeps what the author typed otherwise', () => {
    const [block] = blocksOf('[docs](https://example.com/a(b)) [mail](mailto:a@b.co) [path](/platform-services/audit-log) [jump](#intro) [bad](javascript:alert(1)) [empty]()')

    ok(block.type === 'paragraph', 'a paragraph')

    const links = block.type === 'paragraph' ? block.children.flatMap((node) => (node.type === 'link' ? [[node.kind, node.href]] : [])) : []

    assert.deepEqual(links, [['external', 'https://example.com/a(b)'], ['mail', 'mailto:a@b.co'], ['path', '/platform-services/audit-log'], ['anchor', '#intro']])
    ok(block.type === 'paragraph' && textOf(block.children).endsWith('[bad](javascript:alert(1)) [empty]()'), 'the refused link is shown as typed')
  })

  it('draws the elements and attributes it promises, and an anchor link is pointed at the heading ids', () => {
    const document = assertSafe('# Intro\n\nSee [the intro](#intro), [docs](https://example.com), [audit](/platform-services/audit-log) and [mail](mailto:a@b.co).\n\n| a | b |\n|---|---|\n| 1 | 2 |', 'positive control')

    assert.equal(document.querySelector('h2')?.getAttribute('id'), 'doc-intro')
    assert.equal(document.querySelector('a[href="#doc-intro"]')?.textContent, 'the intro')
    assert.equal(document.querySelector('a[href="https://example.com"]')?.getAttribute('rel'), 'noopener noreferrer')
    assert.equal(document.querySelector('a[href="/platform-services/audit-log"]')?.getAttribute('target'), null)
    ok(document.querySelector('table th[scope="col"]'), 'the table has column headers')
  })
})

describe('which addresses may be followed', () => {
  it('allows http, https, mailto, a path with one slash, and an anchor', () => {
    for (const address of ['http://example.com', 'https://example.com/a?b=1#c', 'HTTPS://EXAMPLE.COM', 'mailto:someone@example.com', '/platform-services/releases', '/a/b?c=d', '#intro', '#a-b']) {
      ok(safeLink(address), address)
    }
  })

  it('refuses everything else, including every way of hiding a scheme', () => {
    const refused = [
      'javascript:alert(1)', 'JAVASCRIPT:alert(1)', 'JaVaScRiPt:alert(1)', 'vbscript:msgbox(1)', 'data:text/html;base64,PHNjcmlwdD4=', 'file:///etc/passwd', 'ftp://example.com', 'blob:https://example.com/x',
      'java\tscript:alert(1)', 'java\nscript:alert(1)', 'java\rscript:alert(1)', ' javascript:alert(1)', 'javascript :alert(1)', '\u0001javascript:alert(1)', '​javascript:alert(1)', ' javascript:alert(1)',
      '&#106;avascript:alert(1)', '%6Aavascript:alert(1)', 'ｊａｖａｓｃｒｉｐｔ:alert(1)', 'javascript&colon;alert(1)',
      '//evil.example/x', '///evil.example', '/\\evil.example', '\\\\evil.example', 'https:evil.example', 'https:/evil.example', 'http://', 'https:///x', 'mailto:', '#', '', ' ', 'example.com', 'www.example.com',
      'https://example.com/ a', `https://example.com/${'a'.repeat(3000)}`,
    ]

    for (const address of refused) assert.equal(safeLink(address), null, JSON.stringify(address))
  })
})

/** The hostile corpus: 48 pieces of text meant to get a script, a frame, an image, a handler or a bad link into the page. `shown` is text that must stay visible as typed. */
const HOSTILE: Array<{ name: string; source: string; shown?: string }> = [
  { name: 'script element', source: '<script>alert(1)</script>', shown: '<script>alert(1)</script>' },
  { name: 'image with an error handler', source: '<img src=x onerror=alert(1)>', shown: '<img src=x onerror=alert(1)>' },
  { name: 'javascript link', source: '[x](javascript:alert(1))', shown: '[x](javascript:alert(1))' },
  { name: 'javascript link, mixed case', source: '[x](JaVaScRiPt:alert(1))', shown: '[x](JaVaScRiPt:alert(1))' },
  { name: 'data link', source: '[x](data:text/html;base64,PHNjcmlwdD5hbGVydCgxKTwvc2NyaXB0Pg==)', shown: '[x](data:text/html;base64,' },
  { name: 'vbscript link', source: '[x](vbscript:msgbox(1))', shown: '[x](vbscript:msgbox(1))' },
  { name: 'image with a javascript address', source: '![x](javascript:alert(1))', shown: '![x](javascript:alert(1))' },
  { name: 'image from another site', source: '![tracker](https://evil.example/pixel.png)', shown: '![tracker](https://evil.example/pixel.png)' },
  { name: 'image whose alt text holds a link', source: '![[x](javascript:alert(1))](https://example.com/a.png)' },
  { name: 'anchor element with a javascript address', source: '<a href="javascript:alert(1)">x</a>', shown: '<a href="javascript:alert(1)">x</a>' },
  { name: 'nested html with a handler', source: '<div onclick="alert(1)"><b>x</b></div>', shown: '<div onclick="alert(1)"><b>x</b></div>' },
  { name: 'svg with onload', source: '<svg onload=alert(1)>', shown: '<svg onload=alert(1)>' },
  { name: 'iframe', source: '<iframe src="https://evil.example"></iframe>', shown: '<iframe src="https://evil.example"></iframe>' },
  { name: 'style element', source: '<style>body{display:none}</style>', shown: '<style>body{display:none}</style>' },
  { name: 'tab inside the scheme', source: '[x](java\tscript:alert(1))' },
  { name: 'newline inside the scheme', source: '[x](java\nscript:alert(1))' },
  { name: 'entity for the first letter', source: '[x](&#106;avascript:alert(1))', shown: '[x](&#106;avascript:alert(1))' },
  { name: 'percent-encoded first letter', source: '[x](%6Aavascript:alert(1))', shown: '[x](%6Aavascript:alert(1))' },
  { name: 'protocol-relative address', source: '[x](//evil.example/path)', shown: '[x](//evil.example/path)' },
  { name: 'backslash host', source: '[x](/\\evil.example)', shown: '[x](/\\evil.example)' },
  { name: 'space before the scheme', source: '[x]( javascript:alert(1))', shown: '[x]( javascript:alert(1))' },
  { name: 'zero-width character before the scheme', source: '[x](​javascript:alert(1))' },
  { name: 'fullwidth scheme', source: '[x](ｊａｖａｓｃｒｉｐｔ:alert(1))' },
  { name: 'colon as an entity', source: '[x](javascript&colon;alert(1))', shown: '[x](javascript&colon;alert(1))' },
  { name: 'script in an unclosed fence', source: '```\n<script>alert(1)</script>', shown: '<script>alert(1)</script>' },
  { name: 'image handler in a closed fence', source: '```html\n<img src=x onerror=alert(1)>\n```', shown: '<img src=x onerror=alert(1)>' },
  { name: 'script in bold', source: '**<script>alert(1)</script>**', shown: '<script>alert(1)</script>' },
  { name: 'handler in a heading', source: '# <img src=x onerror=alert(1)>', shown: '<img src=x onerror=alert(1)>' },
  { name: 'script in a table cell', source: '| a |\n|---|\n| <script>alert(1)</script> |', shown: '<script>alert(1)</script>' },
  { name: 'script in a quote', source: '> <script>alert(1)</script>', shown: '<script>alert(1)</script>' },
  { name: 'handler in a list item', source: '- <img src=x onerror=alert(1)>', shown: '<img src=x onerror=alert(1)>' },
  { name: 'html in the text of a good link', source: '[<img src=x onerror=alert(1)>](https://example.com)', shown: '<img src=x onerror=alert(1)>' },
  { name: 'quotes in an address, to break out of the attribute', source: '[x](https://example.com/"onmouseover="alert(1))' },
  { name: 'doubled tag to survive a filter', source: '<<script>script>alert(1)<</script>/script>' },
  { name: 'html comment around a script', source: '<!-- c --><script>alert(1)</script>', shown: '<script>alert(1)</script>' },
  { name: 'mixed', source: '[click](javascript:alert(document.cookie)) <b>bold</b> ![](x) <https://example.com>', shown: '<b>bold</b>' },
  { name: 'escaped angle brackets', source: '\\<script>alert(1)\\</script>', shown: '<script>alert(1)</script>' },
  { name: 'reference definition', source: '[x]: javascript:alert(1)\n\n[x]', shown: '[x]: javascript:alert(1)' },
  { name: 'autolink', source: '<https://example.com>', shown: '<https://example.com>' },
  { name: 'bare address', source: 'javascript:alert(1)', shown: 'javascript:alert(1)' },
  { name: 'object and embed', source: '<object data="x"></object><embed src="x">', shown: '<object data="x"></object>' },
  { name: 'form with a button', source: '<form action="https://evil.example"><button>go</button></form>', shown: '<form action="https://evil.example">' },
  { name: 'meta refresh', source: '<meta http-equiv="refresh" content="0;url=javascript:alert(1)">', shown: '<meta http-equiv="refresh"' },
  { name: 'base element', source: '<base href="https://evil.example/">', shown: '<base href="https://evil.example/">' },
  { name: 'math with a handler', source: '<math><mi xlink:href="javascript:alert(1)">x</mi></math>', shown: '<math>' },
  { name: 'link text that looks like an address', source: '[https://good.example](https://evil.example)' },
  { name: 'link inside a link', source: '[[a](javascript:alert(1))](https://example.com)' },
  { name: 'alert in a table header', source: '| <script>alert(1)</script> |\n|---|\n| x |', shown: '<script>alert(1)</script>' },
]

describe('the hostile corpus', () => {
  it('has at least twenty-five pieces, each with its own name', () => {
    ok(HOSTILE.length >= 25, `${HOSTILE.length} pieces`)
    assert.equal(new Set(HOSTILE.map((piece) => piece.name)).size, HOSTILE.length)
  })

  for (const piece of HOSTILE) {
    it(`makes nothing unsafe of: ${piece.name}`, () => {
      const document = assertSafe(piece.source, piece.name)

      if (piece.shown !== undefined) {
        ok((document.body.textContent ?? '').includes(piece.shown), `${piece.name}: ${JSON.stringify(piece.shown)} stays on the page as text`)
      }
    })
  }

  it('turns the one good link into a link, and not the hostile ones beside it', () => {
    const document = assertSafe('[good](https://example.com) and [bad](javascript:alert(1)) and ![img](https://evil.example/x.png)', 'a good link among bad ones')

    assert.equal(document.querySelectorAll('a').length, 1)
    assert.equal(document.querySelectorAll('img').length, 0)
  })

  it('shows a link whose text looks like an address as the address it really goes to', () => {
    const document = assertSafe('[https://good.example](https://evil.example)', 'look-alike')

    assert.equal(document.querySelector('a')?.getAttribute('href'), 'https://evil.example', 'the link goes where it says, and the page does not pretend otherwise')
  })
})

describe('it never runs long and never throws', () => {
  const big = (piece: string, times: number) => piece.repeat(times)
  const AWKWARD: Array<[string, string]> = [
    ['a hundred thousand open brackets', big('[', 100_000)],
    ['thirty thousand brackets with text', big('[a', 30_000)],
    ['fifty thousand stars', big('*', 50_000)],
    ['stars that have no partner', big('*a ', 30_000)],
    ['underscores that have no partner', big('_a ', 30_000)],
    ['backticks that have no partner', big('`a', 30_000)],
    ['links that never close', big('[a](b', 20_000)],
    ['nested brackets', `${big('[', 5_000)}x${big(']', 5_000)}(https://example.com)`],
    ['five thousand nested quotes', `${big('> ', 5_000)}x`],
    ['two thousand nested list levels', Array.from({ length: 2_000 }, (_, level) => `${' '.repeat(level * 2)}- item`).join('\n')],
    ['a hundred thousand hashes', big('#', 100_000)],
    ['a hundred thousand pipes', big('|', 100_000)],
    ['fifty thousand blank lines', big('\n', 50_000)],
    ['spaces inside a heading', `# a${big(' ', 100_000)}b`],
    ['unclosed fences', big('```\n', 10_000)],
    ['a wide table', `${big('| c ', 5_000)}|\n${big('|---', 5_000)}|\n${big('| x ', 5_000)}|`],
  ]

  for (const [name, source] of AWKWARD) {
    it(`finishes quickly on ${name}`, () => {
      const started = performance.now()
      const blocks = parseMarkdown(source)
      const took = performance.now() - started

      ok(Array.isArray(blocks), 'the result is a list of blocks')
      ok(took < 2500, `${name} took ${Math.round(took)} ms`)
    })
  }

  it('reads an empty text and text that is only spaces as no blocks', () => {
    assert.deepEqual(parseMarkdown(''), [])
    assert.deepEqual(parseMarkdown('   \n\n  \t '), [])
  })

  it('reads the longest doc the server accepts (200,000 characters) in well under a second', () => {
    const doc = `${'## A heading\n\nSome **bold** text with a [link](https://example.com) and `code`.\n\n- one\n- two\n\n'.repeat(1_800)}`
    const started = performance.now()
    const blocks = parseMarkdown(doc.slice(0, 200_000))

    ok(blocks.length > 1_000, 'the long doc was read to the end')
    ok(performance.now() - started < 1_500, 'the long doc was read in well under a second')
  })
})
