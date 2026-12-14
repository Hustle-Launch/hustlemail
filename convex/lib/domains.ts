/**
 * Pure, testable domain handlers, RFC 1035 public domain validation,
 * shared bounded owner-domain enrichment, and RFC-compliant DNS record builders.
 */

import { QueryCtx, MutationCtx } from "../_generated/server";
import { Doc, Id } from "../_generated/dataModel";
import type { FunctionReference } from "convex/server";
import { generateDKIMKeys } from "./dkim_stub";
import { requireDomainOwnership, requireIdentity } from "./auth";
import {
  MAX_DOMAINS,
  MAX_MAILBOXES_PER_DOMAIN,
  getRecentUtcDayRange,
  toSafeDomain,
} from "./limits";
import { readDomainWeeklyTotal } from "./stats";

/**
 * Cap domain length at 220 chars so `${selector}._domainkey.${domain}` stays
 * strictly within RFC 1035's 253-character FQDN limit even with generated
 * `hustlemail<timestamp>` selectors (<= 21 chars + 12 chars `._domainkey.` = 33).
 */
export const MAX_DOMAIN_NAME_LEN = 220;

const RESERVED_TLDS = new Set([
  "localhost",
  "localdomain",
  "local",
  "internal",
  "corp",
  "intranet",
  "private",
  "arpa",
  "lan",
  "home",
  "invalid",
  "test",
  "example",
]);

const DOMAIN_LABEL_RE = /^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/;
const TLD_RE = /^[a-z]{2,63}$/;
const IPV4_RE = /^\d{1,3}(?:\.\d{1,3}){3}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;
const MAILBOX_LOCAL_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;

export const MAX_ATTACHMENT_BYTES = 50 * 1024 * 1024;

export function isValidPublicDomainName(raw: string): boolean {
  if (typeof raw !== "string") return false;
  const domain = raw.trim().toLowerCase();
  if (!domain || domain.length > MAX_DOMAIN_NAME_LEN) return false;
  if (CONTROL_CHAR_RE.test(domain) || /\s/.test(domain)) return false;
  if (IPV4_RE.test(domain) || domain.includes(":")) return false;

  const labels = domain.split(".");
  if (labels.length < 2) return false;

  const tld = labels[labels.length - 1];
  if (!TLD_RE.test(tld) || RESERVED_TLDS.has(tld)) return false;

  return labels.every((label) => DOMAIN_LABEL_RE.test(label));
}

export function normalizeAndValidateDomainName(raw: string): string {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (!isValidPublicDomainName(normalized)) {
    throw new Error(
      "Invalid domain name: enter a valid public domain such as example.com"
    );
  }
  return normalized;
}

export function buildDomainDnsRecords(
  domain: Pick<
    Doc<"domains">,
    "name" | "dkimSelector" | "dkimPublicKey" | "spfRecord" | "dmarcRecord"
  >
) {
  const pendingProvisioning =
    !domain.dkimPublicKey || domain.dkimPublicKey === "pending";

  return {
    mx: {
      type: "MX" as const,
      host: "@",
      value: `mail.${domain.name}`,
      priority: 10,
      description: "Routes incoming email to HustleMail",
    },
    spf: {
      type: "TXT" as const,
      host: "@",
      value: domain.spfRecord,
      description: "Authorizes HustleMail to send email for your domain",
    },
    dkim: {
      type: "TXT" as const,
      host: `${domain.dkimSelector}._domainkey`,
      value: pendingProvisioning
        ? ""
        : `v=DKIM1; k=rsa; p=${domain.dkimPublicKey}`,
      pendingProvisioning,
      description: pendingProvisioning
        ? "DKIM signing key provisioning is pending — you can verify MX and SPF now"
        : "DKIM signature verification",
    },
    dmarc: {
      type: "TXT" as const,
      host: "_dmarc",
      value: domain.dmarcRecord,
      description: "DMARC policy for email authentication (recommended)",
    },
    webmail: {
      type: "CNAME" as const,
      host: "app",
      value: "mail.hustlelaunch.com",
      description: `Optional custom webmail address at app.${domain.name}`,
    },
  };
}

