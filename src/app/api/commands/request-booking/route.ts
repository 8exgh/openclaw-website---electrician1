import { NextRequest, NextResponse } from "next/server";
import { siteDb } from "../../../../lib/site.ts";
import { requestBooking } from "../../../../lib/booking.ts";

export async function POST(request: NextRequest) {
  const body = await request.json().catch(() => ({}));
  const { slotStart, name, email, phone, note } = body ?? {};
  if (!slotStart || !name || !email) {
    return NextResponse.json({ error: "slotStart, name, and email are required" }, { status: 400 });
  }
  const db = siteDb();
  try {
    const r = requestBooking(db, { slotStart, name, email, phone, note });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 409 });
    return NextResponse.json({ ok: true, bookingId: r.bookingId }, { status: 201 });
  } finally {
    db.close();
  }
}
