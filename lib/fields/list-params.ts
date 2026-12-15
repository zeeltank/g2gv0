/**
 * Field settings: how a list asks the server to narrow itself by custom fields.
 *
 * The server reads `cf[<field id>]=<value>` (`ListFilter::PARAM`): one condition per custom field, the field named by its id and never by its name, so a renamed field
 * keeps working and a name can never be mistaken for a column. The query string is flat, so each condition is one key.
 */

/** The request parameter of the server's list filter. */
export const LIST_FILTER_PARAM = 'cf'

/** Field id to what is asked for, as the list keeps it. A condition that is empty, or whose key is not a field id, is not sent. */
export function customFilterParams(values: Readonly<Record<string, string>> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}

  for (const [id, raw] of Object.entries(values ?? {})) {
    const text = typeof raw === 'string' ? raw.trim() : ''

    if (/^\d+$/.test(id) && text !== '') out[`${LIST_FILTER_PARAM}[${id}]`] = text
  }

  return out
}
