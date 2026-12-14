/**
 * Pure, testable mailbox validation and creation handlers.
 * Enforces owner authentication, RFC 5321/5322 safe local-part rules (rejecting `..`),
 * bounded per-domain limits, O(1) counter initialization, and automatic owner `mailboxAccess`
 * provisioning so newly onboarded users immediately see created mailboxes in webmail.
 */

import { MutationCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import { ensureCurrentUser, requireDomainOwnership } from "./auth";
import { MAX_MAILBOXES_PER_DOMAIN } from "./limits";
import { initMailboxCounter } from "./stats";

const MAILBOX_LOCAL_RE = /^[a-z0-9](?:[a-z0-9._-]{0,62}[a-z0-9])?$/;
const SIMPLE_EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export const MAX_DISPLAY_NAME_LEN = 100;
export const MAX_FORWARD_RECIPIENTS = 10;
export const MAX_FORWARD_EMAIL_LEN = 254;

export function normalizeAndValidateMailboxName(raw: string): string {
  const normalized = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  if (
    !normalized ||
    normalized.includes("..") ||
    !MAILBOX_LOCAL_RE.test(normalized)
  ) {
    throw new Error(
      "Invalid mailbox name: use letters, numbers, dots, hyphens, or underscores without consecutive dots"
    );
  }
  return normalized;
}

export function normalizeDisplayName(raw?: string): string | undefined {
  if (raw === undefined) return undefined;
  const trimmed = raw.trim();
  if (!trimmed) return undefined;
  if (trimmed.length > MAX_DISPLAY_NAME_LEN || CONTROL_CHAR_RE.test(trimmed)) {
    throw new Error(
      `Invalid display name (max ${MAX_DISPLAY_NAME_LEN} characters)`
    );
  }
  return trimmed;
}

export function normalizeForwardTo(raw?: string[]): string[] | undefined {
  if (raw === undefined) return undefined;
  if (raw.length > MAX_FORWARD_RECIPIENTS) {
    throw new Error(
      `Too many forwarding addresses (max ${MAX_FORWARD_RECIPIENTS})`
    );
  }
  const normalized: string[] = [];
  const seen = new Set<string>();
  for (const addr of raw) {
    const clean = typeof addr === "string" ? addr.trim().toLowerCase() : "";
    if (
      !clean ||
      clean.length > MAX_FORWARD_EMAIL_LEN ||
      CONTROL_CHAR_RE.test(clean) ||
      !SIMPLE_EMAIL_RE.test(clean)
    ) {
      throw new Error("Invalid forwarding email address");
    }
    if (!seen.has(clean)) {
      seen.add(clean);
      normalized.push(clean);
    }
  }
  return normalized;
}

export async function createMailboxHandler(
  ctx: MutationCtx,
  args: {
    domainId: Id<"domains">;
    name: string;
    displayName?: string;
    type: "personal" | "shared" | "alias";
    forwardTo?: string[];
  }
) {
  const { identity, user } = await requireDomainOwnership(ctx, args.domainId);

  const normalizedName = normalizeAndValidateMailboxName(args.name);
  const displayName = normalizeDisplayName(args.displayName);
  const forwardTo = normalizeForwardTo(args.forwardTo);

  const existingMailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MAX_MAILBOXES_PER_DOMAIN);

  if (existingMailboxes.length >= MAX_MAILBOXES_PER_DOMAIN) {
    throw new Error(
      `Mailbox limit reached (max ${MAX_MAILBOXES_PER_DOMAIN} mailboxes per domain)`
    );
  }

  const existing = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain_name", (q) =>
      q.eq("domainId", args.domainId).eq("name", normalizedName)
    )
    .first();

  if (existing) {
    throw new Error(`Mailbox ${normalizedName} already exists`);
  }

  const mailboxId = await ctx.db.insert("mailboxes", {
    domainId: args.domainId,
    name: normalizedName,
    displayName,
    type: args.type,
    forwardTo,
    createdAt: Date.now(),
  });

  await initMailboxCounter(ctx, mailboxId, args.domainId);

  // Ensure newly signed-up domain owners get an owner mailboxAccess record
  // so webmail (`mailboxes:listForUser`) immediately lists created mailboxes.
  const ownerUser = user ?? (await ensureCurrentUser(ctx, identity));
  await ctx.db.insert("mailboxAccess", {
    mailboxId,
    userId: ownerUser._id,
    role: "owner",
    createdAt: Date.now(),
  });

  return mailboxId;
}
