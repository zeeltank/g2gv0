/**
 * What the shell needs to know about a role's screens, as plain functions: which address is a screen the role may not open, where "back to my screens" goes, and
 * whether an empty sidebar is a real answer. Nothing here imports React or reads the network, so every rule is checked on its own (lib/screen-access/*.test.ts).
 *
 * The call that feeds it is services/navigation/screen-access.ts; the hook that makes the call is hooks/use-screen-access.ts.
 */

/**
 * The address of a screen as the menu writes it: the path alone, without a query string or a hash and without a trailing slash, in the case it was written in.
 *
 * Both sides of a comparison go through this - the links the server sends and the link the shell is about to open - so `/module/x/y/` and `/module/x/y?tab=2` are
 * the same screen as `/module/x/y`. Case is kept on purpose: the menu's links are lower-case and an address is compared as written, never guessed at. The root
 * `/` stays `/`. Anything that is not a string is no address at all, which is the empty string.
 */
export function normalizeScreenLink(link: string | null | undefined): string {
  if (typeof link !== 'string') return ''
  let path = link.trim()
  const end = path.search(/[?#]/)
  if (end !== -1) path = path.slice(0, end)
  while (path.length > 1 && path.endsWith('/')) path = path.slice(0, -1)
  return path
}

/**
 * The screens the role may not open, from the `data` of the server's answer - or null when that is not an answer to this question at all (no object, no list).
 *
 * `null` and an empty set are different things and the caller must not mix them up: an empty set is "the role may open everything", null is "this could not be
 * read", and the shell treats it as if the call had failed - it opens the screen as it always did.
 *
 * An administrator is never refused anything, whatever list came with the flag. The person who has to be able to put a role right must not be locked out of the
 * screen to do it by the very thing that is wrong, and a server that says `administrator: true` and lists links anyway has contradicted itself, so the flag wins.
 * Entries that are not text are dropped one by one rather than throwing the whole answer away: the other links are still good.
 */
export function buildDeniedSet(data: unknown): ReadonlySet<string> | null {
  if (!data || typeof data !== 'object' || Array.isArray(data)) return null
  const { administrator, denied_links: links } = data as { administrator?: unknown; denied_links?: unknown }

  if (administrator === true) return new Set()
  if (!Array.isArray(links)) return null

  const denied = new Set<string>()
  for (const entry of links) {
    const link = normalizeScreenLink(typeof entry === 'string' ? entry : null)
    if (link) denied.add(link)
  }
  return denied
}

/**
 * True when `link` is a screen the role may not open. No answer (null) means nothing is refused, and neither does an empty address: with nothing to compare,
 * the screen is opened.
 */
export function isScreenDenied(link: string | null | undefined, denied: ReadonlySet<string> | null): boolean {
  if (!denied || denied.size === 0) return false
  const screen = normalizeScreenLink(link)
  return screen !== '' && denied.has(screen)
}

/**
 * Whether the shell should say "your role has no screens yet" in the place where it would otherwise draw grey placeholder blocks for ever.
 *
 * Only when the menu was READ and was empty. A menu that is still loading is not empty yet, and one that failed to load tells us nothing about the role - telling
 * somebody "an administrator has not given your role any screens" because the network dropped would be a false statement about their account. A page that brings
 * its own content (the dashboard, a detail page) and a screen that has resolved are not the shell's to replace.
 */
export function shouldShowNoScreens(state: {
  hasChildren: boolean
  hasActive: boolean
  /** The menu request finished successfully (an empty menu is a success). */
  sidebarSucceeded: boolean
  /** How many modules the menu holds. */
  moduleCount: number
}): boolean {
  return !state.hasChildren && !state.hasActive && state.sidebarSucceeded && state.moduleCount === 0
}

/** The part of a menu node this file reads; a NavNode has it. */
interface LinkNode {
  accessLink?: string | null
  children?: readonly LinkNode[]
}

/**
 * The address of the first screen in the menu, in the order the sidebar lists it: "back to my screens".
 *
 * A screen is a node with no children and a link of its own on this site. A module that has screens beneath it is a heading, not a place - its own address may be
 * a page that has nothing on it - so the search goes into it and takes its first screen. Links that leave the site are skipped, as the shell opens those in
 * another tab. Null when the menu has none, and the caller falls back to the dashboard.
 */
export function firstScreenPath(nodes: readonly LinkNode[]): string | null {
  for (const node of nodes) {
    const children = node.children ?? []
    if (children.length > 0) {
      const inside = firstScreenPath(children)
      if (inside) return inside
      continue
    }
    const link = node.accessLink
    if (typeof link === 'string' && link.startsWith('/') && !link.startsWith('//')) return link
  }
  return null
}