/**
 * Shared bounded owner-domain enrichment used by both `domains:list` and `queries:listDomains`.
 * Never uses `.collect()`, strips `dkimPrivateKey`, and reads O(7) weekly rollups.
 */
export async function enrichOwnedDomains(
  ctx: QueryCtx,
  ownerId: string,
  sinceDay?: string
) {
  const { startDay, endDay } = getRecentUtcDayRange(sinceDay);

  const domains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", ownerId))
    .order("desc")
    .take(MAX_DOMAINS);

  return await Promise.all(
    domains.map(async (domain) => {
      const [mailboxes, messagesThisWeek] = await Promise.all([
        ctx.db
          .query("mailboxes")
          .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
          .take(MAX_MAILBOXES_PER_DOMAIN),
        readDomainWeeklyTotal(ctx, domain._id, startDay, endDay),
      ]);

      return {
        ...toSafeDomain(domain),
        mailboxCount: mailboxes.length,
        messagesThisWeek,
      };
    })
  );
}

export async function listDomainsByOwnerHandler(
  ctx: QueryCtx,
  args: { ownerId?: string; sinceDay?: string }
) {
  const identity = await requireIdentity(ctx);
  if (args.ownerId && args.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Cannot list domains for another user");
  }

  return await enrichOwnedDomains(ctx, identity.subject, args.sinceDay);
}

/**
 * Lightweight bounded domain selector query (`<= MAX_DOMAINS` reads only).
 * Avoids reading `mailboxes` or `domainDailyStats` so domain selectors on
 * `/dashboard/mailboxes`, `/dashboard/users`, and `/dashboard/settings` do not
 * fan out reads or re-run on incoming/outgoing email traffic.
 */
export async function listBasicDomainsByOwnerHandler(ctx: QueryCtx) {
  const identity = await requireIdentity(ctx);

  const domains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
    .order("desc")
    .take(MAX_DOMAINS);

  return domains.map(toSafeDomain);
}

export async function getOwnedDomainHandler(
  ctx: QueryCtx,
  args: { id: Id<"domains"> }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);
  return toSafeDomain(domain);
}

/**
 * Non-throwing setup-state query for `?domainId=` deep links.
 * Accepts arbitrary string input via `ctx.db.normalizeId`, returning `null`
 * for malformed, missing, or unowned IDs (no ArgumentValidationError throw loops
 * and no cross-tenant existence oracle).
 */
export async function getDomainSetupStateHandler(
  ctx: QueryCtx,
  args: { id: string }
) {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;

  const trimmed = args.id.trim();
  if (!trimmed) return null;

  const normalizedId = ctx.db.normalizeId("domains", trimmed);
  if (!normalizedId) return null;

  const domain = await ctx.db.get(normalizedId);
  if (!domain || domain.ownerId !== identity.subject) {
    return null;
  }

  const mailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", domain._id))
    .take(MAX_MAILBOXES_PER_DOMAIN);

  return {
    domain: toSafeDomain(domain),
    dnsRecords: buildDomainDnsRecords(domain),
    mailboxes,
  };
}

export async function createDomainHandler(
  ctx: MutationCtx,
  args: { name: string; ownerId?: string }
) {
  const identity = await requireIdentity(ctx);
  if (args.ownerId && args.ownerId !== identity.subject) {
    throw new Error("Unauthorized: Cannot create domain for another user");
  }

  const normalizedName = normalizeAndValidateDomainName(args.name);

  const ownedDomains = await ctx.db
    .query("domains")
    .withIndex("by_owner", (q) => q.eq("ownerId", identity.subject))
    .take(MAX_DOMAINS);

  if (ownedDomains.length >= MAX_DOMAINS) {
    throw new Error(`Domain limit reached (max ${MAX_DOMAINS} domains per account)`);
  }

  const existing = await ctx.db
    .query("domains")
    .withIndex("by_name", (q) => q.eq("name", normalizedName))
    .first();

  if (existing) {
    if (existing.ownerId === identity.subject) {
      throw new Error(`You have already added ${normalizedName}`);
    }
    throw new Error(`Domain ${normalizedName} is already registered`);
  }

  const { selector, publicKey, privateKey } =
    await generateDKIMKeys(normalizedName);

  return await ctx.db.insert("domains", {
    name: normalizedName,
    ownerId: identity.subject,
    status: "pending",
    dkimSelector: selector,
    dkimPublicKey: publicKey,
    dkimPrivateKey: privateKey,
    spfRecord: "v=spf1 include:_spf.resend.com ~all",
    dmarcRecord: `v=DMARC1; p=none; rua=mailto:dmarc@${normalizedName}`,
    config: {
      spamThreshold: 0.7,
      largeFileStrategy: "bounce",
      maxAttachmentSize: 10 * 1024 * 1024,
      catchAllMailbox: undefined,
    },
    createdAt: Date.now(),
  });
}

