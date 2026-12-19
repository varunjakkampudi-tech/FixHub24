# FixHub24 — Local Test Pack (Windows)

Step-by-step pack to run and test FixHub24 on your own Windows machine
before saying good/working as expected. Every command, script name, port,
and route below was verified against this repository (`package.json`,
`.env.example`, `docker-compose.yml`, `vite.config.ts`, `api/boot.ts`,
`api/auth.ts`, `api/email.ts`, `src/routes/`).

**Read this first — sign-in reality:** there is **no development OTP
fallback** in the code. No fixed code, no code printed to the API console.
Auth routes are mounted only when PostgreSQL + `AUTH_HMAC_SECRET` + Resend
are all configured (`api/app.ts`). Without Resend, the app runs but
sign-in does not work. Two ways to test:

| Path | What works | What you need |
| --- | --- | --- |
| **A. Full local stack (recommended)** | Real API, real database, real booking lifecycle | Docker Desktop (or local PostgreSQL) + your Resend API key |
| **B. Demo UI only** | Screens for every role with demo data, no database | Nothing extra — `VITE_FIXHUB24_DEMO_MODE=true` |

For Path A sign-in before the FixHub24 domain is purchased: use Resend's
test sender `onboarding@resend.dev`. Resend only delivers from that sender
to the **account owner's own email address**, so sign in with the same
Gmail that owns the Resend account. Consequence: one real identity for
local testing (it can still be customer + merchant + admin on the same
account — see checklist). Multi-person flows (separate technician login)
are best checked in Path B demo mode until a verified sending domain
exists.

---

## 0. One-click start (recommended)

Prerequisites below still apply (Node 22.12+, Git, Docker Desktop for
full mode). Then either double-click
`scripts\windows\start-fixhub24.bat`, or in PowerShell from the repo root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1
# Demo UI only (no Docker, no database, no Resend key):
powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -Demo
# Use the local copy as-is (no git pull):
powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -SkipPull
# Dependencies broken/incomplete (missing tsc/concurrently): clean reinstall
# (deletes node_modules only — .env and the database are kept):
powershell -ExecutionPolicy Bypass -File scripts\windows\start-fixhub24.ps1 -CleanInstall
```

What it does, in order: checks Git / Node ≥ 22.12 / npm ≥ 10 (prints
versions + registry, warns if an npm proxy is set) / Docker running →
clones `develop` into `%USERPROFILE%\FixHub24` if run outside a checkout,
otherwise fast-forward pulls `develop` (skips the pull, never overwrites,
if you have local changes) → installs dependencies when `node_modules`
is missing, older than the lockfile, **or incomplete** (missing
`node_modules\.bin\tsc` / `concurrently` / `vite` / `tsx` — a stalled
install leaves exactly that behind): `npm cache verify`, then
`npm ci --no-audit --no-fund --include=dev` with progress + a heartbeat
every 30 s and a 15-minute stall timeout
(`-InstallTimeoutMinutes` to change), falling back to
`npm install --no-audit --no-fund --include=dev` if `npm ci` fails,
stalls, or finishes without the required binaries; binaries are
re-verified after install and again before `build:api` → creates `.env`
once with a generated local
`AUTH_HMAC_SECRET` and prompts for the Resend key (full mode only;
existing `.env` is never overwritten) → starts/creates the
`fixhub24-postgres` Docker container and waits for `pg_isready` →
builds the API and applies migrations → starts API + web in their own
windows → waits for `http://127.0.0.1:4000/health/live` and
`http://localhost:5173` → opens the browser. Ports 5173/4000 must be
free; the script stops with a clear message instead of guessing.

The manual steps 1–6 below remain the reference for what the script
automates and for troubleshooting.

### Branch sync rule (main / develop)

Only two branches exist: `main` (production/deployment, protected,
synced only with verified work) and `develop` (all work and local
testing). Local testing always uses `develop` — the one-click script
never checks out `main`. To confirm both are in sync after a promotion:

```powershell
git fetch origin
git rev-list --left-right --count origin/main...origin/develop
# "0  0" = identical. A small left count after a merge is the merge
# commit itself; compare trees with: git diff origin/main origin/develop
```

Delete any other local branch you may have created (Dependabot branches
are deleted automatically when their PRs merge):

```powershell
git branch            # list local branches
git branch -D <name>  # delete an old local branch (not main/develop)
git fetch --prune     # drop stale remote-tracking branches
```

