# AI agent and contributor guide — BSC Peshawar E-Library

## Start here

- **Purpose:** Physical book borrowing and catalog discovery for BSC Peshawar students, with approved membership, staff circulation, administrative oversight, and PWA alerts. No online payment or checkout.
- **Current state:** Production-oriented installable library portal. Current main includes performance optimization and the student issue-push repair (merged PR #22). Deployed behavior must be verified separately.
- **Source baseline:** inspected `main` commit `dab32d9522a34e5717346d15afa5787934d88589` on 2027-01-02. This is a documentation snapshot, not a new runtime or deployment verification.
- Read [README.md](README.md) and the relevant guides below. Current checked-in code, configuration and tests take precedence over stale prose. Distinguish shipped, reported, planned and verified behavior.

## Engineering context

React 19/Vite with React Router, Firebase Authentication and Cloud Firestore, Cloudinary cover uploads, Cloudflare Pages Functions, a scheduled Cloudflare Worker and a PWA service worker. `src/App.jsx` defines application routes; `src/context/` manages auth/catalog/session state; `src/pages/` and `src/components/` present the UI; `src/services/` owns Firestore operations; `src/lib/` contains validation, indexing, pagination, cache/deduplication and domain helpers. `src/pwa/` owns installation, push and offline behavior; `functions/api/` and `functions/lib/` handle sensitive actions and notifications. `scripts/library-worker.mjs` provides scheduled recovery.

## Non-negotiable project boundaries

Do not send notifications to real students during development. Do not weaken Firestore rules, expose member data, log push endpoints or tokens, bypass account approval, or bypass inventory/loan locks. Preserve PWA update recovery and push idempotency. Use `docs/PERFORMANCE_AUDIT.md`, `docs/PERFORMANCE_RESULTS.md` and `docs/PERFORMANCE_LEARNING_GUIDE.md` before performance changes.

## Working agreement

1. Inspect the existing implementation and nearest applicable instructions before proposing changes. Ask for missing requirements or provider configuration rather than guessing. Keep changes focused and backward compatible.
2. Create a feature/fix/docs branch from the current default branch; do not force-push, rewrite history, discard user changes, or modify production configuration without authorization.
3. Preserve the lockfile, conventions and existing architecture; use the current manifest/configuration rather than assumed SDK or dependency versions. Do not add paid services without discussing cost first.
4. Never commit credentials, private data, signing keys, raw production records, provider tokens or populated environment files. Use placeholders in examples.
5. Run the relevant lint, test, build and integration checks. Add regression tests for changed behavior. Report commands/results and untested acceptance steps honestly; do not claim a live deployment was verified by local tests.
6. Open a focused pull request. Review the diff and available CI checks before merge; do not bypass failing checks. Explicitly seek approval for destructive operations, database migrations in production, payments, provider-account changes or production DNS changes.
7. Update docs when behavior, schema, environment setup or deployment changes. Preserve roadmap and known-issue status and distinguish proposed work from implemented work. Explain engineering choices, tradeoffs and why commands are used when the owner requests learning guidance.

## Documentation map

- [Architecture](docs/ARCHITECTURE.md)
- [Database and persistence](docs/DATABASE.md)
- [Development and verification](docs/DEVELOPMENT.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Roadmap](docs/ROADMAP.md)
- [Known issues](docs/KNOWN_ISSUES.md)
- [Environment variable template](.env.example)
- [PRODUCTION_SETUP.md](PRODUCTION_SETUP.md)
- [docs/PERFORMANCE_AUDIT.md](docs/PERFORMANCE_AUDIT.md)
- [docs/PERFORMANCE_RESULTS.md](docs/PERFORMANCE_RESULTS.md)
- [docs/PERFORMANCE_LEARNING_GUIDE.md](docs/PERFORMANCE_LEARNING_GUIDE.md)
- [firestore.rules](firestore.rules)
- [firestore.indexes.json](firestore.indexes.json)
- [src/pwa/pushApi.js](src/pwa/pushApi.js)
- [functions/api/notifications/push.js](functions/api/notifications/push.js)

## Local verification

Node 22 (CI), npm and committed lockfile. Run `npm ci`, copy `.env.example` to an ignored `.env` with test Firebase and Cloudinary configuration, then `npm run dev`. Run `npm run check` for lint, unit tests, production build and build checks. CI additionally runs Chromium mobile/PWA tests, Wrangler dry-run and Firestore emulator membership tests. Review `.github/workflows/ci.yml` and `PRODUCTION_SETUP.md` for exact commands; use separate test accounts and a demo Firebase project.