export async function updateDomainConfigHandler(
  ctx: MutationCtx,
  args: {
    id: Id<"domains">;
    config: {
      spamThreshold?: number;
      largeFileStrategy?: "store" | "bounce" | "byo";
      maxAttachmentSize?: number;
      catchAllMailbox?: string;
    };
  }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);

  const nextConfig = { ...domain.config };

  if (args.config.spamThreshold !== undefined) {
    if (
      !Number.isFinite(args.config.spamThreshold) ||
      args.config.spamThreshold < 0 ||
      args.config.spamThreshold > 1
    ) {
      throw new Error("Invalid spam threshold: must be between 0 and 1");
    }
    nextConfig.spamThreshold = args.config.spamThreshold;
  }

  if (args.config.largeFileStrategy !== undefined) {
    nextConfig.largeFileStrategy = args.config.largeFileStrategy;
  }

  if (args.config.maxAttachmentSize !== undefined) {
    if (
      !Number.isFinite(args.config.maxAttachmentSize) ||
      args.config.maxAttachmentSize <= 0 ||
      args.config.maxAttachmentSize > MAX_ATTACHMENT_BYTES
    ) {
      throw new Error("Invalid max attachment size");
    }
    nextConfig.maxAttachmentSize = Math.floor(args.config.maxAttachmentSize);
  }

  if (args.config.catchAllMailbox !== undefined) {
    const trimmed = args.config.catchAllMailbox.trim().toLowerCase();
    if (!trimmed) {
      nextConfig.catchAllMailbox = undefined;
    } else if (!MAILBOX_LOCAL_RE.test(trimmed) || trimmed.includes("..")) {
      throw new Error("Invalid catch-all mailbox name");
    } else {
      nextConfig.catchAllMailbox = trimmed;
    }
  }

  await ctx.db.patch(args.id, { config: nextConfig });
}

export async function getDomainDnsRecordsHandler(
  ctx: QueryCtx,
  args: { id: Id<"domains"> }
) {
  const { domain } = await requireDomainOwnership(ctx, args.id);
  return buildDomainDnsRecords(domain);
}

/**
 * Internal-only domain verification patch (called exclusively by server-side DNS
 * verification action after required DNS checks pass).
 */
export async function markDomainVerifiedHandler(
  ctx: MutationCtx,
  args: { id: Id<"domains"> }
) {
  const domain = await ctx.db.get(args.id);
  if (!domain) {
    throw new Error("Domain not found");
  }
  if (domain.status === "suspended") {
    throw new Error("Domain is suspended and cannot be verified");
  }

  await ctx.db.patch(args.id, {
    status: "active",
    verifiedAt: Date.now(),
  });
}

export async function removeDomainHandler(
  ctx: MutationCtx,
  args: { id: Id<"domains"> },
  purgeRef: FunctionReference<"mutation", "internal", { domainId: Id<"domains"> }>
) {
  await requireDomainOwnership(ctx, args.id);

  // Delete parent first to prevent concurrent double-deletes and new child writes,
  // then drain child records in bounded scheduled batches.
  await ctx.db.delete(args.id);
  await ctx.scheduler.runAfter(0, purgeRef, {
    domainId: args.id,
  });
}
