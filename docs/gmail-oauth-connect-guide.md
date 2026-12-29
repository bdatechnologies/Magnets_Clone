# Connect Gmail (OAuth2) — Complete Feature & Setup Guide

**Branch:** `feat/restore-gmail-connect`  
**Status:** Verified end-to-end (OAuth connection + live Gmail API send confirmed)

This document covers the complete **Connect Gmail** OAuth2 integration inside **Account Settings → Email & Gmail Sync**, including every file involved, how the flow works, required environment variables, Google Cloud Console configuration, and troubleshooting.

---

## 1. What Was Restored on This Branch

The **Connect Gmail** OAuth2 card had been removed in commit `5bf5b12` (`feat(email): route emails via platform smtp/ses, disable gmail connect, update onboarding`), leaving the backend routes intact.

On `feat/restore-gmail-connect`:
- Restored the **Connect Gmail** card side-by-side with **Custom SMTP** in `components/integration/EmailSenderSection.tsx`.
- Restored OAuth redirect query handling (`?gmail=connected` and `?gmailError=...`) with inline retry feedback.
- Hardened `handleDisconnectGmail` to check `res.ok` before clearing local state.
- Kept the **Gmail Active** / **Custom SMTP Active** badge logic accurate (without the old misleading *"Gmail Sync Required"* warning, because platform SMTP/SES fallback remains enabled).
- Kept `<GmailSyncTour />` commented out in `components/dashboard/dashboard-shell.tsx` so users are not shown forced dashboard popups.

---

## 2. Complete File Map

| Layer | File | Purpose |
|---|---|---|
| **UI Card** | `components/integration/EmailSenderSection.tsx` | Side-by-side **Connect Gmail** (OAuth2) and **Custom SMTP** cards, connect/disconnect handlers, `?gmail=` / `?gmailError=` handling |
| **Settings Page** | `app/dashboard/settings/page.tsx` | Hosts the **Email & Gmail Sync** tab and auto-selects it when `?tab=email`, `?gmail=`, or `?gmailError=` is present |
| **OAuth Start** | `app/api/account/gmail/connect/route.ts` | Generates a random CSRF `state` token (httpOnly cookie `gmail_oauth_state`) and redirects to Google OAuth with `gmail.send`, `userinfo.email`, and `userinfo.profile` scopes |
| **OAuth Callback** | `app/api/account/gmail/callback/route.ts` | Verifies CSRF `state`, exchanges code for tokens, fetches Gmail address, encrypts tokens with AES-256-GCM, and saves `gmailOAuth` on the logged-in account |
| **Disconnect** | `app/api/account/gmail/disconnect/route.ts` | Revokes the token on Google's side and clears `gmailOAuth` fields in MongoDB |
| **OAuth Helper** | `lib/gmail-oauth.ts` | Defines `GMAIL_STATE_COOKIE` and `revokeGmailAccess()` (best-effort revoke, never throws) |
| **Encryption** | `lib/encryption.ts` | AES-256-GCM `encrypt()` / `decrypt()` using `ENCRYPTION_SECRET` (minimum 32 characters) |
| **Email Sender** | `lib/email.ts` | Sends emails via **1. Gmail OAuth2 REST API** → **2. Custom SMTP** → **3. Platform SMTP/SES fallback** |
| **Account Controller** | `lib/controllers/account.ts` | Returns sanitized `gmailOAuth` (`connected`, `gmailAddress`, `fromName`) via `getAccountByEmail` and revokes Gmail access on account deletion |
| **Optional Tour** | `components/dashboard/gmail-sync-tour.tsx` | Coachmark tour (exists in repo; currently commented out in `dashboard-shell.tsx`) |

---

## 3. End-to-End Flow

```text
1. User clicks "Connect Gmail" in /dashboard/settings?tab=email
        │
        ▼
2. GET /api/account/gmail/connect
   • Checks authenticated session
   • Sets httpOnly cookie `gmail_oauth_state` (10 min expiry, SameSite=Lax)
   • Redirects to https://accounts.google.com/o/oauth2/v2/auth
     with scopes: gmail.send, userinfo.email, userinfo.profile
     and access_type=offline, prompt=consent select_account
        │
        ▼
3. User approves access in Google
        │
        ▼
4. GET /api/account/gmail/callback?code=...&state=...
   • Validates `state` with timing-safe comparison against cookie
   • Clears `gmail_oauth_state` cookie
   • Gets account owner from session (never from URL)
   • Exchanges `code` for `access_token` + `refresh_token`
   • Fetches Gmail address via Google userinfo endpoint
   • Encrypts tokens with AES-256-GCM (`ENCRYPTION_SECRET`)
   • Saves `gmailOAuth.{connected, gmailAddress, accessToken, refreshToken, tokenExpiry, fromName}` in MongoDB
   • Redirects to /dashboard/settings?tab=email&gmail=connected
        │
        ▼
5. Settings UI refreshes account state via `getAccountByEmail`
   • Displays "Connected" badge + green Active banner with the Gmail address
        │
        ▼
6. Sending emails (`lib/email.ts`)
   • Priority 1: Gmail OAuth2 REST API (refreshes access token on each send)
     → Logs: [GMAIL-OAUTH] Email sent: <messageId> to: <recipient>
   • Priority 2: Custom SMTP (if enabled & verified)
     → Logs: [CUSTOM-SMTP] Email sent: <messageId> to: <recipient>
   • Priority 3: Platform SMTP / Amazon SES fallback
     → Logs: [PLATFORM-SMTP] Email sent: <messageId> to: <recipient>
   • If Google returns `invalid_grant` / `unauthorized_client`, Gmail is automatically
     marked disconnected and sending falls back safely.
```

