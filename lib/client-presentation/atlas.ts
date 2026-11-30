/**
 * The Product Atlas: every module and sub-module of the K12 product, one record each, written from source (docs/client-presentation/content/atlas)
 * and built into generated/atlas.json by scripts/client-presentation/build-atlas.mjs. This file turns that data into the plan of new slides.
 * Pure TypeScript, no React, so navigation and tests can use it.
 *
 * The atlas is organised BY PRODUCT, so a client who cares about one module can open it directly and never sit through the others:
 *   a product hub (one button per product), then for each product in turn: its opener (what it is, the problem it removes, the technology,
 *   the benefit), its sub-modules five at a time (one press of Next each), a "how it works" slide (workflow, technology, AI) and its screens.
 * Every slide carries a product rail (jump to any product) and the product slides run on into the next product, so Next also works.
 */
import atlasJson from './generated/atlas.json'
import type { Slide } from './deck'
import { tourBeats, type AtlasTour } from './tour'

export interface AtlasSub {
  id: string
  name: string
  screens: string[]
  screen_count: number
  summary: string
  problem: string
  features: string[]
  research: string | null
  technology: string[]
  benefit: string
  workflow: string[]
  data: string
  shots: string[]
}

export interface AtlasFamily {
  summary: string
  problem: string
  benefit: string
  technology: string[]
  research: string | null
  workflow: string[]
  ai: string[]
}

export interface AtlasProduct {
  key: string
  product: string
  k12_module: string
  family: AtlasFamily | null
  subs: AtlasSub[]
  /** The seven-tab product tour. A product that has one shows opener + tour instead of spotlights, how-it-works and screens (lib/client-presentation/tour.ts). */
  tour?: AtlasTour | null
}

export interface Atlas {
  captured: string
  products: AtlasProduct[]
}

export const ATLAS = atlasJson as unknown as Atlas

export type AtlasKind = 'hub' | 'opener' | 'subs' | 'glance' | 'gallery' | 'tour'

export interface AtlasSlide {
  key: string
  n: number
  /** Stable name of the slide (hub, core-opener, learn-subs-2...). Videos and PowerPoint media are named by it, so they survive a change in slide order. */
  slug: string
  kind: AtlasKind
  theme: 'ink' | 'paper'
  title: string
  kicker: string
  /** "2/5" for a part of a product, otherwise empty. */
  ghost: string
  /** The product the slide belongs to (absent on the hub). */
  family?: string
  /** Sub-module ids shown by a spotlight or a gallery slide. */
  subs?: string[]
  /** Presses of Next after the entrance. */
  beats: number
}

/** Even chunks of at most `max` items. */
export function chunk<T>(items: T[], max = 5): T[][] {
  if (!items.length) return []
  const parts = Math.ceil(items.length / max)
  const size = Math.ceil(items.length / parts)
  const out: T[][] = []
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size))
  return out
}

export const GALLERY_PER_SLIDE = 9

/** hub, core-opener, core-tour, learn-subs-1 ...: a number is added only when a product has more than one slide of that kind. */
function slugs(plan: Omit<AtlasSlide, 'key' | 'n' | 'slug'>[]): string[] {
  const count = new Map<string, number>()
  const id = (s: Omit<AtlasSlide, 'key' | 'n' | 'slug'>) => (s.kind === 'hub' ? 'hub' : `${s.family}-${s.kind}`)
  for (const s of plan) count.set(id(s), (count.get(id(s)) ?? 0) + 1)
  const seen = new Map<string, number>()
  return plan.map((s) => {
    const base = id(s)
    const i = (seen.get(base) ?? 0) + 1
    seen.set(base, i)
    return (count.get(base) ?? 1) > 1 ? `${base}-${i}` : base
  })
}

export function buildAtlasPlan(a: Atlas = ATLAS): AtlasSlide[] {
  const filled = a.products.filter((p) => p.subs.length)
  if (!filled.length) return []
  const plan: Omit<AtlasSlide, 'key' | 'n' | 'slug'>[] = [{ kind: 'hub', theme: 'ink', title: 'Choose a product', kicker: 'Products', ghost: '', beats: 0 }]
  for (const p of filled) {
    plan.push({ kind: 'opener', theme: 'ink', title: p.product, kicker: p.k12_module, ghost: '', family: p.key, beats: 0 })
    if (p.tour) {
      plan.push({ kind: 'tour', theme: 'ink', title: p.product, kicker: p.k12_module, ghost: '', family: p.key, beats: tourBeats(p.tour) })
      continue
    }
    const groups = chunk(p.subs, 5)
    groups.forEach((g, i) => plan.push({ kind: 'subs', theme: 'ink', title: p.product, kicker: p.k12_module, ghost: `${i + 1}/${groups.length}`, family: p.key, subs: g.map((s) => s.id), beats: g.length - 1 }))
    plan.push({ kind: 'glance', theme: 'paper', title: p.product, kicker: p.k12_module, ghost: '', family: p.key, beats: 0 })
    const gal = chunk(p.subs.filter((s) => s.shots.length), GALLERY_PER_SLIDE)
    gal.forEach((g, i) => plan.push({ kind: 'gallery', theme: 'paper', title: p.product, kicker: p.k12_module, ghost: gal.length > 1 ? `${i + 1}/${gal.length}` : '', family: p.key, subs: g.map((s) => s.id), beats: 0 }))
  }
  const names = slugs(plan)
  return plan.map((s, i) => ({ ...s, key: `a${i + 1}`, n: 200 + i + 1, slug: names[i] }))
}

