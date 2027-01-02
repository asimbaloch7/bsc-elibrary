# Engineering walkthrough for the BSC Peshawar Library

The repository is the working example. The Python examples demonstrate the algorithm concepts independently; the application remains React, JavaScript and Firestore. Start with the audit and benchmark results before reading the new modules.

## 1. Cursor-based pagination

**Problem and previous behavior.** Initial 33 records were bounded, but opening the second catalogue page upgraded to the full N-book listener. Staff activity and history increased a limit and reissued an overlapping query. A thousand-book collection could therefore send 1,033 documents just to display 48. Report date scans and individual member history already used snapshot cursors and stay intact.

**Implementation.** `src/lib/firestorePages.js` applies orderBy at the source, limit(k+1) and startAfter(last displayed DocumentSnapshot). The look-ahead indicates more; passing the full snapshot includes Firestore's implicit document ID ordering. `src/lib/cursorPages.js` tracks target, pages, ready/loadingMore, errors and unique IDs. It loads one additional page at a time, rebuilds only the suffix if the prior boundary changes, and prevents stale callbacks from writing state after detachment. `catalogStore.js`, `BooksContext.jsx`, `Catalog.jsx`, `AdminBooks.jsx` and `AdminIssue.jsx` use demand-based browsing. `pagedWatch.js` adapts it to SessionDataProvider for request lists and borrowing histories. Full substring search, unknown-category mapping and sorts with legacy missing fields use an explicitly complete 500-row cursor scan. One giant listener timed out at 10,000 books, so the UI shows progress and clearly marks incomplete results until the final cursor. Exact categories use a narrower cursor query. Availability uses a narrower numeric query.

```python
from bisect import bisect_right

# A database index behaves like a sorted sequence of compound keys.
keys = [('History', 'a1'), ('History', 'a2'),
        ('Poetry', 'b1'), ('Poetry', 'b2')]
def next_page(cursor, size):
    start = bisect_right(keys, cursor) if cursor else 0
    return keys[start:start + size]

first = next_page(None, 2)
second = next_page(first[-1], 2)
assert second == [('Poetry', 'b1'), ('Poetry', 'b2')]
```

**Complexity.** Conceptually a balanced sorted index can seek a key in O(log N) plus O(k) traversal; Firestore does its own distributed query work, so this is an algorithmic model, not a timing guarantee. Each fixed page transfers O(k) records, and a retained p-page view uses O(pk) memory. Rebuilding the merged map costs O(pk) per changed page; boundary changes can re-read the affected suffix. Offset pagination can require traversing skipped records; increasing a limit rereads a prefix. On a marketplace or feed, use an immutable primary sort key plus unique ID, keep the cursor on the server/SDK, guard fetches, and reset by query key. A stable export uses fixed date bounds or a server-generated snapshot.

## 2. Database indexing

**Problem and previous behavior.** Firestore already had 12 useful composites for circulation; cover payloads were exempt. Exact category selection previously downloaded the entire catalogue. No new backend or custom B-tree is justified.

**Implementation.** `firestore.indexes.json` adds category ASC + title ASC; `services/books.js` uses that compound query for exact categories. Numeric availability uses the single-field index. Description is never a query target, so exempt it. Existing due-date, status, borrower and request indexes remain. `tests/rules/membership.test.mjs` tests authorized/denied category access and tied titles. The isolated emulator verifies query behavior; production index readiness must be checked separately.

```python
from bisect import bisect_left, bisect_right

# Think of an index as a separately maintained order of lookup keys.
index = sorted([('History', 'Atlas'), ('Poetry', 'Verse'),
                ('History', 'Mountains')])
lo = bisect_left(index, ('History', ''))
hi = bisect_left(index, ('History\0', ''))
assert index[lo:hi] == [('History', 'Atlas'), ('History', 'Mountains')]
```

**Complexity and trade-offs.** In this illustrative sorted array, build O(N log N), lookup O(log N + matches), storage O(N), insertion O(N) for an array. A database-maintained tree handles insertion differently. Every maintained index adds write/storage work. Start from actual query filters and order, check the database error/index plan, avoid unused large fields, and test before releasing. A B-tree organizes ordered keys and range scans; the database already manages that mechanism. Equality/range indexes cannot answer arbitrary case-insensitive substrings.

## 3. Lazy loading

**Problem and previous behavior.** The application already split routes and loaded cover documents near the viewport, with a four-read queue. Profile imported the large staff LibraryManagement module. A staff form also loaded the full book collection even for metadata-only edits.

**Implementation.** `App.jsx` lazily imports the separate `pages/Profile.jsx`; the remaining admin routes use existing React.lazy/Suspense. `AdminBookForm.jsx` loads the complete advisory identity catalogue only when creating/changing an identity with title and author entered; the write still validates against a fresh catalog. The paged list prevents needless data reads. `BookCard.jsx`, `useBookCover.js` and `coverLoader.js` reuse IntersectionObserver, native lazy images, stable cover version and four-read concurrency. Existing placeholders and selective route preload remain. No image conversion or duplicate queue.

```python
def lazy_pages(items, k=24):
    for start in range(0, len(items), k):
        yield items[start:start + k]

pages = lazy_pages(list(range(1000)))
first = next(pages)  # only one slice constructed
second = next(pages)
```

**Complexity.** Generator working memory O(k), per page O(k). A queue bounds concurrent cover network work, but loaded image decoding and JS strings still consume memory. At scale separate the list metadata from detail fields with a deliberate schema migration, use stable skeleton dimensions, and preload only likely destinations. The JS Firestore client has no field-projection query here, so description transfer remains. Measure first usable view and cover completion separately.

