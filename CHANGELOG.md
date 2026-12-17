# Change history

## Unreleased · 17 December 2026

- Separated local sample API routers and browser fixture tests from the production configuration. Production traffic remains blocked without approval.
- Added checks for offer expiry, location ranking, cancellation and review retries, technician progress, booking references and localization.
- Added disposable database, logging, process lifecycle and readiness checks. Bundled the UI fonts locally.
- Updated Vite and the dependency lockfile. Added development branch checks and a [release register](PRODUCTION_READINESS_CHECKLIST.md).

Existing browser surfaces still present fictional data. No release has been approved.
