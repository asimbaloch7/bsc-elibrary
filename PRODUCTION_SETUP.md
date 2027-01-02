# BSC E-Library — original React application
This branch expands the original root Vite application. No portal-v2 or demo adapter is involved. Existing collection names and timestamp types are retained. No data has been migrated or modified remotely.
## Local setup
Use Node 22.12+ or a compatible newer LTS. Copy root .env.example to .env.local and fill VITE_FIREBASE_* from Firebase Console web app settings. If your earlier settings are in portal-v2/.env.local copy the public values to the root. Never copy service account credentials. Run npm ci, npm test, npm run build, npm run dev. Open the Vite URL.
## Firebase setup and release
Enable Email/Password and Google in Authentication, add localhost for development and the exact Cloudflare preview and production hostnames to Authorized domains. Create Firestore if needed. Use a test Firebase project first (especially if the old app is already live). Review existing database and back up records before deploying new rules. Existing verified users keep their roles; legacy users without status are treated as active. Existing unverified accounts must verify. No automatic migration from v2_ collections: use the original users/books/borrowRecords data or plan a migration if real v2 records were created.
From repo root run firebase projects:list; then firebase deploy --only firestore:rules,firestore:indexes --project YOUR_TEST_PROJECT_ID. Do not deploy to production blindly. Sign in as the first authorized administrator and manually set users/{auth UID}.role to admin in Firebase Console, status active. Create real titles; register a separate Google and password student. Confirm catalog cannot be accessed when logged out, unverified or suspended; role self-promotion and other-student loans denied; direct issue, duplicate issue, return, camera, archive, progress and reports work. Test concurrent loans. Legacy active loans are checked before creating locks; all new issue/return operations must use this version after cutover.
## Cloudflare Pages
Connect GitHub repository, select main as production branch only when approved. Preview feature/production-library. Root directory repository root (blank or .), framework React (Vite), build npm run build, output dist, compatible Node LTS. Set VITE_FIREBASE_* build variables per environment. Add custom domain bsc-library.balochcoder.com and authorize it in Firebase. Git integration deploys successful main pushes automatically; preview should use a test Firebase project. No billing-dependent image upload service required; new covers compressed into separate bookCovers documents (up to 120 KB encoded), existing URL covers retained. Monitor Firestore storage and egress; large catalog loads will need pagination and separate image storage. Cover images on legacy public URLs remain public independently of catalog rules.
## Limitations
Core circulation, categories (add, rename, delete and restore), reports, profile, role management and reading progress are implemented. Reports are on-demand, not scheduled; reading completion now means a successful return. Manual progress is optional and restricted to active loans. Renewal, lost/damaged closure and archive restoration are implemented. Optional requests, reservations, QR, donation logs, ratings, wishlist, audit ledger, bulk import and background notifications are not included in this commit. Validate real Firebase rules in emulator and actual browsers before merging. Authorized staff are trusted; rules are not a malicious-staff-proof inventory ledger.

## Troubleshooting: Google sign-in succeeds but library access is unavailable
The original application reads users/{uid}, not v2_users/{uid}. The old portal-v2 rules deny root collection access. Check the exact project ID in the root .env.local (or .env) and Authentication and Firestore in the same Firebase Console project. The error page now names the configured project and failed profile operation. Back up/review existing rules before deploying; root rules replace the old deployed rules, including access to v2_ collections. Use a staging project first, or merge rules deliberately if another application shares the project. From repository root run `firebase projects:list`, then `firebase deploy --only firestore:rules,firestore:indexes --project YOUR_TEST_PROJECT_ID`. Publish only the intended rules. Retry library access or sign out and back in. A new account should create users/{Auth UID} with role student; existing accounts must keep their previous role. Do not switch to public rules or test mode to bypass a permission error. If still denied, inspect the published rules, App Check enforcement and the browser error, and confirm the project ID and Auth UID without sharing credentials or tokens.

## Mobile-first redesign and category management
The original app uses a compact responsive navigation with Library and Circulation submenus, a search-first catalog with URL-based filters, grid/list layouts, Inter typography and shared component styling. The layout is adapted from Chai UI's page-shell, listing-page and course-card patterns using the existing React and CSS stack; no shadcn/Tailwind registry package was installed. See https://ui.chaicode.com/docs/components/listing-page and https://ui.chaicode.com/docs/components/page-shell.
Deploy the updated root Firestore rules before adding, renaming, deleting or restoring categories. The settings/categoryDirectory document stores stable category values and display-name overrides. Existing category documents and book records remain unchanged. Deleting a category is a reversible logical deletion; its books appear under Uncategorized and can be reassigned. Renaming updates their display labels immediately; the original stored category value is intentionally retained. Custom categories created before this version remain supported. All clients should move to the new version because older clients do not interpret the category directory. The directory is limited to 300 category overrides/custom entries; staff are trusted to use the application transaction. Validate on an actual phone and in the Firebase test project before release.