## 1. Prerequisites

| Tool | Version | Why / source |
| --- | --- | --- |
| Node.js | **22.12.0 or newer** (`.nvmrc` says `22`; `engines.node` is `>=22.12.0`) | Web + API runtime. Install the Node 22 LTS from nodejs.org |
| Git | Any recent | Clone the repo |
| Docker Desktop | Any recent, **or** local PostgreSQL 16 | Database. Compose uses `postgres:16-alpine` |
| Browser | Chrome or Edge | PWA install test needs Chromium |

Check in PowerShell:

```powershell
node --version   # v22.12.0 or higher
npm --version
git --version
docker --version # only if using Docker Desktop
```

## 2. Clone (develop branch only)

```powershell
cd $HOME
git clone --branch develop https://github.com/varunjakkampudi-tech/FixHub24.git
cd FixHub24
npm ci --no-audit --no-fund --include=dev
```

`npm ci` installs exactly what `package-lock.json` pins
(`--include=dev` guarantees `tsc`/`concurrently` even if
`NODE_ENV=production` is set). First install takes a few minutes;
if it stalls, see section 9.

## 3. Start PostgreSQL

**Option 1 — Docker (recommended).** Note: the repo `docker-compose.yml`
is the production baseline — its `postgres` service deliberately has **no
host port** (reachable only inside the compose network), so for local
development run a standalone container instead:

```powershell
docker run -d --name fixhub24-postgres `
  -e POSTGRES_USER=fixhub24 `
  -e POSTGRES_PASSWORD=fixhub24-local-only `
  -e POSTGRES_DB=fixhub24 `
  -p 5432:5432 `
  -v fixhub24-local-data:/var/lib/postgresql/data `
  postgres:16-alpine
```

**Option 2 — Local PostgreSQL 16** installed on Windows: create a database
and user named `fixhub24` with a local-only password, listening on
`localhost:5432`.

Either way the database URL is:

```text
postgres://fixhub24:fixhub24-local-only@localhost:5432/fixhub24
```

(Use your own local password if you chose a different one. Local only —
never reuse it anywhere else.)

## 4. Environment file

```powershell
Copy-Item .env.example .env
notepad .env
```

Set these values. Key-by-key, local-only:

| Key | Local value | Notes |
| --- | --- | --- |
| `NODE_ENV` | `development` | Never `production` locally — production boot refuses loopback origins and the test sender |
| `API_HOST` | `127.0.0.1` | API bind address |
| `API_PORT` | `4000` | Vite proxies `/api`, `/health`, `/docs` to `127.0.0.1:4000` (`vite.config.ts`) |
| `LOG_LEVEL` | `info` | API logs in the terminal |
| `FIXHUB24_WEB_ORIGINS` | `http://localhost:5173,http://127.0.0.1:5173` | Exact CORS allowlist, no wildcards. Open the site via one of these two origins only |
| `FIXHUB24_TRUST_PROXY` | `false` | No reverse proxy locally |
| `FIXHUB24_OFFER_TTL_MINUTES` | `15` | Minutes a merchant offer stays open before re-dispatch |
| `FIXHUB24_DISPATCH_INTERVAL_MS` | `60000` | Offer-expiry maintenance interval |
| `FIXHUB24_RUN_MIGRATIONS_ON_BOOT` | `true` | Migrations apply automatically when the API starts |
| `DATABASE_URL` | `postgres://fixhub24:fixhub24-local-only@localhost:5432/fixhub24` | Must match step 3 |
| `DATABASE_POOL_MAX` | `10` | Connection pool size |
| `AUTH_HMAC_SECRET` | Generate one (below) | At least 32 bytes, not a known weak value; signs login codes, sessions, CSRF tokens |
| `RESEND_API_KEY` | Your Resend key | From the personal-Gmail Resend account. Paste only into your local `.env` — never commit it (`.env` is git-ignored) |
| `RESEND_FROM_EMAIL` | `FixHub24 <onboarding@resend.dev>` | Test sender until the domain is bought and verified. Delivers only to the Resend account owner's email |
| `FIXHUB24_WHATSAPP_VERIFICATION_ENABLED` | `false` | WhatsApp is launch-waived; leave off |
| `FIXHUB24_WHATSAPP_NOTIFICATIONS_ENABLED` | `false` | Leave off |
| `TWILIO_*`, `WHATSAPP_CONTACT_*` | Leave empty | Only needed if WhatsApp is enabled |
| `VITE_FIXHUB24_DEMO_MODE` | `false` | `true` only for Path B demo UI |
| `VITE_FIXHUB24_SITE_URL` | Leave empty | Domain not approved yet |

