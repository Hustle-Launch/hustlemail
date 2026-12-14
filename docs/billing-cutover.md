# HustleMail Live Billing Cutover Checklist (Clerk Production + Stripe Live)

> **Purpose:** Operator runbook for Michael to activate live **$8/month Pro** billing on `https://mail.hustlelaunch.com` using Clerk Production + Stripe Live.
> **Pricing policy (settled — never modify):** Free Forever `$0/mo` (`free_user`), Pro `$8/mo` (`pro`, 1 managed domain, unlimited mailboxes), Managed `$80/domain/mo` (contact sales), Self-Hosted Free OSS.

---

## 1. Verified Infrastructure Snapshot

| Component | Production (Live) | Preview / Dev (Test Mode) |
|---|---|---|
| **Canonical Git Repo** | `Hustle-Launch/hustlemail` (`main`, Root Directory `apps/web`) | `Hustle-Launch/hustlemail` (preview branches) |
| **Legacy Repo (do not deploy)** | `michaelmonetized/codemail` (`~/Projects/codemail`) — archive/freeze; not linked to Vercel | — |
| **Vercel Project** | `hustle-launch/codemail-web` (`prj_9S6q8gOoldxJyUpIMJlwwtIxXWl9`) → `https://mail.hustlelaunch.com` | Same project (`Preview` target, `*.vercel.app`) |
| **Convex Deployment** | `prod:rare-swan-648` (`https://rare-swan-648.convex.cloud`) | `dev:frugal-oriole-112` (`https://frugal-oriole-112.convex.cloud`) |
| **Stale Convex Slug** | `melodic-wombat-416.convex.cloud` — **HTTP 404 (nonexistent)**; already removed from Vercel Prod | — |
| **Clerk Application** | `CodeMail` (`app_39aZuodR3msBxHWt8GISA4A0cHy`) | Same app |
| **Clerk Instance** | **Production** `ins_3N9GfE0By8pAbboPFGAn8MRiRNI` (`https://clerk.mail.hustlelaunch.com`) | **Development** `ins_39aZunkyK0yJezPwSWXRJGFrttQ` (`https://flowing-wasp-26.clerk.accounts.dev`) |
| **Clerk `convex` JWT Template** | `jtmp_3N9GfBeqMedH6LouXYtZ0Tp0w0z` (`aud: "convex"`, `email`, `email_verified`, `name`) | `jtmp_3IyBY2dL7XprbkxTyIEbezsr3hj` (`aud: "convex"`, `email`, `email_verified`, `name`) |
| **Clerk Billing State** | Disabled (`user_enabled: false`) until cutover below | Enabled (`user_enabled: true`, test gateway, `free_user` + `pro` $8/mo) |

---

## 2. Environment Variable Matrix (Names Only — Never Commit Values)

### Vercel (`hustle-launch/codemail-web`)