## Reading metrics and performance release
- A normal return is one completed reading, counted in the return date's Pakistan-time period. Historical returned loans count automatically without modifying records. Lost/damaged loans do not count; the same title borrowed and returned twice counts twice. This measures circulation, not verified comprehension. The dashboard displays current active loan copies (including overdue) and all-time normal returns using indexed count queries; refresh on demand. Student and individual member totals use the same definition.
- Deploy the latest root Firestore rules AND indexes before testing. Wait for composite indexes to finish building. New JPEG covers are stored in bookCovers/{bookId}, linked by coverVersion. Existing inline/URL covers still work; saving an existing inline JPEG through Edit moves it to the smaller separate document automatically. No bulk rewrite occurred. Older clients do not understand separated covers: upgrade all clients before rollout.
- Catalog, book management and book issue share one ordered realtime metadata query for the authenticated layout (started on first use, stopped on logout/access loss), stable document references, memoized search text, category Map lookup, deferred search, limited DOM cards and viewport-triggered cover reads. A per-user/version in-memory LRU retains up to 48 images; in-flight reads deduplicate. A four-read queue prioritizes detail/edit covers and discards queued requests when their components unmount. Legacy inline covers still add to initial payload until edited. The full metadata catalog is still loaded to preserve substring search across all titles; for a much larger catalog, implement a dedicated search index or server-side pagination. The staff member directory uses one server-confirmed live query and renders 50 at a time; actions no longer reload the entire directory.
- Student history and admin activity initially use bounded live queries; Load more expands the live query and may re-read its existing window. Individual student histories and period reports use cursor pages. Reports aggregate with Maps and scan only the relevant issue/return periods in batches of 250; the annual report still reads matching records and should not be continuously refreshed. Routes load on demand. No claim of measured browser or concurrent-user performance is made until tested on the real Firebase project.
- Acceptance: check an old returned loan, issue and return a new loan, verify totals in student, member, dashboard and reports; close another loan as lost/damaged and verify it is excluded; test duplicate returns and simultaneous issue. Test student history and activity load more, camera image upload/preview, legacy cover editing, and that unauthenticated users cannot read bookCovers. Use staging and measure request counts, transfer sizes and Core Web Vitals with DevTools, then test realistic concurrent sessions before launch. Check Firebase usage quotas regularly.

## Book requests and index troubleshooting
The My Books history query requires a COLLECTION composite index on borrowRecords: studentId ascending, returnDate descending. It is already in firestore.indexes.json. Deploy the root rules and indexes to the configured project, wait for all indexes to be enabled, then refresh. Missing-index failures temporarily use a bounded owner-only fallback (maximum 500 loans); permission failures never bypass rules. If the fallback limit is exceeded, a friendly error and retry control are shown. Deploy indexes rather than relying on fallback for normal operations.
Students request from a book detail page and track or cancel pending requests in My Books. Admin and secretary see pending requests on the dashboard and Circulation > Book requests; they may issue or decline. A request is not a stock reservation, and requests for unavailable titles are accepted. Issuing (including direct issue) checks stock, active student status and duplicate loans, and marks any corresponding pending request issued in the same transaction. Each student/title pair retains the latest request state; reapplying after a terminal state replaces it. Borrowing records are unchanged and retain the permanent circulation history. Request reads are restricted to staff and the owning student. Deploy new rules AND indexes before using this branch. Test with distinct student and staff accounts: pending request, duplicate submission, cancel, decline, issue, concurrent issue, unavailable stock and unauthorized request/loan mutations. No live project access or emulator test is assumed.

## Reliability patch: missing request indexes and error recovery
The normal request and circulation queries use composite indexes. If a missing index is reported, a temporary single-field listener reads at most 501 documents within the same authorized owner/status scope; it displays sorted results only when the server confirms at most 500. Larger scopes require the index. Permission failures are never treated as missing indexes. Staff see a fallback notice and reconnect action. Deploy indexes to the correct project and verify their status before launch. Request decisions validate the original requestedAt timestamp to avoid acting on a replacement request. Failed catalog, issue desk, admin book list and borrower queries no longer masquerade as empty results. Zero-stock titles may be edited. No production data or deployed rules were changed by this source update.

## Reporting clarity and low-bandwidth circulation
The report retains new issues by borrowDate and returns by returnDate, in Pakistan time. The student table additionally displays Issued (activity): new issues plus closed loans originally issued before the period (and closed loans with missing/inconsistent issue timestamps, flagged separately). A loan issued and closed within the period counts once in activity. Current account names and emails are joined by UID using one staff-only user query, not by display name. Reports read server data rather than cached partial results; separate paginated scans are not a point-in-time snapshot during concurrent changes. No historic records are changed. New loans record issueSource and requestId where applicable.
Request submission reuses the already loaded book/profile and writes once after an indexed legacy-loan check. Existing request rules validate book/profile, state and absence of an active lock on the server. Deploy the current root rules and indexes if not already deployed. Staff issue operations overlap the legacy-loan query, default loan duration lookup and transaction reads; inventory, loan locks, borrowing record and request status still commit atomically. Do not remove the legacy check until old active loans have been migrated. Actual network latency depends on the Firebase region, connection and contention; test on staging with slow network throttling. UI only reports success after acknowledgement.

## Quality gates and release workflow
The retired portal-v2 directory is not tracked on the production feature branch. Preserve any needed local environment configuration before removing it; root .env or .env.local is the only configuration needed for the React app. Run `npm ci` then `npm run setup:hooks` once per clone. `npm run check` runs lint, all unit/regression tests, Vite production build and build-output smoke checks. The pre-push hook rejects dirty working trees or pushes of revisions other than checked-out HEAD and blocks pushing when a check fails. Existing custom hooks are not overwritten. GitHub Actions runs independently on every push and pull request, including changes made from GitHub or connectors. In GitHub Settings > Rules > Rulesets (or Branches), require a pull request and the `Library quality gate` status check on main, require branches to be up to date, and do not allow bypasses or force pushes. Local hooks can be bypassed and only apply to configured clones; server-side protection is essential. Review a PR with green checks before merging. Cloudflare Pages uses main with the repository root and dist output. CI does not need live Firebase credentials and does not deploy rules or mutate data. Unit and build smoke checks do not substitute for live Firebase security-rule, browser or concurrent-user acceptance tests; complete these on staging before first production launch.

