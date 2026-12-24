/**
 * The Help Guide shapes, as `routes/help_guides.php` answers them (contract 4.1 of
 * `Docs/platform-services/help-guide/02-CONTRACT.md`).
 *
 * A GUIDE is one PDF in the Document Library. An ENTRY is one placement of it: which module,
 * which screen (or the whole module), what kind of help it is, and who may read it. The title
 * of an entry is the document's own title, so a guide renamed in the Document Library is
 * renamed here with nothing to keep in step.
 */

export type HelpContentType = 'start_here' | 'task' | 'reference'

export type HelpEntryStatus = 'draft' | 'published'

/** Where an entry sits relative to the screen the reader is on (contract 4.2). Only present when the list was asked with `path`. */
export type HelpMatch = 'screen' | 'module' | 'other'

export interface HelpModule {
  /** The module's `access_link` (`/module/task-management`) or a pseudo-module (`/platform-services`, `/documents`). */
  link: string
  name: string
  count: number
}

export interface HelpEntry {
  id: number
  document_id: number
  /** The document's title: the file name without `.pdf`. */
  title: string
  summary: string | null
  module_link: string
  module_name: string
  place_link: string | null
  place_name: string | null
  content_type: HelpContentType
  content_type_label: string
  scope: 'platform' | 'tenant'
  status: HelpEntryStatus
  sort_order: number
  required_link: string | null
  version: number | null
  size: number | null
  updated_at: string | null
  verified_commit: string | null
  /** True when the caller holds Help edit and the entry's document belongs to the caller's organisation. */
  can_edit: boolean
  match?: HelpMatch
}

export interface HelpListResponse {
  modules: HelpModule[]
  entries: HelpEntry[]
  /** The caller holds Help add: may place a document as a guide (contract 4.4). */
  can_add: boolean
  /** The caller holds Help edit: may change or remove a placement, and reads `/insights`. */
  can_edit: boolean
  /** The caller's organisation is the master organisation, which already holds the platform guides as ordinary documents. */
  is_master: boolean
}

export interface HelpListParams {
  module_link?: string
  /** The current screen's path, for contextual help (contract 4.2). */
  path?: string
  q?: string
  content_type?: HelpContentType
  limit?: number
}

export type HelpEventKind = 'open' | 'helpful_yes' | 'helpful_no' | 'search_zero'

export interface HelpEventBody {
  kind: HelpEventKind
  entry_id?: number
  query?: string
  module_link?: string
}

export interface HelpInsights {
  zero_result_queries: Array<{ query: string; count: number }>
  not_helpful: Array<{ entry_id: number; title: string; count: number }>
  most_opened: Array<{ entry_id: number; title: string; count: number }>
}

/** The body of POST /entries and PUT /entries/{entry} (contract 4). `document_id` is only sent on create. */
export interface HelpEntryBody {
  document_id?: number
  module_link: string
  place_link?: string | null
  content_type: HelpContentType
  required_link?: string | null
  summary?: string | null
  sort_order?: number
  status?: HelpEntryStatus
}

/** The six optional fields the upload endpoint takes to place the guide in the same request (contract 5.1). */
export interface HelpUploadFields {
  help_module_link: string
  help_place_link?: string
  help_content_type: HelpContentType
  help_summary?: string
  help_required_link?: string
  help_status: HelpEntryStatus
}
