# BSC E-Library 2.0

A standalone implementation of a mobile-first physical library management portal for Baloch Students Council. The source is designed to run on Cloudflare Pages with Firebase Authentication and Cloud Firestore (Spark plan). No paid functions, image-hosting service or framework build dependencies are required. This is a new implementation, not an inspected checkout or a merged patch of the original `asimbaloch7/bsc-elibrary` repository. All example records are fictional.

## Quick start — real Firebase authentication

Use Node.js 22 or later. Read [REAL-AUTH.md](REAL-AUTH.md) for Firebase setup. Copy `.env.example` to `.env.local`, fill the public Firebase web settings, enable Email/Password and Google in Firebase and deploy the Firestore rules/indexes to the intended **separate staging project**. Then run:

```sh
npm test
npm run dev
```

Open http://localhost:8080/. The entry page is sign-in; verified students land in the catalog. There is no public catalog or demo in the production build. For an explicitly isolated local demonstration only, use `npm run demo` and open the same local URL. Restart the server after changing source or environment configuration. No npm dependencies are required.

## Feature implementation

- Email/password signup and sign-in, Google popup sign-in, email verification, password reset, automatically created student profile. Profile fields include name, email, university, department, phone. All created profiles appear in a paginated directory for staff. The first administrator must be promoted manually in Firebase Console.
- Student, Education Secretary and Administrator roles. Only administrators can modify other members' roles and suspend/reactivate them. Staff cannot promote themselves. Firestore rules enforce access. Inactive or unverified users cannot access the catalog.
- Mobile-friendly catalog with categories, language, author, ISBN, shelf, publisher, year, condition and quantity. Create, edit, archive/restore, title/author/ISBN prefix search, category filters and CSV export. Archive instead of destructive deletion so circulation history is retained. Category creation, archive/restore and built-in defaults.
- Separate image picker and rear-camera capture input. Browser resizes the image to max 640 px and compresses to JPEG, with encoded payload capped at 160,000 characters. Covers are stored in a separate restricted Firestore collection and lazy-loaded on visible catalog cards. The photo picker/camera UX depends on device/browser; JPEG and PNG are the safest inputs. No Cloud Storage or unsigned uploads.
- Staff can directly issue a book from the member directory, a book detail or the circulation page. Student requests are optional. Transactions decrement inventory and create a loan plus duplicate-loan lock. Good-condition returns restore stock; damaged/lost closes remove a copy from lendable inventory. Renewals extend due dates. Staff may approve/reject requests; students may cancel pending requests and request unavailable titles (waiting request, not an automated reservation queue).
- Student dashboard: catalog, loans, due/overdue status and reminders, saved books, progress percentage and notes, public-to-members ratings/reviews, book suggestions, announcements and profile. Progress is self-reported, not proof of reading. Notes are visible to staff; profiles are not visible to other students.
- Secretary dashboard: counts of active titles, registered profiles, active loans, overdue loans, pending requests, latest circulation and announcements. Member details show lifetime loan counts and reading completions (up to reporting cap). Staff also have requests, donation records, suggestions and audit log.
- Daily, Monday-start weekly, monthly and yearly reports for a selected date, computed in Pakistan Standard Time. Separate issue, good-condition return, late return, lost/damaged and student-reported completion figures. Popular titles and per-student breakdown, CSV and browser printing/PDF. No scheduled jobs. Inventory and loan exports. Report/export requests fail visibly above 2,000 records per query rather than silently truncate.
- Dark/light mode, responsive navigation, basic keyboard-accessible forms, Cloudflare security headers and paginated queries.

## Project structure

```
public/                 Static deployable website
  index.html            App entry point
  app.js                UI and workflows
  styles.css            Responsive design
  config.js             Firebase public web configuration
  core.js               Dates, validation, CSV, compression
  service.js            Transactional circulation and inventory
  firebase-adapter.js   Live Auth and Firestore adapter
  demo-adapter.js       Local demonstration only
  _headers              Cloudflare Pages security headers
firestore.rules         Database access rules
firestore.indexes.json  Query indexes, cover index exemption
firebase.json           Firebase CLI settings
build.js                Builds live site from environment configuration
tests/                  Node tests
DEPLOYMENT.md           Setup and release instructions
ACCEPTANCE.md           Required production acceptance checks
```

## Verification status and limits

The original package passed 12 logic tests. Run `npm test` for the additional authentication and configuration tests. A production build now requires Firebase web configuration. Browser automation could not navigate to the test application due to environment restrictions; visual rendering, mobile camera hardware, real Google authentication, Firestore rules compilation/emulator behavior, security headers in a deployed site and live Firebase integration have NOT been verified. Do not call this production-ready until the acceptance checklist passes.

This project deliberately uses a lightweight static JavaScript architecture instead of the original React/Vite project, which could not be cloned or inspected. It uses distinct `v2_` collections; do not apply these rules to an existing live Firestore project without a review and migration plan. No current users or real records were migrated or accessed. Do not replace the existing application or main branch without testing.

The current model tracks inventory by quantity (not individual copy barcodes). Search is a prefix query, not full text. The current data model uses ISO timestamps from the client clock; operational writes are trusted staff actions, but reading progress is student-reported and editable, so historical completion figures may change. For immutable audited timestamps and scheduled reporting at larger scale, add a trusted service/event ledger with server-side timestamps. Staff are trusted to administer the database; rules restrict ordinary students but are not a defense against malicious authorized staff deliberately tampering with loan or inventory fields. Audit records are append-only for clients, but not a compliance-grade ledger. The app has no notification email/push background jobs, account merge workflow, automatic reservation queue, individual-copy IDs, bulk CSV import, digital card, leaderboard, reading goals, or licensed ebook hosting. Those remain future enhancements. The feature branch contains the source. No custom domain or provider account has been configured by this repository.