## Staff borrowing
An active Education Secretary or administrator can issue books to their own account as well as active students. Use Circulation > Issue book > Issue to myself, or Borrow for myself on a book detail page. My Books is available from the staff account menu. The same borrower UID, inventory, due date, duplicate-loan lock, return and reporting workflow applies; successful returns count as completed readings. Staff retain their roles and do not need to create a student account. Student requests remain student-only. The existing staff-only Firestore loan-write permissions already support this; no schema or index changes are required. Newly issued loans include issuedBy and borrowerRole for traceability. Test on staging using a secretary account, including duplicate and out-of-stock issue attempts and return.

## Membership approval and capture deterrence
New Google and email/password accounts create a student profile with status pending. Existing active accounts (including legacy profiles without a status) remain active; this release does not retrospectively review them. The pending approval route is outside the catalog layout, and the root Firestore rules deny pending accounts access to books, covers, categories, settings, loan history and requests. They can read their own profile for status updates and verify their email. The secretary or admin reviews pending accounts in Dashboard or Members; approval changes only status, approvedAt and approvedBy, without granting a staff role. The admin's ordinary role/status controls cannot bypass pending approval. New loans cannot target pending or suspended members. No additional indexes are required for the single-field pending query. The pending queue uses a bounded real-time query and approval is one server-validated write. Approvals update online sessions automatically; offline or already downloaded data cannot be remotely erased. Roll out the new Firestore rules before the new frontend (during a short registration maintenance window, because old frontend builds try to create active profiles). Test on a staging project first, then deploy root rules to bsc-library-d2786, merge after checks and verify Cloudflare build. Existing test accounts already marked active are intentionally grandfathered; use a brand-new account to test approval. A low-opacity account-ID watermark covers all authenticated library pages, and the Pages header disables this site's own display-capture API in supporting browsers. Browser websites cannot prohibit OS screenshots, third-party recording, or photography; watermark is deterrence only and can be removed by determined users. No camera/clipboard tricks, no blocking normal keyboard or accessibility features. Authorized staff CSV/print functions remain available. Public legacy image URLs are not private merely because catalog access is gated.

The separate GitHub Actions job `Library Firestore rules gate` uses an isolated demo Firestore emulator and pinned CI-only test tools; it does not access production credentials or data. Require this check as well as `Library quality gate` on main. The local npm check retains the lightweight unit and build suite (no Java or emulator installation needed). Verify the emulator check passes before deploying the new rules.

## Loan period, timed suspension and deletion
The standard loan period is 30 days for new issues (including approved requests). Direct issue may explicitly override it. Existing due dates and renewal choices are unchanged. Legacy settings/library.loanPeriodDays no longer override the default; no extra settings network read is needed. The visible watermark is removed; screenshot-only watermarking is not possible in ordinary browsers. The display-capture header remains.
Timed suspensions use suspendedUntil with server-time authorization, no scheduled background job, and a UI expiration timer. Active secretaries may suspend/lift active students for 1–365 days; admins may also suspend secretaries. Pending, permanently suspended and deleting accounts use their existing separate status. Suspension does not change role, history or inventory. Existing loans may still be returned by staff.

### Secure permanent account deletion (Cloudflare Pages Functions)
Only an active, email-verified administrator can delete student or secretary accounts. Administrator accounts and self-deletion are blocked to avoid lockouts. The UI requires typing DELETE. The backend checks active loans and pending requests, locks the profile, rechecks, deletes Firebase Authentication via Identity Platform REST, and atomically deletes the Firestore profile with a UID-only tombstone. Historical borrowing/request records and their stored names are preserved for library accountability, not full personal-data erasure. If deletion fails after locking, staff can settle loans or decline requests and the administrator can retry. Do not manually remove the lock or tombstone. A newly registered Firebase UID is subject to pending approval.
Set these Cloudflare Pages **runtime secrets/bindings**, separately for staging and production: FIREBASE_ADMIN_PROJECT_ID (project ID), FIREBASE_WEB_API_KEY (matching project Web API key), FIREBASE_SERVICE_ACCOUNT_JSON (service account JSON). Use a dedicated Google Cloud service account with Firebase Authentication Admin and Cloud Datastore User permissions (or tighter custom permissions for auth delete and Firestore commit); enable Identity Toolkit and Firestore APIs. Never put the JSON in GitHub, VITE variables, frontend .env files or chat. The privileged secret is only needed for the deletion endpoint. Cloudflare Pages Functions free request quotas apply. Use a separate staging Firebase project and secrets for preview deployments. The local Vite server does not serve Pages Functions; test deletion on a configured preview deployment. Configure the Pages project to build repository root, dist output, with functions/ at repository root. Deploy root rules first and confirm CI including emulator security tests. This code does not delete any existing accounts until an administrator explicitly uses the dashboard and configures the backend. The backend mock tests run in npm test; real Cloudflare runtime, IAM and Firebase Auth deletion still need staging acceptance testing.