Do **not** set the removed demo-stack variables (`JWT_SECRET`,
`SMS_DLT_KEY`, `WEBHOOK_VERIFY_TOKEN`, `FIXHUB24_LOCAL_DEMO_SEED`) —
production boot refuses them and they do nothing locally.

Generate `AUTH_HMAC_SECRET` in PowerShell:

```powershell
[Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
```

Paste the output as the value. Local only; generate a fresh one per
machine/environment.

## 5. Migrations and seed data

There is **no separate seed command**. Migrations run automatically on API
boot (`FIXHUB24_RUN_MIGRATIONS_ON_BOOT=true`), and migration
`002_marketplace.sql` seeds the service catalog — exactly four services:

| Slug | Name | Category |
| --- | --- | --- |
| `electrician-general` | General electrical service | electrician |
| `plumbing-general` | General plumbing service | plumbing |
| `ac-repair` | Air conditioning service | ac |
| `appliance-repair` | Appliance repair | appliance |

There are **no seeded test accounts** and no default credentials anywhere.
Every account is created through the real email-OTP sign-in; the first
admin is created with the bootstrap CLI (step 7).

To apply migrations manually instead (optional):
`npm run build:api` then `npm run migrate:api`.

## 6. Run API + web

One command runs both (`dev` uses `concurrently`):

```powershell
npm run dev
```

Or separately, in two PowerShell windows: `npm run dev:api`
(`tsx watch api/server.ts`) and `npm run dev:web` (`vite dev`).

Expected: API logs `FixHub24 API listening` on port 4000 (and
`Database migrations applied` on first boot); Vite prints its local URL.

| URL | What |
| --- | --- |
| http://localhost:5173 | Web app (use this origin — it is in the CORS allowlist) |
| http://127.0.0.1:4000/health/live | API liveness |
| http://127.0.0.1:4000/health/ready | API readiness (database + auth + email configured) |
| http://localhost:5173/docs | Swagger UI (proxied; on outside production) |
| http://127.0.0.1:4000/openapi.json | OpenAPI contract |

**Path B (demo UI only, no database):** set `VITE_FIXHUB24_DEMO_MODE=true`
in `.env`, then `npm run dev:web` and open http://localhost:5173 — role
screens render with demo data. Set it back to `false` for Path A.

## 7. First admin (one time)

Admin is needed to verify your own merchant application. Full procedure:
`docs/runbooks/first-admin-bootstrap.md`. Short version:

1. Sign in once through the web app with your Gmail (creates the identity
   with `customer` role), then sign out.
2. Build the API: `npm run build:api`
3. Run the bootstrap CLI with one-off values (PowerShell):

```powershell
$env:FIXHUB24_BOOTSTRAP_ADMIN_ENABLED = "true"
$env:FIXHUB24_BOOTSTRAP_ADMIN_EMAIL = "your-gmail@example.com"
$env:FIXHUB24_BOOTSTRAP_ADMIN_SECRET = [Convert]::ToBase64String((1..48 | ForEach-Object { Get-Random -Maximum 256 }))
npm run bootstrap:admin -- --confirm-email your-gmail@example.com
Remove-Item Env:FIXHUB24_BOOTSTRAP_ADMIN_ENABLED, Env:FIXHUB24_BOOTSTRAP_ADMIN_EMAIL, Env:FIXHUB24_BOOTSTRAP_ADMIN_SECRET
```

Expected: one JSON line `{"status":"granted",...}` and exit code 0.
Sessions are revoked — sign in again and the admin workspace is reachable.
A second run refuses with `admin_exists`, by design.

## 8. Test checklist

Use one browser profile for the main account. For a second identity
(e.g. a separate customer), use a private/incognito window — but remember
the Resend test sender only delivers codes to the account owner's Gmail,
so a second real identity needs the verified domain; until then use demo
mode (Path B) for multi-person checks.

### 8.1 Public site + language

- [ ] Open http://localhost:5173 — home page loads, Workshop Precision
      theme (off-white/charcoal/safety orange), no console errors.
- [ ] Browse `/services`, open a category and a service — the four seeded
      services from step 5 are listed.
- [ ] Search "leak" / "plumber" / "fridge" — synonym search returns
      results (not zero).
