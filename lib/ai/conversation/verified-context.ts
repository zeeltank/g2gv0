import type { AuthenticatedTenant } from "@/lib/crm/request-auth";

/**
 * The `context` of a chat request, with WHO IS ASKING taken from the verified sign-in and not from the request (S1, 30 Dec 2026).
 *
 * `app/api/ai/chat` used to believe the user, the company, the role and the token that the browser put in `context`: anyone could chat as anyone, with the role they chose, and the tools
 * (which read data with that token and decide what a role may do) followed. The user, the company and the role are now what Laravel says about the bearer token, and the token the tools
 * use is that same header token. Everything else in `context` (the year, the session id, the department, display names) is carried on unchanged: none of it decides who the caller is.
 */
export function verifiedChatContext(
  raw: Record<string, unknown> | undefined,
  session: AuthenticatedTenant,
  bearerToken: string
): Record<string, unknown> {
  return {
    ...(raw ?? {}),
    userId: String(session.userId),
    subInstituteId: String(session.tenantId),
    orgId: String(session.tenantId),
    // a role Laravel did not report is dropped, not taken from the request: the permission table then treats the caller as the least privileged one
    role: session.role ?? undefined,
    token: bearerToken,
  };
}
