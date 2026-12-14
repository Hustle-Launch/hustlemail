"use node";

/**
 * Internal Node.js DKIM key generation and RFC 6376 email signing actions.
 * Restricted strictly to `internalAction` so external clients can never invoke keygen
 * or signing directly, and private key material is NEVER logged or returned.
 */

import { v } from "convex/values";
import { internalAction } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  buildDkimKeyAad,
  decryptDkimPrivateKey,
  encryptDkimPrivateKey,
  generateDkimKeyPair,
  resolveDkimEncryptionKeys,
  signDkimHeader,
} from "./lib/dkim_node";
import {
  MAX_KEYGEN_AUTO_ATTEMPTS,
  isDomainSendReady,
} from "./lib/dkim_shared";

const MAX_SELECTOR_COLLISION_TRIES = 3;
const KEYGEN_RETRY_BASE_MS = 5000;

export const generateAndStoreDKIMKeys = internalAction({
  args: {
    domainId: v.id("domains"),
    nonce: v.string(),
    attempt: v.optional(v.number()),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: boolean;
    selector?: string;
    publicKey?: string;
    skippedReason?: string;
  }> => {
    const attempt = Math.max(0, Math.floor(args.attempt ?? 0));

    try {
      const { primary } = resolveDkimEncryptionKeys(process.env);

      for (let collisionTry = 0; collisionTry < MAX_SELECTOR_COLLISION_TRIES; collisionTry++) {
        const pair = generateDkimKeyPair();
        const aad = buildDkimKeyAad(String(args.domainId), pair.selector);
        const encryptedPrivateKey = encryptDkimPrivateKey(
          pair.privateKeyPem,
          aad,
          primary
        );

        const stored = await ctx.runMutation(
          internal.domains.storeGeneratedDkimKey,
          {
            domainId: args.domainId,
            nonce: args.nonce,
            selector: pair.selector,
            publicKey: pair.publicKeyBase64,
            encryptedPrivateKey,
          }
        );

        if (stored.stored) {
          return {
            success: true,
            selector: pair.selector,
            publicKey: pair.publicKeyBase64,
          };
        }

        if (stored.reason === "selector_collision") {
          continue;
        }

        return {
          success: false,
          skippedReason: stored.reason ?? "skipped",
        };
      }

      throw new Error("Could not allocate a unique DKIM selector");
    } catch (err: unknown) {
      const safeError =
        err instanceof Error &&
        /DKIM_ENCRYPTION_KEY/i.test(err.message)
          ? "Server DKIM encryption key is not configured"
          : "DKIM key generation failed — click Retry to regenerate";

      const isConfigMissing =
        err instanceof Error && /DKIM_ENCRYPTION_KEY/i.test(err.message);

      if (!isConfigMissing && attempt + 1 < MAX_KEYGEN_AUTO_ATTEMPTS) {
        const delayMs = KEYGEN_RETRY_BASE_MS * Math.pow(2, attempt);
        await ctx.scheduler.runAfter(
          delayMs,
          internal.dkimActions.generateAndStoreDKIMKeys,
          {
            domainId: args.domainId,
            nonce: args.nonce,
            attempt: attempt + 1,
          }
        );
        return { success: false, skippedReason: "retrying" };
      }

      await ctx.runMutation(internal.domains.markKeyGenerationFailed, {
        domainId: args.domainId,
        nonce: args.nonce,
        errorMessage: safeError,
      });

      return { success: false, skippedReason: "failed" };
    }
  },
});

export const signEmailWithDKIM = internalAction({
  args: {
    domainId: v.id("domains"),
    emailHeaders: v.record(v.string(), v.string()),
    emailBody: v.string(),
  },
  handler: async (
    ctx,
    args
  ): Promise<{
    success: true;
    selector: string;
    domain: string;
    signature: string;
  }> => {
    const snapshot = await ctx.runQuery(
      internal.domains.getDomainForDkimSigning,
      { domainId: args.domainId }
    );

    if (!snapshot) {
      throw new Error("Domain not found");
    }

    const { domain, activeKey } = snapshot;
    if (!isDomainSendReady(domain)) {
      throw new Error(
        "Domain must be active and DKIM-verified in DNS before signing email"
      );
    }

    if (
      !activeKey ||
      activeKey.status !== "active" ||
      activeKey.selector !== domain.dkimSelector ||
      activeKey.publicKey !== domain.dkimPublicKey
    ) {
      throw new Error(
        "Active DKIM signing key is unavailable or does not match domain configuration"
      );
    }

    const encryptionKeys = resolveDkimEncryptionKeys(process.env);
    const aad = buildDkimKeyAad(String(domain._id), activeKey.selector);
    const privateKeyPem = decryptDkimPrivateKey(
      activeKey.encryptedPrivateKey,
      aad,
      encryptionKeys
    );

    const signature = signDkimHeader({
      privateKeyPem,
      domain: domain.name,
      selector: activeKey.selector,
      headers: args.emailHeaders,
      body: args.emailBody,
    });

    return {
      success: true,
      selector: activeKey.selector,
      domain: domain.name,
      signature,
    };
  },
});