- [ ] Switch language EN → TE in the header — whole UI switches to
      Telugu, including sign-in validation messages. Switch back.
- [ ] Open `/pricing`, `/help`, `/terms`, `/privacy` — all render.

### 8.2 Customer sign-in + booking

- [ ] `/sign-in`: enter your Gmail → **expected:** 6-digit code arrives
      by email (subject "Your FixHub24 sign-in code", expires in
      10 minutes). Wrong code is rejected; correct code signs you in.
      Max 5 code requests per hour per email (rate limit).
- [ ] Start a booking (`/customer/book/new` flow): pick a service,
      details, address, schedule, review, submit.
      **Expected:** booking created and matching/dispatch starts; booking
      appears under `/customer/bookings` with a live status/timeline.

### 8.3 Merchant onboarding + accept

- [ ] Same account: `/merchant/onboarding` — complete business, identity,
      services, coverage, hours, pricing, documents, review steps.
      **Expected:** application submitted, status pending.
- [ ] As admin (step 7): `/admin/merchants/applications` → open the
      application → verify/approve (`/admin/merchants/<id>/verify`).
      **Expected:** merchant becomes active; merchant workspace unlocks.
- [ ] Merchant: `/merchant/requests` — the customer booking offer
      appears. Accept it. **Expected:** first valid acceptance wins the
      job; customer booking status updates to assigned. (Offers expire
      after `FIXHUB24_OFFER_TTL_MINUTES`=15 and re-dispatch.)

### 8.4 Quote consent

- [ ] Merchant/technician sends a quote for the job
      (`/technician/quote` in the technician workspace, or merchant job
      view). **Expected:** customer sees the quote with visit fee and
      total clearly separated.
- [ ] Customer: `/customer/bookings/<id>/quote` — approve the quote.
      **Expected:** work can proceed only after consent; rejecting keeps
      the job from proceeding. No work/payment before consent.

### 8.5 Technician flow

- [ ] Merchant: `/merchant/technicians` — invite/add a technician and
      assign the job. (Separate technician sign-in needs a second email —
      demo mode until the sending domain is verified.)
- [ ] Technician workspace: `/technician/jobs` → acknowledge → on the way
      → arrival → start work → completion
      (`/technician/acknowledge`, `/technician/on-the-way`,
      `/technician/arrival`, `/technician/start-work`,
      `/technician/completion`). **Expected:** each step updates the
      customer tracking timeline.

### 8.6 Completion, payment, review

- [ ] Complete the job; customer confirms
      (`/customer/bookings/<id>/complete`).
      **Expected:** booking completed; cash-on-completion amount shown
      (COD — no online payment at launch).
- [ ] Customer leaves a review (`/customer/bookings/<id>/review`) —
      star rating + text. **Expected:** review saved and visible in
      merchant reviews (`/merchant/reviews`, `/admin/reviews`).

### 8.7 Dispute / support

- [ ] Customer raises a complaint on a booking
      (`/customer/bookings/<id>/complaint`) or opens support
      (`/customer/support`). **Expected:** dispute/support request created
      with an acknowledgement.
- [ ] Admin: `/admin/disputes/<id>` / `/admin/support` — open, respond,
      resolve. **Expected:** status changes are visible to the customer;
      actions appear in `/admin/audit`.

### 8.8 Admin verify + operations

- [ ] `/admin/dashboard`, `/admin/bookings`, `/admin/customers`,
      `/admin/merchants`, `/admin/technicians`, `/admin/dispatch`,
      `/admin/health` — all load with the data you just created.
- [ ] `/admin/health` shows dependencies configured (database, auth,
      email). **Expected:** no "not_configured" entries on Path A.

### 8.9 PWA install

- [ ] In Chrome at http://localhost:5173, use the install icon in the
      address bar (or ⋮ → Install FixHub24). **Expected:** app installs
      with icon/name from `public/manifest.webmanifest`, opens in its own
      window, theme colour `#1a1d21`.
- [ ] Stop the dev server and reload the installed app — offline page
      (`/offline`) shows instead of a browser error.

### 8.10 Automated tests (optional)

```powershell
npm test            # full Vitest suite
npm run typecheck   # TypeScript
npm run lint        # repo lint
npm run build       # production web build
npm run build:api   # production API build
```

## 9. Troubleshooting

