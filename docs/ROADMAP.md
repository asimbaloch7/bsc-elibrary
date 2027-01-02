# Roadmap — BSC Peshawar E-Library

Current status: Production-oriented installable library portal. Current main includes performance optimization and the student issue-push repair (merged PR #22). Deployed behavior must be verified separately.

These are proposed next steps/acceptance gates, not completed work or authorization to perform them. Confirm priorities with the owner before implementation.

1. Confirm request → secretary device push and issue → student device push on two staging phones, including direct issue and closed app.
2. Verify mobile responsiveness, installed PWA refresh, sign-out/re-enrollment and low-bandwidth behavior.
3. Monitor read counts and latency; preserve cursor pagination, database indexes, lazy cover loading, caching, hash-map lookup and request/listener deduplication already represented in performance docs.
4. Keep membership approvals, book availability, issuance and admin record reset protected with coverage. Prioritize regressions over new features.

Update this file when scope, priority or completion changes; link PRs/tests when marking a milestone complete.
