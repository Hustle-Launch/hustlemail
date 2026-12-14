import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  EMAIL_IFRAME_CSP,
  MAX_COMPOSE_ATTACHMENT_BYTES,
  MAX_COMPOSE_SINGLE_ATTACHMENT_BYTES,
  MAX_COMPOSE_BODY_BYTES,
  arrayBufferToBase64,
  buildForwardHtml,
  buildForwardSubject,
  buildMailRouteHref,
  buildOutboundReferences,
  buildQuotedReplyHtml,
  buildReplyRecipients,
  buildReplySubject,
  buildSafeEmailSrcDoc,
  escapeHtml,
  filterMessageSummaries,
  formatMailSendApiError,
  getDeliveryStatusMeta,
  isSafeHttpUrl,
  isSafeMailHref,
  parseComposeRecipients,
  parseMailSearchQuery,
  resolveSelectedMailboxId,
  sanitizeAttachmentMimeType,
  sanitizeEmailHtml,
  sanitizeOutboundHeaderMessageId,
  stripHtmlToPlainText,
  toSafeHttpUrl,
  toSafeMailHref,
  validateAttachmentFiles,
  validateComposeDraft,
} from "./lib/mail";
import { toSafeAttachmentDownloadPath } from "./lib/attachments";
import { formatConvexError } from "./lib/domains";
import { ConvexEnabledContext } from "./components/convex-provider";
import { ClerkEnabledContext } from "./components/clerk-provider";
import { TooltipProvider } from "./components/ui/tooltip";
import {
  MailWorkspaceContext,
  createMailWorkspaceLoadingFallbackValue,
} from "./components/mail/mail-workspace-provider";
import { MessageList } from "./components/mail/message-list";
import {
  MessageView,
  mergeThreadWithPrimaryMessage,
} from "./components/mail/message-view";
import { SuppressedRecipientsSection } from "./components/dashboard/suppressed-recipients-section";
import InboxPage from "./app/(app)/(private)/mail/inbox/page";
import SentPage from "./app/(app)/(private)/mail/sent/page";
import StarredPage from "./app/(app)/(private)/mail/starred/page";
import ArchivePage from "./app/(app)/(private)/mail/archive/page";
import SpamPage from "./app/(app)/(private)/mail/spam/page";
import TrashPage from "./app/(app)/(private)/mail/trash/page";
import SearchPage from "./app/(app)/(private)/mail/search/page";
import ComposePage from "./app/(app)/(private)/mail/compose/page";
import MessagePage from "./app/(app)/(private)/mail/[id]/page";
import AnalyticsPage, {
  computeAnalyticsSummary,
} from "./app/(app)/(private)/dashboard/analytics/page";
import SecurityPage, {
  buildDomainSecurityChecks,
} from "./app/(app)/(private)/dashboard/security/page";

