# Reproducing the isolated measurements

No production credentials or records are required. These scripts refuse a non-loopback Firestore emulator and use a dedicated `demo-bsc-performance` project.

Install regular dependencies (`npm ci`), the test-only tools (same pinned versions as Library CI), Java 21, and Chromium:

```sh
npm install --no-save --package-lock=false firebase-tools@14.27.0 @firebase/rules-unit-testing@5.0.0 playwright@1.62.0
npx --no-install playwright install chromium
git worktree add --detach ../bsc-before 7f0b29b
(cd ../bsc-before && npm ci)
```

The benchmark seeds incrementally up to 10,000 deterministic records with duplicate sort values. Firestore's local emulator implements queries and rules, but does not enforce production composite index availability or charge billed reads.

```sh
npx --no-install firebase emulators:exec --only firestore --project demo-bsc-performance "node tests/performance/emulator.mjs"

BSC_BASELINE_DIR="$(cd ../bsc-before && pwd)" BSC_PERF_COVERS=1 \
 npx --no-install firebase emulators:exec --only firestore --project demo-bsc-performance "node tests/performance/emulator.mjs"

BSC_BASELINE_DIR="$(cd ../bsc-before && pwd)" \
 npx --no-install firebase emulators:exec --only firestore --project demo-bsc-performance "node tests/performance/circulation.mjs"

(cd ../bsc-before && npm run build)
npm run build
node tests/performance/bundles.mjs ../bsc-before/dist dist
```

Use `BSC_PERF_SIZES=500,1000` for a smaller run. `BSC_BROWSER_SKIP_BASELINE_AT=10000` skips the known timeout in the baseline browser at that size. The browser fixture builds both actual React versions with an emulator-only login, generated cover fixtures and a fresh context per measurement. It measures wall-clock from navigation to the first card, time to 48 visible cards, full search for the last title, first cover decode, browser JS heap and cumulative script/layout time (CDP). It runs category and availability checks after the optimized search. It does not emulate production latency, Firebase Authentication network time or service-worker cold caching; those are tested separately in normal CI.

The circulation harness loads the actual service modules from both working trees and substitutes only the Firebase connection and mock authenticated identity. Notifications use no production endpoint. It creates three disposable request/issue/update/return sequences per variant. Median timing helps reduce cold start effects, but timings vary by load and connection. The benchmark is not a CI performance threshold. Its assertions verify records, inventory, cursor order, deduplication and live updates. Use the current source tree for the after measurement and retain the previous checkout for a reproducible baseline.
