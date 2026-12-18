# Runbook — retention and erasure executor

Operator procedure for `api/retention.ts` (CLI: `api/run-retention.ts`,
tests: `api/test/retention-executor.test.ts`). It deletes expired
operational rows and executes account-deletion erasure requests.

## Policy status — read this first

**No retention policy is approved yet.** Legal basis, retention/hold
periods, backup handling, and response deadlines are open external
decisions (see [privacy rights flow](../flows/privacy-rights.md)). This
executor therefore:

- invents no periods — every period must be supplied through the
  environment from the approved policy document, and a missing period
  refuses the run, including dry-run, so counts are never produced against
  made-up numbers;
- defaults to **dry-run** (counts only), which is available before approval
  so the policy decision can use real volumes;
- refuses **execute** mode unless
  `FIXHUB24_RETENTION_POLICY_APPROVED=true` and
  `FIXHUB24_RETENTION_POLICY_VERSION` record an approval **and** the
  `--confirm-policy-version` argument matches that version exactly.

Setting the approval flag without a real legal/owner approval is an
operator policy violation. Code cannot detect it; the flag is a record of
the decision, not the decision. Do not enable execute mode until the
approved policy exists and names the version and every period below.

## What execute does

Category deletes (batched, `--limit` rows per category per run; rerun to
drain a backlog):

| Category           | Rows deleted                                                                 |
| ------------------ | ---------------------------------------------------------------------------- |
| `loginChallenges`  | `email_login_challenge` past expiry by the period                            |
| `sessions`         | `identity_session` revoked/expired past the period                           |
| `idempotencyRecords` | `request_idempotency` older than the period                                |
| `outboxRows`       | `transactional_outbox` with `status='sent'` processed past the period        |
| `notifications`    | `user_notification` older than the period                                    |

Pending/processing/failed outbox rows are never deleted here — they are
operations-investigation material regardless of age. A live login
challenge or session can never match its cutoff.

Account erasure: open `account_deletion` privacy requests older than the
grace period are processed one subject per transaction, re-checked under
lock immediately before erasure. Personal data is deleted (sessions,
roles, WhatsApp contact/consent, notifications, preferences, idempotency
records, login challenges, unreferenced addresses) or anonymised in place
(identity email/name, referenced addresses, booking/dispute/support/
review/application free text, technician invites). The identity row
itself is anonymised, not deleted: `RESTRICT` foreign keys from booking,
payment, invoice, audit, and privacy-request records make hard deletion
impossible without destroying transaction history. Those transaction
records (amounts, statuses, invoice numbers, review ratings) are retained
with personal text scrubbed. The request is completed with
`policy_version` recorded, an `privacy.erasure_completed` audit row is
written per subject, and one `retention.run_completed` summary audit row
(counts only) closes the run.

### Skipped, never partially erased

A candidate is skipped and counted, with the request left open, when any
of these holds — checked at scan time and again under lock at erasure
time:

- `legal_hold` — an active `privacy_legal_hold` row exists (below);
- `non_customer_account` — merchant/technician profile or any
  non-`customer` role (staff/merchant erasure goes through the
  privacy-support process, matching the deletion endpoint's rule);
- `active_booking`, `open_dispute`, `open_support_ticket`;
- `subject_not_deletion_pending` — subject status is neither
  `deletion_pending` nor already `deleted` (manual review).

### Deliberately out of scope

- `audit_log` rows are never deleted by this executor; audit
  retention/archival needs its own approved process.
- Backups, provider-side copies (Resend/Twilio), application logs, and
  analytics exports are not touched. The approved policy must cover their
  expiry separately; until it does, erasure here is **database erasure
  only** and must not be described to a requester as complete deletion
  everywhere.
- Support-ticket responses and dispute resolutions are scrubbed to a
  placeholder, but any personal data quoted into other records outside
  the tables above (for example a merchant's own notes) is not reachable
  by this executor.

## Legal holds

Migration `013_privacy_legal_hold.sql` adds `privacy_legal_hold`. Placing
or releasing a hold is a legal/operator decision recorded by a deliberate
database action under change control — there is no API for it yet.
`reason_code` is a short machine-readable code, never free-text case
detail. Example shape (fill in real ids under change control; `placed_by`
is the acting admin's subject id):

```sql
INSERT INTO privacy_legal_hold (id, subject_id, reason_code, placed_by)
VALUES (gen_random_uuid(), '<subject-id>', 'dispute-investigation', '<admin-subject-id>');

-- Release:
UPDATE privacy_legal_hold
SET released_at = clock_timestamp(), released_by = '<admin-subject-id>'
WHERE id = '<hold-id>' AND released_at IS NULL;
```

While a hold is active the executor skips the subject entirely and the
privacy request stays open. Review active holds on the policy's schedule;
a forgotten hold silently blocks erasure forever, which the dry-run
`blocked.legal_hold` count makes visible.

## Configuration

Periods (days, integers; no defaults — set every one from the approved
policy) and the approval gate, documented in `.env.example`:

```bash
FIXHUB24_RETENTION_POLICY_APPROVED=false   # true only after real approval
FIXHUB24_RETENTION_POLICY_VERSION=         # e.g. privacy-2027-01
FIXHUB24_RETENTION_LOGIN_CHALLENGE_DAYS=
FIXHUB24_RETENTION_SESSION_DAYS=
FIXHUB24_RETENTION_IDEMPOTENCY_DAYS=
FIXHUB24_RETENTION_OUTBOX_DAYS=
FIXHUB24_RETENTION_NOTIFICATION_DAYS=
FIXHUB24_RETENTION_ERASURE_GRACE_DAYS=     # 0-365; others 1-3650
```

API boot also validates the gate: approval without a version refuses to
boot, so a half-recorded approval cannot sit unnoticed.

## Procedure

1. Apply migrations (including `013`) and take a verified backup before
   the first execute run against any populated database; see
   [deployment](deployment.md) and [backup and restore](backup-restore.md).
   Erasure is irreversible — the backup is the only recovery path, and its
   own retention must be covered by the policy.
2. Build: `npm run build:api`.
3. Dry-run and review the JSON counts (this is also the pre-approval
   volume report):

   ```bash
   node dist-api/run-retention.js            # --dry-run is the default
   ```

   Check `categories.*.eligible`, `erasure.eligible`, every
   `erasure.blocked.*` reason, and `erasure.truncated` (candidates beyond
   `--limit`, default 100, max 1000 — raise the limit or rerun).
4. Execute only with the approved policy in place:

   ```bash
   node dist-api/run-retention.js --execute \
     --confirm-policy-version <approved policy version>
   ```

   (`npm run retention:run -- --execute --confirm-policy-version <version>`
   is the same entrypoint.) Output is counts only — no subject ids, email
   addresses, or personal text. Record the report (including `runId`)
   with the change record.
5. Rerun dry-run to confirm eligible counts drained to zero (or to the
   expected blocked remainder) and review blocked reasons with
   support/legal. Blocked requests need human resolution; the executor
   will keep reporting them.
6. Scheduling: only after approval, run execute on the policy's cadence
   (for example a daily cron/systemd timer on the host). Runs are
   serialised by an advisory lock and safe to rerun; a failed subject
   transaction rolls back alone and is retried next run. Alert on non-zero
   exit and on `blocked.legal_hold` growth.

## Honest limits

- Mocked-pool unit tests prove the SQL issued and the gating/classification
  logic; they do not prove PostgreSQL constraint behaviour. Before first
  production execute, rehearse on staging with realistic data, including a
  held subject, an active booking, and a referenced address.
- Erasure completion in the database does not confirm deletion from
  backups or providers (above). Requester communication must match what
  the approved policy actually covers.
- The grace period and every category period are policy inputs. If the
  approved policy sets a period this executor cannot express (per-status
  or per-jurisdiction rules, archival instead of deletion), that is new
  work, not a configuration change.
