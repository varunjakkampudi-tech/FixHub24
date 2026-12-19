# FixHub24 — launch execution packs

Execution-ready preparation for every external launch item, prepared
2026-12-18 under the owner's decision delegation. These packs remove
internal preparation as a blocker: each external step can now be
executed in order without further design work. They do **not** close
any external blocker — spending, legal acceptance, real merchant
facts, provider activation, staffing and final GO remain surface-only
owner actions, named exactly in each pack.

Parent register: [launch readiness pack](../launch-readiness-pack.md)
(D-01–D-14). Status register:
[PRODUCTION_CHECKLIST.md](../PRODUCTION_CHECKLIST.md).

| Pack                                               | Covers                                                                                                                                                    | Decision   | Surface-only remainder                                                                                 |
| -------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------- | ------------------------------------------------------------------------------------------------------ |
| [Legal / GST](legal-gst-pack.md)                   | Proprietor-first launch entity, GST planned for all owner's businesses (register before/at launch per CA; no GSTIN claimed), publish-ready policy drafts (owner self-approval pending; not reviewed by licensed counsel), placeholder list | D-04       | Fill placeholders, owner self-approval of drafts; CA fixes GST timing/mechanics; optional counsel review |
| [Legal self-approval](legal-self-approval-pack.md) | All 17 placeholders across Terms/Privacy/Cancellation/Refund/Merchant EN+TE with exact fill instructions, approval record template, checklist; no fake GST/name/address | D-04 | Owner fills facts, decides policy periods, signs approval record |
| [Merchant onboarding](merchant-onboarding-pack.md) | Hired-sales-person field model (daily targets, training outline, Varun+Muse quality checks), Tanuku outreach EN/TE, field kit/visit flow, KYC, proprietor-draft agreement + TE summary, pricing template, technician verification, recruitment tracker | D-05, D-06 | Owner hires/pays sales person, self-approval of draft, real KYC/prices, admin verification |
| [Resend](resend-pack.md)                           | Sender decision, SPF/DKIM/DMARC templates, template inventory, live-send test                                                                             | D-07       | Domain purchase deferred until all projects done (below), then DNS verification, live send (API key already created, personal Gmail account) |
| [WhatsApp / Twilio](whatsapp-twilio-pack.md)       | Template catalogue EN/TE, consent flow, budget framework, phase-2 activation                                                                              | D-08       | Twilio/Meta account, sender, budget cap, template approval                                             |
| [Hosting / staging](hosting-staging-pack.md)       | VPS sizing, cost framework, deployment sequence, secrets checklist, drill order, rollback/backup                                                          | D-09       | Deferred until all projects 100% deployment-ready; then domain/VPS spend, TLS, secrets, drills         |
| [Pilot](pilot-pack.md)                             | Week-by-week plan, household recruitment EN/TE, metrics dashboard spec, go/no-go                                                                          | D-13       | Participants, pilot start, go/no-go                                                                    |
| [Support](support-pack.md)                         | Varun + Muse model, EN/TE macros, escalation + owner-only authority                                                                                       | D-10       | Varun confirms 07:00–21:00 cover; publish SLA only when staffed                                        |

## Status snapshot (2026-12-18)

| Item          | Status                                                                                                                                                                                               |
| ------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Domain        | **Purchase deferred until ALL projects are done** (owner decision 2026-12-18) — no domain bought for FixHub24 before then; Resend domain verification, DNS and live send wait for the domain |
| Resend        | API key created in the owner's personal Gmail account (global account; key value never in repo/chat); no domain verification or live send until the domain is bought (deferred, above) |
| Hosting / VPS | Deferred until **all** projects are 100% deployment-ready; no VPS provisioned, no spend                                                                                                              |
| Merchant pack | Hired-sales-person model decided 2026-12-18 (owner hires/pays; no person/salary recorded); ready for Tanuku field work once hired and trained; proprietor draft pending owner self-approval; zero verified merchants/technicians claimed |
| GST           | Planned for all owner's businesses (owner decision 2026-12-18); register before/at launch per CA; no GSTIN claimed or invented |
| Support pack  | Varun + Muse model decided; SLA publish only when Varun staffs 07:00–21:00 IST                                                                                                                       |

Rules for every pack: no invented prices, merchants, legal details or
provider figures; figures that must be verified are marked verify;
secrets by key name only, never values; filled KYC/tracker/staffing
documents stay outside this public repository.
