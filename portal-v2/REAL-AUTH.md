# Real authentication and catalog — setup checklist

This branch contains real Firebase client authentication, not simulated accounts. Firebase project configuration and provider enablement must be performed by the project owner. The application cannot provision your Firebase account or infer its web settings.

## Firebase
1. Create a separate Firebase Spark staging project. Do not replace rules in the existing library's live Firebase project; v2 uses a separate schema and migration is not complete.
2. Project settings → General → Your apps → Web app. Copy the public web SDK fields into `.env.local` in this folder (see `.env.example`). Do not use service-account keys, private credentials or passwords.
3. Authentication → Sign-in method: enable Email/Password and Google. Choose a project support email. Add `localhost`, the Cloudflare preview hostname and `bsc-library.balochcoder.com` to Authorized domains as appropriate. Google popup must be allowed by the browser.
4. Create Firestore and deploy the supplied rules and indexes to the **staging** project:

```sh
firebase login
firebase deploy --only firestore:rules,firestore:indexes --project YOUR_STAGING_PROJECT_ID
```

5. Start the application with `npm run dev`. Visit http://localhost:8080/. Register by Google or email/password; email/password members must verify their email. On first sign-in the app creates `v2_users/{uid}` with role student, preserving the same profile on subsequent logins.
6. In the Firestore Console, promote your own verified account by editing its `v2_users/{uid}` role to `admin` (status active). Sign out and sign in again. Seed categories and add actual books. Use another account to test the student catalog and permissions.
7. Run `npm test` and all relevant manual checks in ACCEPTANCE.md. Confirm anonymous Firestore reads are denied; Google and email registration both succeed; catalog contains only actual records; logout returns to login.

## Cloudflare
Root directory `portal-v2`, framework None, build `npm run build`, output `dist`, Node 22+. In Pages Settings → Variables and Secrets, set the VITE_FIREBASE_* names in .env.example using the appropriate Firebase project's public web values for preview and production. Missing required values deliberately fail the live build. Do not set demo mode on Pages. Use Git integration for automatic deployments and do not merge to main until acceptance testing passes.

## Local demo
Only `npm run demo` produces a demo build, restricted to localhost. Production builds remove the demo adapter and ignore any ?demo=1 query. The demo has fictional data and no real authentication. Never deploy it.

## Provider documentation
- https://firebase.google.com/docs/auth/web/google-signin
- https://firebase.google.com/docs/auth/web/password-auth
- https://firebase.google.com/docs/firestore/security/get-started
- https://developers.cloudflare.com/pages/configuration/build-configuration/
