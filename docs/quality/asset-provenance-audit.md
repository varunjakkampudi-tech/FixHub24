# Asset provenance and labelling audit

Phase 10A, 2026-12-18 (docs only, no visual change). Closes the
internal part of production-checklist row BRD-03: every tracked image
and font asset is inventoried below with its origin evidence and its
labelling. One external remainder stays open — the rights/licence of
the five source photographs is not recorded anywhere in the repo, so
BRD-03 stays PARTIAL until the owner confirms rights or approves
replacement (launch pack item D-03). Nothing in this audit claims a
licence that is not evidenced.

## Product photography (`src/assets/`)

| Asset                                                                                                                | Used where                                                            | Origin evidence                                                                                                                                                                                                                    | Labelling                                                                                                                                                   |
| -------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `fixhub24-technician.jpg` + `-640/-960/-1024/-1280.webp` derivatives                                                 | Home hero (`src/features/fixhub24/home.tsx`), README hero             | JPG present since the earliest tracked commit (`94d0f3d`, 2026-12-06); WebP derivatives generated in-repo 2026-12-17 (phase 5 performance work). No source/licence record.                                                         | README: "illustrative SAMPLE … does not depict a real FixHub24 merchant or technician". Home alt text describes a generic technician, no real-person claim. |
| `svc-ac.jpg`, `svc-appliance.jpg`, `svc-electrician.jpg`, `svc-plumbing.jpg` + `.webp` and `-thumb.webp` derivatives | Service category photos via `src/features/fixhub24/service-photos.ts` | JPGs pre-existing in repo (same early history); WebP/thumb derivatives generated in-repo 2026-12-17. No source/licence record. Code comment in `service-photos.ts`: "Generated SAMPLE photos — never real FixHub24 professionals." | UI caption/note from locale key `photosIllustrative`: "Photos are illustrative — not real FixHub24 professionals." (EN + TE, parity-tested).                |

Verdict: labelling is honest everywhere these photos render; rights
are unverified. Do not present any of them as real FixHub24 people,
and do not launch publicly on them until D-03 is resolved.

## Icons and favicon (`public/`)

| Asset                                                   | Origin evidence                                                                                   | Labelling                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `favicon.svg`                                           | Simple locally-authored vector (house outline, current-identity colours), tracked since `94d0f3d` | Current identity only — explicitly not a permanent logo (BRD-01/BRD-02).                    |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Added 2026-12-17 with the PWA manifest work (`1843784`)                                           | PWA install icons under the current identity; replace when D-02 brand identity is approved. |

## Documentation imagery (`docs/`)

| Asset                                                                                        | Origin evidence                                                                                                      | Labelling                                                                                                                    |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `docs/images/*.png` (6 screenshots: home desktop/mobile, services, booking, merchant, admin) | Captured from the demo/fixture build 2026-12-17 (`15702c7`, screenshot tooling in `scripts/capture-screenshots.mjs`) | README alt text marks every one "demo"; data shown is fictional demo data, never real customers/merchants.                   |
| `docs/design/concept-board.svg` + `concept-board.png`                                        | Locally authored vector + local render; hashes and limitations recorded in `docs/design/asset-provenance.json`       | Proposal only, owner approval pending; not a logo, not production UI.                                                        |
| `docs/design/home-preview.png`                                                               | Tracked since `27c3aee`; not referenced by any current document                                                      | Unreferenced preview image. Candidate for removal in a cleanup pass, or label it if it is ever linked. No provenance record. |

## Fonts

| Asset                                                                                                                                   | Origin evidence                                                                                                                             | Labelling                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `@fontsource-variable/manrope`, `@fontsource-variable/noto-sans-telugu`, `@fontsource-variable/noto-sans-devanagari` (npm dependencies) | Fontsource packages; Noto Sans Telugu is SIL OFL 1.1 (licence source pinned in `docs/design/asset-provenance.json` for the design proposal) | Current-identity typography; final typography is part of D-02.                      |
| `src/assets/fonts/noto-sans-telugu-telugu-400-800.woff2`                                                                                | Subset/instanced in-repo from the Fontsource variable font; method + OFL note recorded in `src/styles.css`                                  | Keep the OFL notice with the font if it is ever redistributed outside this product. |

## Open items (external, not closable by docs)

1. Rights/licence confirmation or replacement for the five source
   JPGs — owner, launch pack D-03. This is the only thing keeping
   BRD-03 at PARTIAL.
2. Permanent logo/identity assets — owner approval, D-02 (BRD-01).
3. `docs/design/home-preview.png` provenance or removal — small
   cleanup decision; unreferenced today, so no user-facing risk.
