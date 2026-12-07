import { apiClient } from '@/services/core'
import { withLaravelParams, getLaravelContext } from '@/lib/laravel-context'
import type { LaravelContext } from '@/lib/laravel-context'

/**
 * THE EMPLOYEE'S OWN CERTIFICATIONS — their own, and (PL4a, 7 Dec 2026) the person may now submit a credential for HR to verify.
 *
 * ── WHAT CHANGED IN PL4a ─────────────────────────────────────────────────────
 *
 * `create`, `update`, `remove` and `addDocument` write the caller's OWN, still-waiting submissions. Three of them take a credential id - and that is safe for the reason this file's
 * design never needed to hide: the server answers an id only when the row is held by the caller AND was submitted by the caller AND nobody has decided on it, and says 404 / 403 / 409
 * to everything else. No function here takes a person: the holder is the token's owner, a `user_id` in the body is never read.
 *
 * ── (the original read-only design, kept) ────────────────────────────────────
 *
 * ── WHY THIS IS NOT certifications.ts ───────────────────────────────────────
 *
 * `certificationsService` is the HR surface. Its list takes `user_id_filter`,
 * and every write takes an `id` or a `user_id_target`, because HR acting on
 * somebody else must name them. The backend behind it enforces the tenant and
 * nothing else, so a request that names a colleague is answered.
 *
 * This file calls ONE endpoint and sends NO SUBJECT. The server resolves the
 * caller from the token, so there is no id here that could ask about anybody
 * else's record. Same structural guarantee as `/competency/my-capability`.
 *
 * ── WHY THERE IS NO DOCUMENTS CALL ──────────────────────────────────────────
 *
 * Downloads come from `documents[]` inside each row of the list response.
 * `GET /competency/certifications/{id}/documents` exists and would have been
 * the obvious reuse, but it is tenant-scoped only — it checks the certification
 * belongs to the caller's institute, not to the caller. Calling it from an
 * employee screen would hand every employee a read of any colleague's evidence
 * one id at a time.
 *
 * So there is deliberately no function here that takes a certification id.
 */

/** compliant | expiring | non_compliant — computed server-side, never here. */
export type MyComplianceKey = 'compliant' | 'expiring' | 'non_compliant'

export interface MyCertificationDocument {
  id: number
  title: string | null
  evidence_type: string | null
  file_name: string | null
  /**
   * The download target: an uploaded file when there is one, otherwise the
   * external link the record carries. Null means the row points nowhere and
   * the control must be disabled rather than linking to "null".
   */
  url: string | null
  is_file: boolean
  uploaded_on: string | null
}

export interface MyCertificationItem {
  id: number
  name: string | null
  issuing_body: string | null
  certification_type: string | null
  credential_id: string | null
  competency_id: number | null
  status: string | null
  status_label: string | null
  compliance: string
  compliance_key: MyComplianceKey
  /** Why it is in that state, in words, e.g. "Expires within 60 days". */
  compliance_reason: string
  /** pending | verified | rejected — visible, but not changeable from here. */
  verification_status: string | null
  issued_date: string | null
  expiry_date: string | null
  issued_date_label: string | null
  expiry_date_label: string | null
  /**
   * Whole days until expiry; negative once past.
   *
   * null and 0 are different and must not be conflated: null is "does not
   * expire", 0 is "expires today".
   */
  days_to_expiry: number | null
  notes: string | null
  documents: MyCertificationDocument[]
  /*
   * PL4a - all optional: an older server sends none of them and the screen then offers no edit.
   */
  /** Still the person's to change: their own submission, and HR has not decided on it. */
  can_edit?: boolean
  /** The person put it in themselves (as opposed to HR recording it for them). */
  submitted_by_me?: boolean
  /** What HR wrote when it rejected the credential; null when it did not say. Only present while rejected. */
  rejection_reason?: string | null
  /** The date HR verified or rejected it, e.g. "7 Dec 2026". */
  verified_on?: string | null
}

