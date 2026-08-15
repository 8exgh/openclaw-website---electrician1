import { site } from "../lib/config.ts";
import { BookingForm } from "./book/booking-form.tsx";

export default function Home() {
  return (
    <main className="mx-auto max-w-2xl px-6">
      <header className="pt-16 pb-10 border-b border-line">
        <div className="text-sm font-medium text-brand">{site.businessName}</div>
        <h1 className="mt-3 text-4xl font-semibold tracking-tight">{site.tagline}</h1>
        <p className="mt-4 text-muted">
          Licensed &amp; insured · {site.location} ·{" "}
          <a className="text-brand font-medium" href={site.phoneHref}>
            {site.phone}
          </a>
        </p>
      </header>

      <section className="py-12">
        <h2 className="text-2xl font-semibold tracking-tight mb-2">Book a time</h2>
        <p className="text-muted mb-8">{site.bookingIntro}</p>
        <BookingForm />
      </section>

      <footer className="py-10 border-t border-line text-sm text-muted">
        {site.businessName} · {site.owner} · {site.location} ·{" "}
        <a className="text-brand" href={site.phoneHref}>{site.phone}</a>
      </footer>
    </main>
  );
}
