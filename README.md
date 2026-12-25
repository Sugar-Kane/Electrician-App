# Electrician App

A field-first business operating system for small electrical contractors. The initial MVP focuses on the owner’s daily command center, paid diagnostic intake, scheduling, technician availability, route-aware dispatch, and the records required to grow into estimates, invoices, inventory, and reporting.

## Current MVP

- Responsive desktop and mobile operations dashboard
- Finger-friendly mobile search, navigation drawer, and bottom navigation
- Tappable dashboard metrics linked to jobs, revenue, invoices, materials, and routes
- Weekly schedule with selectable job cards and detailed field-ready job pages
- One contextual next step per job — start trip, start work, finish job — instead of a status the technician has to manage
- Automatic arrival from a geofence around the service address, with a manual fallback that never blocks the job (see `docs/automatic-arrival.md`)
- Customers texted when the technician sets off and when they arrive, once each per job, through the existing consent and quiet-hours rules
- Per-technician trip, arrival, start and completion times, so two vans on one job are two arrivals
- Customer contact, property, work scope, access notes, documents, and material requirements
- Material shortage review with Lowe’s and Home Depot live-search handoffs and clearly labeled pilot pricing
- User-confirmed retailer products with saved links, quantities, prices, availability, store details, and verification timestamps
- Offline-safe product confirmations that persist on the device and sync to the signed-in business through Supabase
- Supplier integration status for Lowe’s Product Discovery and Home Depot’s affiliate catalog feed
- Selectable Lowe’s or Home Depot supply stops, including the exact store confirmed with a saved product, before route optimization
- Route builder that locks stop order before Google Maps or Apple Maps handoff
- Today’s revenue, jobs, technicians, estimates, and unpaid invoices
- Schedule, route, technician, inventory, and activity summaries
- AI intake and workflow entry points
- Supabase Auth client and Next.js session proxy
- Multi-tenant Postgres foundation with Row Level Security
- Mobile-first owner onboarding that atomically creates the business, owner membership, technician profile, service settings, and activity record
- Authenticated onboarding guard so new owners complete setup before entering the real dashboard
- Pilot service settings for diagnostic, emergency, after-hours, cancellation, travel, and scheduling rules
- Public mobile booking page with deterministic adaptive safety screening
- Service-area checks (a radius around the business, or the counties it serves, checked against Google's map on calls, texts and the website), technician capacity, scheduled-job conflicts, and blackout-aware arrival windows
- Stripe test checkout for paid diagnostics with idempotent customer, property, job, and payment creation
- Signed Stripe webhook plus success-page fulfillment fallback
- Standard business → customer → property → job document hierarchy
- Private Supabase document metadata and Storage policies isolated by organization
- Google Drive folder mirroring with narrow per-file OAuth access and encrypted refresh-token storage
- Top-right user menu and account center for profiles, preferences, Premium billing, security, and Square information
- Public front page for signed-out visitors: one job from estimate to paid, and walkthrough videos that Volteira support uploads from the console to Vercel Blob
- Public demo at `/demo`: a sample job worked through every stage on the app's own screens, with nothing saved

## Stack

- Next.js 16 App Router and React 19
- TypeScript and Tailwind CSS 4
- Supabase Auth and Postgres
- Vercel deployment

## Local setup

1. Install dependencies:

   ```bash
   npm install
   ```

2. Copy `.env.example` to `.env.local` and add the Supabase project URL and publishable key:

   ```text
   NEXT_PUBLIC_SUPABASE_URL=
   NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=
   NEXT_PUBLIC_APP_URL=http://localhost:3000
   STRIPE_SECRET_KEY=
   STRIPE_WEBHOOK_SECRET=
   STRIPE_PREMIUM_PRICE_ID=
   SUPABASE_SECRET_KEY=
   DOCUMENT_SYNC_ENCRYPTION_KEY=
   GOOGLE_DRIVE_CLIENT_ID=
   GOOGLE_DRIVE_CLIENT_SECRET=
   # Set by Vercel when a Blob store is connected. Only needed to upload front page videos.
   BLOB_READ_WRITE_TOKEN=
   ```

3. Start the app:

   ```bash
   npm run dev
   ```

Signed out, `/` is the public front page, `/demo` is a sample job anybody can work through, and every page of the business itself asks the visitor to sign in. A signed-in user with no business yet is sent to onboarding, and one who belongs to an organization gets the dashboard, reading that organization's records from Supabase. Only without Supabase configured at all does the dashboard show realistic pilot data, so the app can be explored with nothing set up.

## Pilot integration notes

- Google Maps receives the full ordered route through a standard Maps URL.
- Apple Maps opens the next stop because Apple Map Links do not support a full multi-stop waypoint list.
- Retailer prices shown inside the pilot are estimates. Each sourcing link opens current retailer search results.
- Lowe’s store-level pricing and real-time availability require approved Product Discovery credentials.
- Home Depot’s public partner route is its Impact affiliate program, which provides a daily product data feed. It is not advertised as a real-time local inventory API, so local stock remains a live retailer-page handoff unless Home Depot grants separate partner access.

## Supplier onboarding

Open `/settings/integrations` to see approval and configuration status.

1. Apply for Lowe’s Product Discovery through the Lowe’s Developer Hub.
2. Apply for The Home Depot Affiliate Program and request its daily product feed through Impact.
3. Add the approved values to Vercel as server-only environment variables using the names in `.env.example`.
4. Redeploy after adding credentials. Never prefix supplier secrets with `NEXT_PUBLIC_`.

## Database

The initial migration is in `supabase/migrations`. It creates organizations, members, customers, properties, technicians, jobs, blackout periods, service settings, estimates, invoices, inventory, and activity history.

Every tenant-owned table has Row Level Security enabled. Frontend access uses the publishable key; secret and service-role keys must never be exposed to the browser.

The customer booking page is available at `/book/[organization-slug]`. Public visitors only receive business-safe booking settings and open arrival windows. Customer contact details remain in RLS-protected intake records until Stripe confirms payment, then a database transaction creates or matches the customer and property and creates the paid diagnostic job.

## Document storage and Google Drive

Open `/files` to preview the standard folder system and check cloud connection readiness. Supabase remains the private source of truth; Google Drive mirrors only the folders and files created by the app or explicitly shared with it.

The Drive activation checklist and OAuth callback URLs are documented in `docs/document-storage-and-sync.md`.

Optional: how to use Claude Code's experimental Code Mode on this repo is in `docs/code-mode.md`.
