# Runbook — first-admin bootstrap

One-time procedure to create the first `admin` role grant on a fresh
FixHub24 database. Implemented in `api/admin-bootstrap.ts` with the CLI
entrypoint `api/bootstrap-admin.ts`; tests in
`api/test/admin-bootstrap.test.ts`.

## Why this exists

Roles other than `customer` are granted only by an existing admin
(`POST /api/v1/admin/roles/grant`), merchant approval, or technician
invite. A fresh database therefore has no admin and no API path to create
one. Before this runbook, the only option was an unaudited manual database
insert. There is deliberately **no HTTP endpoint** for bootstrap: the
network surface gains nothing, and the OpenAPI contract is unchanged.

## Security model — what this does and does not prove

- The operator must already control the host and database environment. The
  enable flag, strong secret, and `--confirm-email` argument are
  deliberate-intent checks against accidental or stray invocation; they are
  **not** authentication against someone who already controls the host.
  Host/database access control remains the real boundary.
- No account or credential is created, and there are no default
  credentials. The target identity must already exist, be `active`, and
  have a verified email: the operator first signs in through the normal
  email-OTP flow (which grants only `customer`), proving control of the
  mailbox, and only then is `admin` added.
- One-time: if **any** `admin` role row already exists, the grant is
  refused. Concurrent runs are serialised with a PostgreSQL advisory
  transaction lock, so two simultaneous invocations cannot both win.
- The target's existing sessions are revoked, forcing a fresh email-OTP
  sign-in after privilege elevation.
- Grant **and** refusal are written to `audit_log` as actor `system`
  (`identity_role.bootstrap_granted` / `identity_role.bootstrap_refused`)
  in the same transaction. `identity_role.granted_by` stays `NULL` for the
  bootstrap grant — no existing admin granted it — and the audit row is the
  provenance record. The secret and the email address are never written to
  the audit log, stdout, or stderr.
- Production API boot refuses to start while
  `FIXHUB24_BOOTSTRAP_ADMIN_ENABLED=true` or a bootstrap secret is present
  in the API environment (`api/config.ts`), so the gate cannot be left
  armed by accident.

## Prerequisites

- Migrations applied to the target database (including `009`, which creates
  `audit_log`), e.g. `npm run build:api && npm run migrate:api` — see
  [deployment](deployment.md). Take a verified backup first on any
  non-empty database; see [backup and restore](backup-restore.md).
- Email sign-in working end to end (Resend configured), so the operator can
  complete the OTP sign-in that creates the identity.
- A unique random bootstrap secret of at least 32 bytes, distinct from
  every other secret (`AUTH_HMAC_SECRET`, WhatsApp keys, Resend/Twilio
  keys, metrics token). Generate it for this single use, e.g.
  `openssl rand -base64 48`. Do not store it in the API `.env`.

## Procedure

1. **Sign in once** through the web app with the operator mailbox that will
   become the first admin. This creates the identity with the `customer`
   role and a verified email. Sign out afterwards.
2. **Build the API** on the host (or use the deployed image's compiled
   output):

   ```bash
   npm run build:api
   ```

3. **Run the bootstrap CLI** with one-off environment values. Do not add
   these to the API `.env` file; pass them inline or via the container
   run's environment so they exist only for this invocation:

   ```bash
   FIXHUB24_BOOTSTRAP_ADMIN_ENABLED=true \
   FIXHUB24_BOOTSTRAP_ADMIN_EMAIL=<operator mailbox> \
   FIXHUB24_BOOTSTRAP_ADMIN_SECRET=<unique random secret> \
     node dist-api/bootstrap-admin.js --confirm-email <operator mailbox>
   ```

   In Docker Compose, run it as a one-off against the app service, e.g.
   `docker compose run --rm -e FIXHUB24_BOOTSTRAP_ADMIN_ENABLED=true -e ... app node dist-api/bootstrap-admin.js --confirm-email <operator mailbox>`.
   (`npm run bootstrap:admin -- --confirm-email <operator mailbox>` is the
   same entrypoint.)
4. **Check the output.** Success is one JSON line and exit code 0:

   ```json
   { "status": "granted", "subjectId": "<uuid>", "sessionsRevoked": 1 }
   ```

   A refusal prints `{"status":"refused","reason":"..."}` and exits 1.
   Reasons: `admin_exists` (an admin already exists — stop; use the admin
   role-grant API from now on), `subject_not_found` (step 1 was not done
   for this mailbox), `subject_not_active`, `email_not_verified`.
   Every attempt, granted or refused, is in `audit_log`.
5. **Remove the bootstrap values** from wherever they were set and discard
   the secret. It has no further use; a second run refuses with
   `admin_exists` regardless. Confirm the API still boots — production
   boot refusal is the tripwire if the gate or secret was left behind.
6. **Sign in again** through email OTP and confirm the admin workspace is
   reachable. From here, grant further roles (including additional admins)
   only through `POST /api/v1/admin/roles/grant`, which is audited with
   the granting admin as actor.

## Recovery and limits

- **Lost the only admin's mailbox:** there is no self-service recovery, by
  design. Recovery is a host/database operator action outside this
  mechanism (for example, revoking the lost admin role directly in the
  database under change control, after which this bootstrap can run again
  because no admin exists). Treat that as a security incident: review
  `audit_log` for the period of lost control.
- The bootstrap does not verify that the operator mailbox belongs to an
  authorised person beyond mailbox control plus host access; choosing the
  mailbox is an owner decision.
- Staging and production each need their own bootstrap run with their own
  secret; never reuse the secret across environments.
