import { NextResponse } from "next/server";
import { z } from "zod";
import { recordAuditEvent } from "@/lib/ai/audit/audit-log.service";
import { resolveAuthenticatedTenant } from "@/lib/crm/request-auth";

export const runtime = "nodejs";

// `userId` is still accepted so an older caller does not break, and is ignored: the person in the audit line is the signed-in one (S1, 30 Dec 2026; it used to be whoever the body named).
const requestSchema = z.object({
  transcript: z.string().optional(),
  language: z.string().default("en-IN"),
  userId: z.string().optional(),
});

export async function POST(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(
      { error: "Sign in to use voice." },
      { status: 401 }
    );
  }

  const body = requestSchema.parse(await request.json());

  if (!body.transcript?.trim()) {
    return NextResponse.json(
      {
        error:
          "Server-side transcription is not configured. Use browser speech recognition or provide a transcript.",
      },
      { status: 501 }
    );
  }

  recordAuditEvent(
    "voice.transcript",
    {
      language: body.language,
      transcriptLength: body.transcript.length,
    },
    { userId: String(session.userId), organizationId: String(session.tenantId) }
  );

  return NextResponse.json({
    transcript: body.transcript.trim(),
    language: body.language,
    source: "client-provided",
  });
}
