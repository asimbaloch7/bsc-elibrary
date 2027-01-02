# BSC Peshawar Library performance audit

Baseline: main at `7f0b29b` (includes PWA and push alerts). Local Node 24.24.0, Vite production build, no production credentials or writes.

## Findings before changes

| Technique | Status | Evidence and bottleneck |
| --- | --- | --- |
| Cursor pagination | Partial | catalogStore opens limit(33), then replaces it with an unbounded listener on Show more or filter/search. Activity, request and student history listeners increase the limit each time and retain old idle queries. Individual member history and report date scans already use startAfter. |
| Indexes | Present | Twelve composites serve borrow status, due/borrow/return dates, student/book lookups, request order and email queue. Both legacy inline cover and separated cover data already exempt. Description is never queried and can also be exempt. |
| Lazy loading | Present | React.lazy/Suspense, route preloads, BookCard memo, native lazy images, intersection observer, separate versioned covers and four-read queue. Profile shares a staff module. Firestore web SDK returns entire documents, so description transfer cannot be removed without schema changes. |
| Caching | Partial | BooksProvider keeps full catalog forever once upgraded; SessionDataProvider keeps at most six idle listeners for 15 seconds. Covers use 48-entry LRU keyed by UID/version, but global loader retains prior sessions. Firebase in-memory cache and confirmed snapshot gates already exist. |
| Hash maps | Partial | Maps in report aggregation, categories, live store and snapshot handling. BookDetails scans catalog on each update; form duplicate validation rescans catalog on keystrokes; issue picker rebuilds eligibility and scans rows. |
| Request deduplication | Partial | SessionData shared listeners, cover queue, request preflight, transaction locks, editor submission ref. Imperative reads for dashboards/reports/totals have no shared in-flight registry. Several action handlers only rely on React busy state. |

## Baseline measurements

Actual local checks: 138 tests passed, production build passed. Assets directory 1,058,096 bytes (including directory metadata); largest JavaScript chunks 575,024 and 263,892 bytes. Exact bundle measurements and fixture comparisons are captured by the reproducible scripts described in the results section. Production billing and network timing are not inferred from local tests.

For an unarchived catalog with at least 48 books, the old first two query snapshots return 33 + N documents (initial preview, then entire catalog). This is a query-shape count, not a measured bill. History loads 31 then 61 for two pages. SDK listener resume and incremental changes affect actual billed reads.

## Plan agreed before editing

- Bounded live cursor pages with a document-snapshot cursor, deterministic implicit document-ID tie-break and boundary rebasing on changes. Keep previous pages live. Retain explicit complete-catalog search only where necessary for complete substring matching and legacy category mapping; release it after brief reuse. Never search just the loaded prefix without a clear indication.
- Reuse existing report and individual member cursor paths, shared member directory (currently about 100 users), cover queue, route splitting, rules and transactional uniqueness. No external search, cache or backend.
- Scope caches to the approved member layout. Add in-flight sharing for safe reads with no long-lived stale result. Add synchronous guards to high-impact actions. Benchmark actual local query and rendering paths separately from production.
- Keep existing composite indexes, add description exemption, verify query shapes in isolated emulator. Cloud console readiness must be checked before deployment; emulator cannot certify composite index readiness.

## Query and index review

| Access pattern | Index | Decision |
| --- | --- | --- |
| Catalogue title browse | books.title single-field + implicit document ID | Native cursor, 24 rows + one look-ahead. Keep archived records in the raw traversal because older documents may lack archived. |
| Exact active category + title | books.category ASC, title ASC | New composite, used by watchCategoryBooks. Fallback uses a single category equality query and local ordering if index is missing. |
| Availability only | books.availableCopies single-field range | Use numeric > 0 or <= 0. Exact category combined with availability filters the category result locally. |
| Global substring title/author/ISBN/category label; unknown category; recent/availability sort | Bounded complete live metadata scan or narrowed category/availability subset | No arbitrary substring index in native Firestore. Filtering and sorting are local, once per snapshot/condition. Uncategorized includes unrecognized and archived category values. Legacy missing timestamps retain their existing sort behavior. |
| Existing loan by book+student+status, staff book loans, owner active loans | Existing bookId/studentId/status, bookId/status, studentId/status | Preserve transaction and preflight checks. No replacement index. |
| Activity filter status + borrowDate DESC; overdue status + dueDate ASC | Existing indexes | Live cursor pages of 50, stable order; keep bounded missing-index fallback. |
| Student closed history, individual member history, alerts | Existing studentId/returnDate DESC, studentId/borrowDate DESC | History cursor pages of 30. Existing member history cursor and alert limit remain. |
| Request pending status + requestedAt ASC; student request order | Existing status/requestedAt ASC and studentId/requestedAt DESC | Cursor pages of 20, dashboard preview of five. |
| Report issued/closed date range, reading counts | Existing single-field date and status/returnDate, studentId/status/returnDate composites | Existing cursor scan and count aggregations remain; share concurrent report reads. |
| Email wake/recovery | Existing notificationState/notificationNextAttemptAt | Preserve. Push recovery uses single-field time and endpoint owner lookups. |
| Member directory, pending approvals, category directory, profile | Existing single-field queries, direct document paths | Keep shared member directory and pending approval limit. At ~100 users global name/email matching and eligibility are cheap. |
| Book cover and book description | None needed for these fields | Existing image data and coverImageUrl exemptions preserved. Add description exemption (never queried or sorted). |

