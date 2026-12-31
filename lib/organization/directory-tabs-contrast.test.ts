import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import path from 'node:path'
import { describe, it } from 'node:test'
import { color, dark, light, MIN, ratio, type Rgb } from '../theme-contrast'

/**
 * The Employee Directory's tabs and the "View" link of its notice read at 4.5:1 or better in both themes.
 *
 * The shared PageTabs scaffold dropped `text-primary` for its open tab after a real browser's axe run measured it at 4.32:1 on the dark page. The open tab here is the primary blue (the brief asks for it),
 * so its text is the primary mixed half-and-half with the theme's own text colour, the way the shared status badge does it. jsdom computes no colour, so this reads the class strings out of the two
 * components and measures them with the real theme (app/globals.css), mixing `color-mix(in oklab, ...)` the way a browser does.
 */

type Vars = Record<string, string>

const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)
const fromLinear = (v: number) => (v <= 0.0031308 ? 12.92 * v : 1.055 * v ** (1 / 2.4) - 0.055)

function toOklab([r, g, b]: Rgb): [number, number, number] {
  const [lr, lg, lb] = [r / 255, g / 255, b / 255].map(toLinear)
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb)
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb)
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb)

  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s]
}

function fromOklab([L, a, b]: [number, number, number]): Rgb {
  const l = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3
  const m = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3
  const s = (L - 0.0894841775 * a - 1.291485548 * b) ** 3
  const lin = [4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s, -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s, -0.0041960863 * l - 0.7034186147 * m + 1.707614701 * s]

  return lin.map((v) => Math.round(Math.min(1, Math.max(0, fromLinear(Math.max(0, v)))) * 255)) as Rgb
}

const mixOklab = (a: Rgb, pct: number, b: Rgb): Rgb => {
  const [x, y] = [toOklab(a), toOklab(b)]

  return fromOklab([0, 1, 2].map((i) => (x[i] * pct) / 100 + (y[i] * (100 - pct)) / 100) as [number, number, number])
}

/** The colour of the one `text-...` class of a class string: a solid token or `text-[color-mix(in_oklab,var(--a)_P%,var(--b))]`. */
function textColour(classes: string, vars: Vars): Rgb {
  const mixed = /(?:^|\s)text-\[color-mix\(in_oklab,var\((--[\w-]+)\)_(\d+)%,var\((--[\w-]+)\)\)\](?=\s|$)/.exec(classes)

  if (mixed) return mixOklab(color(`var(${mixed[1]})`, vars), Number(mixed[2]), color(`var(${mixed[3]})`, vars))

  const solid = classes.split(/\s+/).find((candidate) => /^text-(?!xs$|sm$|base$|lg$)[a-z-]+$/.test(candidate))
  assert.ok(solid, `a text colour in "${classes}"`)

  return color(`var(--${solid.slice(5)})`, vars)
}

const read = (file: string) => readFileSync(path.resolve(file), 'utf8')
const tabs = read('components/domain/organization/employee-directory-parts/ex-employee-tabs.tsx')
const screen = read('components/domain/organization/employee-directory.tsx')

const states = /selected\s*\?\s*'([^']+)'\s*:\s*'([^']+)'/.exec(tabs)
const pill = /<span className="([^"]*rounded-full[^"]*)">\{count\}<\/span>/.exec(tabs)
const viewLink = /className="([^"]*underline[^"]*)"\s*>\s*View\s*</.exec(screen)

describe('the Directory tabs and the notice link', () => {
  it('have their class strings to measure', () => {
    assert.ok(states, 'the open and idle tab classes are in ex-employee-tabs.tsx')
    assert.ok(pill, 'the number pill is in ex-employee-tabs.tsx')
    assert.ok(viewLink, 'the View link is in employee-directory.tsx')
  })

  for (const [theme, vars] of [['light', light], ['dark', dark]] as const) {
    it(`the open tab reads at ${MIN}:1 or better on the page in the ${theme} theme, and its underline is the primary blue at 3:1`, () => {
      const classes = (states as RegExpExecArray)[1]
      const value = ratio(textColour(classes, vars), color('var(--background)', vars))

      assert.ok(value >= MIN, `the open tab is ${value.toFixed(2)}:1 on the page in the ${theme} theme`)
      assert.match(classes, /(^|\s)border-primary(\s|$)/, 'the underline is the primary blue')
      const line = ratio(color('var(--primary)', vars), color('var(--background)', vars))
      assert.ok(line >= 3, `the underline is ${line.toFixed(2)}:1 on the page in the ${theme} theme`)
    })

    it(`an idle tab reads at ${MIN}:1 or better on the page in the ${theme} theme`, () => {
      const value = ratio(textColour((states as RegExpExecArray)[2], vars), color('var(--background)', vars))

      assert.ok(value >= MIN, `an idle tab is ${value.toFixed(2)}:1 on the page in the ${theme} theme`)
    })

    it(`the number reads at ${MIN}:1 or better on its muted pill in the ${theme} theme`, () => {
      const classes = (pill as RegExpExecArray)[1]

      assert.match(classes, /(^|\s)bg-muted(\s|$)/)
      const value = ratio(textColour(classes, vars), color('var(--muted)', vars))
      assert.ok(value >= MIN, `the number is ${value.toFixed(2)}:1 on its pill in the ${theme} theme`)
    })

    it(`the "View" link reads at ${MIN}:1 or better on the notice (a card) in the ${theme} theme`, () => {
      const value = ratio(textColour((viewLink as RegExpExecArray)[1], vars), color('var(--card)', vars))

      assert.ok(value >= MIN, `the View link is ${value.toFixed(2)}:1 on a card in the ${theme} theme`)
    })
  }
})
