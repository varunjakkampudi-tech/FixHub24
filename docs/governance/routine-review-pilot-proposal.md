# Proposal: narrow routine review and merge pilot

**Status: PROPOSED / INERT.** This note does not amend the [current solo-maintainer policy](solo-maintainer-policy.md), change repository permissions, authorize a merge, or remove any owner or sensitive-work safeguard. [Phase review evidence rules](stage-gate-policy.md), authorized work scope and all rollout gates remain in force. While this note is inert, use the current procedure.

## Why propose this

The owner's latest direction is to avoid repeated human review for genuinely routine work. That may save time for explanatory docs and isolated evidence tests. It does not mean a general delegation was an exact-head human inspection, and it does not make having a GitHub merge button sufficient. At the 2026-12-09 reference snapshot, draft PRs had no recorded reviews. A read-only REST query found no effective branch rules and classic branch protection reported no protection; those observations are not standing authority or guarantees for a later run. This proposal requests no settings changes and cannot reduce effective review or CI enforcement.

## Proposed scope after legitimate adoption only

A routine merge could be delegated to the assistant **only when every condition holds**:

- The owner-approved task already covers the precise repository work. The diff is limited to explanatory or tutorial documentation, or isolated tests using synthetic fixtures/mocks under an existing approved suite. Reasonable examples: a link correction under a reader guide or an assertion-only regression in an existing suite using fictional records and no wider permissions.
- No operational/runtime behavior, test-runner authority, dependency, deployment, config, migration, policy, secret handling, third-party access, scheduling, production data, real payment, authentication/authorization, or irreversible action changes. A change to documentation or tests is excluded if its effect is a new security/compliance decision, broadened permissions, test weakening, or an unsafe operational instruction. A local-demo runtime change is not eligible just because it is local.
- No branch protection, CI, status, environment, review requirement, owner approval, phase mark, or production rollout is bypassed. If scope or risk is ambiguous, stop and apply the existing human review path. No assistant impersonation, fabricated approval or self-approval through an owner's identity.

## Exact-head verification, limited rollout and revert

1. Limit the initial pilot to the first three independently scoped eligible changes, each in its own normal PR. Record current base/head SHAs, complete changed-file list, risk classification, before/after behavior, and eligible-scope rationale. Mixed diffs must be split or returned to the human route.
2. Run the relevant exact-head local checks and preserve required hosted workflow results on that head. Recheck live branch/rules enforcement and the intended base before merge. Record an adversarial technical review as **AI review**, not human inspection. Never mark another person's approval or waive a required review. Missing tests, failing/uncertain CI, unresolved findings, or stale head/base stop the merge.
3. If the adopted policy and effective GitHub controls both permit it, merge through the ordinary PR workflow only, binding to the reviewed head SHA. No force push, direct write to main, elevation, action-based impersonation, required-review waiver, or disabling checks. Do not mark a draft ready simply to bypass any required gate; make it ready only after exact-head checks and the delegated scope are recorded.
4. Verify the published main SHA and post-merge required CI; record the result in the review record. If checks fail, scope drifts, evidence is missing, policy is disputed or a regression escapes, pause remaining delegated merges immediately. Revert through the normal reviewed PR process to the known good baseline if needed; no history rewrite or emergency authority is created here. Reconcile with the owner before restarting.
5. After three changes, stop the pilot and report the evidence and any issues. Expansion requires a separate explicit owner decision recorded under the governing process; absence of objections is not approval.

## Three different decisions

| Decision | Required before action |
| --- | --- |
| Adopt this governance change | This draft is not a rule. To adopt it, prepare the operative policy amendment for explicit one-time owner disposition on its exact revision, preserve equivalent sensitive-work protections, run actual required checks, and publish it through the **existing** human-accountable workflow. Verify the active wording on main and any effective GitHub controls before using it. Merging this proposal text alone does not activate anything. |
| Merge a future routine change | Only after valid adoption, confirm every condition in the narrow eligibility list and exact-head process. Routine ownership does not carry over from a prior head; no automatic retroactive treatment of the open queue. |
| Change sensitive behavior or launch | Excluded. Keep substantive competent independent assurance for sensitive areas, the actual field/operational/staging/provider gates as applicable, and the separate explicit human production GO. This pilot cannot declare readiness or authorize production. |

If the approved workflow and GitHub's live enforcement disagree, the stricter controls govern. Do not change settings to make the pilot work; make a separate proposal through normal approval instead.
