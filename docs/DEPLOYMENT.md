# Deployment — BSC Peshawar E-Library

## Hosting and release model

Cloudflare Pages serves the frontend and Functions; separate scheduled Worker recovers missed push operations. Production domain: `https://bscpeshawar.online`. Use `PRODUCTION_SETUP.md`, not the historical Vercel section of README, as the deployment authority. Configure the Firebase web settings and Cloudinary public settings for the build; server credentials only in Pages/Worker secrets. Keep both runtimes on the same project, origin and notification settings. Deploy reviewed Firestore rules/indexes and verify index readiness; run the staging PWA/two-device smoke test first. Do not change DNS, auth domain, service account, VAPID identity, or reset production data without explicit approval.

## Release checklist

- Identify target environment, account/project and immutable source revision; verify the current setup before changes.
- Confirm the intended build, test results, configuration names, secret placement and rollback procedure.
- Obtain owner approval for production infrastructure or data changes. Use a staging or isolated test environment first when available.
- Never commit real secrets or claim successful deployment without checking its actual state.