## Cloudflare launch checklist (production)
- Build command: npm run check:deploy (validates configuration, lint, unit tests, Vite build and output smoke tests); output dist; repository root; Node 22.12+ (use current Node 22 LTS patch); production branch main. Connect only asimbaloch7/bsc-elibrary. The build validates the production project ID and prevents Cloudflare previews from using it. Disable preview deployments unless a separate staging Firebase project is configured. Do not publish fake/test Firebase config.
- public/_routes.json limits Functions to /api/admin/delete-account. Static files and SPA routes do not consume Functions requests. X-Robots-Tag discourages indexing; it is not an access-control mechanism. The Firebase security rules remain authoritative. Keep default caching; do not cache authenticated API responses. The backend returns no-store.
- Before merging the approval release, pause the old Vercel auto-deployment and coordinate a short registration maintenance window; the old build creates active profiles while the new rules require pending profiles. Test staging, review and deploy root firestore rules and indexes to bsc-library-d2786, ensure indexes enabled, merge after both CI gates pass, deploy and check Pages URL before switching custom DNS. Avoid deleting other DNS records. Authorize actual Pages and custom hostnames in Firebase Auth. Do not overwrite existing Firebase config or migrate existing data.
- Required check names: Library quality gate and Library Firestore rules gate. Require PRs and passing up-to-date checks in GitHub main branch rules; CI does not deploy Firebase rules itself. Verify Pages build commit matches merged main. Test both login methods, pending approval, student/staff data access, mobile book search, requests, issue/return, timed suspension, and deletion on staging (requires runtime bindings). Configure runtime deletion secret only after verifying IAM and staging behavior. If not configured, deletion fails closed; do not advertise it as operational. Protect production service-account secrets; never use VITE_ for them. Keep Vercel available until verified, but do not rely on an old frontend as a rollback against incompatible rules. Rollback frontend and rules as a tested compatible pair, preserving new pending accounts and not weakening authorization. Monitor Firebase usage, Pages build and Function errors. Do not publish or share launch link until live acceptance passes.


## Cloudflare Workers compatibility (deployment error 100324)
The existing Pages setup still uses native SPA fallback without a root `404.html`; `_routes.json` continues to select the Pages deletion function. Do not restore `public/_redirects` with `/* /index.html 200`: Workers with static assets rejects it as an infinite redirect. The root `wrangler.jsonc` is for the existing `bsc-elibrary` **Worker** (not a Pages configuration). It points at `dist`, enables native SPA routing, and routes `/api` and `/api/*` to the Worker first. `worker/index.js` delegates the deletion POST to the existing Pages handler, so permissions, request validation and the deletion transaction remain shared. Ordinary frontend routes are served by static assets. Do not add a new custom domain or change DNS merely to repair a build.

