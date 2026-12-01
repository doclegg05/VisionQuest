import { NextResponse } from "next/server";

import { withAuth, badRequest } from "@/lib/api-error";
import { assertNotDemoAccount } from "@/lib/demo/guards";
import { DEMO_NO_SEND_REFUSAL } from "@/lib/demo/copy";
import { sendVerificationCode } from "@/lib/nudges/phone-verification";
import { OPEN_DURING_ORIENTATION } from "@/lib/orientation-gate";

/**
 * POST /api/notifications/preferences/verify-phone
 *
 * Sends a 6-digit code to the number already saved on the student's SMS
 * preference row. Consent is stamped by the confirm route, never here.
 *
 * No body: the number is the one on file, so this cannot be used to send a
 * code to an arbitrary phone.
 */
export const POST = withAuth(async (session) => {
  // First: this route sends a text, and a demo sends no messages.
  assertNotDemoAccount(session, DEMO_NO_SEND_REFUSAL);

  const result = await sendVerificationCode({ studentId: session.id });
  if (result.ok) return NextResponse.json({ sent: true });

  switch (result.reason) {
    case "no_number":
      throw badRequest("Add your phone number first, then we can send you a code.");
    case "rate_limited":
      throw badRequest("We already sent you a few codes. Wait an hour and try again.");
    default:
      throw badRequest("We could not text that number. Check it and try again.");
  }
}, OPEN_DURING_ORIENTATION);