---

## 4. Required Environment Variables

Add these to `.env.local` (local dev) and your hosting provider (Vercel / UAT / Production):

```env
GOOGLE_CLIENT_ID=<your-google-oauth-client-id>
GOOGLE_CLIENT_SECRET=<your-google-oauth-client-secret>
GOOGLE_GMAIL_REDIRECT_URI=http://localhost:3000/api/account/gmail/callback
ENCRYPTION_SECRET=<random-secret-at-least-32-characters-long>
```

> **Important:**
> - For production, set `GOOGLE_GMAIL_REDIRECT_URI=https://funnels.co.in/api/account/gmail/callback` (or leave unset to derive `${req.nextUrl.origin}/api/account/gmail/callback`).
> - `ENCRYPTION_SECRET` **must** be at least **32 characters** long; `lib/encryption.ts` throws an error if missing or shorter.
> - Changing `ENCRYPTION_SECRET` invalidates previously encrypted Gmail/SMTP tokens.

---

## 5. Google Cloud Console Setup (Required)

All steps below must be done inside the **same Google Cloud project** that owns `GOOGLE_CLIENT_ID`.

### Step A — Enable the Gmail API
1. Open **APIs & Services → Library**:  
   `https://console.cloud.google.com/apis/library/gmail.googleapis.com`
2. Select the project matching `GOOGLE_CLIENT_ID`.
3. Click **Enable** (verify it shows **API Enabled**).

> Without this, OAuth sign-in will appear to connect, but sending will fail with `403 SERVICE_DISABLED` and silently fall back to the platform SMTP.

### Step B — Add Authorized Redirect URIs
1. Open **APIs & Services → Credentials**:  
   `https://console.cloud.google.com/apis/credentials`
2. Open the **OAuth 2.0 Client ID** matching `GOOGLE_CLIENT_ID`.
3. Under **Authorised redirect URIs**, keep any existing NextAuth login URIs (`/api/auth/callback/google`) **and add** the Gmail Connect callback URIs:
   - Local: `http://localhost:3000/api/account/gmail/callback`
   - Production: `https://funnels.co.in/api/account/gmail/callback`
   - Add any other UAT/staging domains using `/api/account/gmail/callback`
4. Click **Save** and wait **1–2 minutes** for propagation.

### Step C — Configure Audience / Test Users (if in Testing mode)
1. Open **Google Auth Platform → Audience**:  
   `https://console.cloud.google.com/auth/audience`
2. If Publishing status is **Testing**, add every Gmail address that needs to connect under **Test users** and click **Save**.

---

## 6. How to Verify It Works

1. Start the app (`npm run dev`) and open `http://localhost:3000/dashboard/settings?tab=email`.
2. Confirm **Connect Gmail** (left) and **Custom SMTP** (right) render side-by-side.
3. Click **Connect Gmail**, choose a Google account, and approve the send permission.
4. Confirm you are redirected back to `?tab=email` with the green **Active** banner showing your connected Gmail address.
5. Submit a test lead on any funnel page and check:
   - **Server logs** show:
     ```text
     [GMAIL-OAUTH] Email sent: <id> to: <recipient>
     ```
   - **Recipient inbox** shows the email came from the connected Gmail address (not the company SMTP).
   - **Connected Gmail Sent folder** contains the sent email.
6. Test **Disconnect** — confirm the card resets to the **Connect Gmail** button.

---

## 7. Common Issues & Fixes

| Symptom | Cause | Fix |
|---|---|---|
| `Error 400: redirect_uri_mismatch` | Only `/api/auth/callback/google` is listed in Google Cloud Console, not `/api/account/gmail/callback` | Add exact `/api/account/gmail/callback` URL(s) under **Authorised redirect URIs** and click **Save** |
| Gmail shows **Connected**, but emails still send from company SMTP (`@bdatech.in` / `@mail.funnels.co.in`) | **Gmail API** is disabled in the Google Cloud project (`403 SERVICE_DISABLED`) | Enable **Gmail API** in the project matching `GOOGLE_CLIENT_ID` and wait 1–2 minutes |
| `You need additional access` when opening Google Cloud Console link | Signed into the wrong Google account in Chrome | Switch to the Google account that owns the project |
| `Google did not return a refresh token` | Google already issued a refresh token previously for a different stored Gmail address | Remove the app at `https://myaccount.google.com/permissions` and reconnect |
| `ENCRYPTION_SECRET is missing or shorter than 32 characters` | Missing or short env var | Set a random 32+ character `ENCRYPTION_SECRET` and restart |