| Variable | Production Target | Preview Target | Sensitivity / Notes |
|---|---|---|---|
| `NEXT_PUBLIC_CONVEX_URL` | `https://rare-swan-648.convex.cloud` | `https://frugal-oriole-112.convex.cloud` | Plain/Encrypted; no trailing slash or newline |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_...` (`clerk.mail.hustlelaunch.com`) | `pk_test_...` (`flowing-wasp-26.clerk.accounts.dev`) | Prod key is domain-locked to `mail.hustlelaunch.com` |
| `CLERK_SECRET_KEY` | `sk_live_...` (Prod instance) | `sk_test_...` (Dev instance) | **Sensitive**, no trailing newline |
| `CLERK_WEBHOOK_SIGNING_SECRET` | `whsec_...` (Prod Svix secret — **add in Step 3B**) | **UNSET** | **Sensitive**, Production-only, no trailing newline; also accepts `CLERK_WEBHOOK_SECRET` |
| `RESEND_API_KEY` | `re_...` (Live Resend key — verify in Step 3A) | **UNSET** | **Sensitive**; required for Pro `POST /api/send` |
| `HUSTLEMAIL_DOMAIN` | `mail.hustlelaunch.com` (default if unset) | **UNSET** | Must match a verified sender domain in Resend (`noreply@<domain>`) |
| `ALLOW_TEST_BILLING_SEND` | **MUST REMAIN UNSET** | **MUST REMAIN UNSET** | Safety guard keeping test-mode `/api/send` fail-closed (HTTP 503) |

### Convex (`michael-c-hurley` / project `codemail`)

| Variable | `prod:rare-swan-648` | `dev:frugal-oriole-112` | Notes |
|---|---|---|---|
| `CLERK_FRONTEND_API_URL` | `https://clerk.mail.hustlelaunch.com` | `https://flowing-wasp-26.clerk.accounts.dev` | Must match that environment's Clerk issuer **only** (never cross-wire dev/prod) |
| `CLERK_JWT_ISSUER_DOMAIN` | **UNSET** (fallback only) | **UNSET** (fallback only) | Keep unset when `CLERK_FRONTEND_API_URL` is set |
| `RESEND_WEBHOOK_SECRET` | `whsec_...` (optional, for Resend inbound webhook) | Optional | Fail-closed Svix HMAC check in `convex/http.ts` at `https://rare-swan-648.convex.site/webhooks/resend` |

---

## 3. Exact Cutover Sequence (Follow In Order)

> **Why this order matters:** Enabling Clerk Billing in Production immediately clears `403 billing_not_enabled` so `/dashboard/billing` mounts `<PricingTable for="user" />` automatically without a code change. However, adding `CLERK_WEBHOOK_SIGNING_SECRET` to Vercel Production **requires a Vercel Production redeploy** before live billing events fire, otherwise `POST /api/webhooks/clerk` returns HTTP `500`. Completing Steps 3A–3B first eliminates both webhook `500`s and any empty-table window.

### Step 3A — Pre-Flight Prerequisites (Read-Only Checks)

1. **Clerk Production DNS & JWT Template:**
   - Open Clerk Dashboard → **CodeMail** → switch environment toggle to **Production** (`ins_3N9GfE0By8pAbboPFGAn8MRiRNI`):
     - `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/domains`
     - `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/jwt-templates`
   - Confirm `clerk.mail.hustlelaunch.com` is verified and the `convex` JWT template exists (`aud: "convex"`, claims `email`, `email_verified`, `name`).
2. **Convex Production Auth Isolation:**
   - Open `https://dashboard.convex.dev/d/rare-swan-648/settings/environment-variables` (or run `bunx convex env list --deployment-name rare-swan-648`).
   - Confirm `CLERK_FRONTEND_API_URL` equals `https://clerk.mail.hustlelaunch.com` and `CLERK_JWT_ISSUER_DOMAIN` is unset.
3. **Resend Live Outbound Delivery (Required for Pro `managed_outbound`):**
   - Open Vercel Production Env Settings: `https://vercel.com/hustle-launch/codemail-web/settings/environment-variables`
   - Confirm `RESEND_API_KEY` is valid and `ALLOW_TEST_BILLING_SEND` is **not set**.
   - Open Resend Domains Dashboard: `https://resend.com/domains`
   - Confirm `mail.hustlelaunch.com` (or your configured `HUSTLEMAIL_DOMAIN`) is **Verified** so `POST /api/send` can send from `HustleMail <noreply@mail.hustlelaunch.com>` without returning HTTP `502`/`503` to paying Pro customers.

### Step 3B — Create Production Clerk Webhook & Redeploy Vercel Production

1. Open Clerk Production Webhooks:
   - `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/webhooks`
