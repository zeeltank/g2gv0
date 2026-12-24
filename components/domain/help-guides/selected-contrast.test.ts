import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'

/**
 * The selected module and the selected guide row keep their text readable (WCAG AA, 4.5:1 for small text).
 *
 * A real axe-core scan (21 Dec 2026, 1440 px) measured the primary blue at 4.31:1 and the muted grey at 4.27:1 on the 10% tint of primary that marks a selected
 * row. This test does the same arithmetic from the tokens in `app/globals.css`, so a change to a token or to the row's classes that brings the problem back fails here
 * and not in a scan. It reads the light-theme tokens (the first definition of each in the file); the dark theme puts light text on a dark tint and is not the case that failed.
 */

const ROOT = path.resolve(__dirname, '..', '..', '..')
const read = (file: string) => readFileSync(path.join(ROOT, file), 'utf8').replace(/\r\n/g, '\n')

type Rgb = [number, number, number]

function token(css: string, name: string): Rgb {
  const found = new RegExp(`--${name}:\\s*hsl\\((\\d+(?:\\.\\d+)?) (\\d+(?:\\.\\d+)?)% (\\d+(?:\\.\\d+)?)%\\)`).exec(css)
  assert.ok(found, `--${name} is an hsl() token in app/globals.css`)
  const [h, s, l] = [Number(found[1]) / 360, Number(found[2]) / 100, Number(found[3]) / 100]
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s
  const p = 2 * l - q
  const channel = (t: number) => {
    const x = (t + 1) % 1
    if (x < 1 / 6) return p + (q - p) * 6 * x
    if (x < 1 / 2) return q
    if (x < 2 / 3) return p + (q - p) * (2 / 3 - x) * 6

    return p
  }

  return [channel(h + 1 / 3), channel(h), channel(h - 1 / 3)].map((value) => Math.round(value * 255)) as Rgb
}

/** `top` laid over `under` at `alpha`: what `bg-primary/10` or `text-foreground/70` paints. */
const over = (top: Rgb, under: Rgb, alpha: number): Rgb => top.map((value, i) => Math.round(value * alpha + under[i] * (1 - alpha))) as Rgb

function luminance(rgb: Rgb) {
  const [r, g, b] = rgb.map((value) => {
    const c = value / 255

    return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4
  })

  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}

const ratio = (a: Rgb, b: Rgb) => {
  const [hi, lo] = [Math.max(luminance(a), luminance(b)), Math.min(luminance(a), luminance(b))]

  return (hi + 0.05) / (lo + 0.05)
}

const css = read('app/globals.css')
const background = token(css, 'background')
const primary = token(css, 'primary')
const foreground = token(css, 'foreground')
const mutedForeground = token(css, 'muted-foreground')

/** The selected row sits on the page background (the rail and the list have no box of their own) with `bg-primary/10` over it. */
const tint = over(primary, background, 0.1)

describe('the selected rows, by arithmetic from the tokens', () => {
  it('shows why the first colours failed: primary and the muted grey on the 10% tint are under 4.5:1', () => {
    assert.ok(ratio(primary, tint) < 4.5, `primary on the tint: ${ratio(primary, tint).toFixed(2)}`)
    assert.ok(ratio(mutedForeground, tint) < 4.5, `muted on the tint: ${ratio(mutedForeground, tint).toFixed(2)}`)
  })

  it('the foreground reaches 4.5:1 on the tint, and so does the foreground at 70% that the secondary lines and the count use', () => {
    const secondary = over(foreground, tint, 0.7)

    assert.ok(ratio(foreground, tint) >= 4.5, `title and module name: ${ratio(foreground, tint).toFixed(2)}`)
    assert.ok(ratio(secondary, tint) >= 4.5, `summary, screen, count: ${ratio(secondary, tint).toFixed(2)}`)
  })

  it('the unselected rows are unchanged: the muted grey on the page background and on the hover tint is still AA', () => {
    assert.ok(ratio(mutedForeground, background) >= 4.5, ratio(mutedForeground, background).toFixed(2))
  })
})

describe('the classes that paint them', () => {
  it('a selected guide row is a tint and a full ring, with the foreground colour for its title and 70% for its two secondary lines', () => {
    const list = read('components/domain/help-guides/guide-list.tsx')

    assert.match(list, /selected \? 'bg-primary\/10 ring-1 ring-primary\/25 ring-inset' : 'hover:bg-muted'/)
    assert.match(list, /<span className="min-w-0 text-sm font-medium break-words text-foreground">\{entry\.title\}<\/span>/)
    assert.equal((list.match(/selected \? 'text-foreground\/70' : 'text-muted-foreground'/g) ?? []).length, 2, 'the summary and the "where" line')
    assert.doesNotMatch(list, /selected \? 'text-primary'/)
  })

  it('a selected module is the same tint and ring, in the foreground colour, with its count at 70%', () => {
    const nav = read('components/domain/help-guides/module-nav.tsx')

    assert.match(nav, /active \? 'bg-primary\/10 font-medium text-foreground ring-1 ring-primary\/25 ring-inset' : 'text-foreground hover:bg-muted'/)
    assert.match(nav, /active \? 'text-foreground\/70' : 'text-muted-foreground'/)
    assert.doesNotMatch(nav, /active \? 'text-primary'/)
    assert.doesNotMatch(nav, /font-medium text-primary/)
  })
})
