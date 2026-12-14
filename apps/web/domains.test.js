import { describe, expect, test } from "bun:test";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { NextRequest } from "next/server";
import {
  formatConvexError,
  getDomainStatusMeta,
  getPendingMailboxesToCreate,
  getWeeklySinceDayUtc,
  isAlreadyExistsError,
  isValidPublicDomain,
  validateDnsSelector,
  validateDomainInput,
  validateMailboxName,
} from "./lib/domains";
import { handleDnsGet } from "./lib/api/dns";
import { ConvexEnabledContext } from "./components/convex-provider";
import { ClerkEnabledContext } from "./components/clerk-provider";
import { BillingPanel } from "./components/billing/billing-panel";
import DomainsPage from "./app/(app)/(private)/dashboard/page";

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
    expect(getDomainStatusMeta("verifying").tone).toBe("indigo");
    expect(getDomainStatusMeta("pending").tone).toBe("amber");
    expect(getDomainStatusMeta("suspended").tone).toBe("red");
    expect(getDomainStatusMeta("unknown").tone).toBe("red");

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
      formatConvexError(
        new Error("ArgumentValidationError: [Request ID: abc123] internal validator stack")
      )
    ).toBe("Something went wrong. Please try again.");
  });
});

describe("GET /api/dns/[domain] custom selector, FQDN cap & pending DKIM support", () => {
  test("supports valid custom ?selector=, rejects invalid or >253-char FQDNs with 400, and treats ?dkimPending=1 as non-blocking pending", async () => {
    const enodata = () => {
      const e = new Error("ENODATA");
      e.code = "ENODATA";
      return Promise.reject(e);
    };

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

    // Custom selector + dkimPending=1 verifies MX + SPF even with optional DMARC & app CNAME unset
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
    expect(pendingBody.verified).toBe(true);
    expect(pendingBody.records.dkim.host).toBe("hustlemailxyz._domainkey");
    expect(pendingBody.records.webmail.host).toBe("app");
    expect(pendingBody.checks.find((c) => c.type === "TXT (DKIM)").status).toBe(
      "pending"
    );
    expect(pendingBody.checks.find((c) => c.type === "CNAME").status).toBe(
      "pending"
    );

    // Without dkimPending=1, literal p=pending fails DKIM verification
    const literalPendingReq = new NextRequest(
      "https://mail.hustlelaunch.com/api/dns/acme.com?selector=hustlemailxyz"
    );
    const literalPendingRes = await handleDnsGet(literalPendingReq, "acme.com", {
      getAuth: async () => ({ userId: "u1" }),
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          if (host === "hustlemailxyz._domainkey.acme.com") {
            return [["v=DKIM1; k=rsa; p=pending"]];
          }
          return enodata();
        },
        resolveCname: enodata,
      },
    });
    expect(literalPendingRes.status).toBe(200);
    const literalBody = await literalPendingRes.json();
    expect(literalBody.verified).toBe(false);
    expect(literalBody.checks.find((c) => c.type === "TXT (DKIM)").status).toBe(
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