## 4. Caching

**Problem and previous behavior.** Catalog stayed full for the entire session after one search. Existing cover LRU was global and retained old-user entries even though the keys included UID. Existing confirmed session queries and in-flight cover sharing were sound.

**Implementation.** `catalogStore.js` releases full/idle listeners after 15 seconds and falls back to bounded browsing. SessionDataProvider owns the cover loader, and teardown clears queue/cache. `coverLoader.js` uses a generation check so late reads cannot restore old entries after clear. Keys include user, book ID and cover version. `liveQueryStore.js` retains only six idle live queries for 15 seconds. Real-time committed snapshots update cached inventory, titles, status and cover versions after edits. No saved aggregate cache means refresh never trusts stale counts.

```python
from collections import OrderedDict

class LRU:
    def __init__(self, capacity):
        self.capacity = capacity
        self.data = OrderedDict()

    def get(self, key):
        if key not in self.data:
            return None
        value = self.data[key]
        self.data.move_to_end(key)
        return value

    def put(self, key, value):
        self.data[key] = value
        self.data.move_to_end(key)
        if len(self.data) > self.capacity:
            self.data.popitem(last=False)
```

**Complexity.** Hash lookup and ordered-list maintenance average O(1), memory O(capacity). Cache only data safe for the current session, use versioned keys, discard on sign-out, and let authoritative writes validate state. A TTL determines how long stale data may remain; for inventory, live snapshots and transactional stock checks are stronger than a TTL. Large systems may use a shared distributed cache for expensive safe reads, but local reuse is enough at this scale.

## 5. Hash maps and sets

**Problem and previous behavior.** Detail lookup searched the entire shared books array; the editor normalized and scanned every identity on each input. The selected borrower and book used repeated finds. Existing reports and categories already had Maps.

**Implementation.** Cursor store and catalogue publish a byId map whenever the dataset changes. BooksContext.lookup reads the map. `AdminIssue.jsx` uses the book map and a memoized member ID map, then validates current borrower eligibility. `bookIdentity.js` builds a title+author and ISBN map once per catalogue update; `AdminBookForm.jsx` memoizes the advisory index. Lists of entries handle historical duplicates, preserve earliest active match, and respect ignored edited ID. `Map` also removes duplicate page/member history IDs. Existing ordered arrays still drive rendering.

```python
books = [{'id': 'a', 'title': 'History'}, {'id': 'b', 'title': 'Poetry'}]
by_id = {book['id']: book for book in books}
assert by_id['b']['title'] == 'Poetry'

seen = set()
ordered = []
for book in books + books:
    if book['id'] not in seen:
        ordered.append(book)
        seen.add(book['id'])
assert len(ordered) == 2
```

**Complexity.** Repeated linear search for m IDs in n rows costs O(mn). Build a map in O(n) expected time and space, then O(m) expected lookup time. Worst-case hash behavior differs by implementation; identity collisions require scanning k candidates. Rebuild once when immutable input changes, preserve arrays for order and the database for uniqueness. An index in the browser improves UX and eliminates repeated work but cannot prevent simultaneous writes from other devices. Existing Firestore deterministic identity and loan locks are still authoritative.

## 6. Request deduplication

**Problem and previous behavior.** Shared subscriptions were already used, but growing query sizes created overlapping keys and new listeners. Dashboard/report/member totals had no common registry. Some busy controls depended exclusively on React state, leaving a same-tick click window.

**Implementation.** `cursorPages.js` serializes each chain and `pagedWatch.js` keeps a stable query key for increasing demand. `readRegistry.js` stores promise by JSON-encoded parameters within the session provider. Dashboard, member first-page history/totals, reports and student reading counts use it. Remove the entry in finally and never reuse a settled aggregate. `BookRequests.jsx`, `AdminIssue.jsx`, `AdminActivity.jsx`, `LibraryManagement.jsx` and Profile use synchronous refs for high-impact operations; existing form guard remains. Database writes never share a promise merely because their inputs match. Existing duplicate-book protection, request document keys, loan transactions, notifications, rules and retry logic remain.

```python
import asyncio

class InFlight:
    def __init__(self):
        self.pending = {}

    async def read(self, key, load):
        if key not in self.pending:
            task = asyncio.create_task(load())
            self.pending[key] = task
            def finish(completed):
                if self.pending.get(key) is completed:
                    del self.pending[key]
            task.add_done_callback(finish)
        return await asyncio.shield(self.pending[key])
```

**Complexity.** Registration and lookup expected O(1); space O(number of active distinct keys). Five same-key consumers share one backend read. Different users, filters or generations must use different scopes/keys. Unsubscribe on final consumer departure (with short bounded idle reuse). Ignore stale resolutions with generation guards. At scale an in-process shared future, CDN request coalescing or a safe server-level cache can reduce stampedes; writes need idempotency keys, optimistic concurrency or database transactions designed for the particular mutation.

## Practice independently

1. Start with a 10,000-row synthetic list and measure two pages, repeated ID lookups and duplicate requests.
2. Build a cursor from the sorted tuple, write a test with repeated title values and insert/delete one record before the cursor.
3. Introduce a database query with a composite filter. Check its index requirement; compare documents transferred, not only elapsed time.
4. Add visibility-gated images and inspect requests in DevTools. Verify that an image below the viewport is not fetched.
5. Implement the LRU and in-flight registry above; test eviction, concurrent success/failure, and logout.
6. Reimplement the same in JavaScript with the modular Firestore SDK, then examine the repository tests. Learn which optimizations improve throughput and which shift work to a later interaction.
