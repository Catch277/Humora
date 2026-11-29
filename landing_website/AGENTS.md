<!-- BEGIN:nextjs-agent-rules -->

# This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

## Lead form → Humora CRM (SCRUM-107)

The `/contact` form is the top of the sales funnel, so a submit must reach a person: it posts to this site's
own `app/api/lead` route, which validates the body, drops the honeypot, applies a per-IP limit and then calls
`submit_demo_lead()` in the Humora HR database. The row appears in the dashboard at
`/customers → Yêu cầu demo`, in status `Mới`, and the organization's owner gets a bell for it.

- **Two server-only environment variables are required**: `SUPABASE_URL` and `SUPABASE_ANON_KEY` — the same
  project the mobile app uses. Deliberately *not* `NEXT_PUBLIC_`: the key belongs to the server, and the
  browser only ever talks to `/api/lead`. Set them in `.env.local` for development and in the host's
  environment for production; without them the route answers `503` and the form says so — it never reports a
  success that stored nothing. (The `NEXT_PUBLIC_SUPABASE_*` pair still works as a fallback, so an existing
  deployment does not have to be renamed.)
- **Two optional groups of variables**: `SMTP_USER` / `SMTP_PASS` / `LEAD_NOTIFY_EMAIL` enable the team
  notification and the visitor's confirmation e-mail (the price PDF rides along on a "Nhận báo giá"); without
  them nothing is mailed and the lead is still stored. `DEMO_LEAD_ORGANIZATION_ID` pins which Humora
  organization receives the CRM row — only needed when the project holds more than one real organization.
- **One submit writes two tables**: `submit_trial_lead()` → `trial_leads` (the trial flow, de-duplicated by
  e-mail + topic) and `submit_demo_lead()` → `customer_leads`, which is the queue the owner reads at
  `/customers → Yêu cầu demo`. Writing only `trial_leads` makes a submission vanish: no screen reads it.
- **`lib/lead.ts` owns the vocabulary**: `TOPICS` in `components/contact/ContactSection.tsx` map to
  `LANDING_DEMO` / `LANDING_TRIAL` / `LANDING_QUOTE` / `LANDING_OTHER` through `leadIntentOfTopic()`, and those
  codes are what the dashboard reads to decide *how* to answer. Adding a topic means adding it in both places
  and in the SQL function's whitelist.
- **The anon key must stay unprivileged.** `submit_demo_lead` is `security definer`, granted to `anon`, and
  fixes every column the visitor must not choose (organization, `status`, `source`); RLS on `customer_leads`
  stays owner-only. Do not add a table policy or a direct `supabase-js` insert to this site instead.