describe("Email HTML sanitization & hardened sandboxed srcDoc (apps/web/lib/mail.ts)", () => {
  test("strips scripts, event handlers, dangerous containers, tracking pixels, and disallowed URLs", () => {
    const malicious = `
      <base href="https://evil.example/">
      <script>alert("xss")</script>
      <style>body { background: url(https://tracker.evil/px); }</style>
      <svg onload="alert(1)"><script>bad()</script></svg>
      <noscript><img src=x onerror=alert(2)></noscript>
      <template><script>alert(3)</script></template>
      <textarea><script>alert(4)</script></textarea>
      <title><script>alert(5)</script></title>
      <xmp><script>alert(6)</script></xmp>
      <iframe src="https://evil.example"></iframe>
      <form action="https://phish.example"><input name="pw"><button>Steal</button></form>
      <img src="https://tracker.evil/open.gif" onerror="alert(7)">
      <p onclick="alert(8)" style="color:red">Hello <strong>World</strong></p>
      <a href="javascript:alert(9)">JS Link</a>
      <a href="&#106;&#97;vascript:alert(10)">Entity JS</a>
      <a href="java&#x09;script:alert(11)">Tab JS</a>
      <a href="data:text/html,<script>alert(12)</script>">Data Link</a>
      <a href="//evil.example/proto-rel">Proto Rel</a>
      <a href="/relative/path">Relative</a>
      <a href="https://docs.example.com/guide?a=1&amp;b=2" onclick="evil()">Safe Link</a>
      <a href="mailto:support@example.com">Mailto Link</a>
    `;

    const clean = sanitizeEmailHtml(malicious, { forceTokenizer: true });

    expect(clean).toContain("<p>Hello <strong>World</strong></p>");
    expect(clean).toContain(
      '<a href="https://docs.example.com/guide?a=1&amp;b=2" target="_blank" rel="noopener noreferrer nofollow">Safe Link</a>'
    );
    expect(clean).toContain(
      '<a href="mailto:support@example.com" target="_blank" rel="noopener noreferrer nofollow">Mailto Link</a>'
    );
    // Disallowed links downgrade to inert spans (text preserved, href stripped)
    expect(clean).toContain("<span>JS Link</span>");
    expect(clean).toContain("<span>Entity JS</span>");
    expect(clean).toContain("<span>Tab JS</span>");
    expect(clean).toContain("<span>Data Link</span>");
    expect(clean).toContain("<span>Proto Rel</span>");
    expect(clean).toContain("<span>Relative</span>");

    for (const forbidden of [
      "<script",
      "<style",
      "<svg",
      "<noscript",
      "<template",
      "<textarea",
      "<title",
      "<xmp",
      "<iframe",
      "<form",
      "<input",
      "<button",
      "<base",
      "<img",
      "onerror",
      "onload",
      "onclick",
      "javascript:",
      "data:text/html",
      "alert(",
      "tracker.evil",
      "phish.example",
    ]) {
      expect(clean.toLowerCase()).not.toContain(forbidden.toLowerCase());
    }

    // Regression: stray '/' inside HTML tags must never stall the tokenizer (DoS fix)
    const unclosedSvg = sanitizeEmailHtml("<img/onerror=alert(1)><svg/onload=alert(2)>", {
      forceTokenizer: true,
    });
    expect(unclosedSvg).toBe("");

    const slashPayloads =
      '<img/onerror=alert(1)><svg/onload=alert(2)></svg><a/href="https://example.com">ok</a><br / ><p / >hi</p>';
    const slashClean = sanitizeEmailHtml(slashPayloads, { forceTokenizer: true });
    expect(slashClean).toContain(
      '<a href="https://example.com/" target="_blank" rel="noopener noreferrer nofollow">ok</a>'
    );
    expect(slashClean).toContain("<br>");
    expect(slashClean).toContain("<p>hi</p>");
    expect(slashClean.toLowerCase()).not.toContain("onerror");
    expect(slashClean.toLowerCase()).not.toContain("onload");
  });

  test("buildSafeEmailSrcDoc embeds hardened CSP (base-uri/form-action/script/img none) and no-referrer", () => {
    const doc = buildSafeEmailSrcDoc('<p>Hi</p><script>evil()</script>');
    expect(doc).toContain(`content="${EMAIL_IFRAME_CSP}"`);
    expect(doc).toContain("default-src 'none'");
    expect(doc).toContain("script-src 'none'");
    expect(doc).toContain("object-src 'none'");
    expect(doc).toContain("base-uri 'none'");
    expect(doc).toContain("form-action 'none'");
    expect(doc).toContain("img-src 'none'");
    expect(doc).toContain('<meta name="referrer" content="no-referrer">');
    expect(doc).toContain("background: #ffffff");
    expect(doc).toContain("<body><p>Hi</p></body>");
    expect(doc).not.toContain("evil()");
  });

  test("isSafeHttpUrl & isSafeMailHref enforce strict protocol allowlists without base-URL bypasses", () => {
    expect(isSafeHttpUrl("https://files.example.com/doc.pdf")).toBe(true);
    expect(isSafeHttpUrl("http://example.com/a")).toBe(true);
    expect(isSafeHttpUrl("mailto:hi@example.com")).toBe(false);
    expect(isSafeMailHref("mailto:hi@example.com")).toBe(true);
    expect(toSafeHttpUrl("https://files.example.com/a")).toBe(
      "https://files.example.com/a"
    );
    expect(toSafeMailHref("mailto:hi@example.com")).toBe(
      "mailto:hi@example.com"
    );

    for (const unsafe of [
      "",
      "   ",
      "/relative/path",
      "//evil.com/path",
      "javascript:alert(1)",
      "&#106;avascript:alert(1)",
      "java\tscript:alert(1)",
      "vbscript:msgbox(1)",
      "data:text/html,hi",
      "file:///etc/passwd",
    ]) {
      expect(isSafeHttpUrl(unsafe)).toBe(false);
      expect(isSafeMailHref(unsafe)).toBe(false);
    }
  });

  test("stripHtmlToPlainText extracts safe readable plain text for print and quote fallbacks", () => {
    const plain = stripHtmlToPlainText(
      "<p>First line<br>Second line</p><script>bad()</script><p>Third &amp; last</p>"
    );
    expect(plain).toBe("First line\nSecond line\nThird & last");
  });
});

