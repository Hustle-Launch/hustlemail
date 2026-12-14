import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import {
  formatConvexError,
  formatFullDnsHost,
  formatZoneFileTxtValue,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  getPendingMailboxesToCreate,
  getWeeklySinceDayUtc,
  isAlreadyExistsError,
  isDomainSendReady,
  isValidPublicDomain,
  parseForwardToInput,
  resolveSelectedDomainId,
  splitDnsTxtChunks,
  validateDisplayName,
  validateDnsSelector,
  validateDomainInput,
  validateDomainSettingsConfig,
  validateEmailAddress,
  validateMailboxName,
} from "./lib/domains";
import { handleDnsGet } from "./lib/api/dns";
import { buildDomainSecurityChecks } from "./app/(app)/(private)/dashboard/security/page";
import { ConvexEnabledContext } from "./components/convex-provider";
import { ClerkEnabledContext } from "./components/clerk-provider";
import { BillingPanel } from "./components/billing/billing-panel";
import DomainsPage from "./app/(app)/(private)/dashboard/page";
import NewDomainPage from "./app/(app)/(private)/dashboard/domains/new/page";
import MailboxesPage from "./app/(app)/(private)/dashboard/mailboxes/page";
import UsersPage from "./app/(app)/(private)/dashboard/users/page";
import SettingsPage from "./app/(app)/(private)/dashboard/settings/page";

