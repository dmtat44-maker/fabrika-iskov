# FI-019: 2027 calendar candidate

Technical QA only; not a legal approval or a deployable release.

- Federal five-day calendar through 2027-12-31. The working Saturday 2027-02-20 and transferred days off follow decree 1187. See the [Russian Ministry of Transport notice](https://mintrans.gov.ru/press-center/branch-news/9491).
- Unsupported schedules and deadlines crossing into 2028 still go to manual review. Rate data and qualification checks are unchanged.
- Synthetic example: receipt 2026-12-22, a ten-day calendar period, moved due date 2027-01-11, overdue from 2027-01-12. No late sanction before then.
- Run `node legal-assistant/contractor-calendar-2027-test.mjs` with Node 24, then the existing V08 suites. The branch workflow runs these on a standard Ubuntu runner, with no deploy steps, secrets, or live test data.
