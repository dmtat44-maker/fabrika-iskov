# FI-019 V09: synthetic QA only

**Release, sale, and public routing are disabled.** This candidate does not change V01–V08 or any deployed environment.

- Losses on either route require a verified absence of prior recovery and overlap. Consumer and general routes remain distinct; partial or uncertain recovery goes to manual review.
- The consumer penalty uses the remaining cap after verified, unique prior entries within the applicable price scope. Missing or partial history, mismatched scope, duplicate evidence or overlapping periods go to manual review. For order-level scope, history can include different work items in the same order. Conservative handling sends all overlapping periods for review rather than assuming they are distinct.
- The federal five-day calendar has 2027 dates; CBR rate parsing accepts rows through 2026-12-18 and does not extrapolate past that. Calendar reference: https://mintrans.gov.ru/press-center/branch-news/9491. Rate references: https://www.cbr.ru/hd_base/KeyRate/ and https://www.cbr.ru/press/pr/?file=18122026_133000key.htm.
- Draft generation requires explicit server-side case qualification bound to template, input and request hashes. A separate internal final decision is bound to the exact rendered document hash as well. A valid final decision is never a release authorization.

## Reproduce

From `legal-assistant/`, run `node` on these scripts with Node.js 24:
- `contractor-test-v09.mjs`: 89 assertions;
- `contractor-review-test-v09.mjs`: 40 assertions;
- `contractor-calendar-test-v09.mjs`: 22 assertions;
- `contractor-gates-test-v09.mjs`: 78 assertions.

## Not verified here

Live Neon role boundaries, Render execution, actual network response via the deployed runtime, current complete statutory editions and independent V09 legal review. SQL is an undeployed QA migration, not an installed service. The operator must verify distinct real accounts, no role memberships that bridge capabilities (including default grants or schema ownership), and run negative permission tests against the isolated database before onboarding reviewers. The synthetic fixture must never be used as evidence for a real case.
