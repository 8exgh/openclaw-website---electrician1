import type Database from "better-sqlite3";
import { decide, recordSent } from "./suggestions.ts";

/* Background job: once a day (triggered by a scheduler hitting /api/jobs/tick),
   maybe pitch the owner a tip through their claw. Deliver-then-record, so a
   tip is only marked sent once it actually went out; a failed delivery is
   retried on the next run. */

async function deliverToClaw(text: string): Promise<boolean> {
  // The message lands in the owner's own claw channel (#openclaw<X>), posted
  // through a shared Rocket.Chat incoming webhook, styled as the worker so it
  // reads like the claw itself pitching the idea. The specific claw (handed
  // out when the customer paid) comes from CLAW_USERNAME. Gated: no webhook
  // configured means skip cleanly and retry another day.
  const url = process.env.ROCKETCHAT_WEBHOOK_URL;
  if (!url) { console.warn("ROCKETCHAT_WEBHOOK_URL not set; skipping suggestion delivery"); return false; }
  const claw = process.env.CLAW_USERNAME; // e.g. "openclaw7"
  const body: Record<string, unknown> = { text, alias: "OpenClaw" };
  if (claw) body.channel = `#${claw}`;
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
  return res.ok;
}

export type SuggestionResult =
  | { fired: false; reason: string }
  | { fired: true; tipId: string };

export async function runDailySuggestion(
  db: Database.Database,
  now = new Date()
): Promise<SuggestionResult> {
  const d = decide(db, { now });
  if (!d.send) return { fired: false, reason: d.reason };
  const delivered = await deliverToClaw(d.tip.text);
  if (!delivered) return { fired: false, reason: "delivery_skipped_or_failed" };
  recordSent(db, d.tip.id, now);
  return { fired: true, tipId: d.tip.id };
}