For the Worker project, set Workers & Pages > bsc-elibrary > Settings > Builds: production branch `main`, root `/` (repository root), build command `npm run check:deploy`, deploy command `npx --yes wrangler@4.175.0 deploy`. Disable automatic non-production builds unless staging is separately configured; the deploy check also prevents preview builds from targeting the production Firebase project. Retain the existing `VITE_FIREBASE_*` build-time variables (not runtime bindings). Runtime settings must contain `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, and encrypted `FIREBASE_SERVICE_ACCOUNT_JSON` in the specific project serving the live domain. `keep_vars: true` preserves dashboard text variables, and no secret appears in Wrangler or Git. `workers_dev: false` and `preview_urls: false` preserve the observed production settings; route keys are deliberately omitted so existing dashboard routes remain authoritative. Confirm the active domain under Domains before and after release, rather than moving it automatically. If the deployed domain belongs to a separate Pages project, use that project's production bindings and Pages build settings instead.

After CI passes, deploy the corrected main commit (not a retry of the broken commit). Check the homepage, refresh `/admin/members`, and confirm assets and the JSON API are served. An independent authenticated live test must still use a disposable member with no active loans or pending requests; no production credential or account is needed for unit tests or Wrangler dry-run. Do not force-upgrade dependencies from an npm audit summary; inspect the actual advisories and test a separate remediation PR.

## Performance update: routine saves and account management

- Metadata-only book edits write just the changed fields in a single acknowledged update, with no extra transaction read. An unchanged form performs no write. Changing stock, replacing a cover, or moving a legacy inline cover retains a transaction; stock changes use current outstanding loans. A title archived by another administrator while an ordinary metadata edit is open stays archived (the metadata patch cannot restore it or change inventory). No rules, indexes, secrets, or existing data migrations are required for this release.
- Account deletion uses the Firebase SDK's normal token lifecycle and overlaps independent caller-authorized profile reads and service credential/loan checks. It still checks roles, locks the target, rechecks loans and requests, reconfirms administrator access, removes Firebase Authentication and atomically writes the tombstone/removes the profile. No blanket bypass, no optimistic success, and no client-side admin credentials.
- Test with 50 synthetic members and 400 titles on a separate Firebase project. Throttle the network in DevTools; compare metadata save, stock edit, and permanent deletion, including a blocked deletion with an active loan. Watch network requests, Firestore usage and write acknowledgements. The full initial metadata catalog remains necessary for full substring search; legacy inline images should migrate gradually on edit. Actual latency depends on network, region and contention. Automated regression tests demonstrate request paths, not live production response times.

## Faster startup and student actions

- Startup now uses the Firebase SDK's normal token lifecycle, performs the identity check and server-confirmed profile subscription concurrently, and creates a profile only when the confirmed document is missing. Existing members do not run a separate profile read or creation transaction. Explicit email verification refresh still forces a fresh token. The membership gate still waits for a server-confirmed profile and a validated identity; pending and suspended accounts cannot view the library.
- The default catalog reads at most 33 ordered title documents and displays 24. Full-library search, filters, more results, or staff management upgrade to the full shared live query. Archived titles are filtered; if they obscure the first page the store upgrades automatically. Small libraries finish with one query. Book detail/edit pages reuse live confirmed metadata where possible. Direct links load only the requested title. Categories, covers, shelf, and requests load independently. Built-in typography uses the local system fallback instead of waiting for Google Fonts; navbar and favicon share the compressed existing logo. Hashed assets are immutable-cacheable; HTML, API responses and Firebase records are not made publicly cacheable.
- Request preparation overlaps the indexed, server-backed legacy-loan check with viewing the title or pressing the button. A result is shared only for 1.5 seconds from query start; stale or failed checks are queried again. The current member, book, duplicate state and loan lock are still enforced by Firestore rules at write time. The interface indicates submission immediately but never claims success before acknowledgment. Older incompatible clients must not issue loans without locks.
- The 400-record regression tests validate the bounded first query, full search upgrade, scoped reuse, and error behavior. They are not real production latency measurements. To assess actual speed, use an approved staging member, a real slow network, Chrome DevTools Network (disable cache for cold load, then repeat with cache), and record time to first title and request acknowledgement. Track p50/p95 rather than claiming zero-second writes. No Firestore rules, indexes, secrets or migrations are required by this release.

## Permanent account deletion latency

- The endpoint overlaps Firebase account lookup, caller-token profile reads and the two bounded open-loan/request checks for a normal Firebase ID token. The unsigned JWT payload is only a UID routing hint; Firebase independently authenticates each read and the verified lookup must match it before privileged credentials or mutations. The version-checked deletion lock, post-lock checks, current admin reconfirmation, Authentication deletion, and atomic profile/tombstone commit stay sequential where required. If any safety check fails, deletion fails closed.
- Completed Google service-account access tokens are cached in one Cloudflare isolate, keyed by a credential fingerprint, for at most five minutes and at least one minute before expiry. No browser-side credentials, shared in-flight requests or token logging. Failed privileged requests invalidate the cached token. Cold isolates still need an OAuth exchange.
- The endpoint reports fixed stage durations via the same-origin HTTP `Server-Timing` header (no private data). In Chrome DevTools > Network, choose delete-account > Headers or Timing; compare identity, actor/target, open_before, service_token, lock, open_after, reconfirm, auth_delete, profile_delete and total. A successful response removes the row immediately, without waiting for the directory listener. A locked but incomplete deletion stays retryable; never report success before both services confirm.
- Cloudflare Pages Smart Placement is available on all plans and can reduce repeated backend cross-region latency. In Workers & Pages > the **Pages** project bsc-elibrary > Settings > Runtime > Placement choose Smart. Static assets bypass the deletion function via _routes.json. Smart Placement takes real function traffic to learn; do not manufacture deletions for warmup. Measure before/after with disposable test members on staging and real legitimate deletion requests. The Workers project is not the production Pages site. No Firebase credentials, rules, indexes or billing changes are required.

### Admin-only record reset

The Dashboard and Reports pages expose **Reset reading records** and **Reset all records** only to active administrators. Both require exactly `RESET` in a confirmation dialog, and the same literal is validated by the server. The Pages/Workers endpoint `/api/admin/reset-records` reuses the existing Firebase runtime credentials; do not add secrets to Vite or GitHub.

- Reading-only reset advances a server timestamp in `settings/recordHistory`. Successful returns before that timestamp no longer count as readings; older recorded progress displays as zero. Borrow, return, lost and damaged histories are preserved.
- Full reset permanently removes closed `borrowRecords`, completed `bookRequests` and stale `loanLocks`, then records a new reading boundary, all in one serializable Firestore transaction. It refuses to run if there are active loans, pending requests, unknown statuses or more than 450 combined documents. Export reports before resetting. There is no partial deletion; for larger histories arrange a separately reviewed archival workflow.
- The reset does not alter accounts, authentication, categories, book covers, inventory quantities or suspension/approval settings. If test lost/damaged events changed quantities, verify the physical stock and correct the book quantities separately.
- Deploy the updated Firestore security rules and indexes to protect the new server-managed settings and accelerate post-reset counts. The fallback scans only the relevant post-reset return date range if the new index is not ready. The app uses the existing three server-only runtime variables.
- Test against the demo/emulator or disposable data first. Do not invoke the production reset unless an administrator deliberately confirms it.

## Google sign-in branded authentication domain

Firebase Hosting domain ownership verification is not enough to switch sign-in: wait for the custom auth domain `auth.bscpeshawar.online` to show **Connected** (not Minting certificate) and verify that HTTPS serves the Firebase auth handler and iframe. Keep the main site on Cloudflare Pages at `bscpeshawar.online`.

1. In Firebase Authentication > Settings > Authorized domains, verify that both `bscpeshawar.online` and `auth.bscpeshawar.online` are authorized. Retain existing working Firebase domains.
2. In Google Cloud > Google Auth Platform > Clients, select the existing Web OAuth client used by Firebase Authentication. Add the exact authorized redirect URI `https://auth.bscpeshawar.online/__/auth/handler`; do not remove the existing redirect URI. Keep the OAuth client ID and secret unchanged.
3. In Cloudflare Pages > bsc-elibrary > Settings > Variables and Secrets, edit the **Production build** variable `VITE_FIREBASE_AUTH_DOMAIN` from `bsc-library-d2786.firebaseapp.com` to `auth.bscpeshawar.online` (hostname only, no scheme/path). The app already passes this environment value to Firebase SDK initialization; do not hardcode it or modify unrelated Firebase project variables. Preview environments must use their own test project.
4. Redeploy the current main commit so Vite embeds the new value. In a fresh private browser window, verify Google sign-in, returning to the library and preservation of the existing Firebase UID and role. Also test email/password, registration, and password reset. If the new login fails, restore the previous build variable, redeploy and retain both authorized redirect URIs while troubleshooting.

