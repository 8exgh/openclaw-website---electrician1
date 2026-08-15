# openclaw-website-template

The event-sourced website every OpenClaw customer is provisioned from. It is
not a brochure: it takes bookings, shows the owner's calendar, and gets them
paid, and the owner's OpenClaw worker keeps it up to date.

## Architecture

Same shape as `inventory-shopify`: a Next.js app (frontend + API + command/query
handlers) over a single append-only SQLite event log per site, with a background
processor for async integration jobs. Every feature folds its state from the one
event log (`src/lib/events.ts`).

## Auth

The owner logs into their own site admin with the **same credentials as their
OpenClaw** (their Rocket.Chat username and password at chat.fusenv.com). The
admin login validates against the Rocket.Chat REST API; no separate account.
The claw can also configure the site directly, since it holds those credentials.

## Features

### Self-booking (`src/lib/booking.ts`) — built, tested
Event-sourced. Events: `availability_set`, `booking_requested`, `booking_cancelled`.
Visitors see open slots derived by replay from the owner's weekly availability;
`requestBooking` folds and appends inside one SQLite transaction, so two visitors
can never take the same slot. Cancelling frees the slot. See `booking.test.ts`
(6 tests: slot generation, no-double-book, out-of-window rejection, rebooking,
persistence).

### Payments (`src/lib/payments.ts`) — built, tested
Event-sourced. The owner connects their **own Stripe**; the site creates payment
links and invoices on it and records each event; a Stripe webhook appends
`payment_received`. Without a Stripe key the domain records a pending intent so
the owner or their claw can finish it. See `payments.test.ts` (3 tests).

### Chat with us (`src/lib/chat.ts`) — built, tested
The website "Chat Now" widget, with a hard security boundary. A website
visitor is **untrusted**: their messages are recorded and relayed to the owner
(and shown to the owner's claw only as quoted data for drafting), but they
**never reach the claw's agent as instructions and can never trigger a tool or
an action**. There is no code path from a visitor message to sending email,
booking, taking a payment, or editing the site.

The visitor can do exactly one thing (`receiveVisitorMessage`): record a message
and fire the relay notification. Replies flow back only through `sendReply`,
which is owner-side, authenticated, text-only, and side-effect-free. Any real
action the owner wants still happens in their own trusted Rocket.Chat channel,
where they explicitly instruct the claw. This defeats prompt injection: the
worst a hostile visitor can do is send text a human reads. See `chat.test.ts`
(4 tests, including that an injection payload stays inert text).


### Daily "did you know?" nudges (`src/lib/suggestions.ts`, `tips.ts`) — built, tested
An education/retention engine. A scheduler hits `/api/jobs/tick` once a day;
with a ~1 in 3 chance it fires, picks a tip at random from a big library
(`tips.ts`), and has the owner's claw pitch it over chat ("Did you know you can
get a business phone number for $6/mo, just ask to sign up..."). Event-sourced:
at most one a day, never repeats a tip until the whole library is exhausted,
then resets. Delivery is deliver-then-record (a failed send retries next day),
gated on `ROCKETCHAT_WEBHOOK_URL`. Randomness is injected so it is fully
testable (5 tests). Purpose: pull owners into using more of what they have, so
they get more value and stick.

## Integrations

### Google Calendar sync — first integration (planned)
The owner's bookings show as their calendar on the site and sync to Google
Calendar. Set up two ways: the claw configures it, or the owner logs into the
site (Rocket.Chat creds) and connects Google. Implemented as a background job
that, for each confirmed booking without a `gcal_synced` marker, creates a
Google Calendar event via the Calendar API using stored OAuth tokens. Requires a
Google OAuth client with the `calendar.events` scope (a standard sensitive scope,
far less restricted than the admin.directory scopes) and the owner's one-time
consent.

## Status

- Booking domain: built and tested (`npm run test:domain`).
- Payments domain: built and tested.
- Next: Next.js app shell, public booking page, admin (Rocket.Chat auth,
  availability, calendar, connect-Stripe, connect-Google), the Google Calendar
  sync processor, and the provisioning that stamps out one of these per customer.

## Provisioning (open decisions)

How each customer's copy is deployed is still to be decided with Sean: Cloudflare
Pages vs per-customer containers for hosting, and a GitHub App vs per-repo PAT for
letting each claw edit its own site. The app code above is independent of that
choice.