No existing composite is removed because the current code uses its query shape or may rely on it during rollout. A Firestore emulator does not validate deployed composite index readiness. The production console must show the new index in Enabled status before releasing it. The app's category fallback remains safe if it is still building.

## Architecture after optimization

```mermaid
flowchart TD
  A[Verified member layout] --> B[Session data store]
  A --> C[Catalogue store]
  C --> D[Live cursor pages]
  C --> E[Explicit bounded full scan]
  B --> F[Shared query listeners]
  B --> G[In-flight read registry]
  B --> H[Cover queue and LRU]
  D --> I[(Firestore)]
  E --> I
  F --> I
  G --> I
  H --> J[(Versioned book covers)]
```

```mermaid
sequenceDiagram
    participant UI
    participant Pages
    participant Firestore
    UI->>Pages: Request 24 titles
    Pages->>Firestore: orderBy title, limit 25
    Firestore-->>Pages: 24 rows plus look-ahead
    Pages-->>UI: First page
    UI->>Pages: Show more
    Pages->>Firestore: startAfter last snapshot, limit 25
    Firestore-->>Pages: Next page
    Pages-->>UI: Merged unique rows
    Firestore-->>Pages: Earlier sort boundary changes
    Pages->>Firestore: Re-anchor affected suffix
    Pages-->>UI: Updated live pages
```

```mermaid
flowchart TD
  A[Request book or issue or return] --> B[UI synchronous submission guard]
  B --> C[Existing authorization and transaction]
  C --> D[(Committed Firestore records)]
  D --> E[Live cursor listeners]
  E --> F[Updated UI]
  D --> G[Existing email and push wake-ups]
```

## Cache and consistency decisions

- Per approved user/role layout. Firestore listeners ignore fromCache and pending-write snapshots before publishing. Local confirmed rows may remain visible during a connection interruption; Firestore transaction checks still govern actual availability. A permission error clears cursor rows, and auth/role changes unmount the provider.
- Completed full metadata search is retained only while requested plus 15 seconds of idle reuse; incomplete searches stop immediately when abandoned. Page chains are retained by the existing session store for up to 15 seconds after leaving a route; at most six idle query entries. A user deliberately loading many pages retains those pages during the active view. Complete search uses cursor batches of 500 plus one look-ahead, rather than a giant live query that timed out in the 10,000-book browser test. Progress is shown until the final batch; results are explicitly partial during scanning. No persistent cross-account catalog cache.
- Cover LRU remains 48 entries and up to four concurrent reads. With a maximum encoded cover length of 120,000 characters, image strings can occupy several MB depending on JS engine representation and decoded image sizes. Clear queued work and cached images on provider teardown; ignore late results in cache. Version change naturally uses a new key.
- Dashboards, member totals/first history and report generation share pending promises, not cached final results. That avoids showing stale totals after a mutation. A new completed operation always reads fresh data. Existing member history uses snapshot cursors and de-duplicates IDs as rows append.
- Real-time page range boundaries can shift when titles/loan dates change. The cursor chain reopens only the affected suffix and may briefly show a shorter prefix while it converges. Snapshot-based pagination with moving records is not an immutable historical snapshot. Use stable immutable ordering for an export if a point-in-time result is required.

## Deployment and remaining work

1. Merge only after review and approval. Deploy the reviewed Firestore index configuration to the production project before relying on the new category index. In Firebase Console > Firestore Database > Indexes, wait until category ASC + title ASC is Enabled and retain the existing indexes. The checked-in rules are unchanged, and no data migration is required. Confirm that description indexing is disabled in single-field exemptions.
2. Confirm Pages build and separate Worker deployment follow the existing workflow. No new secrets. Do not update production solely from this feature branch. Existing PWA updates when all old windows close online.
3. On staging with disposable accounts, check catalogue paging, exact category, availability, global search, archive/restore, direct issue, request approval, return, suspension, logout, cover replacement, notification bell and both push events. Verify index readiness with the real staging project; local emulator is insufficient.
4. At substantially larger scale, consider a migration to a normalized titleSort field, a separate small list-metadata document, indexed normalized identity backfill for old books, and a dedicated full-text search service only with approval. Until then complete global substring search remains O(N) network/CPU; the browse path stays bounded. Member directory still reads all ~100 members to support complete matching and eligibility. Do not partition it prematurely. At thousands of members, use a normalized prefix index or approved search service and a paged directory, while preserving a direct selected-account lookup.
5. The SDK web client returns full document fields, so the description remains included; it is also displayed in book cards. Moving it to a separate document would require an explicit schema/compatibility migration. The default title order is Firestore's deterministic case-sensitive lexical order (including ID tie-break), whereas the previous client-sorted slices used localeCompare on incomplete data. Case-insensitive indexed ordering requires a normalized sort field/backfill. No custom B-tree, Redis, paid service, schema migration, or relaxed rules.
