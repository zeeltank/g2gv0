import type { TalentActionItem, TalentActivityEntry, TalentTone } from '@/types/talent-dashboard'

/**
 * The three cards at the foot of the Talent dashboard (My action items, Recent activity, Quick links), as pure functions (UI rework of 25 Dec 2026).
 *
 * Nothing here draws anything and nothing here asks the server: the sentences, their order, the grouping of the quick links and the rule that decides who sees which link are
 * written once, here, and tested (`finish-ui-t1-dashboard-cards.test.ts`). The cards (`talent-dashboard-cards.tsx`) only lay the results out.
 */

/** The five screens the dashboard sends a person to: the keys of `TARGET` in talent-dashboard.tsx, and the `menu` the server puts on an action row. */
export type DashboardTarget = 'recruitment' | 'onboarding' | 'performance' | 'mobility-succession' | 'offboarding'

/** What each screen is called in a sentence ("Recruitment - Mathematics Teacher", "Open Onboarding"). */
export const TARGET_NAMES: Record<DashboardTarget, string> = {
  recruitment: 'Recruitment',
  onboarding: 'Onboarding',
  performance: 'Performance',
  'mobility-succession': 'Mobility',
  offboarding: 'Offboarding',
}

const numberFormat = new Intl.NumberFormat('en-IN')

/** "1,200": the page's way of writing a count. */
export function formatCardCount(value: number): string {
  return numberFormat.format(value)
}

/* ------------------------------------------------------------------ *
 * My action items
 * ------------------------------------------------------------------ */

/** What the first (numbered) part of the list holds; every other open row goes under "Also open". */
export const ACTION_TOP = 3

export const ACTION_EMPTY_TEXT = 'Nothing needs your attention right now.'

/** How worrying a tone is: the list is sorted by it first. */
const TONE_RANK: Record<TalentTone, number> = { danger: 0, warning: 1, primary: 2, success: 3, neutral: 4 }

/**
 * The tab of Recruitment an action row belongs on; without it every row opened the default tab, whatever the row was about. A row for another screen needs no tab.
 * (Performance rows open the Reviews tab: "reviews pending" is a list of reviews.)
 */
const ACTION_TAB: Record<string, { menu: DashboardTarget; tab: string }> = {
  requisitions: { menu: 'recruitment', tab: 'job-openings' }, // "Job openings closing this week"
  interviews: { menu: 'recruitment', tab: 'interviews' }, // "Interview feedback pending"
  offers: { menu: 'recruitment', tab: 'offers' }, // "Offer approvals"
  reviews: { menu: 'performance', tab: 'reviews' },
}

/** The query string a row opens its screen with (`tab=...`), or undefined when the screen's own first tab is right. */
export function actionQuery(item: Pick<TalentActionItem, 'key' | 'menu'>): string | undefined {
  const known = ACTION_TAB[item.key]
  return known && known.menu === item.menu ? `tab=${known.tab}` : undefined
}

