# Architecture — BSC Peshawar E-Library

## Purpose

Physical book borrowing and catalog discovery for BSC Peshawar students, with approved membership, staff circulation, administrative oversight, and PWA alerts. No online payment or checkout.

## Current state

Production-oriented installable library portal. Current main includes performance optimization and the student issue-push repair (merged PR #22). Deployed behavior must be verified separately.

## Implementation map and data flow

React 19/Vite with React Router, Firebase Authentication and Cloud Firestore, Cloudinary cover uploads, Cloudflare Pages Functions, a scheduled Cloudflare Worker and a PWA service worker. `src/App.jsx` defines application routes; `src/context/` manages auth/catalog/session state; `src/pages/` and `src/components/` present the UI; `src/services/` owns Firestore operations; `src/lib/` contains validation, indexing, pagination, cache/deduplication and domain helpers. `src/pwa/` owns installation, push and offline behavior; `functions/api/` and `functions/lib/` handle sensitive actions and notifications. `scripts/library-worker.mjs` provides scheduled recovery.

## Design boundaries

Do not send notifications to real students during development. Do not weaken Firestore rules, expose member data, log push endpoints or tokens, bypass account approval, or bypass inventory/loan locks. Preserve PWA update recovery and push idempotency. Use `docs/PERFORMANCE_AUDIT.md`, `docs/PERFORMANCE_RESULTS.md` and `docs/PERFORMANCE_LEARNING_GUIDE.md` before performance changes.

## Sources

See [AGENTS.md](../AGENTS.md) and the linked repository references. This describes the inspected source baseline, not production verification.
