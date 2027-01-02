# BSC E-Library

The original React/Vite library portal, connected to Firebase Authentication and Cloud Firestore. See [production setup](PRODUCTION_SETUP.md) for local development, authentication, rules deployment, Cloudflare Pages, compatibility notes and acceptance checks.

# BSC-Peshawar — Student E-Library

A borrow-and-return library for the Baloch Students Council, Peshawar. Students browse the catalog, see who currently holds a copy, and track due dates. Admins manage stock and issue or return physical books.

There is **no payment, fine, or checkout flow**. The app stays on Firebase Spark (free) plus Cloudinary’s free unsigned uploads for cover images.

## Stack

- React + Vite
- React Router
- Firebase Authentication (email/password)
- Cloud Firestore
- Cloudinary unsigned image uploads
- Vercel for hosting

## 1. Clone and install

```bash
npm install
cp .env.example .env
```

## 2. Firebase project (Spark / free)

1. Open [Firebase Console](https://console.firebase.google.com/) and create a project (Google Analytics is optional).
2. Add a **Web** app. Copy the config values into `.env`:

```
VITE_FIREBASE_API_KEY=
VITE_FIREBASE_AUTH_DOMAIN=
VITE_FIREBASE_PROJECT_ID=
VITE_FIREBASE_STORAGE_BUCKET=
VITE_FIREBASE_MESSAGING_SENDER_ID=
VITE_FIREBASE_APP_ID=
```

`STORAGE_BUCKET` is part of the standard web config. This app does **not** use Firebase Storage, so there is no Storage billing.

3. **Authentication** → Sign-in method → enable **Email/Password**.
4. **Firestore Database** → Create database → start in **production mode** → choose a region.
5. Open the **Rules** tab and paste the contents of `firestore.rules`, then **Publish**.
6. Open the **Indexes** tab (or run `firebase deploy --only firestore:indexes` if you use the Firebase CLI) so the compound indexes in `firestore.indexes.json` can build. If a query fails in the browser, Firebase prints a link that creates the missing index.

### Seed the admin account

Registration always creates a **student**. Promote one person to admin by hand:

1. **Authentication** → **Add user** with the admin email and password, **or** register normally through the app first.
2. Copy that user’s **UID**.
3. **Firestore** → `users` collection → **Add document**.
4. Set the document ID to the **same UID**.
5. Fields:

| Field | Type | Value |
| --- | --- | --- |
| `name` | string | Admin’s name |
| `email` | string | Same email as Auth |
| `role` | string | `admin` |

If the person already registered as a student, open their existing `users` document and change `role` from `student` to `admin`.

### Optional loan period

Default loan length is **14 days** (`src/lib/config.js`). To override it without a code change, create `settings/library` in Firestore:

| Field | Type | Value |
| --- | --- | --- |
| `loanPeriodDays` | number | `14` |

## 3. Cloudinary (cover images)

1. Create a free account at [Cloudinary](https://cloudinary.com/).
2. Note the **Cloud name** on the dashboard.
3. **Settings → Upload → Upload presets → Add upload preset**.
4. Set **Signing Mode** to **Unsigned**.
5. Optional: set **Folder** to `bsc-peshawar-covers` so covers stay together.
6. Save the preset name and add both values to `.env`:

```
VITE_CLOUDINARY_CLOUD_NAME=
VITE_CLOUDINARY_UPLOAD_PRESET=
```

The React app uploads with `FormData` to `https://api.cloudinary.com/v1_1/<cloud_name>/image/upload`. The API secret never ships to the browser. Replacing a cover uploads a new file and stores the new URL / public ID; deleting the old Cloudinary asset needs a signed API call, which this free-tier frontend does not perform.

Client-side checks before upload: JPG, PNG, or WEBP, max 2MB.

## 4. Run locally

```bash
npm run dev
```

Open the printed localhost URL. Sign in as the seeded admin to add books, or register as a student to browse.

## 5. Deploy on Vercel

1. Push this repo to GitHub.
2. [Import the project in Vercel](https://vercel.com/new).
3. Framework preset: **Vite**.
4. Add the same `VITE_*` variables from `.env` under **Project Settings → Environment Variables**.
5. Deploy. `vercel.json` already rewrites every path to `index.html` so React Router works on refresh.

After deploy, add the Vercel domain under Firebase Authentication → **Authorized domains**.

## Firestore collections

**`books`** — one document per title (`title`, `author`, `isbn`, `category`, `description`, `coverImageUrl`, `coverImagePublicId`, `totalCopies`, `availableCopies`, `createdAt`).

**`borrowRecords`** — one document per issue event (`bookId`, `bookTitle`, `studentId`, `studentName`, `borrowDate`, `dueDate`, `returnDate`, `status`). Stored status is `borrowed` or `returned`. The UI treats a still-out copy as **overdue** when `dueDate` is in the past. No Cloud Function is required.

**`users`** — document ID = Auth UID (`name`, `email`, `role`: `admin` | `student`).

## Security rules (summary)

- Signed-in users can read the catalog.
- Students can read their own user document and their own borrow records.
- Active (`status == "borrowed"`) records are readable so book pages can show “Borrowed by … due back …”.
- Only admins can write `books` and create/update `borrowRecords`.
- New self-serve accounts can only create a `users` document with `role: "student"`.

## Scripts

```bash
npm run dev      # local Vite server
npm run build    # production build
npm run preview  # preview the production build
```

## AI agent and developer handover

Start with [AGENTS.md](AGENTS.md), the shared project and contributor guide. Claude Code, Gemini and GitHub Copilot have small adapter instruction files pointing to the same guide. The linked engineering documents cover architecture, persistence, development commands, deployment, roadmap and known issues. They distinguish current source from future plans and unverified live behavior.
