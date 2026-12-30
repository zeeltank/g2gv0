import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { describe, it } from 'node:test'

/**
 * ONE SCROLLER ON A SCREEN OF THE SHELL, NOT TWO (30 Dec 2026), read from the source.
 *
 * The shell's root is `h-screen overflow-hidden` and the page scrolls inside it (`main`). But an `absolute` element with no positioned ancestor, such as the `sr-only` heading at the foot of the
 * Workflows panel, belongs to the INITIAL containing block, so the root's `overflow-hidden` does not clip it: it sat 2,700 pixels down, the whole WINDOW became scrollable, and the page showed
 * a second scrollbar and a white void under the content. Measured in a real browser: document scrollHeight 2753 against a 900-pixel window, with the shell's `main` scrolling as well.
 *
 * What fixes it is small and is written in the shell's two files, so it is checked there: the root is `relative` (the containing block of such elements, and the thing that clips them), keeps
 * `h-screen` and `overflow-hidden`, and the page still scrolls in `main`.
 */

const SHELL = join(__dirname, '..', '..', 'components', 'shell')

/** The class list of the element that carries role="application" in a shell file. */
function rootClasses(file: string): string[] {
  const source = readFileSync(join(SHELL, file), 'utf8').replace(/\r\n/g, '\n')
  const match = /<div role="application"[^>]*className="([^"]*)"/.exec(source)
  assert.ok(match, `${file} has a role="application" root with a class list`)
  return match[1].split(/\s+/).filter(Boolean)
}

describe('the shell roots', () => {
  for (const file of ['gtg-app-shell.tsx', 'gtg-page-shell.tsx']) {
    it(`${file}: the root is positioned, viewport-high and clips what is outside it`, () => {
      const classes = rootClasses(file)

      for (const word of ['relative', 'h-screen', 'overflow-hidden']) assert.ok(classes.includes(word), `${file} root must have ${word}`)
    })

    it(`${file}: the page still scrolls in main, not in the window`, () => {
      const source = readFileSync(join(SHELL, file), 'utf8')

      assert.match(source, /<main[^>]*className="[^"]*\boverflow-auto\b/)
    })
  }

  it('every shell file that draws a role="application" root is covered above', () => {
    const roots = readdirSync(SHELL).filter((name) => name.endsWith('.tsx') && readFileSync(join(SHELL, name), 'utf8').includes('role="application"'))

    assert.deepEqual(roots.sort(), ['gtg-app-shell.tsx', 'gtg-page-shell.tsx'])
  })
})
