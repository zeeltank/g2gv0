/**
 * Placing a guide: the fields an author fills in, and what they become on the wire (contract 5.1 for an upload, section 4 for an existing document).
 *
 * No React here. The one rule that matters to the Document Library screens, WHEN the Help section is offered at all, is
 * `placementFieldsVisible`, and it is tested on its own.
 */

import type { NavModule, NavNode } from '@/lib/gtg-navigation'
import type {
  HelpContentType,
  HelpEntry,
  HelpEntryBody,
  HelpModule,
  HelpUploadFields,
} from '@/services/help-guides/types'

export interface HelpPlacementValue {
  moduleLink: string
  /** Empty means "the whole module". */
  placeLink: string
  contentType: HelpContentType
  summary: string
  publishNow: boolean
}

/** A guide is a "How to" unless the author says otherwise: that is what most of them are. Published, because an author who uploads a guide expects it to be there. */
export const EMPTY_PLACEMENT: HelpPlacementValue = {
  moduleLink: '',
  placeLink: '',
  contentType: 'task',
  summary: '',
  publishNow: true,
}

/** The one-line summary is shown in a list row, so it is capped where the server caps it (`summary` is varchar(255); the contract writes 140 for the source guides). */
export const SUMMARY_MAX = 140

export interface SelectOption {
  value: string
  label: string
}

export function isPdfFile(file: { name: string; type?: string }): boolean {
  return file.type === 'application/pdf' || /\.pdf$/i.test(file.name)
}

/**
 * Whether the upload dialog shows its Help section: the caller holds Help add, and what they picked is ONE PDF, not a folder or a batch.
 * A guide is placed one at a time because every guide has its own summary and its own place. The server refuses a placement on anything
 * but a PDF too (422); this only stops the form being offered where it could not succeed.
 */
export function placementFieldsVisible(input: {
  canAdd: boolean
  files: ReadonlyArray<{ name: string; type?: string }>
  directoryPaths?: readonly string[]
}): boolean {
  return (
    input.canAdd &&
    input.files.length === 1 &&
    (input.directoryPaths?.length ?? 0) === 0 &&
    isPdfFile(input.files[0])
  )
}

export function isPlacementReady(value: HelpPlacementValue): boolean {
  return value.moduleLink.trim() !== ''
}

const clean = (text: string) => text.trim().slice(0, SUMMARY_MAX)

/** The six `help_*` fields of the upload request. Empty optional fields are left out so the server's defaults apply. */
export function placementToUploadFields(value: HelpPlacementValue): HelpUploadFields {
  return {
    help_module_link: value.moduleLink,
    ...(value.placeLink ? { help_place_link: value.placeLink } : {}),
    help_content_type: value.contentType,
    ...(clean(value.summary) ? { help_summary: clean(value.summary) } : {}),
    help_status: value.publishNow ? 'published' : 'draft',
  }
}

/** The body of POST /entries (with `documentId`) or PUT /entries/{id} (without). An emptied screen or summary is sent as null, so editing can clear them. */
export function placementToEntryBody(value: HelpPlacementValue): Omit<HelpEntryBody, 'document_id'> {
  return {
    module_link: value.moduleLink,
    place_link: value.placeLink || null,
    content_type: value.contentType,
    summary: clean(value.summary) || null,
    status: value.publishNow ? 'published' : 'draft',
  }
}

export function entryToPlacement(entry: HelpEntry): HelpPlacementValue {
  return {
    moduleLink: entry.module_link,
    placeLink: entry.place_link ?? '',
    contentType: entry.content_type,
    summary: entry.summary ?? '',
    publishNow: entry.status === 'published',
  }
}

// ── The two selects ───────────────────────────────────────────────────────────

/**
 * Every module a guide can be placed in: the ones the server lists (which names the extra modules such as Platform Services and Document
 * Library), then any menu module the author can see that the server did not list because it has no guide yet. Without the second group
 * nobody could place the first guide of an empty module.
 */
export function moduleOptions(listed: readonly HelpModule[], navModules: readonly Pick<NavModule, 'label' | 'accessLink'>[]): SelectOption[] {
  const options = new Map<string, string>()

  for (const row of listed) options.set(row.link, row.name)

  for (const node of navModules) {
    if (node.accessLink && !options.has(node.accessLink)) options.set(node.accessLink, node.label)
  }

  return [...options].map(([value, label]) => ({ value, label }))
}

/**
 * The screens under a module the author can name, as `Menu › Screen` labels. Only rows that have an address are offered: a heading that
 * only groups other rows is not a screen anybody can open. For a module with no menu rows of its own (Platform Services, Document
 * Library) the caller passes `extra`, the screens it knows about, so the select is never an empty list with no explanation.
 */
export function screenOptions(
  moduleLink: string,
  navModules: readonly NavModule[],
  extra: readonly SelectOption[] = [],
): SelectOption[] {
  const root = navModules.find((candidate) => candidate.accessLink === moduleLink)
  const found: SelectOption[] = []

  const walk = (nodes: readonly NavNode[], trail: string[]) => {
    for (const node of nodes) {
      const next = [...trail, node.label]

      if (node.accessLink && node.accessLink !== moduleLink) found.push({ value: node.accessLink, label: next.join(' › ') })
      walk(node.children, next)
    }
  }

  if (root) walk(root.children, [])

  const seen = new Set(found.map((option) => option.value))

  return [...found, ...extra.filter((option) => !seen.has(option.value))]
}
