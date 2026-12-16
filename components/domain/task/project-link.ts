/**
 * `?project=7` ON THE PROJECTS SCREEN: the project to open straight away. A Support Project's page links to its main project this way (`mainProjectHref`, components/domain/support-projects/routes.ts).
 * Only plain digits are taken: anything else in the address is ignored and the list is shown.
 */
export function readProjectParam(search: string): string | null {
  const wanted = new URLSearchParams(search).get('project')
  return wanted !== null && /^\d+$/.test(wanted) ? wanted : null
}

/** The same address without `?project=`, so Back to the list (and a reload after it) lands on the list. `null` when there was nothing to take off. */
export function withoutProjectParam(href: string): string | null {
  const url = new URL(href)
  if (!url.searchParams.has('project')) return null
  url.searchParams.delete('project')
  return `${url.pathname}${url.search}${url.hash}`
}
