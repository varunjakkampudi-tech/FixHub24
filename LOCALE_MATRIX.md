# FixHub24 — Bilingual Locale & Key Completeness Matrix (FR-9, L10N-01 to L10N-14)

> **Correction banner — 2026-12-17.** Key-parity claims below are
> historical and technical only; native Telugu review has not happened
> and the product is not production-ready or launched (production audit
> of `main` `94d0f3d`). Do not cite this file as current readiness.
> Current honest status is
> [docs/PRODUCTION_CHECKLIST.md](docs/PRODUCTION_CHECKLIST.md), under the
> [owner production decision of 2026-12-17](docs/governance/owner-production-decision-2026-12-17.md).
> Historical content is preserved unchanged below this banner.

**Project:** FixHub24 (Viswatra)  
**Spec Reference:** `FixHub24-Product-Spec-v1.3.md` (FR-9, L10N-01 to L10N-14)  
**Languages Approved:** English (`en`), Telugu (`te`) strictly.  
**Prohibited Languages:** Hindi (`hi`) and unapproved locales are strictly excluded from the launch catalog.  
**Audit Commit:** `554fde9`  

---

## 1. Bilingual Governance & Invariants

1. **FR-9 Bilingual Boundary:** Only English and Telugu are enabled as launch locales; legacy source compatibility is described below.
2. **Key Parity Invariant:** Every key defined in the English message catalog MUST have a corresponding translation in the Telugu catalog. Zero missing keys allowed.
3. **Copy Truthfulness:** Terms regarding prices, inspection fees, and COD payments must accurately state that payments are offline cash-on-completion without misleading claims of online payment guarantees.
4. **Linguistic Review Gate:** All Telugu financial, dispute, and consent strings are marked "pending native review" for formal owner audit (BLOCKER-008).

---

## 2. Keyed catalogs checked for paired entries

Historical namespace figures at audit commit `554fde9` are not proof of current
coverage. At baseline `94d0f3d00426dc9b3870bda99c66b3f183eb9ef6`, the four
catalog objects below contained 630 nonempty English/Telugu pairs. The
localization regression verifies that both entries are nonempty and that the
Telugu entry contains Telugu script; it deliberately does not freeze the counts.

| Catalog | Observed baseline pairs |
|---|---:|
| Main messages (`locales.ts`) | 300 |
| Communications (`communications-copy.ts`) | 79 |
| Demo (`demo-copy.ts`) | 116 |
| Location (`location-copy.ts`) | 135 |
| Total checked | 630 |

This is structural evidence only. Inline strings, rendered launch-critical
journeys, placeholder semantics, and translation accuracy need separate
verification. It does not close G12 or BLOCKER-008.

---

## 3. Representative Core Terminology Mapping

| Conceptual Term | English (`en`) | Telugu (`te`) | Context / Usage |
|---|---|---|---|
| Product Name | FixHub24 | ఫిక్స్ హబ్ | Header, brand identification |
| Service | Service | సేవ | Catalog headings |
| Electrician | Electrician | ఎలక్ట్రీషియన్ | Category listing |
| Plumbing | Plumbing | ప్లంబింగ్ | Category listing |
| Air Conditioning | AC Repair & Service | ఏసీ సర్వీసింగ్ & రిపేర్లు | Category listing |
| Inspection Fee | Inspection Fee | తనిఖీ రుసుము | Price Clarity Card |
| Cash on Completion | Cash on Completion (COD) | పని పూర్తయిన తర్వాత నగదు చెల్లింపు | Payment disclosure |
| Quote | Formal Quote | సేవా అంచనా పత్రం | Quote decisioning modal |
| Matching Provider | Finding Best Provider in Tanuku | తణుకులో నిపుణుడిని వెతుకుతున్నాము | Status timeline |
| Technician En Route | Technician on the way | టెక్నీషియన్ బయలుదేరారు | Status timeline |
| Arrived at Location | Technician arrived at site | టెక్నీషియన్ మీ ఇంటికి చేరుకున్నారు | Status timeline |
| Work Completed | Service completed successfully | పని విజయవంతంగా పూర్తయింది | Status timeline |
| Support Reference | Support Reference ID | సహాయక రిఫరెన్స్ సంఖ్య | Customer support dispute |

---

## 4. Disabled Hindi and legacy compatibility

The language selector offers English and Telugu only. An unsupported global
browser preference falls back to English; an unsupported demo-persona preference
does not override the supported global preference. The preview stores the supported
effective preference back for the persona. The legacy location schema is unchanged.

Legacy location records still carry a Hindi-shaped field, and inactive Hindi
preview strings still exist in source. Their existence is not evidence of a
selectable Hindi launch locale. No server/API locale-preference contract was
identified in this scope, so the evidence makes no assertion about API behavior.

G12 native review remains blocked until the dated, versioned review required by
L10N-14 and BLOCKER-008 is recorded.