/** One entry of the product rail: the product, a short name, and the scene key that opens it. */
export interface ProductNavItem {
  key: string
  product: string
  short: string
  opener: string
}

/** Everything a deck needs to know about its Product Atlas, built from one atlas.json. ScholarClone's is the default export below; another deck (G2G) builds its own. */
export interface AtlasRuntime {
  ATLAS: Atlas
  ATLAS_PLAN: AtlasSlide[]
  ATLAS_KEYS: string[]
  HUB_KEY: string
  PRODUCT_NAV: ProductNavItem[]
  atlasByN: (n: number) => AtlasSlide | undefined
  /** The tour of the scene with this key ('a3'), or null when the scene is not a tour slide. */
  tourOf: (key: string) => AtlasTour | null
  productOf: (key: string) => AtlasProduct | undefined
  /** The scene key that opens a product. */
  openerKeyOf: (family: string) => string
}

/** `shortNames` overrides the rail label of a product by its key (the default strips "Scholar "; G2G's long names need shorter ones to fit one line). */
export function createAtlas(a: Atlas, shortNames?: Record<string, string>): AtlasRuntime {
  const ATLAS_PLAN = buildAtlasPlan(a)
  const HUB_KEY = ATLAS_PLAN[0]?.key ?? ''
  const productOf = (key: string): AtlasProduct | undefined => a.products.find((p) => p.key === key)
  const openerKeyOf = (family: string): string => ATLAS_PLAN.find((s) => s.kind === 'opener' && s.family === family)?.key ?? HUB_KEY
  const tourOf = (key: string): AtlasTour | null => {
    const slide = ATLAS_PLAN.find((s) => s.key === key)
    return slide?.kind === 'tour' ? (productOf(slide.family ?? '')?.tour ?? null) : null
  }
  return {
    ATLAS: a,
    ATLAS_PLAN,
    ATLAS_KEYS: ATLAS_PLAN.map((s) => s.key),
    HUB_KEY,
    // the products that have slides, in order, with the key of their opener and a short name for the rail
    PRODUCT_NAV: a.products.filter((p) => p.subs.length).map((p) => ({ key: p.key, product: p.product, short: shortNames?.[p.key] ?? p.product.replace(/^Scholar /, ''), opener: openerKeyOf(p.key) })),
    atlasByN: (n) => ATLAS_PLAN.find((s) => s.n === n),
    tourOf,
    productOf,
    openerKeyOf,
  }
}

const DEFAULT_ATLAS = createAtlas(ATLAS)
export const ATLAS_PLAN: AtlasSlide[] = DEFAULT_ATLAS.ATLAS_PLAN
export const ATLAS_KEYS: string[] = DEFAULT_ATLAS.ATLAS_KEYS
export const atlasByN = DEFAULT_ATLAS.atlasByN
export const tourOf = DEFAULT_ATLAS.tourOf
export const productOf = DEFAULT_ATLAS.productOf
export const HUB_KEY: string = DEFAULT_ATLAS.HUB_KEY
export const openerKeyOf = DEFAULT_ATLAS.openerKeyOf
export const PRODUCT_NAV: ProductNavItem[] = DEFAULT_ATLAS.PRODUCT_NAV
export const DEFAULT_ATLAS_RUNTIME: AtlasRuntime = DEFAULT_ATLAS

/** Deck slides for the atlas scenes, so presenter notes and slide numbers work the same way as for the story slides. */
export function atlasSlides(plan: AtlasSlide[] = ATLAS_PLAN, a: Atlas = ATLAS): Slide[] {
  return plan.map((s) => {
    const p = s.family ? a.products.find((x) => x.key === s.family) : undefined
    const names = s.subs?.map((id) => p?.subs.find((x) => x.id === id)?.name).filter(Boolean).join(', ') ?? ''
    const say =
      s.kind === 'hub' ? `Which product would you like to see first? Click one, or press 1 to ${a.products.filter((x) => x.subs.length).length}. Next shows them in order.`
      : s.kind === 'opener' ? `${s.title}, ${s.kicker}: what it is, the problem it removes, the technology behind it and what could become easier.`
      : s.kind === 'subs' ? `${s.title}, ${s.kicker}: ${names}. One press of Next opens each sub-module: what it is, the problem it removes, its features, the technology behind it and what could become easier.`
      : s.kind === 'glance' ? `${s.title}: how the work flows through the product, what it runs on, and where AI and intelligence help.`
      : s.kind === 'tour' ? `${s.title}, ${s.kicker}: a tour in tabs. Next moves through them, a click opens one, and Shift with a number jumps to a tab.`
      : `${s.title}: screens from the working product, edited for this presentation. Personal details are removed.`
    return { n: s.n, id: `atlas-${s.key}`, section: 'Product Atlas', lines: [{ role: 'headline', text: s.title, kind: 'concept' }], say, ask: '', transition: '', limits: [], slots: [] }
  })
}