The Google button shares a local inline brand mark on login and registration; the underlying Firebase popup flow and access controls remain unchanged. See https://firebase.google.com/docs/auth/web/google-signin#customizing-the-redirect-domain-for-google-sign-in and https://developers.google.com/identity/branding-guidelines.

## Authentication email sender

Configure the actual From domain in Firebase Authentication > Templates, not in the client or by changing the Google OAuth redirect. Open an authentication template, select its edit control and **Customize domain**, enter `bscpeshawar.online`, and publish the exact DNS records that Firebase displays in Cloudflare. Keep CNAME validation records DNS only. If Firebase requests an SPF TXT record and the apex already has SPF, combine the mechanisms into one valid SPF record; preserve existing mail services and do not create a second SPF record. Do not change unrelated DNS records or nameservers. After Firebase reports verification complete, apply the custom domain and check the sender is `noreply@bscpeshawar.online`.

Before sending real test emails, confirm the template action URL uses a working Firebase-hosted handler. The main domain is on Cloudflare Pages; it must not receive Firebase action links unless the reserved handler path is correctly served there. If custom sender setup also changes the action URL, use **Customize action URL** to set `https://auth.bscpeshawar.online/__/auth/action` once HTTPS and the Firebase handler are working; keep or restore the existing Firebase-hosted action URL if that is not ready. This setting affects authentication email templates. Test both email verification and password reset with a disposable account. Do not change `VITE_FIREBASE_AUTH_DOMAIN`, approval gates, or security rules for the sender change. No separate SMTP provider or mail-server credentials are required for Firebase's built-in custom-domain feature.

Official instructions: https://firebase.google.com/docs/auth/email-custom-domain and https://firebase.google.com/docs/auth/custom-email-handler.

## New book request email alerts (Education Secretary)

The notification is queued in the same Firestore write as a new request. The
student's successful request does not wait for email delivery. The Pages API
wakes the outbox immediately; the existing separate Worker checks the bounded
queue every five minutes for missed browser triggers and rate-limit retries.
Only a configured, currently active secretary receives emails. The message
contains the title and a link to the authenticated request dashboard, not a
student's name or email. Historical requests without queue fields are not mailed.

### Setup before merging the notification release

1. In Cloudflare **Email Service > Email Sending**, use the already-onboarded
   sending domain `bscpeshawar.online`. Do not change the working Firebase
   auth sender, SPF, DKIM, MX, or Pages DNS records.
2. Under **Email Routing > Destination Addresses**, add the Education
   Secretary's registered library email. Ask the secretary to verify the
   destination via the received Cloudflare verification email. Workers Free
   can send to verified destination addresses; confirm Email Sending is
   enabled on the account and the quota is sufficient before relying on it.
3. Create an account-scoped Cloudflare API token with **Email Sending: Edit**
   for the relevant account only. Keep it secret.
4. Set the following runtime variables/secrets in the production **Pages**
   project and the existing **Worker** project (the latter runs the cron).
   Do not prefix these with VITE_. Keep existing Firebase runtime secrets.

   | Runtime binding | Value |
   | --- | --- |
   | CLOUDFLARE_EMAIL_ACCOUNT_ID | Cloudflare account ID |
   | CLOUDFLARE_EMAIL_API_TOKEN | Email Sending API token (encrypted secret) |
   | BOOK_REQUEST_EMAIL_FROM | notifications@bscpeshawar.online |
   | BOOK_REQUEST_EMAIL_TO | Verified email of the active secretary |
   | BOOK_REQUEST_APP_ORIGIN | https://bscpeshawar.online |

   Both projects need FIREBASE_ADMIN_PROJECT_ID, FIREBASE_WEB_API_KEY and
   FIREBASE_SERVICE_ACCOUNT_JSON, with the existing Firestore read/write
   permission. For previews, use separate test Firebase and email settings.
5. After CI passes, deploy the additive rules and indexes from the reviewed
   feature branch before deploying its frontend:
   `firebase deploy --only firestore:rules,firestore:indexes --project bsc-library-d2786`.
   Confirm the new bookRequests index is enabled. Old clients may still
   submit requests without notification fields during the transition.
6. Merge and confirm both production deployments. In the Worker settings,
   verify the cron trigger `*/5 * * * *` is active; the Pages project remains
   the site's main host. Do not change DNS to make cron work.
