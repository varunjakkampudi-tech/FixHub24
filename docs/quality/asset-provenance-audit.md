# Asset provenance and labelling audit

Phase 10A, 2026-12-18; **closed 2026-12-18 under decision delegation**:
the five rights-uncertain source photographs were replaced with images
generated for this project (hero + four service photos, derivatives
regenerated at identical sizes) and unreferenced
`docs/design/home-preview.png` was removed. BRD-03 is PASS. Policy:
only generated, owned, or licence-recorded imagery, labelled
illustrative, never a real-person claim; real merchant photos only
with written consent.

## Product photography (`src/assets/`)

| Asset                                                                                                            | Used where                                      | Origin evidence                                                                                                                     | Labelling                                                                                            |
| ---------------------------------------------------------------------------------------------------------------- | ----------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `fixhub24-technician.jpg` + `-640/-960/-1024/-1280.webp` derivatives                                             | Home hero, README hero                          | Generated for this project 2026-12-18 (decision delegation D-03), replacing rights-uncertain photo; derivatives regenerated in-repo | Illustrative SAMPLE; does not depict a real FixHub24 merchant or technician                          |
| `svc-ac.jpg`, `svc-appliance.jpg`, `svc-electrician.jpg`, `svc-plumbing.jpg` + `.webp`/`-thumb.webp` derivatives | Service category photos via `service-photos.ts` | Generated for this project 2026-12-18 (D-03), replacing rights-uncertain photos; derivatives regenerated in-repo                    | UI note `photosIllustrative`: "Photos are illustrative — not real FixHub24 professionals." (EN + TE) |

Verdict (2026-12-18): replaced with project-generated images;
labelling stays honest (illustrative, not real FixHub24 people).

## Icons and favicon (`public/`)

| Asset                                                   | Origin evidence                                                                                   | Labelling                                                                                   |
| ------------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| `favicon.svg`                                           | Simple locally-authored vector (house outline, current-identity colours), tracked since `94d0f3d` | Current identity only — explicitly not a permanent logo (BRD-01/BRD-02).                    |
| `icon-192.png`, `icon-512.png`, `icon-maskable-512.png` | Added 2026-12-17 with the PWA manifest work (`1843784`)                                           | PWA install icons under the current identity; replace when D-02 brand identity is approved. |

## Documentation imagery (`docs/`)

| Asset                                                                                        | Origin evidence                                                                                                      | Labelling                                                                                                  |
| -------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------- |
| `docs/images/*.png` (24 screenshots: every route group desktop/mobile + booking mobile + home tablet) | Captured from the demo/fixture build, refreshed 2026-12-19 (screenshot tooling in `scripts/capture-screenshots.mjs`) | README alt text marks every one "demo"; data shown is fictional demo data, never real customers/merchants. |
| `docs/design/concept-board.svg` + `concept-board.png`                                        | Locally authored vector + local render; hashes and limitations recorded in `docs/design/asset-provenance.json`       | Proposal only, owner approval pending; not a logo, not production UI.                                      |

## Fonts

| Asset                                                                                                                                   | Origin evidence                                                                                                                             | Labelling                                                                           |
| --------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| `@fontsource-variable/manrope`, `@fontsource-variable/noto-sans-telugu`, `@fontsource-variable/noto-sans-devanagari` (npm dependencies) | Fontsource packages; Noto Sans Telugu is SIL OFL 1.1 (licence source pinned in `docs/design/asset-provenance.json` for the design proposal) | Current-identity typography; final typography is part of D-02.                      |
| `src/assets/fonts/noto-sans-telugu-telugu-400-800.woff2`                                                                                | Subset/instanced in-repo from the Fontsource variable font; method + OFL note recorded in `src/styles.css`                                  | Keep the OFL notice with the font if it is ever redistributed outside this product. |

## Open items (external, not closable by docs)

None for image rights. Brand wordmark/tagline decided 2026-12-18
(D-02); domain purchase is a spend blocker.