| Symptom | Cause / fix |
| --- | --- |
| `EADDRINUSE` port 5173 or 4000 | Another process holds the port. Find it: `Get-NetTCPConnection -LocalPort 5173` (or 4000), stop that process, or close the other dev server. Do not just change the web port — `FIXHUB24_WEB_ORIGINS` and the Vite proxy assume 5173/4000 |
| API exits: database connection refused | PostgreSQL not running, or `DATABASE_URL` mismatch. Check `docker ps` / start the container (`docker start fixhub24-postgres`); confirm user/password/db/port match step 3 |
| API boots but sign-in page errors / no code email | Resend not configured → auth routes are not mounted (no dev fallback). Set both `RESEND_API_KEY` and `RESEND_FROM_EMAIL` together — setting only one throws at boot |
| Code email never arrives | Test sender `onboarding@resend.dev` delivers **only to the Resend account owner's email**. Sign in with that exact Gmail; check spam. Also max 5 code requests/hour/email → `RATE_LIMITED` |
| `DELIVERY_UNAVAILABLE` on code request | Resend rejected the send (wrong key, unverified sender domain). Check the key in `.env` and the Resend dashboard logs |
| `AUTH_HMAC_SECRET must contain at least 32...` | Secret too short or a known weak value (`changeme`, `secret`, …). Regenerate as in step 4 |
| CORS errors in browser console | You opened the site from an origin not in `FIXHUB24_WEB_ORIGINS` (e.g. a LAN IP or a different port). Use http://localhost:5173 exactly |
| Blank page / stale UI after switching demo mode | Restart `npm run dev:web` after changing `VITE_*` values — Vite reads them at startup. Hard-refresh (Ctrl+Shift+R) |
| `npm ci` fails on native/build errors | Node version below 22.12, or a partially deleted `node_modules`. Check `node --version`, then re-run the starter with `-CleanInstall` |
| `npm ci` stalls / hangs with no progress | First: let the starter handle it — it shows a heartbeat, times out a stalled install after 15 min, and falls back to `npm install`. Manual checks, in order: 1) `npm ping` — registry reachable? Try another network, disconnect VPN, check proxy: `npm config get proxy` / `npm config get https-proxy` / `npm config get registry` (default `https://registry.npmjs.org/`; a corporate/filtering proxy is the usual stall cause — `npm config delete proxy` + `npm config delete https-proxy` if they should not be set). 2) `npm cache verify`, then `npm cache clean --force` for a corrupt cache. 3) Antivirus real-time scanning of `node_modules` (thousands of small files) — add the checkout folder as an exclusion. 4) Checkout inside a OneDrive-synced folder — move it to e.g. `C:\dev\FixHub24`. 5) Re-run with `-CleanInstall`. Slow-but-working downloads: raise `-InstallTimeoutMinutes 30` |
| `'tsc' is not recognized` / `concurrently` not found / `build:api` or `npm run dev` fails immediately | Incomplete install: `node_modules` exists but devDependencies are missing (stalled install, or `NODE_ENV=production` / `omit=dev` config skipping them). Do not install them globally. Re-run the starter with `-CleanInstall` (forces `--include=dev` and verifies `node_modules\.bin\tsc.cmd` + `concurrently.cmd` before building). Manual equivalent: `npm ci --no-audit --no-fund --include=dev` |
| Bootstrap refuses `subject_not_found` | You have not signed in once with that exact email yet (step 7.1), or the email differs. Bootstrap refuses `admin_exists` if any admin already exists — by design |
| Merchant offer never appears | Merchant not yet admin-verified, service/coverage mismatch with the booking, or offer expired (15 min) and re-dispatched. Verify the merchant, align service + coverage area, place a fresh booking |
| Migrations error on boot | Database from an older/partial run. Reset the local database (section 10) — migrations are forward-only, there are no down-migrations |

## 10. Stop / reset

Stop: `Ctrl+C` in the terminal running `npm run dev` (stops web + API).

Stop the database (keeps data):

```powershell
docker stop fixhub24-postgres
```

Full reset — delete all local data and start clean (accounts, bookings,
everything; the four catalog services re-seed on next boot):

```powershell
docker rm -f fixhub24-postgres
docker volume rm fixhub24-local-data
```

Then redo steps 3 → 6 → 7. For local PostgreSQL instead of Docker, drop
and recreate the `fixhub24` database.

Remove the install completely: delete the `FixHub24` folder and the
Docker container/volume above. Your `.env` (with the Resend key) is inside
that folder — deleting it removes the local copy of the key.