2. Click **Add Endpoint**:
   - **Endpoint URL:** `https://mail.hustlelaunch.com/api/webhooks/clerk`
   - **Subscribed Events (exact Clerk dot-notation / camelCase names — never Stripe names):**
     - User lifecycle: `user.created`, `user.updated`, `user.deleted`
     - Subscriptions: `subscription.created`, `subscription.updated`, `subscription.active`, `subscription.pastDue`
     - Subscription items: `subscriptionItem.active`, `subscriptionItem.canceled`, `subscriptionItem.ended`, `subscriptionItem.expired`, `subscriptionItem.pastDue`, `subscriptionItem.updated`, `subscriptionItem.upcoming`, `subscriptionItem.abandoned`, `subscriptionItem.incomplete`, `subscriptionItem.freeTrialEnding`
     - Payments: `paymentAttempt.created`, `paymentAttempt.updated`
3. Copy the endpoint's **Signing Secret** (`whsec_...`).
4. Add `CLERK_WEBHOOK_SIGNING_SECRET` to **Vercel Production ONLY** (mark **Sensitive**, no trailing newline):
   - Dashboard: `https://vercel.com/hustle-launch/codemail-web/settings/environment-variables`
   - Or CLI from repo root (reads secret silently so it never enters shell history or process argv):
     ```bash
     read -rs WHSEC && printf '%s' "$WHSEC" | vercel env add CLERK_WEBHOOK_SIGNING_SECRET production --sensitive; unset WHSEC
     ```
5. **Redeploy Vercel Production** so the serverless route picks up `CLERK_WEBHOOK_SIGNING_SECRET`:
   - Dashboard: `https://vercel.com/hustle-launch/codemail-web/deployments` → latest Production deployment → **Redeploy**
   - Or CLI from repo root: `vercel --prod`
6. Test webhook delivery in Clerk Dashboard → Webhooks → select endpoint → **Testing** tab → send a `subscription.created` example event → confirm HTTP **`200`** `{ "received": true, ... }`.
   - *Note:* `apps/web/lib/api/clerk-webhook.ts` verifies the Svix HMAC signature and logs non-PII event metadata only; authorization checks read Clerk session JWT claims via `auth().has(...)` (`apps/web/lib/billing-server.ts`, `apps/web/lib/api/send.ts`).

### Step 3C — Connect Live Stripe Account in Clerk Production

1. Verify your **Live** Stripe account is activated (bank/payouts/tax ready, Live mode toggle ON):
   - `https://dashboard.stripe.com/settings/account`
2. Open Clerk Production Billing Settings:
   - `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/billing/settings`
3. Under **Payment Gateway**, connect your **Live Stripe** account (do **not** use the Clerk development gateway in Production).

### Step 3D — Enable User Billing & Immediately Create Exact Plans and Features

> **Critical:** Every plan slug and feature slug below is hardcoded in `apps/web/lib/billing.ts`, `apps/web/lib/billing-server.ts`, and `apps/web/lib/api/send.ts`. Any typo, wrong casing, wrong tab (Organization vs User), or missing `include_in_jwt: true` will cause paying Pro customers to get HTTP `403` on `POST /api/send` and `jwtSynced: false` on `/dashboard/billing`.

#### Option 1 — Clerk Dashboard UI

1. In **Billing → Settings** (`.../billing/settings`), enable **User Billing** (B2C). Leave **Organization Billing** disabled (and if Organizations are ever enabled later, ensure **Organizations → Settings** is set to **Membership optional** so personal user subscriptions stay enabled).
2. Open **Billing → Plans** → **User Plans** tab (never Organization Plans):
   - `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/billing/plans`
3. Verify the auto-created default free plan `free_user` exists and update its display details if desired:
   - **Slug:** `free_user` (default, recurring, `$0/month`, **Publicly available: ON**)
   - **Name:** `Free Forever`
   - **Description:** `Bring your own API keys (Resend, Convex, OpenRouter) — $0/month`
