# Acceptance checklist — run against a staging Firebase project

Automated Node logic tests passed. The following are manual/emulator acceptance requirements, NOT claimed as completed. The included rules are intended to enforce these policies; validate with Firebase Emulator Suite and a real staging project.

| Area | Test | Expected |
|---|---|---|
| Auth | Open root URL in a private browser or append ?demo=1 to live deployment | Sign-in page only; no demo, catalog or records before authentication |
| Auth | Attempt Firestore book, cover and category reads without a user | Denied by deployed rules |
| Auth | Sign out after browsing | Sign-in page immediately replaces protected content |
| Auth | Register via email/password | New `v2_users/{uid}` role student; verification required |
| Auth | Google first sign-in | Student profile created; no admin permission |
| Auth | Password reset, re-login, repeated Google login | Existing profile retained, no duplicate UID profile |
| Auth | Unverified user accesses Firestore catalog | Denied |
| Auth | User changes their own role by calling SDK directly | Denied |
| Role | Secretary attempts role promotion | Denied |
| Role | Admin updates another verified member to secretary | Succeeds; refresh target account, staff access available |
| Role | Admin suspends member | Protected reads/writes denied to member; own profile still accessible |
| Privacy | Student attempts to list all profiles, read other loans/progress or audit logs | Denied |
| Books | Admin/secretary adds title, edits copies, archives/restores | Catalog updates; history survives; cannot reduce below loan count through UI |
| Books | Student attempts to update a title or cover | Denied |
| Camera | On actual Android and iOS devices choose photo and take camera photo | Device picker or camera opens; compressed preview and persisted JPEG cover visible after reload |
| Image | Unsupported image or >25 MB | Clear error, no accidental upload |
| Catalog | Search by title/author/ISBN, filter category, paginate | Correct records, all required indexes ready |
| Circulation | Secretary issues directly from member row without request | Loan visible to student, stock decremented exactly once |
| Circulation | Two staff issue final copy concurrently | One transaction succeeds; no negative stock |
| Circulation | Same member and title issued twice | Second transaction rejected |
| Circulation | Return same loan twice | Second transaction rejected |
| Circulation | Good, damaged and lost close | Correct stock counts; preserved loan history |
| Requests | Student requests, cancels; staff approves or rejects | Status changes correctly; approval decrements stock; direct issue resolves matching pending request |
| Requests | Student attempts own approval/other request edit | Denied |
| Progress | Student marks own loan 100%, admin reports completion | Counts separately from returns |
| Progress | Student writes progress on another member's loan | Denied |
| Reports | Date on Monday/week boundary, prior-period returns, month/year boundary | Correct Pakistan-time inclusive start/exclusive end |
| Reports | Generate period containing >2,000 records | Clear failure, not silent partial output |
| Export | Values starting with spreadsheet formula characters | Escaped, no spreadsheet formula execution |
| Deployment | Cloudflare preview and custom domain with HTTPS | App loads, Firebase SDK allowed by CSP, both auth modes succeed |
| Mobile | Small-screen navigation, issue form, report tables | Usable, scroll contained, buttons reachable |
| Quotas | Firestore reads/writes/egress and storage measured with realistic usage | Within selected free plan |
| Migration | Existing catalog, student records and active loans reconciled | No record loss, stock and active locks match |

Before launch also review abuse controls (App Check where supported, Firebase Auth protections), accessibility, privacy policy, data retention, admin account security, browser compatibility, recovery/backup plan and production monitoring. If these checks fail, do not switch the live domain.
