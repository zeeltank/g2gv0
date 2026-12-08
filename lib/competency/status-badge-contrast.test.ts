import assert from 'node:assert/strict'
import { describe, it } from 'node:test'
import { color, dark, light, MIN, ratio, type Rgb } from '../theme-contrast'
import { statusBadgeVariants } from '../../components/ui/status-badge'

/**
 * THE SHARED STATUS BADGE READS AT 4.5 TO 1 IN BOTH THEMES (UI-3, 7 Dec 2026; owner decision 1).
 *
 * The audit measured the old badge from the token values: success text on its tint 2.11 to 1, warning 1.98, destructive 3.85, primary 4.52 on a card (and 4.33 on the page) in the light theme; in the dark theme
 * destructive 3.76 and primary 3.50 on a muted row. jsdom computes no colour, so this reads the class string of every variant out of the real component, resolves its tokens from the real app/globals.css
 * (the `:root` and `.dark` blocks), blends the `/10` tint over each surface a badge sits on (a card, the page, a muted row) the way the browser does, mixes `color-mix(in oklab, ...)` text the way the
 * browser does, and measures the WCAG ratio. A real browser's axe run is the other check (the ui3 script computes it from the rendered colours).
 */

type Vars = Record<string, string>

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

function toOklab([r, g, b]: Rgb): [number, number, number] {
  const [lr, lg, lb] = [r / 255, g / 255, b / 255].map(toLinear)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ]
}

function fromOklab([L, a, b]: [number, number, number]): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]
  return lin.map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.max(0, v)))) * 255)) as Rgb
}

/** CSS `color-mix(in oklab, a pct%, b)`. */
const mixOklab = (a: Rgb, pct: number, b: Rgb): Rgb => {
  const [x, y] = [toOklab(a), toOklab(b)]
  return fromOklab([0, 1, 2].map((i) => (x[i] * pct) / 100 + (y[i] * (100 - pct)) / 100) as [number, number, number])
}

/** `over`: the colour `fg` at `alpha` drawn on `bg`, in the browser's gamma-encoded blend. */
const over = (fg: Rgb, alpha: number, bg: Rgb): Rgb => [0, 1, 2].map((i) => Math.round(fg[i] * alpha + bg[i] * (1 - alpha))) as Rgb

/** The text colour a variant's classes name: a solid token (`text-foreground`) or a `text-[color-mix(in_oklab,var(--a)_P%,var(--b))]`. */
function textColour(classes: string, vars: Vars, theme: 'light' | 'dark'): { value: Rgb; named: string } {
  // In the dark theme a `dark:text-token` class wins over the plain one, as it does in the browser.
  const darkSolid = theme === 'dark' ? classes.split(/\s+/).find((c) => /^dark:text-(?!xs$|sm$|base$|lg$)[a-z-]+$/.test(c)) : undefined
  if (darkSolid) return { value: color(`var(--${darkSolid.slice('dark:text-'.length)})`, vars), named: darkSolid }
  const mixed = /(?:^|\s)text-\[color-mix\(in_oklab,var\((--[\w-]+)\)_(\d+)%,var\((--[\w-]+)\)\)\](?=\s|$)/.exec(classes)
  if (mixed) return { value: mixOklab(color(`var(${mixed[1]})`, vars), Number(mixed[2]), color(`var(${mixed[3]})`, vars)), named: `${mixed[1]} ${mixed[2]}% with ${mixed[3]}` }
  const solid = classes.split(/\s+/).find((c) => /^text-(?!xs$|sm$|base$|lg$)[a-z-]+$/.test(c))
  assert.ok(solid, `a text colour in "${classes}"`)
  return { value: color(`var(--${solid.slice(5)})`, vars), named: solid }
}

/** The badge's own background: a `bg-token` or a `bg-token/10` tint (blended over `surface`). */
function backdrop(classes: string, vars: Vars, surface: Rgb): Rgb {
  const found = classes.split(/\s+/).find((c) => /^bg-[a-z-]+(\/\d+)?$/.test(c))
  assert.ok(found, `a background in "${classes}"`)
  const [token, alpha] = found.slice(3).split('/')
  const base = color(`var(--${token})`, vars)
  return alpha === undefined ? base : over(base, Number(alpha) / 100, surface)
}

const SURFACES = ['--card', '--background', '--muted'] as const
const VARIANTS = ['default', 'active', 'success', 'inactive', 'pending', 'warning', 'error', 'processing', 'primary'] as const

describe('the shared status badge', () => {
  for (const [theme, vars] of [['light', light], ['dark', dark]] as const) {
    for (const variant of VARIANTS) {
      it(`${variant}: text reads at ${MIN} to 1 or better on every surface, ${theme} theme`, () => {
        const classes = statusBadgeVariants({ variant })
        const text = textColour(classes, vars, theme)
        for (const surface of SURFACES) {
          const bg = backdrop(classes, vars, color(`var(${surface})`, vars))
          const value = ratio(text.value, bg)
          assert.ok(value >= MIN, `${variant} (${text.named}) is ${value.toFixed(2)} to 1 on ${surface} in the ${theme} theme`)
        }
      })
    }
  }

  it('keeps a label on one line, so "Not submitted" never breaks in a list row', () => {
    assert.match(statusBadgeVariants({ variant: 'default' }), /(?:^|\s)whitespace-nowrap(?:\s|$)/)
  })

  it('still tells the families apart: a success, a warning and an error badge do not share one text colour', () => {
    const textOf = (variant: (typeof VARIANTS)[number]) => textColour(statusBadgeVariants({ variant }), light, 'light').value.join(',')
    assert.equal(new Set([textOf('success'), textOf('warning'), textOf('error'), textOf('processing')]).size, 4)
    assert.equal(textOf('active'), textOf('success'))
    assert.equal(textOf('pending'), textOf('warning'))
  })
})
