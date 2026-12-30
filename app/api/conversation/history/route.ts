import { NextResponse } from "next/server";
import { resolveAuthenticatedTenant } from "@/lib/crm/request-auth";
import {
  clearConversationHistory,
  getConversationHistory,
} from "@/lib/ai/conversation/history.service";

export const runtime = "nodejs";

/*
 * A CHAT HISTORY BELONGS TO THE SIGNED-IN PERSON (S1, 30 Dec 2026). These two handlers used to read and clear a chat by the `userId` in the address, with no sign-in at all.
 * The person is now the one Laravel verifies from the bearer token. A `userId` in the address is only a claim to check: another person's id is a 403.
 */

const NOT_SIGNED_IN = { error: "Sign in to see your conversations." };
const NOT_YOURS = { error: "You can only read or clear your own conversations." };

export async function GET(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(NOT_SIGNED_IN, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const claimed = searchParams.get("userId");
  if (claimed !== null && claimed !== String(session.userId)) {
    return NextResponse.json(NOT_YOURS, { status: 403 });
  }

  const sessionId = searchParams.get("sessionId");
  if (!sessionId) {
    return NextResponse.json(
      { error: "sessionId is required." },
      { status: 400 }
    );
  }

  return NextResponse.json({
    history: getConversationHistory(String(session.userId), sessionId),
  });
}

export async function DELETE(request: Request) {
  const session = await resolveAuthenticatedTenant(request);
  if (!session) {
    return NextResponse.json(NOT_SIGNED_IN, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const claimed = searchParams.get("userId");
  if (claimed !== null && claimed !== String(session.userId)) {
    return NextResponse.json(NOT_YOURS, { status: 403 });
  }

  const sessionId = searchParams.get("sessionId") || undefined;
  clearConversationHistory(String(session.userId), sessionId);
  return NextResponse.json({ success: true });
}
