/**
 * The slide sidebar of the client presentation, as data: the play order of a deck folded into labelled groups of rows.
 * Pure TypeScript (no React, no DOM, only type imports), so the player, the tests and any other reader can use it.
 *
 * Story scenes ('s1', 's2' ...) are grouped by the section of their slide ("Curiosity", "Recognition" ...) and labelled with the slide's headline.
 * Product Atlas scenes ('a1' ...) form a "Products" group: the hub ("All products"), then each product's opener with its further slides (tour, sub-modules ...) one level below.
 * Every key of the order becomes exactly one row, in the same order, and `index` is that position in the order.
 */
import type { AtlasKind, AtlasRuntime, AtlasSlide } from './atlas'
import type { Deck, Slide } from './deck'

/** One line of the sidebar: the scene `key`, the text to show, its position in the play order, and whether it is a product (0) or one of a product's slides (1). */
export interface NavRow {
  key: string
  label: string
  index: number
  depth: 0 | 1
}

/** A block of rows under one heading. `label` is null for a group with no heading (a slide whose section is empty). */
export interface NavGroup {
  id: string
  label: string | null
  kind: 'story' | 'products'
  rows: NavRow[]
}

/** Label of an atlas slide by its kind: the hub's row, and the slides that sit under their product's opener. A product's opener row is labelled with the product name instead. */
const KIND_LABEL: Record<AtlasKind, string> = {
  hub: 'All products',
  opener: 'Overview',
  tour: 'Tour',
  subs: 'Sub-modules',
  glance: 'At a glance',
  gallery: 'Screens',
}
/** Names a plan may use for the same slides in older or newer data; anything else falls back to the slide's own title. */
const KIND_ALIAS: Record<string, string> = { spot: 'Spotlight', spotlight: 'Spotlight' }

const clean = (text: string | undefined): string => (text ?? '').replace(/\s+/g, ' ').trim()

/** 'hidden-gap' becomes 'Hidden gap'. */
function humanise(id: string): string {
  const t = clean(id.replace(/[-_]+/g, ' '))
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : ''
}

function labelOfStory(slide: Slide | undefined, key: string): string {
  if (!slide) return key
  const headline = clean(slide.lines.find((l) => l.role === 'headline')?.text)
  return headline || humanise(slide.id) || key
}

function labelBelowOpener(s: AtlasSlide): string {
  const kind = s.kind as string
  return (KIND_LABEL as Record<string, string | undefined>)[kind] ?? KIND_ALIAS[kind] ?? (clean(s.title) || s.key)
}

/**
 * Folds the play order of a deck into sidebar groups.
 * `slideNumberOf` maps a scene key to the number of the slide it shows (null when unknown: the row is then labelled with the key and joins the group before it).
 * Inputs are only read. A 'products' group that is split by story rows starts again; its id is 'products' the first time and 'products#<index>' after that, so ids stay unique.
 */
export function buildDeckNav(input: { deck: Deck; order: readonly string[]; slideNumberOf: (key: string) => number | null; atlas: AtlasRuntime }): NavGroup[] {
  const { deck, order, slideNumberOf, atlas } = input
  const plan = new Map<string, AtlasSlide>(atlas.ATLAS_PLAN.map((s) => [s.key, s]))
  const groups: NavGroup[] = []
  let productGroups = 0
  /** The family of the latest depth-0 row of the open products group, to decide whether a slide sits under it. */
  let openFamily: string | undefined

  order.forEach((key, index) => {
    const last = groups[groups.length - 1]
    const atlasSlide = plan.get(key)

    if (atlasSlide) {
      let group = last?.kind === 'products' ? last : undefined
      if (!group) {
        group = { id: productGroups === 0 ? 'products' : `products#${index}`, label: 'Products', kind: 'products', rows: [] }
        productGroups++
        groups.push(group)
        openFamily = undefined
      }
      const family = atlasSlide.family
      const product = family ? clean(atlas.productOf(family)?.product) : ''
      if (atlasSlide.kind === 'hub') {
        group.rows.push({ key, label: KIND_LABEL.hub, index, depth: 0 })
        openFamily = undefined
      } else if (atlasSlide.kind === 'opener' || !family || family !== openFamily) {
        // an opener, or the first slide of a product whose opener is not there: it heads its product
        group.rows.push({ key, label: product || clean(atlasSlide.title) || atlasSlide.key, index, depth: 0 })
        openFamily = family
      } else {
        group.rows.push({ key, label: labelBelowOpener(atlasSlide), index, depth: 1 })
      }
      return
    }

    // a story scene
    const number = slideNumberOf(key)
    const slide = number === null ? undefined : deck.slides.find((s) => s.n === number)
    const section = slide ? clean(slide.section) : last?.kind === 'story' ? (last.label ?? '') : ''
    const label = section === '' ? null : section
    let group = last?.kind === 'story' && (last.label ?? '') === section ? last : undefined
    if (!group) {
      group = { id: `story:${section}#${index}`, label, kind: 'story', rows: [] }
      groups.push(group)
    }
    group.rows.push({ key, label: labelOfStory(slide, key), index, depth: 0 })
  })

  return groups
}

/** The group a scene key is shown in, or undefined when the key is not in any group. */
export function groupOfKey(groups: NavGroup[], key: string): NavGroup | undefined {
  return groups.find((g) => g.rows.some((r) => r.key === key))
}

/** The depth-0 row a row belongs to: a depth-1 row's product (its opener), a depth-0 row itself. Undefined when the key is not in the group. */
export function parentRowOf(group: NavGroup, key: string): NavRow | undefined {
  const at = group.rows.findIndex((r) => r.key === key)
  if (at < 0) return undefined
  for (let i = at; i >= 0; i--) if (group.rows[i].depth === 0) return group.rows[i]
  return group.rows[at]
}