describe("Compose validation, reply/forward builders, mailbox selection & search operators", () => {
  test("resolveSelectedMailboxId filters out alias mailboxes and detects onlyAliases & invalid requests", () => {
    const aliasOnly = [
      {
        _id: "mb_alias",
        domainId: "dom_1",
        name: "info",
        type: "alias",
        createdAt: 1,
        role: "owner",
        domain: { _id: "dom_1", name: "acme.com" },
      },
    ];
    expect(resolveSelectedMailboxId(aliasOnly, null)).toMatchObject({
      selectedId: null,
      onlyAliases: true,
      wasInvalidRequest: false,
    });

    const mixed = [
      ...aliasOnly,
      {
        _id: "mb_shared",
        domainId: "dom_1",
        name: "support",
        type: "shared",
        createdAt: 2,
        role: "owner",
        domain: { _id: "dom_1", name: "acme.com" },
      },
      {
        _id: "mb_ro",
        domainId: "dom_1",
        name: "billing",
        type: "personal",
        createdAt: 3,
        role: "readonly",
        domain: { _id: "dom_1", name: "acme.com" },
      },
    ];
    expect(resolveSelectedMailboxId(mixed, null).selectedId).toBe("mb_shared");
    expect(resolveSelectedMailboxId(mixed, "mb_alias")).toMatchObject({
      selectedId: "mb_shared",
      wasInvalidRequest: true,
    });
    expect(resolveSelectedMailboxId(mixed, "mb_ro")).toMatchObject({
      selectedId: "mb_ro",
      wasInvalidRequest: false,
    });
  });

  test("validateComposeDraft enforces recipients (including bcc), subject, non-empty visible body, UTF-8 byte cap, and 5 MB/file + 10 MB total + MIME/extension attachment caps", () => {
    expect(parseComposeRecipients(" Alice@Test.com; alice@test.com, bob@test.com ")).toEqual({
      valid: true,
      addresses: ["alice@test.com", "bob@test.com"],
      error: null,
    });

    expect(
      validateComposeDraft({
        toRaw: "alice@test.com",
        ccRaw: "",
        bccRaw: "",
        subject: "Hello",
        bodyText: "   ",
        bodyHtml: "<p></p>",
        attachments: [],
      }).valid
    ).toBe(false);

    // Total recipients across To+Cc+Bcc > 50 rejected
    const fiftyOne = Array.from({ length: 51 }, (_, i) => `u${i}@test.com`).join(",");
    expect(
      validateComposeDraft({
        toRaw: "a@test.com",
        ccRaw: "",
        bccRaw: fiftyOne,
        subject: "Bulk",
        bodyText: "Hi",
        bodyHtml: "<p>Hi</p>",
        attachments: [],
      }).valid
    ).toBe(false);

    // UTF-8 body > 256 KB rejected
    expect(
      validateComposeDraft({
        toRaw: "a@test.com",
        ccRaw: "",
        bccRaw: "",
        subject: "Huge",
        bodyText: "x".repeat(MAX_COMPOSE_BODY_BYTES + 10),
        bodyHtml: "<p>x</p>",
        attachments: [],
      }).valid
    ).toBe(false);

    // Attachment filename safety, 5 MB/file & 10 MB total caps, 0-byte reject, and MIME/extension policy
    expect(
      validateAttachmentFiles([
        { name: "../bad.txt", size: 10, type: "text/plain" },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        { name: "empty.pdf", size: 0, type: "application/pdf" },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        { name: "malware.exe", size: 100, type: "application/octet-stream" },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        { name: "vector.svg", size: 100, type: "image/svg+xml" },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        {
          name: "too-big.pdf",
          size: MAX_COMPOSE_SINGLE_ATTACHMENT_BYTES + 1,
          type: "application/pdf",
        },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        { name: "a.pdf", size: 4 * 1024 * 1024, type: "application/pdf" },
        { name: "b.pdf", size: 4 * 1024 * 1024, type: "application/pdf" },
        { name: "c.pdf", size: 3 * 1024 * 1024, type: "application/pdf" },
      ]).valid
    ).toBe(false);
    expect(
      validateAttachmentFiles([
        { name: "a.pdf", size: 5 * 1024 * 1024, type: "application/pdf" },
        { name: "b.pdf", size: 5 * 1024 * 1024, type: "application/pdf" },
      ]).valid
    ).toBe(true);
    expect(
      validateAttachmentFiles([
        { name: "report.pdf", size: 1024, type: "application/pdf; charset=utf-8" },
      ]).valid
    ).toBe(true);

    // MIME sanitizer strips parameters and rejects header injection
    expect(sanitizeAttachmentMimeType("text/plain; charset=utf-8")).toBe(
      "text/plain"
    );
    expect(sanitizeAttachmentMimeType("")).toBeUndefined();
    expect(sanitizeAttachmentMimeType("bad/type\r\nX-Inject: 1")).toBeUndefined();

    // Chunked base64 matches Node Buffer encoding on large payloads
    const bytes = new Uint8Array(70_000);
    for (let i = 0; i < bytes.length; i++) bytes[i] = i % 256;
    expect(arrayBufferToBase64(bytes.buffer)).toBe(
      Buffer.from(bytes).toString("base64")
    );
  });

  test("reply/replyAll/forward builders exclude self address, deduplicate, and escape untrusted HTML", () => {
    expect(buildReplySubject("Hello")).toBe("Re: Hello");
    expect(buildReplySubject("Re: Hello")).toBe("Re: Hello");
    expect(buildForwardSubject("Hello")).toBe("Fwd: Hello");
    expect(buildForwardSubject("Fwd: Hello")).toBe("Fwd: Hello");

    const incoming = {
      from: { name: '<b>Alice</b>', address: "alice@partner.com" },
      replyTo: { address: "reply-alice@partner.com" },
      to: [
        { address: "support@acme.com" },
        { address: "team@acme.com" },
      ],
      cc: [{ address: "TEAM@acme.com" }, { address: "ops@partner.com" }],
      subject: '<script>alert(1)</script> Budget',
      date: Date.UTC(2026, 11, 14, 12, 0, 0),
      bodyText: 'Line 1\n<img src=x onerror=alert(2)>',
      bodyHtml: '<script>alert(3)</script><p>Hidden</p>',
      snippet: "Line 1",
      isSent: false,
    };

    expect(buildReplyRecipients(incoming, "reply", "support@acme.com")).toEqual({
      to: ["reply-alice@partner.com"],
      cc: [],
    });
    expect(
      buildReplyRecipients(incoming, "replyAll", "support@acme.com")
    ).toEqual({
      to: ["reply-alice@partner.com"],
      cc: ["team@acme.com", "ops@partner.com"],
    });

    // Replying to own sent message replies to original recipients, not self
    const ownSent = {
      ...incoming,
      from: { address: "support@acme.com" },
      replyTo: undefined,
      to: [{ address: "customer@partner.com" }],
      cc: [],
      isSent: true,
    };
    expect(buildReplyRecipients(ownSent, "reply", "support@acme.com")).toEqual({
      to: ["customer@partner.com"],
      cc: [],
    });

    const quoted = buildQuotedReplyHtml(incoming);
    expect(quoted).toContain("&lt;b&gt;Alice&lt;/b&gt;");
    expect(quoted).toContain("&lt;img src=x onerror=alert(2)&gt;");
    expect(quoted).not.toContain("<script>");
    expect(quoted).not.toContain("<img ");

    const fwd = buildForwardHtml(incoming);
    expect(fwd).toContain("&lt;script&gt;alert(1)&lt;/script&gt; Budget");
    expect(fwd).not.toContain("<script>");
    expect(escapeHtml(`"a'&<>`)).toBe("&quot;a&#39;&amp;&lt;&gt;");
  });

  test("parseMailSearchQuery & filterMessageSummaries support all operators and exclude trash/spam by default", () => {
    const sample = [
      {
        _id: "m1",
        from: { name: "Alex", address: "alex@partner.com" },
        to: [{ address: "support@acme.com" }],
        subject: "Q4 Invoice",
        snippet: "Attached invoice",
        labels: ["Work"],
        attachments: [{ filename: "inv.pdf", contentType: "application/pdf", size: 100 }],
        isRead: false,
        isStarred: true,
        isArchived: false,
        isTrashed: false,
        isSpam: false,
        date: Date.UTC(2026, 5, 15),
      },
      {
        _id: "m2",
        from: { name: "Bob", address: "bob@other.com" },
        to: [{ address: "billing@acme.com" }],
        subject: "Q4 Invoice Trashed",
        snippet: "Old",
        labels: [],
        attachments: [],
        isRead: true,
        isStarred: false,
        isArchived: false,
        isTrashed: true,
        isSpam: false,
        date: Date.UTC(2026, 5, 16),
      },
    ];

    const q1 = parseMailSearchQuery(
      "from:alex to:support has:attachment is:unread is:starred label:work after:2026-06-01 before:2026-06-30"
    );
    expect(q1.subjectQuery).toBe("");
    expect(filterMessageSummaries(sample, q1).map((m) => m._id)).toEqual(["m1"]);

    // Trash excluded by default even on subject match; included with in:trash
    const q2 = parseMailSearchQuery("Invoice");
    expect(filterMessageSummaries(sample, q2).map((m) => m._id)).toEqual(["m1"]);
    const q3 = parseMailSearchQuery("Invoice in:trash");
    expect(filterMessageSummaries(sample, q3).map((m) => m._id)).toEqual(["m2"]);
  });

  test("formatMailSendApiError & formatConvexError map 403 Pro upgrade, 422 suppressions (owner vs member), 413, 503, and attachment/delivery errors cleanly", () => {
    expect(
      formatMailSendApiError(403, {
        error: "Pro plan required",
        upgradeUrl: "/dashboard/billing",
      })
    ).toEqual({
      message: "HustleMail Pro is required to send managed outbound email.",
      upgradeUrl: "/dashboard/billing",
      actionUrl: "/dashboard/billing",
      actionLabel: "Upgrade to Pro",
    });
    // Protocol-relative upgradeUrl must be rejected (not treated as an internal link)
    expect(
      formatMailSendApiError(403, {
        error: "Forbidden",
        upgradeUrl: "//evil.example/phish",
      })
    ).toEqual({
      message: "Forbidden",
    });
    const owner422 = formatMailSendApiError(
      422,
      {
        error: "Cannot send to suppressed recipient(s): bounced@test.invalid",
        suppressedRecipients: ["bounced@test.invalid"],
      },
      { isDomainOwner: true, domainId: "dom_1" }
    );
    expect(owner422.message).toContain("bounced@test.invalid");
    expect(owner422.actionUrl).toBe("/dashboard/security?domainId=dom_1");
    expect(owner422.actionLabel).toBe("Review Suppressions");

    const member422 = formatMailSendApiError(
      422,
      {
        error: "Cannot send to suppressed recipient(s): bounced@test.invalid",
        suppressedRecipients: ["bounced@test.invalid"],
      },
      { isDomainOwner: false, domainId: "dom_1" }
    );
    expect(member422.message).toContain("ask your domain owner");
    expect(member422.actionUrl).toBeUndefined();

    expect(formatMailSendApiError(413, null).message).toContain("5 MB");
    expect(formatMailSendApiError(413, null).message).toContain("10 MB");
    expect(formatMailSendApiError(503, { error: "Live outbound email sending is disabled in billing test mode" }).message).toContain("billing test mode");
    expect(
      formatConvexError(new Error("Unauthorized: Message not found or access denied"))
    ).toBe("Message not found or you do not have access.");
    expect(
      formatConvexError(new Error("Alias mailboxes cannot send email"))
    ).toContain("Forwarding alias mailboxes cannot send email");
    expect(
      formatConvexError(new Error("File type .exe is not allowed for security reasons"))
    ).toContain(".exe is not allowed");
    expect(
      formatConvexError(new Error("Too many pending attachments (maximum 25 per mailbox)"))
    ).toContain("Too many pending attachments");
    expect(
      formatConvexError(new Error("Unauthorized: Suppression not found or access denied"))
    ).toContain("suppression entry was not found");
    expect(
      buildMailRouteHref("/mail/compose", "mb_1", { replyTo: "msg_9" })
    ).toBe("/mail/compose?mailboxId=mb_1&replyTo=msg_9");
  });
});

