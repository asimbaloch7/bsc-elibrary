# Database and persistence — BSC Peshawar E-Library

## Current storage model

Firestore source of truth: `firestore.rules` and `firestore.indexes.json`. Main collections include `users`, `books`, `borrowRecords`, `bookRequests`, `categories`, `settings`, `bookIdentityLocks`, `loanLocks`, `deletedAccounts` and `bookCovers`. Server-only push collections (`libraryPushConfig`, `libraryPushDevices`, `libraryPushReceipts`) must remain unreadable by clients. Roles are student, secretary (Education Secretary), and admin; enforce server/rules permissions and eligibility, not just UI. Circulation and inventory/lock updates must remain transactional. The code default loan duration is 30 days (`src/lib/config.js`); verify current approved policy before changing it. Keep indexes consistent with bounded cursor queries and avoid broad reads.

## Change checklist

- Inspect current schema/migrations, validation, authorization, and persistence tests first.
- Document invariants and data lifecycle; plan backward-compatible migrations and rollback when appropriate.
- Use isolated test data, never real private records. Confirm backup and recovery before any authorized production migration.
- Never imply that a proposed persistence service or a client-side storage layer is production database infrastructure.
