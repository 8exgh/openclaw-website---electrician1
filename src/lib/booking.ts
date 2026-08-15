import type Database from "better-sqlite3";
import crypto from "node:crypto";
import { appendEvent, readEvents } from "./events.ts";

/* Event-sourced self-booking.
   Events: availability_set, booking_requested, booking_cancelled.
   The available-slots view is derived by replay; requestBooking folds and
   appends inside one transaction so two visitors can never take the same
   slot (the claw-assignment guarantee, applied to time). */

const BOOKING_TYPES = ["availability_set", "booking_requested", "booking_cancelled"];

export type Window = { start: string; end: string }; // "HH:MM" 24h, UTC wall-clock
export type Availability = {
  // weekday 0=Sun .. 6=Sat -> bookable windows
  weekly: Record<number, Window[]>;
  slotMinutes: number;
};

export type Booking = {
  bookingId: string;
  slotStart: string; // ISO instant
  slotMinutes: number;
  name: string;
  email: string;
  phone?: string;
  note?: string;
  status: "confirmed" | "cancelled";
};

type State = {
  availability: Availability | null;
  bookings: Map<string, Booking>;
  bookedSlots: Set<string>; // slotStart ISO of active bookings
};

function fold(db: Database.Database): State {
  const state: State = { availability: null, bookings: new Map(), bookedSlots: new Set() };
  for (const e of readEvents(db, BOOKING_TYPES)) {
    if (e.type === "availability_set") {
      state.availability = { weekly: e.data.weekly as Availability["weekly"], slotMinutes: e.data.slotMinutes as number };
    } else if (e.type === "booking_requested") {
      const b: Booking = {
        bookingId: e.data.bookingId as string,
        slotStart: e.data.slotStart as string,
        slotMinutes: e.data.slotMinutes as number,
        name: e.data.name as string,
        email: e.data.email as string,
        phone: e.data.phone as string | undefined,
        note: e.data.note as string | undefined,
        status: "confirmed",
      };
      state.bookings.set(b.bookingId, b);
      state.bookedSlots.add(b.slotStart);
    } else if (e.type === "booking_cancelled") {
      const b = state.bookings.get(e.data.bookingId as string);
      if (b) {
        b.status = "cancelled";
        state.bookedSlots.delete(b.slotStart);
      }
    }
  }
  return state;
}

export function setAvailability(db: Database.Database, a: Availability): void {
  appendEvent(db, "availability_set", a);
}

export function getAvailability(db: Database.Database): Availability | null {
  return fold(db).availability;
}

/* Whether an ISO instant falls on a bookable slot boundary within a window. */
function slotIsValid(a: Availability, slotStart: string): boolean {
  const d = new Date(slotStart);
  if (Number.isNaN(d.getTime())) return false;
  const windows = a.weekly[d.getUTCDay()] ?? [];
  const minuteOfDay = d.getUTCHours() * 60 + d.getUTCMinutes();
  if (d.getUTCSeconds() !== 0 || d.getUTCMilliseconds() !== 0) return false;
  for (const w of windows) {
    const [sh, sm] = w.start.split(":").map(Number);
    const [eh, em] = w.end.split(":").map(Number);
    const startM = sh * 60 + sm;
    const endM = eh * 60 + em;
    if (minuteOfDay < startM || minuteOfDay + a.slotMinutes > endM) continue;
    if ((minuteOfDay - startM) % a.slotMinutes === 0) return true;
  }
  return false;
}

/* Candidate slot instants over the next `days`, minus past and booked. */
export function availableSlots(db: Database.Database, fromISO: string, days: number): string[] {
  const state = fold(db);
  const a = state.availability;
  if (!a) return [];
  const from = new Date(fromISO);
  const out: string[] = [];
  for (let dayOffset = 0; dayOffset < days; dayOffset++) {
    const day = new Date(from);
    day.setUTCDate(from.getUTCDate() + dayOffset);
    const windows = a.weekly[day.getUTCDay()] ?? [];
    for (const w of windows) {
      const [sh, sm] = w.start.split(":").map(Number);
      const [eh, em] = w.end.split(":").map(Number);
      for (let m = sh * 60 + sm; m + a.slotMinutes <= eh * 60 + em; m += a.slotMinutes) {
        const slot = new Date(day);
        slot.setUTCHours(Math.floor(m / 60), m % 60, 0, 0);
        const iso = slot.toISOString();
        if (slot.getTime() < from.getTime()) continue;
        if (state.bookedSlots.has(iso)) continue;
        out.push(iso);
      }
    }
  }
  return out;
}

export type BookResult = { ok: true; bookingId: string } | { ok: false; error: string };

export function requestBooking(
  db: Database.Database,
  input: { slotStart: string; name: string; email: string; phone?: string; note?: string }
): BookResult {
  return db.transaction((): BookResult => {
    const state = fold(db);
    const a = state.availability;
    if (!a) return { ok: false, error: "no_availability" };
    if (!slotIsValid(a, input.slotStart)) return { ok: false, error: "invalid_slot" };
    if (state.bookedSlots.has(input.slotStart)) return { ok: false, error: "slot_taken" };
    const bookingId = crypto.randomUUID();
    appendEvent(db, "booking_requested", {
      bookingId,
      slotStart: input.slotStart,
      slotMinutes: a.slotMinutes,
      name: input.name,
      email: input.email,
      phone: input.phone ?? null,
      note: input.note ?? null,
    });
    return { ok: true, bookingId };
  })();
}

export function cancelBooking(db: Database.Database, bookingId: string, by: string): boolean {
  const state = fold(db);
  const b = state.bookings.get(bookingId);
  if (!b || b.status === "cancelled") return false;
  appendEvent(db, "booking_cancelled", { bookingId, by });
  return true;
}

export function listBookings(db: Database.Database): Booking[] {
  return [...fold(db).bookings.values()].sort((x, y) => x.slotStart.localeCompare(y.slotStart));
}