describe("Webmail & Dashboard route fallback render safety + Round-1 regressions", () => {
  test("preserves legitimate URL query params (&tab=, &colon=, &amp=) while stripping entity-obfuscated JS links in HTML", () => {
    // Already-decoded URLs passed to toSafeHttpUrl / toSafeMailHref must NOT corrupt &tab= / &colon= / &nbsp=
    expect(
      toSafeHttpUrl("https://app.example.com/view?id=1&tab=billing&colon=2&nbsp=3")
    ).toBe("https://app.example.com/view?id=1&tab=billing&colon=2&nbsp=3");
    expect(
      toSafeMailHref("https://storage.convex.cloud/file?token=abc&amp=1&lt=2")
    ).toBe("https://storage.convex.cloud/file?token=abc&amp=1&lt=2");

    // Inside raw HTML tokenizer, entity-encoded javascript: must STILL be neutralized while &amp; in href decodes cleanly
    const cleanHtml = sanitizeEmailHtml(
      '<a href="java&#x09;script&#58;alert(1)">bad</a><a href="https://example.com/?a=1&amp;tab=billing">good</a><noembed>hidden</noembed><noframes>hidden2</noframes><plaintext>raw'
    );
    expect(cleanHtml).not.toContain("javascript:");
    expect(cleanHtml).toContain("https://example.com/?a=1&amp;tab=billing");
    expect(cleanHtml).not.toContain("hidden");
    expect(cleanHtml).not.toContain("raw");

    // Outbound threading header sanitization
    expect(sanitizeOutboundHeaderMessageId("<abc-1@mail.example.com>")).toBe(
      "<abc-1@mail.example.com>"
    );
    expect(sanitizeOutboundHeaderMessageId("<bad\r\nheader>")).toBeUndefined();
    expect(sanitizeOutboundHeaderMessageId("has space")).toBeUndefined();
    expect(
      buildOutboundReferences(["<r1@a.com>", "bad\nid", "<r1@a.com>"], "<r2@a.com>")
    ).toEqual(["<r1@a.com>", "<r2@a.com>"]);
  });

  test("MessageView hydrates primary body onto deduplicated thread item and renders truncation notice for older siblings", () => {
    const primary = {
      _id: "m_primary",
      domainId: "d1",
      mailboxId: "mb_1",
      messageId: "<m2@acme.com>",
      from: { name: "Alice", address: "alice@acme.com" },
      to: [{ address: "support@acme.com" }],
      subject: "Long thread",
      snippet: "Latest reply snippet",
      bodyText: "FULL PRIMARY REPLY BODY",
      attachments: [],
      labels: [],
      isRead: true,
      isStarred: false,
      isArchived: false,
      isDraft: false,
      isSent: false,
      isSpam: false,
      isTrashed: false,
      date: 2000,
      receivedAt: 2000,
    };
    const dedupedThread = [
      {
        ...primary,
        _id: "m_old",
        messageId: "<m1@acme.com>",
        snippet: "Old truncated snippet",
        bodyText: undefined,
        bodyHtml: undefined,
        bodyTruncated: true,
        date: 1000,
        receivedAt: 1000,
      },
      {
        ...primary,
        bodyText: undefined,
        bodyHtml: undefined,
      },
    ];

    const merged = mergeThreadWithPrimaryMessage(primary, dedupedThread);
    expect(merged).toHaveLength(2);
    expect(merged[1].bodyText).toBe("FULL PRIMARY REPLY BODY");
    expect(merged[0].bodyTruncated).toBe(true);

    // SSR render of MessageView shows primary body (not blank) and links truncated message
    const html = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MessageView, {
          message: primary,
          threadMessages: dedupedThread,
          backHref: "/mail/inbox",
          canMutate: true,
          canReply: true,
        })
      )
    );
    expect(html).toContain("FULL PRIMARY REPLY BODY");
    expect(html).toContain("Old truncated snippet");
  });

  test("all 9 /mail/* pages and /dashboard/analytics + /dashboard/security render accessible fallbacks with zero mock strings when ConvexProvider is unmounted", () => {
    const renderRoute = (Component) =>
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

    const routes = [
      [InboxPage, "mail-inbox-backend-unavailable"],
      [SentPage, "mail-sent-backend-unavailable"],
      [StarredPage, "mail-starred-backend-unavailable"],
      [ArchivePage, "mail-archive-backend-unavailable"],
      [SpamPage, "mail-spam-backend-unavailable"],
      [TrashPage, "mail-trash-backend-unavailable"],
      [SearchPage, "mail-search-backend-unavailable"],
      [ComposePage, "mail-compose-backend-unavailable"],
      [MessagePage, "mail-message-backend-unavailable"],
      [AnalyticsPage, "analytics-backend-unavailable"],
      [SecurityPage, "security-backend-unavailable"],
    ];

    const bannedMockStrings = [
      "noreply@github.com",
      "mergify[bot]",
      "notifications@linear.app",
      "Alex Thompson",
      "Pull request #42",
      "sarah@startup.io",
      "team@hustlemail.dev",
      "amaz0n-support.com",
      "crypto-gains.xyz",
      "INV-2026-001.exe",
      "Jan 15, 2026",
      "Avg Response Time",
    ];

    for (const [Component, expectedTestId] of routes) {
      const html = renderRoute(Component);
      expect(html).toContain(`data-testid="${expectedTestId}"`);
      expect(html).toContain('role="alert"');
      for (const mockStr of bannedMockStrings) {
        expect(html).not.toContain(mockStr);
      }
    }
  });

  test("MailWorkspaceProvider Suspense fallback value keeps convexEnabled=true and loading flags true (never unavailable alert)", () => {
    const loadingCtx = createMailWorkspaceLoadingFallbackValue();
    expect(loadingCtx.convexEnabled).toBe(true);
    expect(loadingCtx.isAuthLoading).toBe(true);
    expect(loadingCtx.mailboxesLoading).toBe(true);
    expect(loadingCtx.isAuthenticated).toBe(false);

    // Verify MailWorkspaceProvider wires loadingFallbackValue (not fallbackValue) into <Suspense fallback>
    const providerSrc = fs.readFileSync(
      path.join(import.meta.dir, "components/mail/mail-workspace-provider.tsx"),
      "utf8"
    );
    expect(providerSrc).toMatch(
      /<Suspense[\s\S]*?fallback=\{\s*<MailWorkspaceContext\.Provider value=\{loadingFallbackValue\}>/
    );
  });

  test("Analytics & Security pure helpers compute honest zero-traffic, spam rate, and pending DKIM posture", () => {
    const empty = computeAnalyticsSummary({
      totals: { received: 0, sent: 0, spam: 0 },
      daily: [{ day: "Mon", date: "2026-12-14", received: 0, sent: 0, spam: 0 }],
      topSenders: [],
    });
    expect(empty.cleanDeliveryRatePct).toBeNull();
    expect(empty.spamRatePct).toBeNull();
    expect(empty.maxDailyBar).toBe(1);

    // totals.received is total inbound (ham + spam); 10 received with 2 spam = 80% clean, 20% spam
    const active = computeAnalyticsSummary({
      totals: { received: 10, sent: 4, spam: 2 },
      daily: [{ day: "Mon", date: "2026-12-14", received: 8, sent: 12, spam: 2 }],
      topSenders: [{ email: "partner.com", count: 10 }],
    });
    expect(active.cleanInbox).toBe(8);
    expect(active.cleanDeliveryRatePct).toBe(80);
    expect(active.spamRatePct).toBe(20);
    expect(active.maxDailyBar).toBe(12);

    const rsaPub = crypto
      .generateKeyPairSync("rsa", {
        modulusLength: 2048,
        publicKeyEncoding: { type: "spki", format: "der" },
        privateKeyEncoding: { type: "pkcs8", format: "pem" },
      })
      .publicKey.toString("base64");

    const generatingDomain = {
      _id: "d1",
      name: "acme.com",
      ownerId: "u1",
      status: "pending",
      dkimSelector: "",
      dkimPublicKey: "",
      dkimStatus: "generating",
      dnsVerificationState: "pending",
      spfRecord: "v=spf1 include:_spf.resend.com ~all",
      dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
      config: {
        spamThreshold: 0.7,
        largeFileStrategy: "bounce",
        maxAttachmentSize: 10 * 1024 * 1024,
      },
      createdAt: 1000,
    };
    const generatingPosture = buildDomainSecurityChecks(generatingDomain, null);
    expect(generatingPosture.grade).toBe("C");
    expect(
      generatingPosture.checks.find((c) => c.id === "dkim")?.statusLabel
    ).toBe("Generating");

    const pendingDomain = {
      ...generatingDomain,
      dkimSelector: "hm202612abcd1234",
      dkimPublicKey: rsaPub,
      dkimStatus: "pending",
    };
    const pendingPosture = buildDomainSecurityChecks(pendingDomain, null);
    expect(pendingPosture.grade).toBe("C");
    expect(
      pendingPosture.checks.find((c) => c.id === "dkim")?.statusLabel
    ).toBe("Pending DNS");

    const failedDomain = {
      ...pendingDomain,
      status: "failed",
      dkimStatus: "failed",
      dnsVerificationState: "failed",
    };
    expect(buildDomainSecurityChecks(failedDomain, null).grade).toBe("F");

    const activeDomain = {
      ...pendingDomain,
      status: "active",
      dkimStatus: "verified",
      dnsVerificationState: "verified",
      dmarcRecord: "v=DMARC1; p=quarantine; rua=mailto:dmarc@acme.com",
    };
    const activePosture = buildDomainSecurityChecks(activeDomain, null);
    expect(activePosture.grade).toBe("A");
    expect(activePosture.passedCount).toBe(4);
  });

  test("MessageList (/mail/sent), MessageView (auth-scoped attachments + delivery details), and SuppressedRecipientsSection render accessible UI with zero public URLs", () => {
    // 1. Delivery status metadata helper
    expect(getDeliveryStatusMeta("delivered").label).toBe("Delivered");
    expect(getDeliveryStatusMeta("bounced", "hard").isAutoSuppressed).toBe(true);
    expect(getDeliveryStatusMeta("bounced", "soft").isAutoSuppressed).toBe(false);
    expect(getDeliveryStatusMeta("complained").isAutoSuppressed).toBe(true);
    expect(toSafeAttachmentDownloadPath("/api/attachments/msg_1/0")).toBe(
      "/api/attachments/msg_1/0"
    );
    expect(toSafeAttachmentDownloadPath("https://public.convex.cloud/x")).toBeNull();

    // 2. MessageList folder="sent" renders delivery status badges with sr-only context; inbox rows do NOT
    const sentHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MessageList, {
          folder: "sent",
          showRecipients: true,
          mailboxId: "mb_1",
          messages: [
            {
              _id: "m_deliv",
              from: { address: "me@acme.test" },
              to: [{ address: "a@acme.test" }],
              subject: "Delivered mail",
              snippet: "Hi",
              date: 2000,
              isRead: true,
              isStarred: false,
              isSent: true,
              deliveryStatus: "delivered",
              labels: [],
              attachments: [],
            },
            {
              _id: "m_bounce",
              from: { address: "me@acme.test" },
              to: [{ address: "bad@acme.test" }],
              subject: "Bounced mail",
              snippet: "Hi",
              date: 1000,
              isRead: true,
              isStarred: false,
              isSent: true,
              deliveryStatus: "bounced",
              deliveryBounceType: "hard",
              labels: [],
              attachments: [],
            },
          ],
        })
      )
    );
    expect(sentHtml).toContain("Delivery status:");
    expect(sentHtml).toContain("Delivered");
    expect(sentHtml).toContain("Bounced");
    expect(sentHtml).toContain('aria-hidden="true"');

    const inboxHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MessageList, {
          folder: "inbox",
          mailboxId: "mb_1",
          messages: [
            {
              _id: "m_in",
              from: { address: "sender@partner.test" },
              to: [{ address: "me@acme.test" }],
              subject: "Inbound mail",
              snippet: "Hello",
              date: 3000,
              isRead: false,
              isStarred: false,
              isSent: false,
              labels: [],
              attachments: [],
            },
          ],
        })
      )
    );
    expect(inboxHtml).not.toContain("Delivery status:");

    // 3. MessageView renders auth-scoped downloadPath (no target="_blank", no sm:opacity-0, NEVER externalUrl/public CDN)
    //    and renders sent delivery details + per-recipient list + owner security link
    const sentWithAtts = {
      _id: "m_sent_detail",
      domainId: "dom_1",
      mailboxId: "mb_1",
      messageId: "<s1@acme.test>",
      from: { address: "me@acme.test" },
      to: [{ address: "bad@acme.test" }],
      subject: "Invoice",
      snippet: "Attached",
      bodyText: "See attached invoice.",
      attachments: [
        {
          filename: "invoice.pdf",
          contentType: "application/pdf",
          size: 4096,
          downloadPath: "/api/attachments/m_sent_detail/0",
          // Ensure even if untrusted extra fields existed they are ignored
          externalUrl: "https://public.evil.example/leak.pdf",
        },
        {
          filename: "dropper.exe",
          contentType: "application/octet-stream",
          size: 1024,
          skippedReason: "disallowed_type",
        },
      ],
      labels: [],
      isRead: true,
      isStarred: false,
      isArchived: false,
      isDraft: false,
      isSent: true,
      isSpam: false,
      isTrashed: false,
      deliveryStatus: "bounced",
      deliveryBounceType: "hard",
      deliveryUpdatedAt: 5000,
      deliveryDetails: "550 5.1.1 user unknown",
      recipientDeliveries: [
        {
          address: "bad@acme.test",
          status: "bounced",
          bounceType: "hard",
          reason: "550 5.1.1 user unknown",
          updatedAt: 5000,
        },
      ],
      date: 4000,
      receivedAt: 4000,
    };
    const ownerViewHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MessageView, {
          message: sentWithAtts,
          backHref: "/mail/sent",
          canMutate: true,
          canReply: true,
          isDomainOwner: true,
        })
      )
    );
    expect(ownerViewHtml).toContain('href="/api/attachments/m_sent_detail/0"');
    expect(ownerViewHtml).toContain('download="invoice.pdf"');
    expect(ownerViewHtml).not.toContain('target="_blank"');
    expect(ownerViewHtml).not.toContain("https://public.evil.example/leak.pdf");
    expect(ownerViewHtml).not.toContain("sm:opacity-0");
    expect(ownerViewHtml).toContain("Blocked file type");
    expect(ownerViewHtml).toContain("Hard bounced");
    expect(ownerViewHtml).toContain("550 5.1.1 user unknown");
    expect(ownerViewHtml).toContain("/dashboard/security?domainId=dom_1");

    // Non-owner member sees suppression notice WITHOUT owner-only /dashboard/security link
    const memberViewHtml = renderToStaticMarkup(
      React.createElement(
        TooltipProvider,
        null,
        React.createElement(MessageView, {
          message: sentWithAtts,
          backHref: "/mail/sent",
          canMutate: true,
          canReply: true,
          isDomainOwner: false,
        })
      )
    );
    expect(memberViewHtml).not.toContain("/dashboard/security");
    expect(memberViewHtml).toContain("Ask the domain owner");

    // 4. SuppressedRecipientsSection renders loading, empty, populated, and error states cleanly
    const noopRemove = async () => {};
    const loadingHtml = renderToStaticMarkup(
      React.createElement(SuppressedRecipientsSection, {
        domainName: "acme.test",
        suppressions: undefined,
        onRemoveSuppression: noopRemove,
      })
    );
    expect(loadingHtml).toContain("security-suppressions-loading");

    const emptyHtml = renderToStaticMarkup(
      React.createElement(SuppressedRecipientsSection, {
        domainName: "acme.test",
        suppressions: [],
        onRemoveSuppression: noopRemove,
      })
    );
    expect(emptyHtml).toContain("security-suppressions-empty");

    const populatedHtml = renderToStaticMarkup(
      React.createElement(SuppressedRecipientsSection, {
        domainName: "acme.test",
        suppressions: [
          {
            _id: "sup_1",
            domainId: "dom_1",
            email: "hard@partner.test",
            reason: "hard_bounce",
            diagnostic: "550 User unknown",
            createdAt: 1000,
            updatedAt: 2000,
          },
          {
            _id: "sup_2",
            domainId: "dom_1",
            email: "spam@partner.test",
            reason: "complaint",
            diagnostic: "Spam complaint",
            createdAt: 3000,
            updatedAt: 4000,
          },
        ],
        errorMessage: "Temporary removal failure",
        onRemoveSuppression: noopRemove,
      })
    );
    expect(populatedHtml).toContain("Hard bounce");
    expect(populatedHtml).toContain("Complaint");
    expect(populatedHtml).toContain("550 User unknown");
    expect(populatedHtml).toContain('aria-label="Unsuppress hard@partner.test"');
    expect(populatedHtml).toContain('aria-label="Unsuppress spam@partner.test"');
    expect(populatedHtml).toContain('role="alert"');
    expect(populatedHtml).toContain("Temporary removal failure");
  });
});