/** The sentence for each row the server sends, written for the count: "1 job opening closes this week", "3 job openings close this week". */
const SENTENCES: Record<string, (count: number) => { title: string; detail: string }> = {
  requisitions: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'job opening closes' : 'job openings close'} this week`,
    detail: 'Check the deadline, then extend or close',
  }),
  interviews: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'interview is' : 'interviews are'} waiting for feedback`,
    detail: 'Ask the interviewers to record what they decided',
  }),
  offers: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'offer is' : 'offers are'} waiting for an answer`,
    detail: 'Follow up with the candidates',
  }),
  reviews: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'performance review has' : 'performance reviews have'} not been started`,
    detail: 'Remind the reviewers, or reassign the review',
  }),
  onboarding: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'onboarding task is' : 'onboarding tasks are'} still open`,
    detail: 'Check who owns them and when they are due',
  }),
  clearances: (n) => ({
    title: `${formatCardCount(n)} ${n === 1 ? 'exit clearance is' : 'exit clearances are'} pending`,
    detail: 'Chase the teams that have not signed off',
  }),
}

export interface ActionRowModel {
  key: string
  title: string
  detail: string
  menu: DashboardTarget
  query?: string
  tone: TalentTone
  count: number
}

/** One server row as a sentence a person can act on. A row this file has no sentence for (a newer server) keeps the server's own words. */
export function actionRow(item: TalentActionItem, centerName: string | null = null): ActionRowModel {
  const sentence = SENTENCES[item.key]?.(item.count) ?? { title: `${item.label}: ${formatCardCount(item.count)}`, detail: '' }

  // A chosen center narrows the rows about people; hiring has no center, and the row says so rather than letting the number pass for the center's.
  const scope = centerName === null ? '' : item.menu === 'recruitment' ? 'All centers. ' : `At ${centerName}. `

  return {
    key: item.key,
    title: sentence.title,
    detail: `${scope}${sentence.detail}`.trim(),
    menu: item.menu,
    query: actionQuery(item),
    tone: item.tone,
    count: item.count,
  }
}

export interface ActionListModel {
  /** The first few, numbered. */
  top: ActionRowModel[]
  /** Everything else that is open, one quiet line each. */
  more: ActionRowModel[]
}

/**
 * The rows of "My action items": a row with nothing to do is left out, the rest are sorted by how worrying the tone is and then by the count (biggest first; the server's order
 * breaks a tie), the first three are the numbered list and the others follow under "Also open".
 */
export function buildActionList(items: readonly TalentActionItem[], centerName: string | null = null): ActionListModel {
  const rows = items
    .map((item, index) => ({ item, index }))
    .filter(({ item }) => item.count > 0)
    .sort((a, b) => TONE_RANK[a.item.tone] - TONE_RANK[b.item.tone] || b.item.count - a.item.count || a.index - b.index)
    .map(({ item }) => actionRow(item, centerName))

  return { top: rows.slice(0, ACTION_TOP), more: rows.slice(ACTION_TOP) }
}

/* ------------------------------------------------------------------ *
 * Recent activity
 * ------------------------------------------------------------------ */

export const ACTIVITY_EMPTY_TEXT = 'Nothing has happened yet. Actions across the talent modules appear here.'

const ACTIVITY_MODULE: Record<TalentActivityEntry['type'], DashboardTarget> = {
  application: 'recruitment',
  offer: 'recruitment',
  performance: 'performance',
  onboarding: 'onboarding',
  mobility: 'mobility-succession',
  offboarding: 'offboarding',
}

/** The module a feed row belongs to, and so where its row opens. */
export function activityTarget(type: TalentActivityEntry['type']): DashboardTarget {
  return ACTIVITY_MODULE[type] ?? 'recruitment'
}

/** The two hiring sources have no center: while one is chosen they are not shown (the server leaves them out too; this is the same rule on this side). */
export function isHiringActivity(entry: Pick<TalentActivityEntry, 'type'>): boolean {
  return entry.type === 'application' || entry.type === 'offer'
}

/** "30m ago", "2h ago", "5d ago", then the day: the feed's timestamp. `now` is a parameter so a test can say what time it is. */
export function relativeTime(value: string | null | undefined, now: number = Date.now()): string {
  if (!value) return ''

  const then = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(then.getTime())) return ''

  const seconds = Math.floor((now - then.getTime()) / 1000)
  if (seconds < 60) return 'just now'
  if (seconds < 3600) return `${Math.floor(seconds / 60)}m ago`
  if (seconds < 86400) return `${Math.floor(seconds / 3600)}h ago`
  if (seconds < 2592000) return `${Math.floor(seconds / 86400)}d ago`

  return new Intl.DateTimeFormat('en-IN', { day: '2-digit', month: 'short' }).format(then)
}

/** The whole date and time, for the hover text of the short "2h ago": "21 Dec 2026, 10:30 am". Empty when the server sent none. */
export function fullDateTime(value: string | null | undefined): string {
  if (!value) return ''

  const date = new Date(value.replace(' ', 'T'))
  if (Number.isNaN(date.getTime())) return ''

  return new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }).format(date)
}

export interface ActivityRowModel {
  id: string
  /** Line 1: the server's sentence. */
  sentence: string
  /** Line 2: "Recruitment - Mathematics Teacher" (just the module when the server's context only repeats it). */
  line2: string
  time: string
  timeTitle: string
  target: DashboardTarget
  /** A word for what a colour would otherwise say: said to a screen reader before the sentence. Empty for an ordinary row. */
  srText: string
  tone: TalentTone
  type: TalentActivityEntry['type']
}

/** "Module - context", or the module alone when the context is empty or is the module's own name ("Performance - Performance"). */
export function activityLine2(entry: Pick<TalentActivityEntry, 'type' | 'context'>): string {
  const screen = TARGET_NAMES[activityTarget(entry.type)]
  const context = (entry.context ?? '').trim()

  return context === '' || context.toLowerCase() === screen.toLowerCase() ? screen : `${screen} - ${context}`
}

/** What a screen reader hears before a row whose tone is not neutral: the colour is never the only thing that says it. */
export function activityStatusWord(tone: TalentTone): string {
  if (tone === 'success') return 'Completed.'
  if (tone === 'danger') return 'Needs attention.'
  return ''
}

/**
 * The feed as rows: newest first, the two hiring sources dropped while a center is chosen, each with its two lines, its time (and the whole date to say on hover) and the screen
 * it opens.
 */
export function buildActivityRows(entries: readonly TalentActivityEntry[], options: { centerChosen?: boolean; now?: number } = {}): ActivityRowModel[] {
  return entries
    .filter((entry) => !(options.centerChosen && isHiringActivity(entry)))
    .map((entry, index) => ({ entry, index }))
    .sort((a, b) => String(b.entry.at ?? '').localeCompare(String(a.entry.at ?? '')) || a.index - b.index)
    .map(({ entry }) => ({
      id: entry.id,
      sentence: entry.text,
      line2: activityLine2(entry),
      time: relativeTime(entry.at, options.now),
      timeTitle: fullDateTime(entry.at),
      target: activityTarget(entry.type),
      srText: activityStatusWord(entry.tone),
      tone: entry.tone,
      type: entry.type,
    }))
}

/* ------------------------------------------------------------------ *
 * Quick links
 * ------------------------------------------------------------------ */

export type QuickLinkGroup = 'Hiring' | 'People' | 'Performance'

export interface QuickLinkSpec {
  key: string
  group: QuickLinkGroup
  target: DashboardTarget
  /** What the link says when the person may create (an HR administrator). */
  label: string
  /** The address query it opens the screen with: `tab=` and the `?action=` contract (the screen opens its own create form once and takes the key out of the address). */
  query: string
}

/**
 * Seven shortcuts (the old eight had "Post a job" and "Create requisition" opening the same form). Every one of them creates something, so every one needs an HR administrator;
 * for anyone else the shortcut becomes "Open <screen>" with no action in the address.
 */
export const QUICK_LINKS: readonly QuickLinkSpec[] = [
  { key: 'requisition', group: 'Hiring', target: 'recruitment', label: 'Create requisition', query: 'tab=requisitions&action=job' },
  { key: 'candidate', group: 'Hiring', target: 'recruitment', label: 'Add candidate', query: 'tab=candidates&action=candidate' },
  { key: 'interview', group: 'Hiring', target: 'recruitment', label: 'Schedule interview', query: 'tab=interviews&action=interview' },
  { key: 'journey', group: 'People', target: 'onboarding', label: 'Start an onboarding journey', query: 'action=new-journey' },
  { key: 'internal-job', group: 'People', target: 'mobility-succession', label: 'Post an internal job', query: 'action=create-job' },
  { key: 'exit', group: 'People', target: 'offboarding', label: 'Record an exit', query: 'action=create-case' },
  { key: 'cycle', group: 'Performance', target: 'performance', label: 'Launch a review cycle', query: 'action=create-cycle' },
]

export const QUICK_LINK_GROUPS: readonly QuickLinkGroup[] = ['Hiring', 'People', 'Performance']

export const QUICK_LINKS_EMPTY_TEXT = 'No shortcuts are available for your role.'

export interface QuickLinkRow {
  key: string
  label: string
  target: DashboardTarget
  /** Undefined for an "Open <screen>" row. */
  query?: string
}

export interface QuickLinkGroupModel {
  group: QuickLinkGroup
  rows: QuickLinkRow[]
}

/**
 * The shortcuts one person sees, grouped Hiring / People / Performance.
 *
 *   - A shortcut to a screen the person's menu does not hold is not shown (`canOpen` is `resolveAccessLink(link) !== '/dashboard'`): a link that lands on the dashboard again is a dead end.
 *   - An HR administrator gets the create shortcuts. Anyone else gets one "Open <screen>" row per screen instead (never the same row twice).
 *   - A group with nothing left is not drawn; none left at all is the caller's "No shortcuts are available for your role."
 */
export function visibleQuickLinks(options: { canOpen: (target: DashboardTarget) => boolean; isHrAdmin: boolean }): QuickLinkGroupModel[] {
  return QUICK_LINK_GROUPS.map((group) => {
    const rows: QuickLinkRow[] = []
    const seen = new Set<DashboardTarget>()

    for (const spec of QUICK_LINKS) {
      if (spec.group !== group || !options.canOpen(spec.target)) continue

      if (options.isHrAdmin) {
        rows.push({ key: spec.key, label: spec.label, target: spec.target, query: spec.query })
      } else if (!seen.has(spec.target)) {
        seen.add(spec.target)
        rows.push({ key: `open-${spec.target}`, label: `Open ${TARGET_NAMES[spec.target]}`, target: spec.target })
      }
    }

    return { group, rows }
  }).filter((entry) => entry.rows.length > 0)
}

/* ------------------------------------------------------------------ *
 * The Center filter's note
 * ------------------------------------------------------------------ */

/** What a center cannot narrow (a posting has only a typed location): the page says so in the note, in these words. */
export const HIRING_FIGURES_TEXT = 'open positions, candidates, the hiring pipeline, interviews and offers'

/**
 * The one quiet line under the filters while a center is chosen: the hiring figures are for every center, and a person with no center is in no center's figures.
 * Null when no center is chosen (the server answers `meta.center` null, which is also its answer to an id that is not one of the organisation's centers).
 */
export function centerNote(center: { id: number; name: string } | null | undefined): string | null {
  if (!center) return null

  return `The Center filter does not apply to hiring figures: ${HIRING_FIGURES_TEXT} are for all centers. The other figures count only the people at ${center.name}; people with no center are left out.`
}
