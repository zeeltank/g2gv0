/**
 * Field settings: how a list asks the server to narrow itself by custom fields.
 *
 * The server reads `cf[<field id>]=<value>` (`ListFilter::PARAM`): one condition per custom field, the field named by its id and never by its name, so a renamed field
 * keeps working and a name can never be mistaken for a column. The query string is flat, so each condition is one key.
 */

/** The request parameter of the server's list filter. */
export const LIST_FILTER_PARAM = 'cf'
export const LIST_SORT_PARAM = 'cf_sort'

/** Field id to what is asked for, as the list keeps it. A condition that is empty, or whose key is not a field id, is not sent. */
export function customFilterParams(values: Readonly<Record<string, string>> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {}

  for (const [id, raw] of Object.entries(values ?? {})) {
    const text = typeof raw === 'string' ? raw.trim() : ''

    if (/^\d+$/.test(id) && text !== '') out[`${LIST_FILTER_PARAM}[${id}]`] = text
  }

  return out
}

export type CustomListSort = { fieldId: number | string; direction: 'asc' | 'desc' }

/** The one custom field sort the list asks for, beside its filter conditions. */
export function customSortParams(sort: CustomListSort | null | undefined): Record<string, string> {
  if (!sort || !/^\d+$/.test(String(sort.fieldId))) return {}
  if (sort.direction !== 'asc' && sort.direction !== 'desc') return {}

  return { [LIST_SORT_PARAM]: `${String(sort.fieldId)}:${sort.direction}` }
}
