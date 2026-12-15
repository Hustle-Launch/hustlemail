import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import {
  DEFAULT_FALLBACK_SENDER_EMAIL,
  buildDnsSettingsHref,
  buildDomainMailboxesHref,
  buildDomainSetupHref,
  buildSendTestEmailHref,
  computeAccountActivationFunnel,
  deriveDashboardFallbackReadinessNudges,
  deriveDashboardOnboardingChecklist,
  formatConvexError,
  formatFullDnsHost,
  formatResendRecordLabel,
  formatZoneFileTxtValue,
  getActivationSinceDayUtc,
  getComposeSenderIndicatorState,
  getDomainStatusMeta,
  getEffectiveDomainStatus,
  getFallbackSendingReason,
  getPendingMailboxesToCreate,
  getResendStatusMeta,
  getWeeklySinceDayUtc,
  hasVerifiedTestEmail,
  isAlreadyExistsError,
  isDomainOnFallbackSending,
  isDomainResendVerified,
  isDomainSendReady,
  isEffectiveResendVerified,
  isValidPublicDomain,
  parseForwardToInput,
  resolveSelectedDomainId,
  resolveTestEmailDeliveryState,
  resolveWritableMailboxCount,
  shouldAutoAdvanceVerifiedStep,
  splitDnsTxtChunks,
  validateDisplayName,
  validateDnsSelector,
  validateDomainInput,
  validateDomainSettingsConfig,
  validateEmailAddress,
  validateMailboxName,
} from "./lib/domains";
import {
  ACTIVATION_ANALYTICS_CUSTOM_EVENT,
  buildActivationEventAttributes,
  emitClientAnalyticsEvent,
  formatActivationEventLabel,
  formatActivationMilestoneLabel,
  formatActivationSurfaceLabel,
  isValidActivationEventPayload,
  trackActivationEventFireAndForget,
} from "./lib/analytics";
import {
  MAX_RESEND_TRANSITION_ENTRIES,
  RESEND_TRANSITION_STORAGE_KEY,
  clearResendTransitionState,
  computeResendVerificationEpochHash,
  evaluateResendVerifiedTransition,
  markResendPromptCompleted,
  markResendPromptDismissed,
  markResendPromptToastShown,
  readResendTransitionStore,
  recordFallbackDomainsSeen,
  scrubResendTransitionState,
} from "./lib/resend-transition";
import { ActivationFunnelSection } from "./components/dashboard/activation-funnel-section";
import { ResendVerifiedTransitionBanner } from "./components/dashboard/resend-verified-transition-banner";
import { handleDnsGet } from "./lib/api/dns";
import { buildDomainSecurityChecks } from "./app/(app)/(private)/dashboard/security/page";
import { DomainDnsPanelContent } from "./components/dashboard/domain-dns-panel";
import { DomainTestEmailCardContent } from "./components/dashboard/domain-test-email-card";
import { DashboardOnboardingChecklist } from "./components/dashboard/dashboard-onboarding-checklist";
import { DashboardFallbackReadinessNudges } from "./components/dashboard/dashboard-readiness-nudges";
import { WizardStepCompleteContent } from "./components/dashboard/wizard-step-complete";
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

  test("Resend helpers: formatFullDnsHost subdomain handling, verification predicates, error allowlist, and Security posture checks", () => {
    // Subdomain, exact domain, trailing dot, and root host formatting
    expect(formatFullDnsHost("@", "acme.com")).toBe("acme.com");
    expect(formatFullDnsHost("", "acme.com.")).toBe("acme.com");
    expect(formatFullDnsHost("acme.com.", "acme.com")).toBe("acme.com");
    expect(formatFullDnsHost("send.acme.com.", "acme.com")).toBe("send.acme.com");
    expect(formatFullDnsHost("SEND", "ACME.COM")).toBe("send.acme.com");
    // Domain-relative mode (default) never drops prefixes on label-matching subdomains or multi-label TLDs
    expect(formatFullDnsHost("app", "app.acme.com")).toBe("app.app.acme.com");
    expect(formatFullDnsHost("send", "send.acme.com")).toBe("send.send.acme.com");
    expect(formatFullDnsHost("send", "send.co.uk")).toBe("send.send.co.uk");
    // Apex-relative mode (Resend records[].name) resolves subdomain hosts cleanly without breaking multi-label TLDs
    expect(formatFullDnsHost("send.mail", "mail.acme.com", { apexRelative: true })).toBe("send.mail.acme.com");
    expect(formatFullDnsHost("resend._domainkey.mail", "mail.acme.com", { apexRelative: true })).toBe("resend._domainkey.mail.acme.com");
    expect(formatFullDnsHost("send.mail", "mail.acme.co.uk", { apexRelative: true })).toBe("send.mail.acme.co.uk");
    expect(formatFullDnsHost("send.a.b", "a.b.acme.com", { apexRelative: true })).toBe("send.a.b.acme.com");
    expect(formatFullDnsHost("send", "send.co.uk", { apexRelative: true })).toBe("send.send.co.uk");

    expect(isDomainResendVerified({ resendDomainId: "re_1", resendStatus: "verified" })).toBe(true);
    expect(isDomainResendVerified({ status: "suspended", resendDomainId: "re_1", resendStatus: "verified" })).toBe(false);
    expect(isDomainResendVerified({ resendDomainId: "re_1", resendStatus: "pending" })).toBe(false);
    expect(isDomainResendVerified({ resendDomainId: "", resendStatus: "verified" })).toBe(false);

    const samplePub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");

    const baseVerifiedDom = {
      _id: "dom_1",
      name: "acme.com",
      ownerId: "clerk_1",
      status: "active",
      dkimSelector: "hm20261214aabbcc",
      dkimPublicKey: samplePub,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.com",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10 * 1024 * 1024 },
      createdAt: 1700000000000,
    };

    // Wizard Step 4 auto-advance gates on Resend when synced
    expect(shouldAutoAdvanceVerifiedStep(baseVerifiedDom)).toBe(true);
    expect(
      shouldAutoAdvanceVerifiedStep({ ...baseVerifiedDom, resendDomainId: "re_1", resendStatus: "pending" })
    ).toBe(false);
    expect(
      shouldAutoAdvanceVerifiedStep({ ...baseVerifiedDom, resendDomainId: "re_1", resendStatus: "failed" })
    ).toBe(false);
    expect(
      shouldAutoAdvanceVerifiedStep({ ...baseVerifiedDom, resendDomainId: "re_1", resendStatus: "verified" })
    ).toBe(true);

    expect(getResendStatusMeta("verified").label).toBe("Resend Verified");
    expect(getResendStatusMeta("pending", "temporary_failure").label).toBe("Resend Temporary Failure");
    expect(getResendStatusMeta("failed", "not_found").label).toBe("Resend Disconnected");
    expect(getResendStatusMeta(undefined).label).toBe("Not Synced");

    expect(formatResendRecordLabel({ record: "DKIM", type: "TXT", name: "resend._domainkey" })).toBe("Resend DKIM");
    expect(formatResendRecordLabel({ record: "SPF", type: "MX", name: "send" })).toBe("Return-Path (MX)");
    expect(formatResendRecordLabel({ record: "SPF", type: "TXT", name: "send" })).toBe("Return-Path (SPF)");
    expect(formatResendRecordLabel({ record: "Receiving", type: "MX", name: "@" })).toBe("Inbound Receiving (MX)");

    expect(formatConvexError(new Error("Resend sync error [dns_ownership_required]: ..."))).toContain(
      "Verify your HustleMail MX, SPF, and 2048-bit DKIM"
    );
    expect(formatConvexError(new Error("Daily Resend domain sync limit reached (max 20 per day)"))).toContain(
      "Daily Resend domain sync limit reached"
    );
    expect(formatConvexError(new Error("Please wait a few seconds before syncing this domain with Resend again"))).toContain(
      "10 seconds"
    );

    // Security posture checks across Resend states + liveVerification override + suspended
    const secFailedResend = buildDomainSecurityChecks(
      { ...baseVerifiedDom, resendDomainId: "re_1", resendStatus: "failed", resendLastError: "Missing DKIM" },
      null
    );
    expect(secFailedResend.checks.find((c) => c.id === "resend")?.status).toBe("fail");
    expect(secFailedResend.headline).toContain("Resend Verification Needed");
    expect(secFailedResend.summary).toContain("noreply@mail.hustlelaunch.com");
    expect(secFailedResend.summary).not.toContain("(#dns-dkim)");

    const secLiveOverride = buildDomainSecurityChecks(
      { ...baseVerifiedDom, resendDomainId: "re_1", resendStatus: "pending" },
      {
        domain: "acme.com",
        verified: true,
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verified",
        attempts: 0,
        checks: [],
        timestamp: new Date().toISOString(),
        resendStatus: "verified",
      }
    );
    expect(secLiveOverride.checks.find((c) => c.id === "resend")?.status).toBe("pass");
    expect(secLiveOverride.grade).toBe("A");

    const secSuspended = buildDomainSecurityChecks(
      { ...baseVerifiedDom, status: "suspended", resendDomainId: "re_1", resendStatus: "verified" },
      null
    );
    expect(secSuspended.checks.find((c) => c.id === "resend")?.status).toBe("fail");
    expect(secSuspended.checks.find((c) => c.id === "resend")?.statusLabel).toBe("Suspended");
  });

  test("DomainDnsPanelContent SSR covers Free, isProLoading, Pro Not Synced + error, downgraded Free, pending exact Resend records + split TXT + copy aria-labels, verified, failed, not_found, and verify view", () => {
    const samplePub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");
    const longResendDkimVal = `p=${samplePub}`;

    const baseDomain = {
      _id: "dom_ui_1",
      name: "acme.com",
      ownerId: "clerk_1",
      status: "pending",
      dkimSelector: "hm20261214aabbcc",
      dkimPublicKey: samplePub,
      dkimStatus: "pending",
      dnsVerificationState: "pending",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10 * 1024 * 1024 },
      createdAt: 1700000000000,
    };
    const baseDnsRecords = {
      mx: { type: "MX", host: "@", value: "mail.acme.com", priority: 10, description: "Routes incoming email" },
      spf: { type: "TXT", host: "@", value: "v=spf1 include:_spf.resend.com ~all", description: "SPF" },
      dkim: {
        type: "TXT",
        host: "hm20261214aabbcc._domainkey",
        value: `v=DKIM1; k=rsa; p=${samplePub}`,
        splitValue: `"part1" "part2"`,
        chunks: ["part1", "part2"],
        dkimStatus: "pending",
        pendingProvisioning: false,
        description: "2048-bit RSA DKIM",
      },
      dmarc: { type: "TXT", host: "_dmarc", value: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com", description: "DMARC" },
      webmail: { type: "CNAME", host: "app", value: "mail.hustlelaunch.com", description: "Webmail" },
    };
    const noop = () => {};
    const renderPanel = (overrides = {}) =>
      renderToStaticMarkup(
        React.createElement(DomainDnsPanelContent, {
          domain: baseDomain,
          dnsRecords: baseDnsRecords,
          view: "full",
          showDkimRotation: false,
          isPro: false,
          isProLoading: false,
          isVerifying: false,
          isSyncingResend: false,
          isRetryingKeygen: false,
          isRotating: false,
          isBusy: false,
          nowMs: 1700000000000,
          activeChecks: null,
          actionError: null,
          actionSuccess: null,
          resendSyncError: null,
          resendSyncUpgradeUrl: null,
          resendSyncNotice: null,
          rotationError: null,
          rotationNotice: null,
          copiedKey: null,
          copyError: null,
          hasExternalAnnouncer: false,
          onCopy: noop,
          onVerifyNow: noop,
          onSyncResend: noop,
          onRetryKeygen: noop,
          onPrepareRotation: noop,
          onCompleteRotation: noop,
          onOpenCancelRotation: noop,
          ...overrides,
        })
      );

    // 1. Free user: shows /dashboard/billing callout, hides Sync with Resend button
    const freeHtml = renderPanel({ isPro: false, isProLoading: false });
    expect(freeHtml).toContain('data-testid="resend-pro-callout"');
    expect(freeHtml).toContain('href="/dashboard/billing"');
    expect(freeHtml).not.toContain("Sync with Resend");
    expect(freeHtml).toContain("Verify now");

    // 2. isProLoading: suppresses Free upsell flash
    const loadingHtml = renderPanel({ isPro: false, isProLoading: true });
    expect(loadingHtml).not.toContain('data-testid="resend-pro-callout"');

    // 3. Pro Not Synced + initial sync error + upgradeUrl inline link
    const proNotSyncedHtml = renderPanel({
      isPro: true,
      resendSyncError: "Automatic Resend sync could not complete.",
      resendSyncUpgradeUrl: "/dashboard/billing",
    });
    expect(proNotSyncedHtml).toContain("Sync with Resend");
    expect(proNotSyncedHtml).toContain("Automatic Resend sync could not complete.");
    expect(proNotSyncedHtml).toContain("Upgrade to Pro");

    // 4. Downgraded Free user with existing resendDomainId: read-only, no Refresh button
    const resendRecs = [
      { record: "DKIM", name: "resend._domainkey", type: "TXT", value: longResendDkimVal, ttl: "Auto", status: "pending" },
      { record: "SPF", name: "send", type: "MX", value: "feedback-smtp.us-east-1.amazonses.com", priority: 10, ttl: "Auto", status: "pending" },
      { record: "SPF", name: "send", type: "TXT", value: "v=spf1 include:amazonses.com ~all", ttl: "Auto", status: "verified" },
    ];
    const pendingResendDomain = {
      ...baseDomain,
      resendDomainId: "re_dom_ui",
      resendStatus: "pending",
      resendRawStatus: "pending",
      resendRegion: "us-east-1",
      resendReturnPath: "send.acme.com",
      resendRecords: resendRecs,
      resendVerifyAttempts: 0,
      resendNextCheckAt: 1700000120000,
    };
    const pendingDnsRecords = {
      ...baseDnsRecords,
      resend: {
        domainId: "re_dom_ui",
        region: "us-east-1",
        status: "pending",
        rawStatus: "pending",
        returnPath: "send.acme.com",
        records: resendRecs,
        verifyAttempts: 0,
        nextCheckAt: 1700000120000,
      },
    };
    const downgradedHtml = renderPanel({
      domain: pendingResendDomain,
      dnsRecords: pendingDnsRecords,
      isPro: false,
    });
    expect(downgradedHtml).toContain("read-only on the Free plan");
    expect(downgradedHtml).not.toContain("Refresh Resend Records");

    // 5. Pro pending: exact MX/SPF/DKIM/return-path, disambiguated aria-labels, Priority, Split-TXT unique ID, queued auto-check copy (never "Auto-check 0 of 12")
    const proPendingHtml = renderPanel({
      domain: pendingResendDomain,
      dnsRecords: pendingDnsRecords,
      isPro: true,
    });
    expect(proPendingHtml).toContain('data-testid="resend-records-list"');
    expect(proPendingHtml).toContain("Custom-Domain Outbound Sending (Resend)");
    expect(proPendingHtml).toContain("HustleMail Inbound &amp; Core DNS");
    expect(proPendingHtml).toContain("feedback-smtp.us-east-1.amazonses.com");
    expect(proPendingHtml).toContain("v=spf1 include:amazonses.com ~all");
    expect(proPendingHtml).toContain("Copy Resend Return-Path (MX) (send) priority");
    expect(proPendingHtml).toContain("Copy Resend Return-Path (SPF) (send) value");
    expect(proPendingHtml).toContain("Copy Resend DKIM (resend._domainkey) value");
    expect(proPendingHtml).not.toContain("Resend Resend DKIM");
    expect(proPendingHtml).toContain('id="resend-split-dom_ui_1-0"');
    expect(proPendingHtml).toContain("Scheduled auto-check queued");
    expect(proPendingHtml).not.toContain("Auto-check 0 of 12");

    // 5b. Records view (Wizard Step 3) with resendVerifyAttempts > 0 renders "Auto-check N of 12" & hides Verify now button
    const recordsViewHtml = renderPanel({
      view: "records",
      domain: { ...pendingResendDomain, resendVerifyAttempts: 3 },
      dnsRecords: {
        ...pendingDnsRecords,
        resend: { ...pendingDnsRecords.resend, verifyAttempts: 3 },
      },
      isPro: true,
    });
    expect(recordsViewHtml).toContain('data-testid="resend-records-list"');
    expect(recordsViewHtml).toContain("Auto-check 3 of 12");
    expect(recordsViewHtml).not.toContain('data-testid="dns-verify-checks"');
    expect(recordsViewHtml).not.toContain("Verify now</button>");

    // 5c. Verified state renders Resend Verified badge, direct-sending copy, and hides fallback banner
    const verifiedResendHtml = renderPanel({
      domain: {
        ...pendingResendDomain,
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verified",
        resendStatus: "verified",
        resendRawStatus: "verified",
        resendLastVerifiedAt: 1700000500000,
      },
      dnsRecords: {
        ...pendingDnsRecords,
        resend: {
          ...pendingDnsRecords.resend,
          status: "verified",
          rawStatus: "verified",
          lastVerifiedAt: 1700000500000,
        },
      },
      isPro: true,
    });
    expect(verifiedResendHtml).toContain("Resend Verified");
    expect(verifiedResendHtml).toContain("Outbound emails send directly from @acme.com");
    expect(verifiedResendHtml).not.toContain('data-testid="resend-fallback-banner"');

    // 5d. Generic non-not_found failed state displays Resend Failed, error alert, Re-sync button, and records
    const genericFailedHtml = renderPanel({
      domain: {
        ...pendingResendDomain,
        resendStatus: "failed",
        resendRawStatus: "failed",
        resendLastError: "Resend DNS verification failed — check your Resend DNS records.",
      },
      dnsRecords: {
        ...pendingDnsRecords,
        resend: {
          ...pendingDnsRecords.resend,
          status: "failed",
          rawStatus: "failed",
          lastError: "Resend DNS verification failed — check your Resend DNS records.",
        },
      },
      isPro: true,
    });
    expect(genericFailedHtml).toContain("Resend Failed");
    expect(genericFailedHtml).toContain("Resend DNS verification failed");
    expect(genericFailedHtml).toContain("Re-sync with Resend");
    expect(genericFailedHtml).toContain('data-testid="resend-records-list"');

    // 5e. Suspended domain NEVER claims Resend Verified or direct custom sending
    const suspendedHtml = renderPanel({
      domain: {
        ...pendingResendDomain,
        status: "suspended",
        resendStatus: "verified",
        resendRawStatus: "verified",
      },
      dnsRecords: {
        ...pendingDnsRecords,
        resend: { ...pendingDnsRecords.resend, status: "verified", rawStatus: "verified" },
      },
      isPro: true,
    });
    expect(suspendedHtml).not.toContain("Resend Verified");
    expect(suspendedHtml).not.toContain("Outbound emails send directly");
    expect(suspendedHtml).toContain("custom-domain sending and Resend verification checks are disabled");

    // 5f. Clipboard fallback error renders copyable select-all code box even on verify view
    const copyFallbackHtml = renderPanel({
      view: "verify",
      domain: pendingResendDomain,
      dnsRecords: pendingDnsRecords,
      isPro: true,
      copyError: {
        label: "Resend DKIM value",
        value: "p=COPY_FALLBACK_KEY",
        message: "Clipboard copy was blocked by your browser — copy the value below manually:",
      },
    });
    expect(copyFallbackHtml).toContain("p=COPY_FALLBACK_KEY");
    expect(copyFallbackHtml).toContain("select-all");

    // 6. not_found recovery copy shows Re-sync with Resend
    const notFoundHtml = renderPanel({
      domain: { ...pendingResendDomain, resendStatus: "failed", resendRawStatus: "not_found" },
      dnsRecords: {
        ...pendingDnsRecords,
        resend: { ...pendingDnsRecords.resend, status: "failed", rawStatus: "not_found", records: [] },
      },
      isPro: true,
    });
    expect(notFoundHtml).toContain("Resend Disconnected");
    expect(notFoundHtml).toContain("Re-sync with Resend");

    // 7. Verify view when local DNS passed while Resend pending: shows fallback banner + Continue CTA + quick-copy Host/Value/Priority
    const verifyFallbackHtml = renderPanel({
      view: "verify",
      domain: {
        ...pendingResendDomain,
        status: "active",
        dkimStatus: "verified",
        dnsVerificationState: "verified",
      },
      dnsRecords: pendingDnsRecords,
      isPro: true,
      onContinueWithFallback: noop,
    });
    expect(verifyFallbackHtml).toContain('data-testid="resend-fallback-banner"');
    expect(verifyFallbackHtml).toContain("Continue (use fallback until Resend verifies)");
    expect(verifyFallbackHtml).toContain('data-testid="resend-verify-checks"');
    expect(verifyFallbackHtml).toContain("Copy priority (10)");
  });

  test("Compose sender indicator helpers, test-email delivery status resolver, and DomainTestEmailCardContent SSR cover all states", () => {
    const samplePub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");

    // 1. isEffectiveResendVerified fails closed on suspended or missing both resendVerified & resendDomainId
    expect(isEffectiveResendVerified({ status: "active", resendVerified: true })).toBe(true);
    expect(isEffectiveResendVerified({ status: "suspended", resendVerified: true })).toBe(false);
    expect(isEffectiveResendVerified({ status: "active", resendVerified: false, resendDomainId: "re_1", resendStatus: "verified" })).toBe(false);
    expect(isEffectiveResendVerified({ status: "active", resendStatus: "verified" })).toBe(false); // member payload without resendVerified or resendDomainId
    expect(isEffectiveResendVerified({ status: "active", resendDomainId: "re_1", resendStatus: "verified" })).toBe(true);

    // 2. getComposeSenderIndicatorState covers every precedence branch
    const readyDomain = {
      _id: "dom_1",
      name: "acme.com",
      status: "active",
      dkimSelector: "hm20261214aabbcc",
      dkimPublicKey: samplePub,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      resendStatus: "verified",
      resendVerified: true,
    };
    const makeMb = (domainOverrides = {}, role = "owner") => ({
      name: "support",
      role,
      domain: { ...readyDomain, ...domainOverrides },
    });

    // Suspended takes precedence over BOTH Free and Pro
    const suspendedFree = getComposeSenderIndicatorState({
      mailbox: makeMb({ status: "suspended" }),
      hasManagedOutbound: false,
      isProLoading: false,
    });
    expect(suspendedFree.kind).toBe("blocked");
    expect(suspendedFree.reason).toBe("suspended");
    expect(suspendedFree.detail).toContain("suspended");

    // Pro loading suppresses Free upsell flash
    expect(
      getComposeSenderIndicatorState({
        mailbox: makeMb(),
        hasManagedOutbound: false,
        isProLoading: true,
      }).kind
    ).toBe("loading");

    // Free user sees pro_required with /dashboard/billing CTA
    const freeState = getComposeSenderIndicatorState({
      mailbox: makeMb({}, "member"),
      hasManagedOutbound: false,
      isProLoading: false,
    });
    expect(freeState.kind).toBe("pro_required");
    expect(freeState.upgradeHref).toBe("/dashboard/billing");

    // Pro + core DNS blocked (pending / verifying / failed / generating)
    expect(
      getComposeSenderIndicatorState({
        mailbox: makeMb({ status: "pending", dkimStatus: "generating" }),
        hasManagedOutbound: true,
        isProLoading: false,
      })
    ).toMatchObject({ kind: "blocked", reason: "generating" });

    // Pro + Resend verified -> custom
    const customState = getComposeSenderIndicatorState({
      mailbox: makeMb({}, "member"),
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(customState).toEqual({
      kind: "custom",
      mailboxAddress: "support@acme.com",
      fromAddress: "support@acme.com",
    });

    // Pro + fallback (pending / failed / unsynced) -> owner gets settings link, member does NOT
    const fallbackOwnerPending = getComposeSenderIndicatorState({
      mailbox: makeMb({ resendStatus: "pending", resendVerified: false }, "owner"),
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(fallbackOwnerPending.kind).toBe("fallback");
    expect(fallbackOwnerPending.fromAddress).toBe(DEFAULT_FALLBACK_SENDER_EMAIL);
    expect(fallbackOwnerPending.actionHref).toBe("/dashboard/settings?domainId=dom_1#dns-dkim");
    expect(fallbackOwnerPending.detail).toContain("pending");

    const fallbackMemberFailed = getComposeSenderIndicatorState({
      mailbox: makeMb({ resendStatus: "failed", resendVerified: false }, "member"),
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(fallbackMemberFailed.kind).toBe("fallback");
    expect(fallbackMemberFailed.actionHref).toBeUndefined();
    expect(fallbackMemberFailed.detail).toContain("failed");

    const fallbackUnsynced = getComposeSenderIndicatorState({
      mailbox: makeMb({ resendStatus: undefined, resendVerified: false }, "owner"),
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(fallbackUnsynced.kind).toBe("fallback");
    expect(fallbackUnsynced.reason).toBe("unsynced");

    // 3. resolveTestEmailDeliveryState handles live queue rows + fast-completed `already_sent` + unknown fallback
    const activeSendRef = {
      queueId: "oq_1",
      mailboxId: "mb_1",
      to: "owner@example.org",
      from: "support@acme.com",
      replyTo: "support@acme.com",
      usingCustomDomain: true,
    };
    expect(
      resolveTestEmailDeliveryState(activeSendRef, undefined, undefined).kind
    ).toBe("queued");
    expect(
      resolveTestEmailDeliveryState(activeSendRef, [{ _id: "oq_1", status: "queued" }], undefined).kind
    ).toBe("sending");
    expect(
      resolveTestEmailDeliveryState(
        activeSendRef,
        [{ _id: "oq_1", status: "retrying", error: "Temporary 421" }],
        undefined
      ).kind
    ).toBe("retrying");
    expect(
      resolveTestEmailDeliveryState(
        activeSendRef,
        [{ _id: "oq_1", status: "failed", error: "Hard bounce" }],
        undefined
      )
    ).toEqual({ kind: "failed", message: "Hard bounce" });
    expect(
      resolveTestEmailDeliveryState(activeSendRef, [], { allowed: false, reason: "already_sent" }).kind
    ).toBe("sent");
    expect(
      resolveTestEmailDeliveryState(activeSendRef, [], { allowed: false, reason: "not_retryable" }).kind
    ).toBe("submitted");

    // 4. formatConvexError allowlists new test-email messages
    expect(formatConvexError(new Error("Daily test email limit reached (max 5 per day)"))).toContain("5 per day");
    expect(formatConvexError(new Error("Please wait before sending another test email"))).toContain("wait a minute");
    expect(formatConvexError(new Error("Account email mismatch: verified account email required"))).toContain("Refresh the page");

    // 5. DomainTestEmailCardContent SSR across all states
    const ownerDomain = {
      _id: "dom_1",
      name: "acme.com",
      ownerId: "clerk_1",
      status: "active",
      dkimSelector: "hm20261214aabbcc",
      dkimPublicKey: samplePub,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      resendDomainId: "re_1",
      resendStatus: "verified",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=quarantine",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10_000_000 },
      createdAt: 1700000000000,
    };
    const sendableMailboxes = [
      { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared", createdAt: 1700000000000 },
      { _id: "mb_2", domainId: "dom_1", name: "hello", type: "user", createdAt: 1700000000000 },
    ];
    const noop = () => {};
    const renderCard = (overrides = {}) =>
      renderToStaticMarkup(
        React.createElement(DomainTestEmailCardContent, {
          domain: ownerDomain,
          mailboxes: sendableMailboxes,
          selectedMailboxId: "mb_1",
          hasManagedOutbound: true,
          isProLoading: false,
          accountEmail: "owner@example.org",
          accountEmailVerified: true,
          isAccountLoading: false,
          canOpenProfile: true,
          isSending: false,
          cooldownSecondsLeft: 0,
          sendError: null,
          sendErrorUpgradeUrl: null,
          activeTestSend: null,
          deliveryState: null,
          dailyUsage: null,
          onSelectMailbox: noop,
          onSendTestEmail: noop,
          onOpenProfile: noop,
          ...overrides,
        })
      );

    // 5a. Pro + verified custom domain: locked self recipient, verified sender badge, enabled CTA
    const verifiedCardHtml = renderCard();
    expect(verifiedCardHtml).toContain('data-testid="domain-test-email-card"');
    expect(verifiedCardHtml).toContain("scroll-mt-20");
    expect(verifiedCardHtml).toContain('tabindex="-1"');
    expect(verifiedCardHtml).toContain('data-testid="test-email-recipient-display"');
    expect(verifiedCardHtml).toContain("owner@example.org");
    expect(verifiedCardHtml).toContain("locked to your account");
    expect(verifiedCardHtml).toContain('data-sender-mode="custom"');
    expect(verifiedCardHtml).toContain("Sends directly from");
    expect(verifiedCardHtml).toContain("support@acme.com");
    expect(verifiedCardHtml).toContain("Send test email");
    expect(verifiedCardHtml).not.toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Send test email/);

    // 5b. Pro + fallback sender shows noreply fallback + #dns-dkim link
    const fallbackCardHtml = renderCard({
      domain: { ...ownerDomain, resendStatus: "pending" },
    });
    expect(fallbackCardHtml).toContain('data-sender-mode="fallback"');
    expect(fallbackCardHtml).toContain("noreply@mail.hustlelaunch.com");
    expect(fallbackCardHtml).toContain('href="#dns-dkim"');

    // 5c. Suspended domain takes precedence over Free upsell
    const suspendedCardHtml = renderCard({
      domain: { ...ownerDomain, status: "suspended" },
      hasManagedOutbound: false,
    });
    expect(suspendedCardHtml).toContain('data-testid="test-email-suspended-notice"');
    expect(suspendedCardHtml).not.toContain('data-testid="test-email-pro-callout"');

    // 5d. Free user sees Pro callout with /dashboard/billing; isProLoading suppresses flash
    const freeCardHtml = renderCard({ hasManagedOutbound: false, isProLoading: false });
    expect(freeCardHtml).toContain('data-testid="test-email-pro-callout"');
    expect(freeCardHtml).toContain('href="/dashboard/billing"');
    expect(freeCardHtml).toMatch(/<button[^>]*disabled=""[^>]*>[\s\S]*?Send test email/);

    const proLoadingHtml = renderCard({ hasManagedOutbound: false, isProLoading: true });
    expect(proLoadingHtml).not.toContain('data-testid="test-email-pro-callout"');

    // 5e. DNS not ready, mailboxes loading, zero mailboxes, alias-only mailboxes, and unverified account email
    const dnsNotReadyHtml = renderCard({
      domain: { ...ownerDomain, status: "pending", dkimStatus: "pending" },
    });
    expect(dnsNotReadyHtml).toContain('data-testid="test-email-dns-not-ready"');

    const mbLoadingHtml = renderCard({ mailboxes: undefined });
    expect(mbLoadingHtml).toContain('data-testid="test-email-mailboxes-loading"');

    const noMailboxesHtml = renderCard({ mailboxes: [] });
    expect(noMailboxesHtml).toContain('data-testid="test-email-no-mailboxes"');
    expect(noMailboxesHtml).toContain("/dashboard/mailboxes?domainId=dom_1");

    const aliasOnlyHtml = renderCard({
      mailboxes: [{ _id: "mb_a", domainId: "dom_1", name: "alias", type: "alias", createdAt: 1700000000000 }],
    });
    expect(aliasOnlyHtml).toContain("Only forwarding aliases exist");

    const unverifiedEmailHtml = renderCard({ accountEmail: null, accountEmailVerified: false });
    expect(unverifiedEmailHtml).toContain('data-testid="test-email-unverified-account"');
    expect(unverifiedEmailHtml).toContain("Manage Profile");

    // 5f. Rate-limit error alert (role="alert") + visual cooldown countdown (aria-live="off") + sent delivery banner
    const rateLimitedHtml = renderCard({
      sendError: "Please wait 45 seconds before sending another test email.",
      cooldownSecondsLeft: 45,
      dailyUsage: { used: 2, limit: 5 },
      activeTestSend: activeSendRef,
      deliveryState: {
        kind: "sent",
        message: "Test email sent to owner@example.org.",
      },
    });
    expect(rateLimitedHtml).toContain('data-testid="test-email-error-banner"');
    expect(rateLimitedHtml).toContain('role="alert"');
    expect(rateLimitedHtml).toContain('aria-live="off"');
    expect(rateLimitedHtml).toContain("Next test available in 45s.");
    expect(rateLimitedHtml).toContain("(2 of 5 used today)");
    expect(rateLimitedHtml).toContain('data-testid="test-email-status-banner"');
    expect(rateLimitedHtml).toContain('data-delivery-state="sent"');
    expect(rateLimitedHtml).toContain("Test email sent to owner@example.org.");
    expect(rateLimitedHtml).toContain("View in Sent");
  });

  test("Activation CTAs, fallback readiness nudges, onboarding checklist, analytics helpers, and SSR views cover all entitlement & multi-domain states", async () => {
    const samplePub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");

    // 1. URL builders encode domainId safely
    expect(buildSendTestEmailHref("dom/1?x=2")).toBe(
      "/dashboard/settings?domainId=dom%2F1%3Fx%3D2#send-test-email"
    );
    expect(buildDnsSettingsHref("dom_1")).toBe("/dashboard/settings?domainId=dom_1#dns-dkim");
    expect(buildDomainMailboxesHref("dom_1")).toBe("/dashboard/mailboxes?domainId=dom_1");
    expect(buildDomainSetupHref("dom_1")).toBe("/dashboard/domains/new?domainId=dom_1");

    // 2. resolveWritableMailboxCount handles deploy skew (undefined -> mailboxCount) vs explicit 0 (alias-only)
    expect(resolveWritableMailboxCount({ mailboxCount: 3 })).toBe(3);
    expect(resolveWritableMailboxCount({ mailboxCount: 3, writableMailboxCount: 0 })).toBe(0);
    expect(resolveWritableMailboxCount({ mailboxCount: 3, writableMailboxCount: 2 })).toBe(2);
    expect(resolveWritableMailboxCount({ mailboxCount: 0 })).toBe(0);

    const makeDom = (overrides = {}) => ({
      _id: "dom_1",
      name: "acme.com",
      ownerId: "clerk_1",
      status: "active",
      dkimSelector: "hm20261215aabbcc",
      dkimPublicKey: samplePub,
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none",
      config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 10_000_000 },
      createdAt: 1700000000000,
      mailboxCount: 2,
      writableMailboxCount: 1,
      ...overrides,
    });

    // 3. Fallback sending predicates & strict fail-closed hasVerifiedTestEmail matrix
    expect(isDomainOnFallbackSending(makeDom())).toBe(true); // unsynced
    expect(isDomainOnFallbackSending(makeDom({ resendDomainId: "re_1", resendStatus: "pending" }))).toBe(true);
    expect(isDomainOnFallbackSending(makeDom({ resendDomainId: "re_1", resendStatus: "failed" }))).toBe(true);
    expect(isDomainOnFallbackSending(makeDom({ resendDomainId: "re_1", resendStatus: "verified" }))).toBe(false);
    expect(isDomainOnFallbackSending(makeDom({ status: "suspended" }))).toBe(false);
    expect(isDomainOnFallbackSending(makeDom({ dnsVerificationState: "pending" }))).toBe(false);

    expect(getFallbackSendingReason(makeDom({ resendStatus: "failed" }))).toBe("failed");
    expect(getFallbackSendingReason(makeDom({ resendDomainId: "re_1", resendStatus: "pending" }))).toBe("pending");
    expect(getFallbackSendingReason(makeDom({ resendStatus: "pending" }))).toBe("unsynced"); // missing resendDomainId
    expect(getFallbackSendingReason(makeDom())).toBe("unsynced");

    // hasVerifiedTestEmail matrix: mode undefined | fallback | custom x resendVerified false | true + DNS broken / suspended
    expect(hasVerifiedTestEmail(makeDom({ lastTestEmailSentAt: 1700000100000 }))).toBe(false); // undefined mode fails closed
    expect(hasVerifiedTestEmail(makeDom({ lastTestEmailSentAt: 1700000100000, lastTestEmailMode: "fallback" }))).toBe(true);
    expect(hasVerifiedTestEmail(makeDom({ lastTestEmailSentAt: 1700000100000, lastTestEmailMode: "custom" }))).toBe(true);
    expect(
      hasVerifiedTestEmail(
        makeDom({
          resendDomainId: "re_1",
          resendStatus: "verified",
          lastTestEmailSentAt: 1700000100000,
          lastTestEmailMode: "fallback",
        })
      )
    ).toBe(false); // Resend verified requires fresh custom-domain test email!
    expect(
      hasVerifiedTestEmail(
        makeDom({
          resendDomainId: "re_1",
          resendStatus: "verified",
          lastTestEmailSentAt: 1700000100000,
          lastTestEmailMode: "custom",
        })
      )
    ).toBe(true);
    expect(
      hasVerifiedTestEmail(
        makeDom({
          status: "suspended",
          lastTestEmailSentAt: 1700000100000,
          lastTestEmailMode: "custom",
        })
      )
    ).toBe(false);
    expect(
      hasVerifiedTestEmail(
        makeDom({
          dnsVerificationState: "failed",
          lastTestEmailSentAt: 1700000100000,
          lastTestEmailMode: "custom",
        })
      )
    ).toBe(false);

    // 4. deriveDashboardFallbackReadinessNudges: entitlement gates, urgency ordering, independent test-email clearing
    const pendingFallback = makeDom({ _id: "dom_pending", name: "pending.example.com", resendDomainId: "re_p", resendStatus: "pending" });
    const unsyncedFallback = makeDom({ _id: "dom_unsynced", name: "unsynced.example.com" });
    const failedTestedFallback = makeDom({
      _id: "dom_failed",
      name: "failed.example.com",
      resendDomainId: "re_f",
      resendStatus: "failed",
      lastTestEmailSentAt: 1700000200000,
      lastTestEmailMode: "fallback",
    });

    // Suppressed during loading, for Free, for suspended/unverified/Resend-verified domains
    expect(
      deriveDashboardFallbackReadinessNudges({
        domains: [pendingFallback],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: true,
      })
    ).toBeNull();
    expect(
      deriveDashboardFallbackReadinessNudges({
        domains: [pendingFallback],
        isPro: false,
        hasManagedOutbound: false,
        isProLoading: false,
      })
    ).toBeNull();
    expect(
      deriveDashboardFallbackReadinessNudges({
        domains: [
          makeDom({ status: "suspended" }),
          makeDom({ resendDomainId: "re_ok", resendStatus: "verified" }),
          makeDom({ dnsVerificationState: "pending" }),
        ],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: false,
      })
    ).toBeNull();

    // isPro without managed_outbound renders Resend nudge only (no blocked test-email CTA)
    const proNoOutbound = deriveDashboardFallbackReadinessNudges({
      domains: [unsyncedFallback],
      isPro: true,
      hasManagedOutbound: false,
      isProLoading: false,
    });
    expect(proNoOutbound?.resendNudge.ctaEvent).toBe("cta_resend_sync");
    expect(proNoOutbound?.resendNudge.ctaHref).toBe("/dashboard/settings?domainId=dom_unsynced#dns-dkim");
    expect(proNoOutbound?.testEmailNudge).toBeNull();

    // Multi-domain urgency: failed (tested) wins Resend nudge, while untested unsynced wins Test-Email nudge!
    const multiNudges = deriveDashboardFallbackReadinessNudges({
      domains: [pendingFallback, unsyncedFallback, failedTestedFallback],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(multiNudges?.resendNudge.domainId).toBe("dom_failed");
    expect(multiNudges?.resendNudge.tone).toBe("red");
    expect(multiNudges?.resendNudge.additionalCount).toBe(2);
    expect(multiNudges?.testEmailNudge?.domainId).toBe("dom_unsynced");
    expect(multiNudges?.testEmailNudge?.ctaHref).toBe("/dashboard/settings?domainId=dom_unsynced#send-test-email");
    expect(multiNudges?.testEmailNudge?.additionalCount).toBe(1);

    // Once all fallback domains have a verified fallback test email, testEmailNudge clears while resendNudge stays!
    const testedOnlyNudges = deriveDashboardFallbackReadinessNudges({
      domains: [failedTestedFallback],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(testedOnlyNudges?.resendNudge.domainId).toBe("dom_failed");
    expect(testedOnlyNudges?.testEmailNudge).toBeNull();

    // Alias-only fallback domain redirects testEmailNudge to Create a mailbox
    const aliasFallbackNudges = deriveDashboardFallbackReadinessNudges({
      domains: [makeDom({ _id: "dom_alias", name: "alias.example.com", mailboxCount: 2, writableMailboxCount: 0 })],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(aliasFallbackNudges?.testEmailNudge?.ctaEvent).toBe("cta_create_mailbox");
    expect(aliasFallbackNudges?.testEmailNudge?.ctaHref).toBe("/dashboard/mailboxes?domainId=dom_alias");
    expect(aliasFallbackNudges?.testEmailNudge?.description).toContain("forwarding aliases");

    // Step 2 ("Create a mailbox") demotes to "outline" when Nudge Card 2 already renders primary Create a mailbox for same domain
    const aliasFallbackChecklist = deriveDashboardOnboardingChecklist({
      domains: [makeDom({ _id: "dom_alias", name: "alias.example.com", mailboxCount: 2, writableMailboxCount: 0 })],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(
      aliasFallbackChecklist?.steps.find((s) => s.id === "create_mailbox")?.ctaStyle
    ).toBe("outline");

    // 5. deriveDashboardOnboardingChecklist: Free 3/3 completion, Pro 4/4 with Send test email, focus priority, CTA weight coordination
    expect(
      deriveDashboardOnboardingChecklist({
        domains: [pendingFallback],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: true,
      })
    ).toBeNull();

    // Free user with verified DNS + writable mailbox completes cleanly at 3/3 -> returns null (never stuck at 3/4)
    expect(
      deriveDashboardOnboardingChecklist({
        domains: [makeDom()],
        isPro: false,
        hasManagedOutbound: false,
        isProLoading: false,
      })
    ).toBeNull();

    // Free user with pending DNS sees 3-step checklist (no Pro test-email dead-end)
    const freePendingChecklist = deriveDashboardOnboardingChecklist({
      domains: [makeDom({ status: "pending", dkimStatus: "pending", dnsVerificationState: "pending" })],
      isPro: false,
      hasManagedOutbound: false,
      isProLoading: false,
    });
    expect(freePendingChecklist?.totalCount).toBe(3);
    expect(freePendingChecklist?.completedCount).toBe(2);
    expect(freePendingChecklist?.steps.some((s) => s.id === "send_test_email")).toBe(false);

    // Pro user with fallback domain gets Step 4 demoted to "outline" because Nudge Card 2 targets the same domain
    const proFallbackChecklist = deriveDashboardOnboardingChecklist({
      domains: [pendingFallback],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(proFallbackChecklist?.totalCount).toBe(4);
    expect(proFallbackChecklist?.completedCount).toBe(3);
    const step4Fallback = proFallbackChecklist?.steps.find((s) => s.id === "send_test_email");
    expect(step4Fallback?.ctaHref).toBe("/dashboard/settings?domainId=dom_pending#send-test-email");
    expect(step4Fallback?.ctaStyle).toBe("outline");

    // Pro user with Resend-verified domain (no fallback nudge!) gets Step 4 promoted to "primary"
    const resendVerifiedUntested = makeDom({
      _id: "dom_ready",
      name: "ready.example.com",
      resendDomainId: "re_r",
      resendStatus: "verified",
    });
    const newPendingDomain = makeDom({
      _id: "dom_new_pending",
      name: "new.example.com",
      status: "pending",
      dkimStatus: "pending",
      dnsVerificationState: "pending",
    });
    const fullyCompleteDomain = makeDom({
      _id: "dom_done",
      name: "done.example.com",
      resendDomainId: "re_d",
      resendStatus: "verified",
      lastTestEmailSentAt: 1700000300000,
      lastTestEmailMode: "custom",
    });
    // Multi-domain focus: newest domain is complete, second is pending, third is ready for test email -> picks third!
    const multiChecklist = deriveDashboardOnboardingChecklist({
      domains: [fullyCompleteDomain, newPendingDomain, resendVerifiedUntested],
      isPro: true,
      hasManagedOutbound: true,
      isProLoading: false,
    });
    expect(multiChecklist?.focusDomainId).toBe("dom_ready");
    const step4Primary = multiChecklist?.steps.find((s) => s.id === "send_test_email");
    expect(step4Primary?.ctaStyle).toBe("primary");
    expect(step4Primary?.ctaHref).toBe("/dashboard/settings?domainId=dom_ready#send-test-email");

    // All non-suspended domains complete -> returns null
    expect(
      deriveDashboardOnboardingChecklist({
        domains: [fullyCompleteDomain, makeDom({ _id: "dom_susp", status: "suspended" })],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: false,
      })
    ).toBeNull();

    // 6. Analytics helpers: SSR safety, CustomEvent zero-PII dispatch, swallowed rejected promise
    expect(isValidActivationEventPayload({ domainId: "dom_1", event: "cta_send_test_email", surface: "wizard_step_5" })).toBe(true);
    expect(isValidActivationEventPayload({ domainId: "", event: "cta_send_test_email", surface: "wizard_step_5" })).toBe(false);
    expect(isValidActivationEventPayload({ domainId: "dom_1", event: "cta_bogus", surface: "wizard_step_5" })).toBe(false);
    expect(buildActivationEventAttributes({ event: "cta_send_test_email", surface: "wizard_step_5" })).toEqual({
      "data-analytics-event": "cta_send_test_email",
      "data-analytics-surface": "wizard_step_5",
    });
    expect(emitClientAnalyticsEvent({ event: "cta_send_test_email", surface: "wizard_step_5" })).toBe(false); // window undefined in Bun SSR

    const dispatched = [];
    const prevWindow = globalThis.window;
    globalThis.window = {
      dispatchEvent: (ev) => {
        dispatched.push(ev);
        return true;
      },
    };
    try {
      let calledArgs = null;
      trackActivationEventFireAndForget(
        { domainId: "  dom_1  ", event: "cta_resend_sync", surface: "dashboard_readiness_nudge" },
        async (args) => {
          calledArgs = args;
          throw new Error("Simulated offline rejection");
        }
      );
      await Promise.resolve();
      expect(calledArgs).toEqual({
        domainId: "dom_1",
        event: "cta_resend_sync",
        surface: "dashboard_readiness_nudge",
      });
      expect(dispatched).toHaveLength(1);
      expect(dispatched[0].type).toBe(ACTIVATION_ANALYTICS_CUSTOM_EVENT);
      expect(dispatched[0].detail).toEqual({
        category: "activation",
        event: "cta_resend_sync",
        surface: "dashboard_readiness_nudge",
      });
    } finally {
      globalThis.window = prevWindow;
    }

    // 7. SSR Markup checks for WizardStepCompleteContent, DashboardFallbackReadinessNudges, DashboardOnboardingChecklist
    const wizardVerifiedHtml = renderToStaticMarkup(
      React.createElement(WizardStepCompleteContent, {
        domain: makeDom({ _id: "dom/abc", name: "acme.com", resendDomainId: "re_1", resendStatus: "verified" }),
        effectiveDomainName: "acme.com",
        mailboxes: [{ name: "support", type: "shared" }],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: false,
        onViewDnsRecords: () => {},
      })
    );
    expect(wizardVerifiedHtml).toContain("You&#x27;re all set!");
    expect(wizardVerifiedHtml).toContain('data-testid="wizard-send-test-email-cta"');
    expect(wizardVerifiedHtml).toContain('href="/dashboard/settings?domainId=dom%2Fabc#send-test-email"');
    expect(wizardVerifiedHtml).toContain('data-analytics-event="cta_send_test_email"');
    expect(wizardVerifiedHtml).toContain('data-analytics-surface="wizard_step_5"');
    expect(wizardVerifiedHtml).not.toContain('data-testid="wizard-step-complete-fallback-notice"');

    const wizardFallbackHtml = renderToStaticMarkup(
      React.createElement(WizardStepCompleteContent, {
        domain: makeDom({ _id: "dom_fb", name: "acme.com" }),
        effectiveDomainName: "acme.com",
        mailboxes: [{ name: "support", type: "shared" }],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: false,
      })
    );
    expect(wizardFallbackHtml).toContain("Core DNS verified");
    expect(wizardFallbackHtml).toContain('data-testid="wizard-step-complete-fallback-notice"');
    expect(wizardFallbackHtml).toContain("not synced with Resend yet");
    expect(wizardFallbackHtml).toContain('href="/dashboard/settings?domainId=dom_fb#dns-dkim"');
    expect(wizardFallbackHtml).toContain('data-analytics-event="cta_resend_sync"');
    expect(wizardFallbackHtml).toContain('href="/dashboard/settings?domainId=dom_fb#send-test-email"');

    const wizardAliasOnlyHtml = renderToStaticMarkup(
      React.createElement(WizardStepCompleteContent, {
        domain: makeDom({ _id: "dom_a", name: "acme.com", resendDomainId: "re_1", resendStatus: "verified" }),
        effectiveDomainName: "acme.com",
        mailboxes: [{ name: "sales", type: "alias" }],
        isPro: true,
        hasManagedOutbound: true,
        isProLoading: false,
      })
    );
    expect(wizardAliasOnlyHtml).toContain('data-testid="wizard-create-mailbox-cta"');
    expect(wizardAliasOnlyHtml).toContain('href="/dashboard/mailboxes?domainId=dom_a"');
    expect(wizardAliasOnlyHtml).not.toContain('data-testid="wizard-send-test-email-cta"');

    const wizardFreeHtml = renderToStaticMarkup(
      React.createElement(WizardStepCompleteContent, {
        domain: makeDom({ _id: "dom_free", name: "acme.com" }),
        effectiveDomainName: "acme.com",
        mailboxes: [{ name: "support", type: "shared" }],
        isPro: false,
        hasManagedOutbound: false,
        isProLoading: false,
      })
    );
    expect(wizardFreeHtml).not.toContain('data-testid="wizard-send-test-email-cta"');
    expect(wizardFreeHtml).not.toContain('data-testid="wizard-step-complete-fallback-notice"');
    expect(wizardFreeHtml).toContain("Open Web Mail");

    const nudgesHtml = renderToStaticMarkup(
      React.createElement(DashboardFallbackReadinessNudges, { model: multiNudges })
    );
    expect(nudgesHtml).toContain('aria-label="Sending readiness actions"');
    expect(nudgesHtml).not.toContain('role="alert"');
    expect(nudgesHtml).toContain('data-testid="nudge-resend-verification"');
    expect(nudgesHtml).toContain('data-testid="nudge-test-email-readiness"');
    expect(nudgesHtml).toContain("+2 more on fallback");
    expect(nudgesHtml).toContain('href="/dashboard/settings?domainId=dom_failed#dns-dkim"');
    expect(nudgesHtml).toContain('href="/dashboard/settings?domainId=dom_unsynced#send-test-email"');
    expect(nudgesHtml).toContain('data-analytics-surface="dashboard_readiness_nudge"');

    const checklistHtml = renderToStaticMarkup(
      React.createElement(DashboardOnboardingChecklist, { model: multiChecklist })
    );
    expect(checklistHtml).toContain('data-testid="dashboard-onboarding-checklist"');
    expect(checklistHtml).toContain('role="progressbar"');
    expect(checklistHtml).toContain("ready.example.com");
    expect(checklistHtml).toContain("3 of 4 steps complete");
    expect(checklistHtml).toContain("Completed: ");
    expect(checklistHtml).toContain("Pending: ");
    expect(checklistHtml).toContain('href="/dashboard/settings?domainId=dom_ready#send-test-email"');
    expect(checklistHtml).toContain('data-analytics-event="cta_send_test_email"');
    expect(checklistHtml).toContain('data-analytics-surface="dashboard_onboarding_checklist"');
    expect(checklistHtml).toContain("min-h-10");

    // 8. Static Rules-of-Hooks guard: DashboardDomainsLive MUST declare all hooks before its first conditional return
    const dashboardSrc = fs.readFileSync(
      path.join(import.meta.dir, "app/(app)/(private)/dashboard/page.tsx"),
      "utf8"
    );
    const liveFnMatch = dashboardSrc.match(
      /function DashboardDomainsLive[\s\S]*?(?=\nfunction DomainsUnavailableState)/
    );
    expect(liveFnMatch).toBeTruthy();
    const liveFnBody = liveFnMatch[0];
    const firstEarlyReturnIdx = liveFnBody.indexOf("if (isAuthLoading");
    expect(firstEarlyReturnIdx).toBeGreaterThan(0);
    const afterEarlyReturn = liveFnBody.slice(firstEarlyReturnIdx);
    expect(afterEarlyReturn).not.toMatch(/\buse(?:Memo|Effect|State|Ref|Callback|Query|Mutation|ConvexAuth)\s*\(/);
  });

  test("Activation funnel helpers, Resend-verified transition state machine, BaseProviders isolation, SSR a11y markup, and static Rules-of-Hooks checks", () => {
    const t0 = Date.UTC(2026, 11, 15, 14, 0, 0);
    const validPub = "M".repeat(360);
    const makeDom = (overrides = {}) => ({
      _id: "dom_1",
      name: "acme.com",
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      dkimSelector: "hm202612abcd1234",
      dkimPublicKey: validPub,
      createdAt: t0 - 86_400_000,
      verifiedAt: t0 - 43_200_000,
      ...overrides,
    });

    // 1. getActivationSinceDayUtc & computeAccountActivationFunnel strict monotonicity
    expect(getActivationSinceDayUtc(30, t0)).toBe("2026-11-16");
    expect(getActivationSinceDayUtc(1, t0)).toBe("2026-12-15");
    expect(getActivationSinceDayUtc(999, t0)).toBe("2026-09-17");

    const accountFunnel = computeAccountActivationFunnel([
      makeDom({ _id: "d1", status: "pending", dkimStatus: "pending", dnsVerificationState: "pending" }),
      makeDom({ _id: "d2", lastTestEmailSentAt: t0, lastTestEmailMode: "fallback" }),
      makeDom({ _id: "d3", resendDomainId: "re_3", resendStatus: "verified", lastTestEmailSentAt: t0, lastTestEmailMode: "fallback" }),
      makeDom({ _id: "d4", resendDomainId: "re_4", resendStatus: "verified", lastTestEmailSentAt: t0, lastTestEmailMode: "custom" }),
      makeDom({ _id: "d5", status: "suspended", resendDomainId: "re_5", resendStatus: "verified", lastTestEmailSentAt: t0, lastTestEmailMode: "custom" }),
    ]);
    expect(accountFunnel).toEqual({
      totalDomains: 5,
      activeDomains: 4,
      suspendedDomains: 1,
      domainVerified: 3,
      resendVerified: 2,
      customTestEmailSent: 1,
      fallbackTestEmailSent: 2,
      anyTestEmailSent: 3,
    });
    expect(accountFunnel.totalDomains).toBe(
      accountFunnel.activeDomains + accountFunnel.suspendedDomains
    );
    expect(accountFunnel.totalDomains >= accountFunnel.activeDomains).toBe(true);
    expect(accountFunnel.activeDomains >= accountFunnel.domainVerified).toBe(true);
    expect(accountFunnel.domainVerified >= accountFunnel.resendVerified).toBe(true);
    expect(accountFunnel.resendVerified >= accountFunnel.customTestEmailSent).toBe(true);

    // 2. Resend-verified transition state machine & privacy-safe localStorage matrix
    const createMemoryStorage = () => {
      const map = new Map();
      let setCalls = 0;
      return {
        get setCalls() {
          return setCalls;
        },
        getItem: (k) => (map.has(k) ? map.get(k) : null),
        setItem: (k, v) => {
          setCalls += 1;
          map.set(k, String(v));
        },
        removeItem: (k) => {
          map.delete(k);
        },
      };
    };

    const storage = createMemoryStorage();
    const inMemFallback = new Set();
    const inMemToasted = new Set();
    const inMemDismissed = new Set();

    const domA = makeDom({ _id: "dom_a", name: "alpha.example.com", resendDomainId: "re_secret_uuid_a", resendStatus: "pending" });
    const domBAlreadyVerified = makeDom({
      _id: "dom_b",
      name: "beta.example.com",
      resendDomainId: "re_secret_uuid_b",
      resendStatus: "verified",
      resendLastVerifiedAt: t0 - 10_000,
    });

    // Record fallback seen for domA (diff-gated: 2nd identical call triggers 0 extra setItem writes!)
    expect(
      recordFallbackDomainsSeen([domA, domBAlreadyVerified], {
        inMemoryFallbackIds: inMemFallback,
        ownerUserId: "user_alice_123",
        nowMs: t0,
        storage,
      })
    ).toBe(true);
    expect(storage.setCalls).toBe(1);
    expect(
      recordFallbackDomainsSeen([domA, domBAlreadyVerified], {
        inMemoryFallbackIds: inMemFallback,
        ownerUserId: "user_alice_123",
        nowMs: t0 + 1000,
        storage,
      })
    ).toBe(false);
    expect(storage.setCalls).toBe(1);

    // (a) Switching from fallback domA -> already-verified domB (never seen on fallback) MUST NOT trigger
    const switchToB = evaluateResendVerifiedTransition({
      domain: domBAlreadyVerified,
      mailboxes: [{ type: "personal" }],
      isAuthenticated: true,
      isProLoading: false,
      hasManagedOutbound: true,
      wasInvalidRequest: false,
      hasFallbackNotice: false,
      store: readResendTransitionStore(storage),
      inMemoryFallbackIds: inMemFallback,
      inMemoryToastedKeys: inMemToasted,
      inMemoryDismissedKeys: inMemDismissed,
    });
    expect(switchToB.shouldShowBanner).toBe(false);
    expect(switchToB.shouldFireToast).toBe(false);

    // Now domA transitions from fallback -> Resend Verified
    const domAVerified = makeDom({
      _id: "dom_a",
      name: "alpha.example.com",
      resendDomainId: "re_secret_uuid_a",
      resendStatus: "verified",
      resendLastVerifiedAt: t0 + 5_000,
    });
    const baseEvalInput = {
      domain: domAVerified,
      mailboxes: [{ type: "personal" }],
      isAuthenticated: true,
      isProLoading: false,
      hasManagedOutbound: true,
      wasInvalidRequest: false,
      hasFallbackNotice: false,
      store: readResendTransitionStore(storage),
      inMemoryFallbackIds: inMemFallback,
      inMemoryToastedKeys: inMemToasted,
      inMemoryDismissedKeys: inMemDismissed,
    };

    const firstEval = evaluateResendVerifiedTransition(baseEvalInput);
    expect(firstEval.shouldShowBanner).toBe(true);
    expect(firstEval.shouldFireToast).toBe(true);
    expect(firstEval.epochHash).toMatch(/^[0-9a-f]{16}$/);

    // (b) After toast fires once, page reload (empty in-memory sets, persisted store) keeps banner WITHOUT re-firing toast!
    markResendPromptToastShown("dom_a", firstEval.epochHash, {
      inMemoryToastedKeys: inMemToasted,
      ownerUserId: "user_alice_123",
      nowMs: t0 + 5_100,
      storage,
    });
    // Verify ZERO raw resendDomainId, domain name, or userId in localStorage!
    const rawStored = storage.getItem(RESEND_TRANSITION_STORAGE_KEY);
    expect(rawStored).toBeTruthy();
    expect(rawStored).not.toContain("re_secret_uuid_a");
    expect(rawStored).not.toContain("alpha.example.com");
    expect(rawStored).not.toContain("user_alice_123");

    const reloadEval = evaluateResendVerifiedTransition({
      ...baseEvalInput,
      store: readResendTransitionStore(storage),
      inMemoryFallbackIds: new Set(),
      inMemoryToastedKeys: new Set(),
      inMemoryDismissedKeys: new Set(),
    });
    expect(reloadEval.shouldShowBanner).toBe(true);
    expect(reloadEval.shouldFireToast).toBe(false);

    // Dismiss hides banner permanently for this epoch
    markResendPromptDismissed("dom_a", firstEval.epochHash, {
      inMemoryFallbackIds: inMemFallback,
      inMemoryToastedKeys: inMemToasted,
      ownerUserId: "user_alice_123",
      nowMs: t0 + 6_000,
      storage,
    });
    const afterDismissEval = evaluateResendVerifiedTransition({
      ...baseEvalInput,
      store: readResendTransitionStore(storage),
    });
    expect(afterDismissEval.shouldShowBanner).toBe(false);
    expect(afterDismissEval.shouldFireToast).toBe(false);

    // Recovery after failed -> verified with newer resendLastVerifiedAt produces a NEW epoch hash!
    const recoveryEpoch = computeResendVerificationEpochHash({
      ...domAVerified,
      resendLastVerifiedAt: t0 + 90_000,
    });
    expect(recoveryEpoch).not.toBe(firstEval.epochHash);

    // (c) Storage throwing SecurityError / QuotaExceededError degrades cleanly to in-memory sets
    const throwingStorage = {
      getItem: () => {
        throw new Error("SecurityError");
      },
      setItem: () => {
        throw new Error("QuotaExceededError");
      },
      removeItem: () => {
        throw new Error("SecurityError");
      },
    };
    const memFallbackOnly = new Set();
    const memToastedOnly = new Set();
    expect(() =>
      recordFallbackDomainsSeen([domA], {
        inMemoryFallbackIds: memFallbackOnly,
        storage: throwingStorage,
      })
    ).not.toThrow();
    const blockedStorageEval = evaluateResendVerifiedTransition({
      ...baseEvalInput,
      store: readResendTransitionStore(throwingStorage),
      inMemoryFallbackIds: memFallbackOnly,
      inMemoryToastedKeys: memToastedOnly,
      inMemoryDismissedKeys: new Set(),
    });
    expect(blockedStorageEval.shouldShowBanner).toBe(true);
    expect(blockedStorageEval.shouldFireToast).toBe(true);
    markResendPromptToastShown("dom_a", blockedStorageEval.epochHash, {
      inMemoryToastedKeys: memToastedOnly,
      storage: throwingStorage,
    });
    expect(
      evaluateResendVerifiedTransition({
        ...baseEvalInput,
        store: readResendTransitionStore(throwingStorage),
        inMemoryFallbackIds: memFallbackOnly,
        inMemoryToastedKeys: memToastedOnly,
        inMemoryDismissedKeys: new Set(),
      }).shouldFireToast
    ).toBe(false);

    // (d) & (e) Strict gating matrix: !isDomainSendReady, isProLoading, !hasManagedOutbound, wasInvalidRequest,
    //           hasFallbackNotice, mailboxes === undefined, suspended, and already custom-tested NEVER trigger
    const serverFallbackOriginDom = makeDom({
      _id: "dom_srv_fb",
      resendDomainId: "re_srv",
      resendStatus: "verified",
      resendLastVerifiedAt: t0,
      lastTestEmailSentAt: t0 - 5000,
      lastTestEmailMode: "fallback",
    });
    const gatedCases = [
      { ...baseEvalInput, domain: { ...serverFallbackOriginDom, dnsVerificationState: "pending" } },
      { ...baseEvalInput, domain: serverFallbackOriginDom, isProLoading: true },
      { ...baseEvalInput, domain: serverFallbackOriginDom, hasManagedOutbound: false },
      { ...baseEvalInput, domain: serverFallbackOriginDom, wasInvalidRequest: true },
      { ...baseEvalInput, domain: serverFallbackOriginDom, hasFallbackNotice: true },
      { ...baseEvalInput, domain: serverFallbackOriginDom, mailboxes: undefined },
      { ...baseEvalInput, domain: { ...serverFallbackOriginDom, status: "suspended" } },
      { ...baseEvalInput, domain: { ...serverFallbackOriginDom, lastTestEmailMode: "custom" } },
    ];
    for (const c of gatedCases) {
      const res = evaluateResendVerifiedTransition({
        ...c,
        store: { entries: Object.create(null) },
        inMemoryFallbackIds: new Set(["dom_srv_fb"]),
        inMemoryToastedKeys: new Set(),
        inMemoryDismissedKeys: new Set(),
      });
      expect(res.shouldShowBanner).toBe(false);
      expect(res.shouldFireToast).toBe(false);
    }

    // Prototype pollution, corrupted JSON, 100-entry eviction, and shared-device scrubbing
    const pollutedStorage = createMemoryStorage();
    const rawEntries = {};
    for (let i = 0; i < MAX_RESEND_TRANSITION_ENTRIES + 15; i++) {
      rawEntries[`dom_${i}`] = { seenFallbackAt: t0 + i, updatedAt: t0 + i };
    }
    rawEntries["__proto__"] = { seenFallbackAt: t0 + 9999, updatedAt: t0 + 9999 };
    rawEntries["constructor"] = { seenFallbackAt: t0 + 9999, updatedAt: t0 + 9999 };
    pollutedStorage.setItem(
      RESEND_TRANSITION_STORAGE_KEY,
      JSON.stringify({ entries: rawEntries })
    );
    const cleaned = readResendTransitionStore(pollutedStorage);
    expect(Object.keys(cleaned.entries)).toHaveLength(MAX_RESEND_TRANSITION_ENTRIES);
    expect(Object.hasOwn(cleaned.entries, "__proto__")).toBe(false);
    expect(Object.hasOwn(cleaned.entries, "constructor")).toBe(false);
    expect(Object.hasOwn(cleaned.entries, "dom_0")).toBe(false); // oldest evicted
    expect(Object.hasOwn(cleaned.entries, `dom_${MAX_RESEND_TRANSITION_ENTRIES + 14}`)).toBe(true);

    // Same-user reload preserved; different user or sign-out wiped cleanly
    expect(scrubResendTransitionState({ keepUserId: "user_alice_123" }, storage)).toBe(false);
    expect(Object.keys(readResendTransitionStore(storage).entries)).toHaveLength(1);
    expect(scrubResendTransitionState({ keepUserId: "user_bob_999" }, storage)).toBe(true);
    expect(Object.keys(readResendTransitionStore(storage).entries)).toHaveLength(0);
    markResendPromptCompleted("dom_x", firstEval.epochHash, { ownerUserId: "user_bob_999", storage });
    clearResendTransitionState(storage);
    expect(storage.getItem(RESEND_TRANSITION_STORAGE_KEY)).toBeNull();

    // 3. BaseProviders <Toaster theme="dark" closeButton duration={7000} /> & zero @clerk / convex imports
    const baseProvidersSrc = fs.readFileSync(
      path.join(import.meta.dir, "components/base-providers.tsx"),
      "utf8"
    );
    expect(baseProvidersSrc).toContain('theme="dark"');
    expect(baseProvidersSrc).toContain("closeButton");
    expect(baseProvidersSrc).toContain("duration={7000}");
    expect(baseProvidersSrc).not.toMatch(/\bfrom\s+["']@clerk\//);
    expect(baseProvidersSrc).not.toMatch(/\bfrom\s+["']convex\//);

    // 4. SSR Markup & Accessibility checks for ActivationFunnelSection
    const sampleFunnel = {
      domainId: "dom_1",
      domainName: "acme.com",
      isSuspended: false,
      mailboxCount: 2,
      writableMailboxCount: 1,
      stages: {
        domainAdded: { completed: true, completedAt: t0 - 86_400_000, loggedCount: 1 },
        domainVerified: { completed: true, completedAt: t0 - 43_200_000, loggedCount: 1 },
        resendVerified: { completed: true, completedAt: t0 - 3_600_000, loggedCount: 1 },
        testEmailSent: {
          completed: false,
          customCompleted: false,
          fallbackCompleted: true,
          mode: "fallback",
          completedAt: t0 - 7_200_000,
          loggedCount: 1,
        },
      },
      activity: {
        sinceDay: "2026-11-16",
        windowDays: 30,
        totalEvents: 5,
        totalCtaClicks: 2,
        totalMilestones: 3,
        truncated: true,
        byEvent: [
          { event: "cta_send_test_email", count: 2, lastAt: t0 - 1_000 },
          { event: "cta_resend_sync", count: 0, lastAt: null },
        ],
        bySurface: [
          { surface: "dashboard_readiness_nudge", count: 2, lastAt: t0 - 1_000 },
        ],
        recentEvents: [
          {
            kind: "milestone",
            action: "activation:milestone:resend_verified",
            event: "resend_verified",
            surface: null,
            createdAt: t0 - 3_600_000,
            source: "manual_verify",
            fromFallback: true,
          },
          {
            kind: "cta",
            action: "activation:dashboard_readiness_nudge:cta_send_test_email",
            event: "cta_send_test_email",
            surface: "dashboard_readiness_nudge",
            createdAt: t0 - 1_000,
            mode: "fallback",
          },
        ],
      },
    };

    const proFunnelHtml = renderToStaticMarkup(
      React.createElement(ActivationFunnelSection, {
        accountFunnel,
        selectedDomainId: "dom_1",
        selectedDomainName: "acme.com",
        selectedDomainFunnel: sampleFunnel,
        isProLoading: false,
        hasManagedOutbound: true,
      })
    );
    expect(proFunnelHtml).toContain('data-testid="activation-funnel-section"');
    expect(proFunnelHtml).toContain('data-testid="activation-funnel-sr-table"');
    expect(proFunnelHtml).toContain("<caption");
    expect(proFunnelHtml).toContain('scope="col"');
    expect(proFunnelHtml).toContain('scope="row"');
    expect(proFunnelHtml).toContain("+2 fallback-only");
    expect(proFunnelHtml).toContain("fallback-only test emails");
    expect(proFunnelHtml).toContain('data-testid="funnel-send-test-email-cta"');
    expect(proFunnelHtml).toContain('data-analytics-surface="analytics_activation_funnel"');
    expect(proFunnelHtml).toContain('data-testid="activation-funnel-truncated-notice"');
    expect(proFunnelHtml).toContain("<time dateTime=");
    expect(proFunnelHtml).toContain(formatActivationEventLabel("cta_send_test_email"));
    expect(proFunnelHtml).toContain(formatActivationSurfaceLabel("dashboard_readiness_nudge"));
    expect(proFunnelHtml).toContain(formatActivationMilestoneLabel("resend_verified"));
    // Zero raw snake_case action/surface keys in visible text (strip HTML tags first)
    const visibleFunnelText = proFunnelHtml.replace(/<[^>]+>/g, " ");
    expect(visibleFunnelText).not.toContain("cta_send_test_email");
    expect(visibleFunnelText).not.toContain("dashboard_readiness_nudge");
    expect(visibleFunnelText).not.toContain("resend_verified");

    // 0-writable/alias-only domain routes to Create a mailbox (never dead-end #send-test-email)
    const aliasOnlyFunnelHtml = renderToStaticMarkup(
      React.createElement(ActivationFunnelSection, {
        accountFunnel,
        selectedDomainId: "dom_alias",
        selectedDomainName: "alias.acme.com",
        selectedDomainFunnel: { ...sampleFunnel, domainId: "dom_alias", writableMailboxCount: 0 },
        isProLoading: false,
        hasManagedOutbound: true,
      })
    );
    expect(aliasOnlyFunnelHtml).toContain('data-testid="funnel-create-mailbox-cta"');
    expect(aliasOnlyFunnelHtml).toContain('href="/dashboard/mailboxes?domainId=dom_alias"');
    expect(aliasOnlyFunnelHtml).not.toContain('data-testid="funnel-send-test-email-cta"');

    // Free user gets calm "Pro outbound" badges (never misleading Pending or dead-end CTA)
    const freeFunnelHtml = renderToStaticMarkup(
      React.createElement(ActivationFunnelSection, {
        accountFunnel,
        selectedDomainId: "dom_free",
        selectedDomainName: "free.acme.com",
        selectedDomainFunnel: {
          ...sampleFunnel,
          stages: {
            ...sampleFunnel.stages,
            resendVerified: { completed: false, completedAt: null, loggedCount: 0 },
            testEmailSent: {
              completed: false,
              customCompleted: false,
              fallbackCompleted: false,
              mode: "none",
              completedAt: null,
              loggedCount: 0,
            },
          },
          activity: { ...sampleFunnel.activity, totalEvents: 0, totalCtaClicks: 0, totalMilestones: 0, truncated: false, recentEvents: [] },
        },
        isProLoading: false,
        hasManagedOutbound: false,
      })
    );
    expect(freeFunnelHtml).toContain("Pro outbound");
    expect(freeFunnelHtml).toContain('data-testid="activation-funnel-empty-events"');
    expect(freeFunnelHtml).not.toContain('data-testid="funnel-send-test-email-cta"');

    // Loading state renders inline aria-busy skeleton without hiding Account-wide funnel
    const loadingFunnelHtml = renderToStaticMarkup(
      React.createElement(ActivationFunnelSection, {
        accountFunnel,
        selectedDomainId: "dom_1",
        selectedDomainName: "acme.com",
        selectedDomainFunnel: undefined,
        isProLoading: true,
        hasManagedOutbound: false,
      })
    );
    expect(loadingFunnelHtml).toContain('data-testid="activation-funnel-telemetry-loading"');
    expect(loadingFunnelHtml).toContain('aria-busy="true"');

    // Null (unavailable) state renders "Unavailable" instead of stuck "Loading…" / "Loading"
    const unavailableFunnelHtml = renderToStaticMarkup(
      React.createElement(ActivationFunnelSection, {
        accountFunnel,
        selectedDomainId: "dom_1",
        selectedDomainName: "acme.com",
        selectedDomainFunnel: null,
        isProLoading: false,
        hasManagedOutbound: true,
      })
    );
    expect(unavailableFunnelHtml).toContain('data-testid="activation-funnel-unavailable"');
    expect(unavailableFunnelHtml).toContain("Unavailable");
    expect(unavailableFunnelHtml).not.toContain("Loading…");
    expect(unavailableFunnelHtml).not.toContain("<td>Loading</td>");

    // 5. SSR Markup & Accessibility checks for ResendVerifiedTransitionBanner
    const bannerSendHtml = renderToStaticMarkup(
      React.createElement(ResendVerifiedTransitionBanner, {
        domainId: "dom_1",
        domainName: "acme.com",
        writableMailboxCount: 2,
        hadPriorFallbackTest: true,
        onSendTestEmailClick: () => {},
        onDismiss: () => {},
      })
    );
    expect(bannerSendHtml).toContain('<section aria-labelledby="resend-verified-transition-heading"');
    expect(bannerSendHtml).not.toContain('role="status"');
    expect(bannerSendHtml).not.toContain('role="alert"');
    expect(bannerSendHtml).toContain('data-testid="resend-verified-banner-dismiss"');
    expect(bannerSendHtml).toContain('aria-label="Dismiss Resend verified notice"');
    expect(bannerSendHtml).toContain("min-h-9 min-w-9");
    expect(bannerSendHtml).toContain("bg-emerald-700");
    expect(bannerSendHtml).not.toContain("bg-emerald-600");
    expect(bannerSendHtml).toContain('data-testid="resend-verified-banner-send-cta"');
    expect(bannerSendHtml).toContain('data-analytics-event="cta_send_test_email"');
    expect(bannerSendHtml).toContain('data-analytics-surface="settings_resend_verified_banner"');
    expect(bannerSendHtml).toContain("Nothing sends until you click Send");

    const bannerNoMailboxHtml = renderToStaticMarkup(
      React.createElement(ResendVerifiedTransitionBanner, {
        domainId: "dom_alias",
        domainName: "alias.acme.com",
        writableMailboxCount: 0,
        hadPriorFallbackTest: false,
        onSendTestEmailClick: () => {},
        onDismiss: () => {},
      })
    );
    expect(bannerNoMailboxHtml).toContain('data-testid="resend-verified-banner-create-mailbox-cta"');
    expect(bannerNoMailboxHtml).toContain('href="/dashboard/mailboxes?domainId=dom_alias"');
    expect(bannerNoMailboxHtml).toContain('data-analytics-event="cta_create_mailbox"');
    expect(bannerNoMailboxHtml).not.toContain('data-testid="resend-verified-banner-send-cta"');

    // 6. Static Rules-of-Hooks checks for AnalyticsLiveSection and DomainSettingsLiveSection
    const analyticsSrc = fs.readFileSync(
      path.join(import.meta.dir, "app/(app)/(private)/dashboard/analytics/page.tsx"),
      "utf8"
    );
    const analyticsLiveMatch = analyticsSrc.match(
      /function AnalyticsLiveSection[\s\S]*?(?=\nfunction AnalyticsLiveShell)/
    );
    expect(analyticsLiveMatch).toBeTruthy();
    const analyticsFirstReturn = analyticsLiveMatch[0].indexOf("if (isAuthLoading");
    expect(analyticsFirstReturn).toBeGreaterThan(0);
    expect(analyticsLiveMatch[0].slice(analyticsFirstReturn)).not.toMatch(
      /\buse(?:Memo|Effect|State|Ref|Callback|Query|Mutation|ConvexAuth)\s*\(/
    );

    const settingsSrc = fs.readFileSync(
      path.join(import.meta.dir, "app/(app)/(private)/dashboard/settings/page.tsx"),
      "utf8"
    );
    const settingsLiveMatch = settingsSrc.match(
      /function DomainSettingsLiveSection[\s\S]*?(?=\nfunction ClerkAccountSecurityControls)/
    );
    expect(settingsLiveMatch).toBeTruthy();
    const settingsFirstReturn = settingsLiveMatch[0].indexOf("if (isAuthLoading");
    expect(settingsFirstReturn).toBeGreaterThan(0);
    expect(settingsLiveMatch[0].slice(settingsFirstReturn)).not.toMatch(
      /\buse(?:Memo|Effect|State|Ref|Callback|Query|Mutation|ConvexAuth)\s*\(/
    );
  });
});
