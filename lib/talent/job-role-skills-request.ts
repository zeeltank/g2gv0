/**
 * The skills of a job role: `GET {APP_URL}/jobrole_library/create` (the job posting form offers them when a role is chosen).
 *
 * D14 of the Talent finish run (24 Dec 2026): the token travels in the `Authorization: Bearer` header, not in the address (an address is written into server logs). The route used to read
 * the token from the request input only, so the form put `token=` in the query; the back end now accepts the bearer too. A host that has not got that back end yet answers 401 "Token not
 * provided" to the header, so the call is retried ONCE in the old form. That retry is the compatibility step: it can go once every host runs the new back end.
 *
 * `type=API` is what lets the request past the menu middleware.
 */
export interface JobRoleSkillsSession {
  APP_URL?: string | null
  token: string
  sub_institute_id: number | string
  org_type?: string | null
}

/** The address of the call. The token is in it only for the compatibility retry. */
export function jobRoleSkillsUrl(session: JobRoleSkillsSession, jobrole: string, withToken: boolean): string {
  const params = new URLSearchParams({
    type: 'API', sub_institute_id: String(session.sub_institute_id),
    org_type: session.org_type ?? '', jobrole, formType: 'skills',
  })
  if (withToken) params.set('token', session.token)
  return `${session.APP_URL}/jobrole_library/create?${params}`
}

/** The call: the header first; exactly one retry in the old form, and only when the first answer is 401. */
export async function fetchJobRoleSkills(
  session: JobRoleSkillsSession,
  jobrole: string,
  fetcher: typeof fetch = fetch,
): Promise<Response> {
  const first = await fetcher(jobRoleSkillsUrl(session, jobrole, false), { headers: { Authorization: `Bearer ${session.token}` } })
  if (first.status !== 401) return first
  return fetcher(jobRoleSkillsUrl(session, jobrole, true))
}
