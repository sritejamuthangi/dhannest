# Google Cloud OAuth setup — Drive backup & sync

DhanNest uses Google Identity Services (GIS) with a Google Cloud **OAuth 2.0 Web client ID** so you can back up to and sync through your own Google Drive. Tokens live in memory only and are never stored.

Set `NEXT_PUBLIC_GOOGLE_CLIENT_ID` in `.env.local` (or your deployment env) to enable Drive features. Leave it empty and Drive backup/sync stay hidden.

## 1. Create a Google Cloud project

1. Go to the [Google Cloud Console](https://console.cloud.google.com/).
2. Click the project selector → **New Project**.
3. Give it a name (e.g. "DhanNest") and create it.

## 2. Enable the Google Drive API

1. In the Cloud Console, go to **APIs & Services → Library**.
2. Search for "Google Drive API" and click it.
3. Click **Enable**.

## 3. Configure the OAuth consent screen

1. Go to **APIs & Services → OAuth consent screen**.
2. Choose **External** (unless you're in a Google Workspace org and want internal-only).
3. Fill in:
   - **App name:** DhanNest
   - **User support email:** your email
   - **Developer contact information:** your email
4. **Scopes:** Add these two:
   - `https://www.googleapis.com/auth/drive.appdata` — private app folder for backups & sync batches
   - `https://www.googleapis.com/auth/drive.file` — files you create or share (shared groups)
5. **Test users:** Add your own Google account. (The app stays in "Testing" mode until you publish; test users can sign in.)

## 4. Create the OAuth client ID

1. Go to **APIs & Services → Credentials**.
2. Click **Create credentials → OAuth client ID**.
3. **Application type:** Web application.
4. **Name:** DhanNest Web Client.
5. **Authorized JavaScript origins:** add your site origins, e.g.
   - `http://localhost:3000` (local development)
   - `https://dhannest.sritejam.com` (production)
6. **Authorized redirect URIs:** leave empty (GIS token flow doesn't use them).
7. Click **Create**. Copy the **Client ID** — it looks like:
   `123456789012-abcdefghijklmnop.apps.googleusercontent.com`

## 5. Set the environment variable

Create or edit `.env.local` in the project root:

```bash
# Canonical origin of your deployment (no trailing slash).
NEXT_PUBLIC_SITE_URL=https://dhannest.sritejam.com

# Google OAuth 2.0 Web client ID from step 4.
NEXT_PUBLIC_GOOGLE_CLIENT_ID=123456789012-abcdefghijklmnop.apps.googleusercontent.com
```

`NEXT_PUBLIC_*` variables are public and inlined into the client bundle — that's expected; a client ID is not a secret.

Then restart the dev server:

```bash
pnpm dev
```

## 6. Verify

Open Settings → **Data & backup → Google Drive**. You should see **Connect Google Drive**. Clicking it opens the Google consent popup, and after granting access, "Back up now" becomes available.

If Drive features stay hidden:

- `NEXT_PUBLIC_GOOGLE_CLIENT_ID` is empty or has whitespace.
- Your origin isn't in **Authorized JavaScript origins** (you'll see a `popupBlocked` or `denied` error).
- The Drive API isn't enabled (step 2).

## Optional: shared groups (drive.file picker)

Shared groups use the Google Picker to let friends grant access to a shared group file. This additionally needs:

- `NEXT_PUBLIC_GOOGLE_API_KEY` — an API key restricted to the Picker API.
- `NEXT_PUBLIC_GOOGLE_APP_ID` — your Google Cloud project number.

These are optional; live groups are implemented (the **Live** tab in **Share group** uses the
Picker; share links keep working without them).

## Revoking access

In your Google Account, go to **Security → Third-party apps with account access** and remove DhanNest. This revokes the in-memory token the next time the app tries to use it.
