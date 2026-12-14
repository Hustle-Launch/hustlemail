# HustleMail DKIM Key Management & Rotation Runbook

HustleMail generates a dedicated **2048-bit RSA** DKIM key pair with a unique selector (`hm<YYYYMM><8-hex>`, 16 characters) for every custom domain. Private keys are encrypted at rest inside the internal-only Convex table `domainDkimKeys` using **HKDF-SHA256 (16-byte random salt) + AES-256-GCM (12-byte random IV, 16-byte auth tag, domain+selector AAD)** and are never logged, cached in Next.js, or returned to any client query.

---

## 1. Routine Zero-Downtime Key Rotation (Recommended Every 90–180 Days)

HustleMail implements a built-in two-step zero-downtime rotation flow in **Dashboard → Settings → DNS & DKIM Verification** (`/dashboard/settings#dns-dkim`).

1. **Stage a new key (`domainActions:prepareDkimRotation`):**
   - Click **Rotate DKIM Key** for the active, verified domain.
   - HustleMail generates a new 2048-bit RSA key pair under a fresh selector (e.g. `hm202703a1b2c3d4`) and stores the encrypted private key with `status: "staging"` in `domainDkimKeys`.
   - Your existing active selector and private key remain untouched so live outbound mail experiences zero downtime.
2. **Publish the staged DNS TXT record alongside the old record:**
   - Copy the new **Host** (`<newSelector>._domainkey`) and **Value** (`v=DKIM1; k=rsa; p=...`) from Domain Settings and add the TXT record at your DNS provider.
   - **Do NOT delete** your existing `<oldSelector>._domainkey` TXT record yet.
   - If your DNS provider requires 255-byte TXT chunking (e.g. Route 53 or BIND), expand **255-char split TXT format** and use **Copy split TXT**.
3. **Verify & promote (`domainActions:completeDkimRotation`):**
   - Wait for DNS propagation (typically 1–15 minutes), then click **Verify & Activate New Key**.
   - HustleMail runs a live server-side DNS TXT lookup on `<newSelector>._domainkey.<domain>`, validates RFC 6376 tag syntax and exact public-key equality (rejecting duplicate TXT records or mismatched keys), and atomically promotes the staging key to `active` while marking the previous key `retired`.
4. **Retire the old DNS TXT record after 24–48 hours:**
   - Leave `<oldSelector>._domainkey` published in DNS for **24–48 hours** after activation so queued/in-flight messages signed with the old selector still pass DKIM verification at receiving MTAs.
   - After 48 hours, delete the old `<oldSelector>._domainkey` TXT record at your DNS provider.
5. **Cancelling an unpromoted rotation (`domains:cancelDkimRotation`):**
   - If you change your mind before step 3, click **Cancel Rotation** and confirm. HustleMail deletes the `staging` key row and clears pending fields while leaving your active key untouched.

---

## 2. Emergency Compromise Rotation (Suspected Key Exposure)

If a domain's DKIM private key or host environment is ever suspected compromised:

1. **Stage and publish a replacement key immediately (before revoking the old DNS record):**
   - **Important:** Do **not** revoke `<oldSelector>._domainkey` or trigger a DNS re-check before staging the replacement key (`domainActions:prepareDkimRotation` requires the domain to be active and verified).
   - Follow steps 1–3 above (`Rotate DKIM Key` → publish `<newSelector>._domainkey` → `Verify & Activate New Key`).
2. **Revoke the compromised selector in DNS immediately (RFC 6376 §3.6.1):**
   - Instead of waiting 48 hours, immediately replace the compromised `<oldSelector>._domainkey` TXT record value with an explicit empty-key revocation record:
     ```text
     v=DKIM1; k=rsa; p=
     ```
   - Receiving MTAs immediately treat any further messages signed with `<oldSelector>` as `dkim=permerror`/invalid.
3. **Rotate the Convex master encryption key** if Convex server secrets may have been exposed (Section 3 below).

---

## 3. Rotating the Convex Master Encryption Key (`DKIM_ENCRYPTION_KEY`)

`DKIM_ENCRYPTION_KEY` lives **exclusively** on the Convex deployment (never in Vercel/Next.js env). HustleMail supports graceful decrypt rollover via `DKIM_ENCRYPTION_KEY_PREVIOUS`:

1. Copy the current `DKIM_ENCRYPTION_KEY` value into `DKIM_ENCRYPTION_KEY_PREVIOUS` on the target Convex deployment (never echo secrets to terminal history or logs).
2. Generate a fresh 256-bit (64-hex) key and set it as `DKIM_ENCRYPTION_KEY`:
   ```bash
   # Example silent rotation (verify values are never printed):
   NEW_KEY="$(openssl rand -hex 32)"
   bunx convex env set DKIM_ENCRYPTION_KEY "$NEW_KEY" --deployment-name <deployment-name>
   unset NEW_KEY
   ```
3. All new key generations and domain key rotations encrypt with the new `DKIM_ENCRYPTION_KEY`; existing encrypted keys continue decrypting seamlessly via `DKIM_ENCRYPTION_KEY_PREVIOUS`.
4. Once every active domain has rotated its per-domain DKIM key—and any pending domains' unverified `active` rows or unpromoted `staging` rotation rows in `domainDkimKeys` have been re-encrypted, promoted, or cancelled—remove `DKIM_ENCRYPTION_KEY_PREVIOUS`:
   ```bash
   bunx convex env remove DKIM_ENCRYPTION_KEY_PREVIOUS --deployment-name <deployment-name>
   ```

---

## 4. DNS Provider Notes for 2048-Bit RSA TXT Records (>255 Characters)

A 2048-bit RSA DKIM TXT record is ~410 characters, which exceeds RFC 1035's 255-octet single character-string limit:

| Provider | What to paste |
|---|---|
| **Cloudflare** | Paste the single unquoted **Value**; Cloudflare auto-splits into 255-byte TXT strings. |
| **Vercel DNS / Namecheap / Porkbun** | Paste the single unquoted **Value**; check with `dig TXT <selector>._domainkey.<domain>` that it returns a single TXT RRset (never create two separate TXT records for the same selector). |
| **AWS Route 53 / BIND Zone Files** | Expand **255-char split TXT format** in Domain Settings and paste the quoted `"part1" "part2"` string as a single TXT record value. |

> **Important (RFC 6376 §3.6.2.2):** Publish **exactly one** TXT record at `<selector>._domainkey.<domain>`. Multiple TXT records on the same selector host fail verification in HustleMail and cause `permerror` at major receiving MTAs.