7. With the secretary's consent, submit a new request using an approved test
   student and a disposable test title. Confirm the request appears on the
   dashboard and the email arrives, and test the dashboard link. Cancel the
   request after testing; no existing book records need to be changed.
   Check Email Sending activity for final delivery and Worker logs for errors.

The staff request dashboard shows queued, sending, accepted, failed, or
unknown delivery state. Accepted means Cloudflare accepted the submission,
not guaranteed inbox delivery. Explicit rate limits retry up to three total
attempts. A timeout, ambiguous response, or expired send claim needs manual
review in Email Sending activity rather than automatic duplicate mailing.
For immediate-delivery troubleshooting, stream the active production Pages
deployment's Functions logs before a new test request. The event
`Book request email provider outcome` reports a controlled reason, HTTP
status (when available), numeric provider error code (when available) and
elapsed time. The REST call is bounded to 20 seconds; ambiguous outcomes
are not automatically retried. The student UI remains non-blocking.
No logs include raw provider bodies, credentials, addresses or book titles.
If the secretary changes, verify the new address and update both runtime
settings. No provider token, recipient address, or student identity is
exposed in the frontend notification call.

Official instructions:
https://developers.cloudflare.com/email-service/get-started/send-emails/
https://developers.cloudflare.com/email-service/api/send-emails/rest-api/

## Duplicate-book prevention

Every new title reserves a normalized title/author identity and an optional
ISBN identity in `bookIdentityLocks`, in the same Firestore transaction as
the book and its cover. ISBN-10 and equivalent ISBN-13 are treated as one
identity. New ISBNs must have a valid checksum; leave ISBN blank if unknown.
Additional physical copies should be recorded by editing the existing book's
total copies. Archived books keep their identity and should be restored.

The app also checks an authoritative catalog snapshot on creation and identity
changes to catch older titles without locks. It does not modify legacy records
automatically. In an existing duplicate pair, review borrow/request history and
actual stock before archiving any title; archive only when all its copies have
been returned. Do not delete or automatically combine historical documents.

After both CI gates pass, deploy the rules from the reviewed branch:
`firebase deploy --only firestore:rules --project bsc-library-d2786`.
Then merge/deploy the Pages frontend immediately. Because these rules require
new identity locks, old clients cannot create books during the transition;
schedule the change during a quiet period and refresh active staff sessions.
No new indexes, environment variables, or Worker changes are required.
Verify with a temporary title, a repeated submission, a case/spacing variant,
and an ISBN variant. Confirm only one record exists, then archive the test
title. Existing loan and request records are unaffected.

## Installable BSC Library app

The production Vite build serves the existing React application at the site root. All student and staff routes continue to use Firebase membership checks and the same backend. This release needs no new dependencies, DNS records, secrets, rules or data migration.

### Install once

- Android users can choose **Install app** on the home page, sign-in screen, catalog or account menu. If Chrome does not offer a prompt, use its menu and look for **Install and create shortcut**, **Install app** or **Add to Home screen**.
- On iPhone or iPad, open the library in Safari, tap **Share**, select **Add to Home Screen**, enable **Open as Web App** if shown and tap **Add**.
- On desktop, use the Chrome or Edge install control, or **File → Add to Dock** in supported versions of Safari.

The icon opens the catalog for approved, signed-in members and the welcome page for guests. The first launch may require signing in again. On launchers that support shortcuts, long-press the icon for **Explore books** and **My books**. The My books shortcut returns to that page after sign-in, subject to the normal membership checks.

### Build and update behavior

Use `npm run check` and `npm run preview` on localhost, or deploy the complete `dist` directory to an HTTPS staging origin with its own Firebase project. The Vite development server does not register the worker. The Chromium checks in `tests/browser/pwa.mjs` use the isolated Playwright installation described in the CI workflow.

- Vite emits `/sw.js` with a version based on the build asset list, offline page and worker code. Keep `/sw.js` and `/manifest.webmanifest` revalidating. Keep the root scope and native Cloudflare SPA routing. Serve the script as JavaScript and the manifest as JSON.
- The worker precaches only versioned JS, CSS and the small logo. It never stores live HTML, API responses, Firebase data, credentials, book covers or searches. The existing Firebase sign-in session is separate. Students should sign out on shared devices.
- Library navigations use the network. After a successful online visit, a failed navigation shows a private-data-free retry screen at the requested URL. A running app reports lost connectivity and disables new book requests while offline. Availability, sign-in and writes require a connection. The worker does not queue or replay mutations.
- Existing tabs keep their worker until they close. New versions activate automatically and remove old BSC static caches. Reinstallation is unnecessary. If reverting, publish a known-good build with a working `/sw.js` at the same path. Removing the file alone may leave installed clients controlled by their previous worker.

### Staging acceptance

1. Check the application manifest, 192/512 icons, maskable icon and active service worker at scope `/`. Open a second tab and refresh a deep link.
2. Install on Android and iPhone. Confirm standalone launch, hidden install controls, email and Google sign-in, catalog search, a disposable request and My books. Check that pending accounts stay blocked and staff retain their usual navigation.
3. Disable the network, relaunch and check that the offline page reveals no account data. Reconnect and retry. Inspect Cache Storage for the static allowlist only.
4. Publish another staging build while editing a form. Check that it survives, then close all library tabs and the app. Reopen to verify activation and cache cleanup.

## Library push notifications

