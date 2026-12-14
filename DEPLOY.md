# hustlemail Deployment Guide

## Quick Start

### 1. Deploy Web App (Vercel)

The web app is deployed at https://mail.hustlelaunch.com (Vercel project `codemail-web`, linked to `Hustle-Launch/hustlemail` with Root Directory `apps/web`).

For live Clerk + Stripe Pro ($8/mo) billing activation, see [`docs/billing-cutover.md`](./docs/billing-cutover.md).

To deploy manually from the repository root:

```bash
vercel --prod
```

Required environment variables (Production):
```
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_live_...
CLERK_SECRET_KEY=sk_live_...
CLERK_WEBHOOK_SIGNING_SECRET=whsec_...
NEXT_PUBLIC_CONVEX_URL=https://rare-swan-648.convex.cloud
RESEND_API_KEY=re_...
HUSTLEMAIL_DOMAIN=mail.hustlelaunch.com
```

### 2. Set Up Convex

```bash
# Install Convex CLI
bun add -d convex

# Initialize project (interactive)
bunx convex dev

# Deploy schema and functions
bunx convex deploy
```

### 3. Set Up Clerk

1. Create app at https://dashboard.clerk.com
2. Copy publishable key and secret key
3. Create the `convex` JWT template (`aud: "convex"`, `email`, `email_verified`, `name`) and set `CLERK_FRONTEND_API_URL` on Convex
4. Add webhook endpoint: `https://mail.hustlelaunch.com/api/webhooks/clerk`
5. Subscribe to `user.*`, `subscription.*`, `subscriptionItem.*`, and `paymentAttempt.*` events (see [`docs/billing-cutover.md`](./docs/billing-cutover.md) for the exact catalog)
6. Copy the Svix signing secret into `CLERK_WEBHOOK_SIGNING_SECRET` on Vercel Production and redeploy

### 4. Deploy SMTP Server

#### Option A: Fly.io (Recommended)

```bash
cd packages/smtp

# Install Fly CLI
brew install flyctl

# Login and create app
fly auth login
fly launch --name hustlemail-smtp --region iad

# Set secrets
fly secrets set \
  CONVEX_URL=https://your-project.convex.cloud \
  CONVEX_API_KEY=your-api-key \
  OPENROUTER_API_KEY=your-key \
  WEBHOOK_URL=https://yourdomain.com/api/inbound \
  WEBHOOK_SECRET=your-secret

# Deploy
fly deploy
```

#### Option B: Railway

```bash
cd packages/smtp

# Install Railway CLI
npm i -g @railway/cli

# Login and deploy
railway login
railway init
railway up

# Set environment variables in Railway dashboard
```

#### Option C: Docker (Self-hosted)

```bash
cd packages/smtp

# Build image
docker build -t hustlemail-smtp .

# Run with environment variables
docker run -d \
  -p 25:25 \
  -e CONVEX_URL=https://your-project.convex.cloud \
  -e CONVEX_API_KEY=your-api-key \
  -e OPENROUTER_API_KEY=your-key \
  -e WEBHOOK_URL=https://yourdomain.com/api/inbound \
  -e WEBHOOK_SECRET=your-secret \
  hustlemail-smtp
```

### 5. Configure DNS

Add these records to your domain:

| Type | Host | Value | Priority |
|------|------|-------|----------|
| MX | @ | mail.yourdomain.com | 10 |
| A | mail | [SMTP Server IP] | - |
| TXT | @ | v=spf1 include:_spf.resend.com ~all | - |
| TXT | hustlemail._domainkey | v=DKIM1; k=rsa; p=... | - |
| TXT | _dmarc | v=DMARC1; p=none | - |
| CNAME | app | mail.hustlelaunch.com | - |

*(Do not place both an `A` record and a `CNAME` record on `mail` — per RFC 1034 / RFC 2181, `MX` targets must resolve to an `A`/`AAAA` record, not a `CNAME`. Use a separate subdomain such as `app` for the optional web app CNAME.)*

### 6. Verify Setup

```bash
# Check DNS records
hustlemail dns

# Check domain DNS verification status (requires an authenticated Clerk browser session or session cookie)
# Open https://mail.hustlelaunch.com/api/dns/yourdomain.com while signed in (unauthenticated requests return 401)

# Public pages return HTTP 200 outside Clerk handshake
curl -I https://mail.hustlelaunch.com/
curl -I https://mail.hustlelaunch.com/pricing
```

*(Note: `POST /api/send` requires an authenticated Clerk session with the Pro `managed_outbound` feature claim.)*

## Architecture

```
                    ┌──────────────────────────────────┐
                    │        DNS (MX Record)           │
                    └──────────────┬───────────────────┘
                                   │
                    ┌──────────────▼───────────────────┐
                    │     SMTP Server (Fly.io)         │
                    │   - Receives inbound email       │
                    │   - Spam detection (OpenRouter)  │
                    │   - Forwards to webhook          │
                    └──────────────┬───────────────────┘
                                   │
                    ┌──────────────▼───────────────────┐
                    │     Web App (Vercel)             │
                    │   - /api/inbound webhook         │
                    │   - /api/send outbound           │
                    │   - Dashboard & mail client      │
                    └──────────────┬───────────────────┘
                                   │
         ┌─────────────────────────┼─────────────────────────┐
         │                         │                         │
┌────────▼────────┐    ┌──────────▼──────────┐    ┌────────▼────────┐
│     Convex      │    │       Clerk         │    │     Resend      │
│  (Real-time DB) │    │  (Authentication)   │    │ (Outbound mail) │
└─────────────────┘    └─────────────────────┘    └─────────────────┘
```

## Monitoring

### Logs

```bash
# Fly.io
fly logs -a hustlemail-smtp

# Vercel
vercel logs codemail-web

# Convex
bunx convex logs --deployment-name rare-swan-648
```

### Health Checks

- SMTP: `telnet mail.yourdomain.com 25`
- Web: `curl -I https://mail.hustlelaunch.com/` and `curl -I https://mail.hustlelaunch.com/pricing`
- Convex: `curl https://rare-swan-648.convex.cloud/version`

## Troubleshooting

### Email not arriving?

1. Check MX record: `dig MX yourdomain.com`
2. Check SMTP logs: `fly logs -a hustlemail-smtp`
3. Check spam score in webhook response

### DNS verification failing?

1. Wait for propagation (up to 48h)
2. Check records: `dig TXT yourdomain.com`
3. Verify DKIM key matches

### Outbound email blocked?

1. Verify Resend API key
2. Check sender domain is verified in Resend
3. Review Resend dashboard for errors
