# Security policy

FixHub24 is a pre-launch proprietary product (see [LICENSE](LICENSE)).
This repository contains application code (web app in `src/`, Express API
in `api/`) and documentation. The service is **not live**; there is no
production security posture, certification, response-time guarantee or
bounty program yet. Security claims require implementation and test
evidence and must not be inferred from this policy or from green CI.

## Reporting a vulnerability

Use this repository's GitHub **Security** tab and its **private
vulnerability reporting** feature. That is the security contact for this
project; no security email address is published, and none should be
assumed.

- Do not report potential vulnerabilities in public issues, pull requests
  or discussions.
- Do not commit sensitive proof-of-concept data, secrets or personal data
  publicly.
- If private vulnerability reporting appears unavailable, contact the
  repository owner through GitHub without disclosing details publicly,
  and wait for a private channel. (Enablement of private reporting is
  a GitHub setting and is not verified from inside this repository;
  see SEC-05 in the production checklist.)

Please include the affected path or feature, impact, reproduction steps
with synthetic data only, and a safe way to coordinate remediation. Do not
access, modify, or disclose other users' data, and do not test against
any hosted environment without explicit written authorisation.

## Scope

In scope: this repository's code and configuration, including the
demo fixture build (which must never be mistaken for, or connected to,
production data). Out of scope: third-party services, social
engineering, and denial-of-service testing. There are no supported
released versions yet; fixes land on `develop` and reach `main` only
when ready and verified.
Reports are reviewed by the repository owner. Coordinated disclosure is
expected: please allow reasonable time for a fix before any public
disclosure.

## Handling secrets

- Never commit secret values. `.env.example` lists variable names with
  placeholders only.
- The optional `/metrics` endpoint is token-gated and disabled when
  unconfigured; treat its token like any other secret and never publish
  a metrics URL with credentials.
- If a secret is ever committed or exposed, treat it as compromised:
  rotate it, invalidate affected sessions, and record the incident
  without writing the value anywhere.