/** What a person may send about a credential they hold. The holder, the organisation, the status and the verification are never sent: the server owns them. */
export interface MyCredentialPayload {
  name: string
  certification_type?: string | null
  issuing_body?: string | null
  credential_id?: string | null
  /** YYYY-MM-DD. */
  issued_date?: string | null
  /** YYYY-MM-DD. Leave out (or null) when the credential never expires. */
  expiry_date?: string | null
  competency_id?: number | null
  notes?: string | null
}

/** The answer to a write: the credential as the server saved it. */
export interface MyCredentialWriteResponse {
  status: number
  message: string
  data: MyCertificationItem | null
}

export interface MyCertificationsSummary {
  total: number
  compliant: number
  expiring: number
  non_compliant: number
}

export interface MyCertificationsResponse {
  status: number
  message: string
  data: MyCertificationItem[]
  /** Counted off the returned rows server-side, so it cannot disagree with them. */
  summary: MyCertificationsSummary
  meta: {
    total: number
    /** True when the 200-row backstop clipped the list. */
    truncated: boolean
    /** The "expiring soon" window the rows were classified with (QF14). An older server omits it; the screen then falls back to the default. */
    window_days?: number
  }
}

export const myCertificationsService = {
  /**
   * GET /competency/my-certifications — my credentials, my documents.
   *
   * No user_id is sent and none may be added. The server ignores one if it
   * arrives, so a stale value in localStorage cannot lock a legitimate
   * employee out of their own page.
   */
  list: (context?: LaravelContext) =>
    apiClient.get<MyCertificationsResponse>(
      '/competency/my-certifications',
      withLaravelParams(context ?? getLaravelContext()),
    ),

  /** POST /competency/my-certifications — submit a credential for HR to verify. 201 with the saved credential. */
  create: (context: LaravelContext, payload: MyCredentialPayload) =>
    apiClient.post<MyCredentialWriteResponse>('/competency/my-certifications', {
      ...withLaravelParams(context),
      ...payload,
    }),

  /** PUT /competency/my-certifications/{id} — change a credential of mine that still waits for HR. 409 once HR has decided. */
  update: (context: LaravelContext, id: number, payload: Partial<MyCredentialPayload>) =>
    apiClient.put<MyCredentialWriteResponse>(`/competency/my-certifications/${id}`, {
      ...withLaravelParams(context),
      ...payload,
    }),

  /** DELETE /competency/my-certifications/{id} — withdraw a credential of mine that still waits for HR. */
  remove: (context: LaravelContext, id: number) =>
    apiClient.delete<{ status: number; message: string }>(`/competency/my-certifications/${id}`, withLaravelParams(context)),

  /**
   * GET /competency/my-certifications/{id}/certificate — the PDF certificate of a credential of MINE that HR has verified (PL4c).
   * Takes the credential's id and no person: the server answers 403 to anyone else's. A file, so it is fetched with the Authorization header and handed to the browser as a blob; a refusal
   * arrives as the server's own sentence - 404 (not found, or an older server), 403 (not yours), 409 (not verified yet, or revoked).
   */
  downloadCertificate: (context: LaravelContext, id: number) =>
    apiClient.getBlob(`/competency/my-certifications/${id}/certificate`, withLaravelParams(context)),

  /**
   * POST /competency/my-certifications/{id}/documents — attach a file or a link to a credential of mine that still waits for HR.
   * Sent as multipart (the same call covers a file and a link); the Laravel context travels in the query string because apiClient.postForm does not merge body params.
   */
  addDocument: (
    context: LaravelContext,
    id: number,
    payload: { title: string; link?: string; file?: File | null },
  ) => {
    const form = new FormData()
    form.append('title', payload.title)
    if (payload.link) form.append('link', payload.link)
    if (payload.file) form.append('file', payload.file)

    return apiClient.postForm<{ status: number; message: string; data: { id: number } }>(
      `/competency/my-certifications/${id}/documents?${new URLSearchParams(withLaravelParams(context)).toString()}`,
      form,
    )
  },
}
