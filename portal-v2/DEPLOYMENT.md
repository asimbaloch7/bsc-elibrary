# Deployment and migration runbook

## 1. Test separately from production

Create a new Firebase project (Spark) for staging. Do not deploy the supplied rules into your existing project's live database as-is: these rules are default-deny for any collection outside the `v2_` namespace, so that would break the existing app. Use the new project until a migration and compatibility review is complete.

1. Firebase Console → Project settings → General → Add app → Web. Copy the Firebase web config values into `public/config.js`. The web config is public, unlike service account credentials. Never commit admin credentials, private keys or tokens.
2. Build → Authentication → Sign-in method: enable Email/Password and Google. Choose an appropriate support email for Google. Use one account per email, enable email enumeration protection and set a strong password policy. In Settings → Authorized domains add your Pages project hostname, `bsc-library.balochcoder.com`, and `localhost` for staging only. Set up your consent screen if required by your project. Test Google popups on desktop and mobile. If browser popup restrictions interfere, use the email/password route or add a properly tested redirect flow.
3. Build → Firestore Database: create the database in production mode. Select a suitable region before creation (location cannot easily be changed). Keep billing off if required. Set the web config's `authDomain` to the Firebase-provided domain.
4. Deploy rules and indexes from this folder. Install the Firebase CLI if not available (`npm install -g firebase-tools`), then:

```sh
firebase login
firebase deploy --only firestore:rules,firestore:indexes --project YOUR_NEW_STAGING_PROJECT_ID
```

Wait for indexes to become ready. Verify the rules compile and that all tests in ACCEPTANCE.md pass. The supplied indexes are based on code query patterns; deploy/test them, and follow any Firebase missing-index error if an additional index is needed. Only permit verified, authorized accounts to use real data.

5. Register the first administrator through the app and verify their email. In Firestore Console → `v2_users` → document whose ID is that Firebase Auth UID, change the `role` field from `student` to `admin`. Keep `status` as `active`. Sign in again or refresh. Never add a public “make me admin” endpoint. A verified Google account may create its profile without separate email confirmation. Set up a second authorized administrator for account handover, and restrict Firebase Console project permissions. The console bootstrap operation is not an app audit event.
6. Admin → Categories → Add defaults, then add titles and test with a separate student. Registration is open to anyone with a verified email by design; use account status controls and consider an institutional approval policy if council membership should be restricted.

## 2. Cloudflare Pages

The static build copies `public` to `dist` and has no runtime Cloudflare Functions. Cloudflare Pages' free static delivery does not remove Firebase quotas. Use Git integration for repeatable deployments (preferred):

- Workers & Pages → Create application → Pages → Connect to Git.
- Authorize your GitHub repository and choose the intended preview/production branch only after review.
- Framework preset: None.
- Root directory: `portal-v2` if you adopt the safe nested-repository strategy below, otherwise the root of this source project.
- Build command: `npm run build`.
- Build output directory: `dist`.
- Environment: Node.js 22 or later.

You can alternatively run `npm run build` and upload the contents of `dist/` through Pages Direct Upload, if you do not want Git integration. Rebuild after entering Firebase web config. The included `dist` has blank configuration until you rebuild. Test on the `pages.dev` staging URL before attaching the production hostname.

## 3. Custom subdomain

In Cloudflare Pages → project → Custom domains → Set up a custom domain → enter `bsc-library.balochcoder.com`. Follow the DNS instructions presented by Cloudflare; if the DNS zone is hosted elsewhere, use the exact CNAME target supplied by Cloudflare, commonly your project's `pages.dev` hostname. Do not replace or delete unrelated DNS records. Confirm TLS issuance and add the hostname to Firebase Authentication's Authorized domains. Keep the old Vercel deployment untouched until cutover succeeds.

## 4. Safe Git branch strategy for the existing repository

The original repository could not be cloned in this environment. The new source is independent. Review it locally and put it in `portal-v2/` on a feature branch. This approach leaves legacy files intact; it does not merge the React UI or migrate data. Example from a clean checkout:

```sh
git clone https://github.com/asimbaloch7/bsc-elibrary.git
cd bsc-elibrary
git switch main
git pull --ff-only origin main
git switch -c feature/complete-library-portal
```

Extract the ZIP's `bsc-library-v2` directory into the checkout and rename that directory to `portal-v2`. If `portal-v2` already exists, stop and review it instead of overwriting. Then:

```sh
cd portal-v2
npm test
npm run build
cd ..
git status
git add portal-v2
git diff --cached --stat
git diff --cached
git commit -m "feat: add BSC library v2 portal and Cloudflare deployment"
git push -u origin feature/complete-library-portal
```

Open a pull request and deploy a preview using root directory `portal-v2`. Do not merge or redirect the live domain until Firebase acceptance tests and data migration are complete. Git credentials and Cloudflare access are required to execute the remote operations; this package has not performed them.

## 5. Migration and backups

Use the original source and schema to plan a migration. Export existing Firestore collections and confirm real field names, timestamps, role values and stock semantics; map to `v2_books`, `v2_users`, `v2_loans`, etc. Maintain Firebase Auth UIDs if retaining the existing Auth project; a new project requires an authorized Auth export/import or re-registration and explicit UID mapping. Avoid writing service account secrets into the browser. Existing active loans must map to matching locks and reconcile available/total copies. Preserve historical returns and timestamps; test counts and sample records before cutover. If using the same Firebase project, merge existing and new rules and indexes rather than replacing them blindly. New data requires privacy notice, consent for profile fields, staff access review and backup procedures. CSV exports are convenience reports, not full database backups.

## 6. Free usage monitoring

Check Firebase Firestore Usage and Firebase Auth usage. The free plan has quotas; large report ranges and covers consume reads/storage/egress. This app uses pagination (30 rows), lazy cover loads and on-demand reports, not background polling. Aggregate counts are billed according to Firestore's aggregation read rules. Compressed covers can use up to roughly 160 KB per title before document overhead; keep an eye on storage and migrate covers to an authenticated object-storage approach if the catalog grows. Do not enable paid billing unless the council approves it. Cloudflare Pages limits and Firebase quotas are subject to change; verify provider dashboards before rollout.

Official documentation:
- https://developers.cloudflare.com/pages/platform/limits/
- https://developers.cloudflare.com/pages/configuration/custom-domains/
- https://firebase.google.com/docs/auth/web/password-auth
- https://firebase.google.com/docs/auth/web/google-signin
- https://firebase.google.com/docs/firestore/quotas
- https://firebase.google.com/docs/firestore/security/get-started
