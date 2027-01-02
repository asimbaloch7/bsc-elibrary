# Measured performance results

Baseline main commit `7f0b29b` versus feature branch. Local Firestore emulator, generated records, Chromium headless and Node 24.24.0. No production data, deployment, credentials or external notifications. [Raw samples](performance-results.json) and [reproduction guide](../tests/performance/README.md).

## Documents returned by two catalogue queries

| Books | Old preview + full | New two cursor pages | Reduction | First old/new ms | More old/new ms |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 500 | 533 | 50 | 90.6% | 717.68 / 60.90 | 452.01 / 71.45 |
| 1,000 | 1,033 | 50 | 95.2% | 633.17 / 94.00 | 342.77 / 111.01 |
| 5,000 | 5,033 | 50 | 99.0% | 89.74 / 285.03 | 1054.89 / 298.55 |
| 10,000 | 10,033 | 50 | 99.5% | 806.65 / 716.22 | 2695.74 / 843.56 |

Counts are returned documents from actual SDK getDocsFromServer queries using the old and new query shapes (including one look-ahead per page). They are not billed reads, packet counts, or security-rule charges. Old queries ran before new; cache warmth and emulator startup/load can skew elapsed times. First-page timing did not always improve.

## Actual React browser measurements

| Books | Version | First visible card ms | Next 24 ms | Complete last-title search ms | JS heap after 48 cards MB | First decoded cover ms |
| ---: | --- | ---: | ---: | ---: | ---: | ---: |
| 500 | before | 1381 | 1869 | 224 | 10.08 | 1623 |
| 500 | after | 792 | 216 | 1184 | 8.23 | 920 |
| 1,000 | before | 1157 | 941 | 62 | 13.89 | 1206 |
| 1,000 | after | 448 | 119 | 1061 | 8.18 | 514 |
| 5,000 | before | 625 | 1600 | 146 | 44.88 | 699 |
| 5,000 | after | 617 | 166 | 2644 | 8.24 | 668 |
| 10,000 | before | Not recorded | Timed out at 30 s | Not reached | Not recorded | Not recorded |
| 10,000 | after | 1237 | 274 | 8929 | 8.24 | 1314 |

Both builds show 24 initial cards and 48 after Show more. In each cover-enabled sample, only one cover image appeared before scrolling on the 390 × 844 viewport. First cover time includes startup and fetch; image decoding and compression are unchanged. The existing queue still limits concurrent cover reads to four (400-cover regression test).

The old browser timed out at 10,000 while waiting for 48 cards. An intermediate optimized browser also timed out searching 10,000 through one giant live snapshot. The final bounded 500-row scan completed in 8.93 seconds. At smaller sizes the old search appeared faster because the old second page already downloaded the entire library. A fresh global substring search still must read the matching scope in full; the new browse path defers this work until explicit search. Search displays progress until complete.

Browser memory is CDP JSHeapUsedSize, not total process memory. Cumulative script/layout timing below is a browser rendering proxy and does not isolate React-only commits. DOM nodes are comparable because both render 48 cards.

| Books | Script before/after ms | Layout before/after ms | DOM nodes before/after |
| ---: | ---: | ---: | ---: |
| 500 | 336 / 236 | 177 / 69 | 2255 / 2251 |
| 1,000 | 207 / 141 | 93 / 63 | 2254 / 2251 |
| 5,000 | 304 / 146 | 60 / 59 | 2250 / 2251 |
| 10,000 | — / 184 | — / 124 | — / 2251 |

## Lookup and request sharing

| Books | 1,000 array lookups ms | Build Map + 1,000 lookups ms | Local substring filter ms |
| ---: | ---: | ---: | ---: |
| 500 | 4.52 | 0.40 | 3.63 |
| 1,000 | 9.25 | 0.58 | 4.81 |
| 5,000 | 45.47 | 1.91 | 19.71 |
| 10,000 | 132.98 | 10.99 | 38.33 |

The lookup microbenchmark uses real emulator result IDs and includes map construction. It excludes React/network. At every size five identical concurrent read consumers invoked the scoped registry loader once. This verifies logical query coalescing, not five separate TCP requests (the SDK also performs its own multiplexing).

## Actual circulation services

| Operation | Before median ms | After median ms |
| --- | ---: | ---: |
| Request book | 82.65 | 79.64 |
| Approve and issue | 200.58 | 198.65 |
| Edit metadata | 43.18 | 41.24 |
| Return book | 92.78 | 97.07 |

Three disposable workflows per version called the real service functions with emulator-authenticated clients. Pending request, single issued loan, stock decrement and stock restoration were verified. Cold startup and noise are substantial; no write-latency improvement is claimed. Transactions and preflight were intentionally preserved.

## Production build JavaScript sizes

| Metric | Before bytes | After bytes | Change |
| --- | ---: | ---: | ---: |
| Entry and HTML module preloads raw | 901,058 | 906,681 | +0.62% |
| Entry and preloads gzip | 273,811 | 275,888 | +0.76% |
| All JS chunks raw | 995,648 | 1,004,463 | +0.89% |
| All JS chunks gzip | 308,161 | 311,770 | +1.17% |

Small bundle growth buys reusable pagination and cache modules. Profile no longer imports staff management. Real transfer depends on compression, browser cache and navigation.

## Verification and limitations

- Baseline 138 unit tests; final 148/148 unit/regression tests, 16/16 Firestore emulator rules tests, production build and static checks passed. Existing lint warnings remain. Chromium 320–1440 px and PWA install/offline/update/push-click tests passed.
- Browser global search, category and availability passed at 500, 1,000 and 5,000; 500 filter interaction was repeated with URL-state synchronization to avoid a test race. At 10,000 the optimized browser completed search, and the real SDK live cursor test moved the last title to the first position, checked uniqueness and observed inventory updates.
- Single-sample experiments across local runs, not statistically robust production percentiles. 500/1,000/5,000 browser samples use bounded complete search; later small UI/test fixes leave measured query behavior unchanged. The 10,000 baseline timeout is explicitly reported. Production composite-index readiness, real device/network p50/p95 and actual billing remain to verify after approved staging release.
- Full-text search still scales linearly with metadata; no external services introduced. No production changes or merge performed.
