/**
 * The optional `help_*` fields of `POST /api/account/documents` (contract 5.1): when `help_module_link` is present the server files the document and
 * places it as a Help guide in one step. Kept apart from the rest of the Help service so the account service can use it without loading the
 * platform transport.
 */

import type { HelpUploadFields } from './types'

/** Appends each field that has a value. A field left empty is left out, so the server's own default applies to it. */
export function appendHelpUploadFields(form: FormData, fields: HelpUploadFields): void {
  for (const [key, field] of Object.entries(fields)) {
    if (field !== undefined && field !== '') form.append(key, String(field))
  }
}