describe("Client domain & mailbox helpers (apps/web/lib/domains.ts)", () => {
  test("validates and normalizes public RFC 1035 domains and rejects unsafe inputs", () => {
    expect(validateDomainInput("  MyCompany.COM  ")).toEqual({
      valid: true,
      normalized: "mycompany.com",
      error: null,
    });
    expect(isValidPublicDomain("sub.example.com")).toBe(true);

    for (const bad of [
      "",
      "https://mycompany.com",
      "mycompany.com/path",
      "localhost",
      "foo.local",
      "foo.internal",
      "127.0.0.1",
      "::1",
      "bad..com",
      `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(50)}.com`,
    ]) {
      expect(validateDomainInput(bad).valid).toBe(false);
    }
  });

  test("validates mailbox local-parts and rejects consecutive dots and @", () => {
    expect(validateMailboxName("  Support_1  ")).toEqual({
      valid: true,
      normalized: "support_1",
      error: null,
    });
    expect(validateMailboxName("a.b-c").valid).toBe(true);
    expect(validateMailboxName("a..b").valid).toBe(false);
    expect(validateMailboxName("user@acme.com").valid).toBe(false);
    expect(validateMailboxName("-leading").valid).toBe(false);
    expect(validateMailboxName("trailing.").valid).toBe(false);
    expect(validateMailboxName("").valid).toBe(false);
  });

  test("validates custom DKIM selector and enforces 253-char RFC 1035 FQDN cap", () => {
    expect(validateDnsSelector(null, "acme.com")).toEqual({
      valid: true,
      selector: "hustlemail",
      error: null,
    });
    expect(validateDnsSelector("  HustleMail2026 ", "acme.com")).toEqual({
      valid: true,
      selector: "hustlemail2026",
      error: null,
    });
    expect(validateDnsSelector("", "acme.com").valid).toBe(false);
    expect(validateDnsSelector("bad_selector", "acme.com").valid).toBe(false);
    expect(validateDnsSelector("a.b", "acme.com").valid).toBe(false);

    // 215-char domain + 12-char `._domainkey.` + 30-char selector = 257 > 253 -> rejected
    const longDomain = `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(28)}.com`;
    expect(isValidPublicDomain(longDomain)).toBe(true);
    expect(validateDnsSelector("s".repeat(30), longDomain).valid).toBe(false);
    expect(validateDnsSelector("s".repeat(20), longDomain).valid).toBe(true);
  });

  test("computes quantized UTC weekly sinceDay, status metadata, idempotent pending mailboxes, and safe allowlisted errors", () => {
    expect(getWeeklySinceDayUtc(Date.UTC(2026, 11, 13, 23, 59, 0))).toBe(
      "2026-12-07"
    );
    expect(getDomainStatusMeta("active").tone).toBe("emerald");
    expect(getDomainStatusMeta("verified").tone).toBe("emerald");
    expect(getDomainStatusMeta("verifying").tone).toBe("indigo");
    expect(getDomainStatusMeta("pending").tone).toBe("amber");
    expect(getDomainStatusMeta("dkim_unverified").tone).toBe("amber");
    expect(getDomainStatusMeta("failed").tone).toBe("red");
    expect(getDomainStatusMeta("suspended").tone).toBe("red");
    expect(getDomainStatusMeta("unknown").tone).toBe("red");

    const samplePub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");
    expect(
      isDomainSendReady({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verified",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe(true);
    expect(
      isDomainSendReady({
        status: "active",
        dkimStatus: "pending",
        dnsVerificationState: "pending",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe(false);
    expect(
      isDomainSendReady({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verifying",
        dnsVerifyPreviousState: "verified",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe(true);
    expect(
      isDomainSendReady({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verifying",
        dnsVerifyPreviousState: "failed",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe(false);
    expect(
      isDomainSendReady({
        status: "failed",
        dkimStatus: "verified",
        dnsVerificationState: "failed",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe(false);

    // Canonical cross-page getEffectiveDomainStatus derivation
    expect(getEffectiveDomainStatus({ status: "suspended" })).toBe("suspended");
    expect(
      getEffectiveDomainStatus({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verifying",
        dnsVerifyPreviousState: "verified",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe("verifying");
    expect(
      getEffectiveDomainStatus({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verified",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe("verified");
    expect(
      getEffectiveDomainStatus({
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "failed",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe("failed");
    expect(
      getEffectiveDomainStatus({
        status: "active",
        dkimStatus: "pending",
        dnsVerificationState: "pending",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe("dkim_unverified");
    expect(
      getEffectiveDomainStatus({
        status: "pending",
        dkimStatus: "pending",
        dnsVerificationState: "pending",
        dkimSelector: "hm202612abcdef01",
        dkimPublicKey: samplePub,
      })
    ).toBe("pending");

    // Security posture checks stay accurate across verifying, SPF-only failed, and suspended domains
    const baseDomain = {
      _id: "dom_sec",
      name: "acme.com",
      ownerId: "u1",
      status: "active",
      dkimSelector: "hm202612abcdef01",
      dkimPublicKey: samplePub,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
      createdAt: 1,
    };
    const verifyingPosture = buildDomainSecurityChecks(
      { ...baseDomain, dnsVerificationState: "verifying", dnsVerifyPreviousState: "verified" },
      null
    );
    expect(verifyingPosture.grade).toBe("B");
    expect(verifyingPosture.checks.find((c) => c.id === "dkim")?.status).toBe("pass");

    const spfOnlyFailedPosture = buildDomainSecurityChecks(
      { ...baseDomain, dnsVerificationState: "failed" },
      null
    );
    expect(spfOnlyFailedPosture.grade).toBe("C");
    expect(spfOnlyFailedPosture.checks.find((c) => c.id === "dkim")?.status).toBe("pass");
    expect(spfOnlyFailedPosture.checks.find((c) => c.id === "spf")?.status).toBe("fail");

    const suspendedPosture = buildDomainSecurityChecks(
      { ...baseDomain, status: "suspended" },
      null
    );
    expect(suspendedPosture.grade).toBe("F");
    expect(suspendedPosture.checks.find((c) => c.id === "dkim")?.status).toBe("fail");
    expect(suspendedPosture.checks.find((c) => c.id === "spf")?.status).toBe("fail");

    const dkimTxt = `v=DKIM1; k=rsa; p=${samplePub}`;
    const chunks = splitDnsTxtChunks(dkimTxt, 255);
    expect(chunks.length).toBe(2);
    expect(chunks.every((c) => c.length <= 255)).toBe(true);
    expect(chunks.join("")).toBe(dkimTxt);
    expect(formatZoneFileTxtValue(dkimTxt, 255)).toContain('" "');
    expect(formatFullDnsHost("@", "acme.com")).toBe("acme.com");
    expect(formatFullDnsHost("hm202612ab._domainkey", "acme.com")).toBe(
      "hm202612ab._domainkey.acme.com"
    );
    expect(
      formatConvexError(new Error("Please wait a few seconds before re-checking DNS"))
    ).toContain("10 seconds");
    expect(
      formatConvexError(new Error("Domain DKIM DNS record must be verified before sending"))
    ).toContain("DKIM");
    expect(
      formatConvexError(new Error("A DKIM key rotation is already in progress"))
    ).toContain("rotation");
    expect(
      formatConvexError(new Error("Staged DKIM key row not found or no longer staging"))
    ).toContain("staged DKIM rotation");

    const pending = getPendingMailboxesToCreate(
      [
        { name: "support", type: "shared" },
        { name: "team", type: "shared" },
        { name: "TEAM", type: "personal" },
        { name: "billing", type: "personal" },
      ],
      new Set(["support"])
    );
    expect(pending).toEqual([
      { name: "team", type: "shared" },
      { name: "billing", type: "personal" },
    ]);

    expect(isAlreadyExistsError(new Error("Mailbox support already exists"))).toBe(
      true
    );
    expect(isAlreadyExistsError(new Error("Network timeout"))).toBe(false);

    // Safe allowlist error mapping never echoes internal Convex internals
    expect(
      formatConvexError(new Error("You have already added acme.com"))
    ).toContain("You have already added acme.com");
    expect(
      formatConvexError(new Error("Domain acme.com is already registered"))
    ).toBe("This domain is already registered on HustleMail.");
    expect(
      formatConvexError(new Error("Mailbox cannot forward to itself"))
    ).toBe("A mailbox cannot forward to itself.");
    expect(
      formatConvexError(new Error("Cannot remove the domain owner"))
    ).toBe("The domain owner cannot be removed.");
    expect(
      formatConvexError(new Error("Unauthorized: Invitation not found or access denied"))
    ).toBe("This invitation could not be found or is no longer available.");
    expect(
      formatConvexError(
        new Error("ArgumentValidationError: [Request ID: abc123] internal validator stack")
      )
    ).toBe("Something went wrong. Please try again.");
  });

  test("validates email addresses, forwarding lists, display names, domain settings config, and domain selection", () => {
    expect(validateEmailAddress("  Alice@Example.COM  ")).toEqual({
      valid: true,
      normalized: "alice@example.com",
      error: null,
    });
    for (const bad of ["", "nope", "a..b@example.com", ".a@example.com", "a<x>@example.com", "a@b..com"]) {
      expect(validateEmailAddress(bad).valid).toBe(false);
    }

    expect(
      parseForwardToInput(" Alice@One.com, alice@one.com\nbob@two.com ", {
        required: true,
        selfAddress: "info@acme.com",
      })
    ).toEqual({
      valid: true,
      addresses: ["alice@one.com", "bob@two.com"],
      error: null,
    });
    expect(parseForwardToInput("", { required: true }).valid).toBe(false);
    expect(
      parseForwardToInput("info@acme.com", {
        required: true,
        selfAddress: "info@acme.com",
      }).valid
    ).toBe(false);
    expect(
      parseForwardToInput(
        Array.from({ length: 11 }, (_, i) => `u${i}@example.com`).join(","),
        { required: true }
      ).valid
    ).toBe(false);

    expect(validateDisplayName("  Support Team  ")).toEqual({
      valid: true,
      normalized: "Support Team",
      error: null,
    });
    expect(validateDisplayName("   ").normalized).toBeUndefined();
    expect(validateDisplayName("x".repeat(101)).valid).toBe(false);

    const validSettings = validateDomainSettingsConfig({
      spamThresholdText: "0.65",
      largeFileStrategy: "store",
      maxAttachmentSizeMbText: "25",
      catchAllMailbox: "Support",
    });
    expect(validSettings.valid).toBe(true);
    expect(validSettings.value).toEqual({
      spamThreshold: 0.65,
      largeFileStrategy: "store",
      maxAttachmentSize: 25 * 1024 * 1024,
      catchAllMailbox: "support",
    });
    expect(
      validateDomainSettingsConfig({
        spamThresholdText: "1.5",
        largeFileStrategy: "bounce",
        maxAttachmentSizeMbText: "10",
        catchAllMailbox: "",
      }).valid
    ).toBe(false);
    expect(
      validateDomainSettingsConfig({
        spamThresholdText: "0.7",
        largeFileStrategy: "bounce",
        maxAttachmentSizeMbText: "99",
        catchAllMailbox: "",
      }).valid
    ).toBe(false);

    const owned = [{ _id: "dom_a" }, { _id: "dom_b" }];
    expect(resolveSelectedDomainId(owned, "dom_b")).toEqual({
      selectedId: "dom_b",
      wasInvalidRequest: false,
    });
    expect(resolveSelectedDomainId(owned, "dom_missing")).toEqual({
      selectedId: "dom_a",
      wasInvalidRequest: true,
    });
    expect(resolveSelectedDomainId([], "dom_missing")).toEqual({
      selectedId: null,
      wasInvalidRequest: true,
    });
  });
});

describe("GET /api/dns/[domain] custom selector, FQDN cap & strict RSA-2048 DKIM enforcement", () => {
  test("supports valid custom ?selector=, rejects invalid or >253-char FQDNs with 400, blocks dkimPending bypass, and enforces 2048-bit RSA DKIM", async () => {
    const enodata = () => {
      const e = new Error("ENODATA");
      e.code = "ENODATA";
      return Promise.reject(e);
    };

    const rsa2048Pub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");
    const rsa1024Pub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 1024,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");

    // Invalid selector returns 400 without invoking resolver
    const badSelectorReq = new NextRequest(
      "https://mail.hustlelaunch.com/api/dns/acme.com?selector=bad..sel"
    );
    const badSelectorRes = await handleDnsGet(badSelectorReq, "acme.com", {
      getAuth: async () => ({ userId: "u1" }),
      resolver: {
        resolveMx: async () => {
          throw new Error("should not call resolver");
        },
        resolveTxt: async () => {
          throw new Error("should not call resolver");
        },
        resolveCname: async () => {
          throw new Error("should not call resolver");
        },
      },
    });
    expect(badSelectorRes.status).toBe(400);

    // Overlength combined FQDN (>253) returns 400
    const longDomain = `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(28)}.com`;
    const overFqdnReq = new NextRequest(
      `https://mail.hustlelaunch.com/api/dns/${longDomain}?selector=${"s".repeat(40)}`
    );
    const overFqdnRes = await handleDnsGet(overFqdnReq, longDomain, {
      getAuth: async () => ({ userId: "u1" }),
    });
    expect(overFqdnRes.status).toBe(400);

    // ?dkimPending=1 MUST NOT bypass required DKIM verification
    const pendingReq = new NextRequest(
      "https://mail.hustlelaunch.com/api/dns/acme.com?selector=hustlemailxyz&dkimPending=1"
    );
    const pendingRes = await handleDnsGet(pendingReq, "acme.com", {
      getAuth: async () => ({ userId: "u1" }),
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com." }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          return enodata();
        },
        resolveCname: enodata,
      },
    });
    expect(pendingRes.status).toBe(200);
    const pendingBody = await pendingRes.json();
    expect(pendingBody.verified).toBe(false);
    expect(pendingBody.records.dkim.host).toBe("hustlemailxyz._domainkey");
    expect(pendingBody.records.webmail.host).toBe("app");
    expect(pendingBody.checks.find((c) => c.type === "TXT (DKIM)").status).toBe(
      "fail"
    );

    // Literal p=pending, empty p=, weak 1024-bit RSA, duplicate tags, and multiple DKIM TXT records all fail
    const selectorReq = new NextRequest(
      "https://mail.hustlelaunch.com/api/dns/acme.com?selector=hustlemailxyz"
    );
    for (const badTxtRecords of [
      [["v=DKIM1; k=rsa; p=pending"]],
      [["v=DKIM1; k=rsa; p="]],
      [[`v=DKIM1; k=rsa; p=${rsa1024Pub}`]],
      [[`v=DKIM1; k=rsa; p=${rsa2048Pub}; p=`]],
      [[`V=DKIM1; K=RSA; P=${rsa2048Pub}`]],
      [
        [`v=DKIM1; k=rsa; p=${rsa2048Pub}`],
        [`v=DKIM1; k=rsa; p=${rsa2048Pub}`],
      ],
    ]) {
      const res = await handleDnsGet(selectorReq, "acme.com", {
        getAuth: async () => ({ userId: "u1" }),
        resolver: {
          resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
          resolveTxt: async (host) => {
            if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
            if (host === "hustlemailxyz._domainkey.acme.com") return badTxtRecords;
            return enodata();
          },
          resolveCname: enodata,
        },
      });
      const body = await res.json();
      expect(body.verified).toBe(false);
      expect(body.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("fail");
    }

    // Valid multi-chunk 2048-bit RSA DKIM + MX + SPF passes even if optional app CNAME points elsewhere
    const dkimFull = `v=DKIM1; k=rsa; p=${rsa2048Pub}`;
    const externalCnameRes = await handleDnsGet(selectorReq, "acme.com", {
      getAuth: async () => ({ userId: "u1" }),
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          if (host === "hustlemailxyz._domainkey.acme.com") {
            return [[dkimFull.slice(0, 200), dkimFull.slice(200)]];
          }
          return enodata();
        },
        resolveCname: async () => ["existing-app.vercel.app"],
      },
    });
    const externalCnameBody = await externalCnameRes.json();
    expect(externalCnameBody.verified).toBe(true);
    expect(externalCnameBody.checks.find((c) => c.type === "TXT (DKIM)").status).toBe(
      "pass"
    );
    expect(externalCnameBody.checks.find((c) => c.type === "CNAME").status).toBe(
      "fail"
    );
  });
});

describe("Dashboard fallback render safety (SSR)", () => {
  test("DomainsPage renders accessible unavailable fallback without crashing when ConvexProvider is not mounted", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ConvexEnabledContext.Provider,
        { value: false },
        React.createElement(DomainsPage)
      )
    );
    expect(html).toContain('data-testid="domains-backend-unavailable"');
    expect(html).toContain("Live domain management is unavailable");
    expect(html).not.toContain("mycompany.com");
    expect(html).not.toContain("startup.io");
  });

  test("NewDomainPage, MailboxesPage, UsersPage, and SettingsPage render accessible fallbacks with zero mock strings when ConvexProvider is unmounted", () => {
    const renderWithoutProviders = (Component) =>
      renderToStaticMarkup(
        React.createElement(
          ClerkEnabledContext.Provider,
          { value: false },
          React.createElement(
            ConvexEnabledContext.Provider,
            { value: false },
            React.createElement(Component)
          )
        )
      );

    const newDomainHtml = renderWithoutProviders(NewDomainPage);
    expect(newDomainHtml).toContain('data-testid="new-domain-backend-unavailable"');
    expect(newDomainHtml).toContain("Domain creation is unavailable");

    const mailboxesHtml = renderWithoutProviders(MailboxesPage);
    expect(mailboxesHtml).toContain('data-testid="mailboxes-backend-unavailable"');
    expect(mailboxesHtml).toContain("Live mailbox management is unavailable");
    expect(mailboxesHtml).not.toContain("alice@mycompany.com");
    expect(mailboxesHtml).not.toContain("bob@mycompany.com");
    expect(mailboxesHtml).not.toContain("mycompany.com");

    const usersHtml = renderWithoutProviders(UsersPage);
    expect(usersHtml).toContain('data-testid="users-backend-unavailable"');
    expect(usersHtml).toContain("Live user management is unavailable");
    expect(usersHtml).not.toContain("Alice Smith");
    expect(usersHtml).not.toContain("Bob Johnson");
    expect(usersHtml).not.toContain("alice@mycompany.com");

    const settingsHtml = renderWithoutProviders(SettingsPage);
    expect(settingsHtml).toContain('data-testid="settings-backend-unavailable"');
    expect(settingsHtml).toContain("Domain DNS &amp; Email Settings");
    expect(settingsHtml).toContain("Account &amp; Security");
    expect(settingsHtml).toContain("Billing &amp; Programmatic Access");
    expect(settingsHtml).not.toContain("hm_example_placeholder_key");
    expect(settingsHtml).not.toContain("cm_live_");
    expect(settingsHtml).not.toContain("OpenRouter");
  });

  test("BillingPanel renders billing-pending-activation and hides test-mode banner when billingEnabled is false", () => {
    const html = renderToStaticMarkup(
      React.createElement(
        ClerkEnabledContext.Provider,
        { value: false },
        React.createElement(BillingPanel, {
          initialEntitlement: {
            isAuthenticated: true,
            userId: "user_1",
            plan: "free",
            isPro: false,
            features: {
              managed_infrastructure: false,
              managed_outbound: false,
              managed_spam_ai: false,
              email_support: false,
            },
            subscription: null,
            jwtSynced: true,
            billingEnabled: false,
          },
          upgradedParam: true,
          requestedPro: true,
          isTestMode: true,
        })
      )
    );
    expect(html).toContain("Free Forever");
    expect(html).toContain("pending live payment activation");
    expect(html).not.toContain("Test Mode Billing Active");
    expect(html).not.toContain("Confirming Pro…");
  });
});