4. Create the **Pro** plan in the **User Plans** tab:
   - **Name:** `Pro`
   - **Slug:** `pro` *(exact lowercase)*
   - **Price:** `$8.00 USD / month` (`800` cents, monthly recurring; no annual override unless explicitly approved)
   - **Description:** `Managed HustleMail infrastructure — $8/month (includes 1 managed domain with unlimited mailboxes)`
   - **Publicly available:** **ON**
5. Open the `pro` plan → **Features** section → add all **4** exact snake_case features with **Include in JWT (`include_in_jwt`) = ON** and **Publicly visible = ON**:

   | Feature Slug (exact) | Name | Description |
   |---|---|---|
   | `managed_infrastructure` | Managed Infrastructure | Managed Convex, SMTP ingress, and git config sync for 1 managed domain with unlimited mailboxes |
   | `managed_outbound` | Managed Outbound Email | Managed outbound email sending via Resend |
   | `managed_spam_ai` | Managed AI Spam Filtering | Automated AI spam evaluation pipeline |
   | `email_support` | Email Support | Direct email support for your domains |

#### Option 2 — Clerk CLI (`clerk config patch` after connecting Live Stripe in Step 3C)

Save the exact payload below to a temporary file outside git (e.g. `/tmp/hustlemail-prod-billing.json`), dry-run against `--instance prod`, inspect the diff, then apply:

```json
{
  "billing": {
    "user_enabled": true,
    "organization_enabled": false,
    "free_trial_requires_payment_method": true,
    "features": {
      "managed_infrastructure": {
        "name": "Managed Infrastructure",
        "description": "Managed Convex, SMTP ingress, and git config sync for 1 managed domain with unlimited mailboxes",
        "include_in_jwt": true,
        "publicly_visible": true
      },
      "managed_outbound": {
        "name": "Managed Outbound Email",
        "description": "Managed outbound email sending via Resend",
        "include_in_jwt": true,
        "publicly_visible": true
      },
      "managed_spam_ai": {
        "name": "Managed AI Spam Filtering",
        "description": "Automated AI spam evaluation pipeline",
        "include_in_jwt": true,
        "publicly_visible": true
      },
      "email_support": {
        "name": "Email Support",
        "description": "Direct email support for your domains",
        "include_in_jwt": true,
        "publicly_visible": true
      }
    },
    "plans": {
      "free_user": {
        "name": "Free Forever",
        "description": "Bring your own API keys (Resend, Convex, OpenRouter) — $0/month",
        "amount": 0,
        "annual_monthly_amount": 0,
        "currency": "",
        "is_recurring": true,
        "payer_type": "user",
        "publicly_visible": true,
        "features": []
      },
      "pro": {
        "name": "Pro",
        "description": "Managed HustleMail infrastructure — $8/month (includes 1 managed domain with unlimited mailboxes)",
        "amount": 800,
        "annual_monthly_amount": 0,
        "currency": "usd",
        "is_recurring": true,
        "payer_type": "user",
        "publicly_visible": true,
        "features": [
          "managed_infrastructure",
          "managed_outbound",
          "managed_spam_ai",
          "email_support"
        ]
      }
    }
  }
}
```

```bash
# Always preview against PRODUCTION first (default CLI target is dev!):
clerk config patch --app app_39aZuodR3msBxHWt8GISA4A0cHy --instance prod \
  --file /tmp/hustlemail-prod-billing.json --dry-run

# Apply once the diff matches 1:1:
clerk config patch --app app_39aZuodR3msBxHWt8GISA4A0cHy --instance prod \
  --file /tmp/hustlemail-prod-billing.json

# Verify plans via Production Backend API:
clerk api /billing/plans --app app_39aZuodR3msBxHWt8GISA4A0cHy --instance prod
rm -f /tmp/hustlemail-prod-billing.json
```

### Step 3E — Optional: Resend Inbound Webhook on Convex Production

