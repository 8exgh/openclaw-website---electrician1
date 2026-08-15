import { NextRequest, NextResponse } from "next/server";
import { siteDb } from "../../../../lib/site.ts";
import { runDailySuggestion } from "../../../../lib/suggestion-processor.ts";

/* Daily heartbeat. A scheduler (cron) hits this once a day; it runs the
   background jobs for the site. Protected by the same claw key so the public
   cannot trigger it. */
export async function POST(request: NextRequest) {
  const key = process.env.CLAW_API_KEY;
  if (!key || request.headers.get("x-claw-key") !== key) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  const db = siteDb();
  try {
    const suggestion = await runDailySuggestion(db);
    return NextResponse.json({ suggestion });
  } finally {
    db.close();
  }
}