Students and the designated Education Secretary can open the bell and select **Enable notifications** on each device. Notification permission is optional. The bell always shows the five latest relevant records after an online sync. The unread dot is local to the account, role and browser.

| Event | Device alert | Tap destination |
| --- | --- | --- |
| A student submits a pending request | The active Education Secretary matching `BOOK_REQUEST_EMAIL_TO` gets **New book request** | Book requests |
| Staff issue a book to a student, directly or from a request | The borrower gets **Book issued to you** | My books |

The existing request email continues independently. Staff self-loans do not generate student alerts. Success in the circulation screen means Firestore accepted the operation. Push delivery depends on opt-in, device connectivity and system notification settings.

### Deploy

1. Deploy the reviewed build to the existing HTTPS Pages site and the separate scheduled Worker. Both must use the same Firebase project and the existing server bindings `FIREBASE_ADMIN_PROJECT_ID`, `FIREBASE_WEB_API_KEY`, `FIREBASE_SERVICE_ACCOUNT_JSON`, `BOOK_REQUEST_APP_ORIGIN` and `BOOK_REQUEST_EMAIL_TO`. The origin must match the browser's origin exactly. Use dedicated test bindings and a separate Firebase project for staging.
2. Verify the Pages route `POST /api/notifications/push` and the existing Worker schedule `*/5 * * * *`. Pages handles immediate delivery after a successful write. The Worker checks up to 12 recent requests and 12 recent loans within a 20-minute window for missed calls. It retries explicit provider rate limits and server failures up to three attempts total. An ambiguous network failure is not replayed. The post-commit browser wake-up retries transient server or network failures once. In-app activity remains available even when a push is missed.
3. The first eligible device enrollment generates a shared VAPID signing identity in `libraryPushConfig/v1`. Only the public key reaches the browser. Protect this record and backups as secrets. Deleting or rotating it requires re-enrollment. Keep this collection, `libraryPushDevices` and `libraryPushReceipts` inaccessible to all client roles. The existing rules already deny access. No new Firebase client configuration is required. The activity list uses the existing studentId and borrowDate index.
4. Close all existing app windows and library tabs and reopen online so the new service worker activates. On iPhone or iPad use the installed Home Screen app. Tap the bell, enable notifications and allow the device prompt. If blocked, allow notifications in site and operating system settings. For a shared device choose **Turn off notifications** or sign out before handing it over.

### Device privacy and checks

- Subscriptions use the device endpoint, browser keys, account ID, role and a random binding. Alerts omit names and book titles. Book alerts open only the two protected routes; the explicit test alert opens the library home page. The worker checks local consent again on receipt and tap. Sign-out removes local consent first and attempts remote revocation. An account can register up to five devices. The app verifies that the active service worker supports the current push protocol, then verifies the signed-in device's subscription and signing key when the bell opens or the navigation mounts, refreshing registrations after seven days. A missing, expired, rejected or mismatched subscription displays **Reconnect notifications** instead of claiming delivery is enabled. The optional **Troubleshoot notifications** disclosure contains **Send test notification**, limited to one per minute per device. During cooldown the button is disabled and shows the remaining time rather than a failed-request error. A test is confirmed only when the active service worker has successfully called the device notification API and saved a local, account-bound receipt. Provider acceptance by itself is not proof that a phone displayed the alert. An older active service worker prompts the user to close all library windows/tabs and reopen without deleting consent. If the test is accepted but not visible, fully close and reopen the installed PWA, confirm site and OS notification permissions, and check Do Not Disturb/battery restrictions. If the in-app activity exists but the test fails, inspect sanitized provider HTTP status logs and confirm both deployed runtimes share the correct project and signing key. They expire after 90 days without renewal. The scheduled Worker cleans up expired subscriptions and day-old delivery receipts. Never log endpoints, tokens, private keys or message contents.
- Run `npm run check` and the two Chromium scripts from Library CI. The push tests use fake providers, independent payload decryption and a captured notification display call. CI also executes the actual sender with mocked outbound HTTP in the Cloudflare workerd runtime (pinned Wrangler), not just Node. This catches runtime-specific fetch failures: `redirect: 'error'` throws before sending a POST in an unflagged Cloudflare runtime, so the sender uses `redirect: 'manual'` and rejects 3xx responses without following them. No new compatibility flags or secrets are required. The Firestore emulator verifies the server-only collections.
- For an end-to-end check, use separate test accounts and two phones on staging. Enable notifications on both and close the secretary's app. Request a test book, confirm one alert plus the existing test email, and tap to review. Close the student's app, issue the book and tap the student's alert to check the due date. Repeat with a direct issue. Confirm a different student receives nothing. Check opt-out and sign-out on a shared phone. Do not use production members for test messages.

## Performance optimization rollout

See [the performance audit and architecture](docs/PERFORMANCE_AUDIT.md),
[measured results](docs/PERFORMANCE_RESULTS.md), and
[the DSA implementation guide](docs/PERFORMANCE_LEARNING_GUIDE.md).

The optimized build adds the books composite index `category ASC, title ASC`
and exempts book description from indexing. No client access rules or production
data migration changes. Before release, deploy the reviewed index configuration
and confirm the new composite is Enabled in the Firestore console. Existing
indexed queries remain supported. If the new category index is still building,
the app can use its safe single-field category fallback. The emulator verifies
authorization and query semantics but cannot certify deployed index readiness.
Keep main and production unchanged until review and test gates have passed.