If you enable Resend inbound webhooks to Convex:
1. Endpoint URL: `https://rare-swan-648.convex.site/webhooks/resend`
2. Set the Resend Svix secret on Convex Production (via dashboard UI or silent prompt so the secret stays out of shell history):
   ```bash
   read -rs WHSEC && bunx convex env set RESEND_WEBHOOK_SECRET "$WHSEC" --deployment-name rare-swan-648; unset WHSEC
   ```

---

## 4. Post-Cutover Verification Checklist

### Zero-Charge Verification (Required)
1. **API Plan Check:** `clerk api /billing/plans --app app_39aZuodR3msBxHWt8GISA4A0cHy --instance prod` returns `free_user` (`$0.00`) and `pro` (`$8.00 USD`) with all 4 features attached.
2. **Webhook Delivery:** Clerk Production Dashboard → Webhooks → **Testing** → Send Example (`subscription.active`) returns HTTP **`200`**.
3. **Live UI Check:** Sign in at `https://mail.hustlelaunch.com/sign-in` and open `https://mail.hustlelaunch.com/dashboard/billing`:
   - **No** `"Test Mode Billing Active"` banner is shown.
   - **No** `"Self-serve Pro ($8/month) checkout is being finalized"` notice is shown.
   - `<PricingTable for="user" />` renders **Free Forever ($0)** and **Pro ($8/month)**.
   - Click **Refresh status** (or open `https://mail.hustlelaunch.com/api/billing/entitlement?fresh=1` directly while signed in) and confirm `GET /api/billing/entitlement?fresh=1` returns `200` with `billingEnabled: true`, `jwtSynced: true`, `plan: "free"`.
   - Browser DevTools → Console & Network show **0** Convex errors and WebSocket connected to `wss://rare-swan-648.convex.cloud`.

### Controlled Live Checkout Verification (Optional, Real Card + Immediate Refund)
1. Complete one Pro ($8/mo) checkout on an internal test account at `https://mail.hustlelaunch.com/dashboard/billing`.
2. Confirm redirect to `/dashboard/billing?upgraded=1` clears to `/dashboard/billing`, badge updates to **Pro Plan Active — $8/mo**, all 4 feature cards show **Active**, and `GET /api/billing/entitlement?fresh=1` returns `{ plan: "pro", isPro: true, jwtSynced: true, billingEnabled: true }`.
3. Verify Clerk Production Webhooks delivery log shows HTTP `200` for `subscription.created` / `subscriptionItem.active`.
4. Immediately cancel the subscription in Clerk Production Billing / Stripe Dashboard (`https://dashboard.stripe.com/subscriptions`), issue a full refund (`https://dashboard.stripe.com/payments`), and delete the test user if desired.

---

## 5. Rollback Checklist

If live billing must be paused after cutover:
1. **Check active Stripe subscribers FIRST:** Disabling Clerk Billing does **not** automatically cancel active Stripe subscriptions. Inspect `https://dashboard.stripe.com/subscriptions` and cancel/refund any affected live subscriptions so no customer is charged without entitlement.
2. **Disable Clerk Production User Billing:** Open `https://dashboard.clerk.com/apps/app_39aZuodR3msBxHWt8GISA4A0cHy/instances/ins_3N9GfE0By8pAbboPFGAn8MRiRNI/billing/settings` and toggle User Billing **OFF**.
   - `/dashboard/billing` automatically detects `403 billing_not_enabled` and reverts to the clean Free Forever / pending-activation state with zero code deploys.
3. **Wait for JWT TTL propagation (~60 seconds):** Existing active Clerk session JWTs keep cached `pla`/`fea` claims until short-lived token refresh (default 60s); `BillingPanel` will automatically rotate any stale Pro cookie via `getToken({ skipCache: true })` once `jwtSynced` becomes `false`.
4. Keep `CLERK_WEBHOOK_SIGNING_SECRET` configured on Vercel Production so any trailing Stripe/Clerk cancellation webhooks continue returning `200` cleanly.
