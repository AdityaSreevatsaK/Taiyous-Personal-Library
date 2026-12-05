# Smart Reader Formatter: experimental validation

## Research and design
- Direct speech identification without quotation marks is a distinct difficult task: https://aclanthology.org/2024.latechclfl-1.25/
- LitBank annotates direct speech (including dash conventions) separately from scare quotes and quoted titles: https://github.com/dbamman/litbank
- Quotation identification and speaker attribution are separate tasks: https://aclanthology.org/2023.acl-short.64/

Iteration 1: retain the existing quote-only baseline and introduce chapter-local structural rules.
Iteration 2: require multiple speaker labels, exclude status/metadata and actual HTML list items, treat ASCII dashes as dialogue only with attribution, and require contextual pairs instead of treating first-person narration as dialogue.
Iteration 3: evaluate conservative/balanced/aggressive evidence thresholds on original positive and negative fixtures. Evidence tiers are not calibrated probabilities. No numerical accuracy claim until independent labelled evaluation.
Iteration 4: test the actual reader and source-CFI round trips. Build a static, private-API-free preview for desktop and mobile. Open local EPUBs on the device; no network classifier or text storage.
Future: evaluate independent licensed/authorised dialogue annotations; establish precision, recall, span F1 and false-positive narrative rate separately by format. Compare with a small local classifier only if rules demonstrably miss meaningful speech. Whole-novel profiling and internal-thought inference are not implemented.

## Release gate
Feature branch only until preview build, full CI, CFI compatibility, desktop/mobile and representative reading samples pass. No private production OAuth in the preview. Default production detection remains Quotes only; smart mode is opt-in. Do not merge solely because unit tests are green. Physical device and real-book acceptance are distinct from CI; do not claim them without evidence. Keep public fixtures fictional and never upload private novel text.

Cross-platform acceptance matrix: Ubuntu Chromium, Windows Chromium, Windows Firefox and macOS WebKit, each using desktop/mobile viewport sizes and the real compiled isolated preview. The tests do not represent native iOS or Android hardware. The authored holdout logs block-level precision and recall by sensitivity, separately from exact-span tests; these metrics are synthetic only and cannot establish real-book accuracy.
