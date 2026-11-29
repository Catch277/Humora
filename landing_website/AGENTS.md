<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Lead form → Humora platform inbox (SCRUM-110)

The `/contact` form is the top of the sales funnel, so a submit must reach a person: it posts to this site's
own `app/api/lead` route, which validates the body, drops the honeypot, applies a per-IP limit and then calls
`submit_platform_inquiry()` in the Humora HR database. The question appears in the platform's own area —
`/admin` → “Câu hỏi từ landing” — in status `Mới`, and every platform administrator gets a bell for it.

- **It belongs to no company.** `platform_inquiries` has no `organization_id`: a stranger filling in the form
  is not a customer yet. That is deliberate — the old flow wrote `customer_leads`, which demands a tenant, so
  the database had to guess one and answered `DEMO_LEAD_ORGANIZATION_AMBIGUOUS` on any project with more than
  one organization. Never re-introduce a tenant id and never set `DEMO_LEAD_ORGANIZATION_ID` again (the
  variable is gone). `/customers → Yêu cầu demo` is now the tenant's own queue, filled by its owner.
- **Two server-only environment variables are required**: `SUPABASE_URL` and `SUPABASE_ANON_KEY` — the same
  project the mobile app uses. Deliberately *not* `NEXT_PUBLIC_`: the key belongs to the server, and the
  browser only ever talks to `/api/lead`. Set them in `.env.local` for development and in the host's
  environment for production; without them the route answers `503` and the form says so — it never reports a
  success that stored nothing. (The `NEXT_PUBLIC_SUPABASE_*` pair still works as a fallback, so an existing
  deployment does not have to be renamed.)
- **Two optional groups of variables**: `SMTP_USER` / `SMTP_PASS` / `LEAD_NOTIFY_EMAIL` enable the team
  notification and the visitor's confirmation e-mail (the price PDF rides along on a "Nhận báo giá"); without
  them nothing is mailed and the question is still stored. `LEAD_NOTIFY_EMAIL` is the platform's mailbox — the
  one place a new submit is announced outside the app.
- **One submit writes two tables, and the first is the receipt**: `submit_platform_inquiry()` →
  `platform_inquiries` (10-minute de-duplication by e-mail + topic) and `submit_trial_lead()` → `trial_leads`
  (the trial funnel, best effort: a failure there is logged, never surfaced as a failed submit).
- **`lib/lead.ts` owns the vocabulary**: the form's topic becomes `DEMO` / `TRIAL` / `QUOTE` / `OTHER`
  (`INQUIRY_TOPICS` in the route), which is what the admin inbox filters on. Adding a topic means adding it
  to the form, to that map and to the SQL function's whitelist.
- **The anon key must stay unprivileged.** `submit_platform_inquiry` is `security definer`, granted to `anon`,
  and fixes every column a visitor must not choose (`status`, `source`, `received_at`); `platform_inquiries`
  has a SELECT policy for platform admins and **no** INSERT policy. Do not add one, and do not put a
  `supabase-js` insert in this site instead.
- **Success means stored.** `/api/lead` answers `inquiryRecorded`; the success card renders only when it is
  `true`, and the route answers `502` (not a fake `200`) when the question could not be stored.

