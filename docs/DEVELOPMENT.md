# Development — BSC Peshawar E-Library

## Setup and verification

Node 22 (CI), npm and committed lockfile. Run `npm ci`, copy `.env.example` to an ignored `.env` with test Firebase and Cloudinary configuration, then `npm run dev`. Run `npm run check` for lint, unit tests, production build and build checks. CI additionally runs Chromium mobile/PWA tests, Wrangler dry-run and Firestore emulator membership tests. Review `.github/workflows/ci.yml` and `PRODUCTION_SETUP.md` for exact commands; use separate test accounts and a demo Firebase project.

## Contribution workflow

Read [AGENTS.md](../AGENTS.md), branch from current main, make a focused change, add regression tests, and review the diff before opening a PR. Report exactly what ran and what still needs manual or provider-level testing. Never use production credentials in local or CI tests.

## Project boundaries

Do not send notifications to real students during development. Do not weaken Firestore rules, expose member data, log push endpoints or tokens, bypass account approval, or bypass inventory/loan locks. Preserve PWA update recovery and push idempotency. Use `docs/PERFORMANCE_AUDIT.md`, `docs/PERFORMANCE_RESULTS.md` and `docs/PERFORMANCE_LEARNING_GUIDE.md` before performance changes.
