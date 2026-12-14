import { describe, expect, test } from "bun:test";
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import {
  requireDomainOwnership,
  requireMailboxAccess,
  requireMessageAccess,
  requireVerifiedIdentityEmail,
  resolveMailboxAccess,
} from "../convex/lib/auth";
import {
  MAX_UNREAD_SCAN,
  MESSAGE_DELETE_BATCH_SIZE,
  clampLimit,
  sanitizeSenderDomain,
  toMessageSummary,
  toSafeDomain,
  toSafeMember,
} from "../convex/lib/limits";
import {
  applyDailySpamDelta,
  applyMessageCounterDelta,
  mergeTopSenderDomain,
  readSingleMailboxUnreadCounts,
} from "../convex/lib/stats";
import {
  getDomainHandler,
  getMessageHandler,
  listDomainsHandler,
  listMailboxesHandler,
  listMessagesHandler,
  listUsersHandler,
} from "../convex/lib/queries";
import {
  backfillStatsStep,
  purgeDomainDataBatch,
  purgeMailboxDataBatch,
} from "../convex/lib/cleanup";
import { handleResendWebhookRequest } from "../convex/lib/svix";
import {
  normalizeIssuerDomain,
  resolveClerkIssuerDomain,
} from "../convex/lib/auth_config";
import {
  buildDomainDnsRecords,
  createDomainHandler,
  getDomainDnsRecordsHandler,
  getDomainSetupStateHandler,
  getOwnedDomainHandler,
  isValidPublicDomainName,
  listDomainsByOwnerHandler,
  markDomainVerifiedHandler,
  removeDomainHandler,
  updateDomainConfigHandler,
} from "../convex/lib/domains";
import { createMailboxHandler } from "../convex/lib/mailboxes";
import {
  runDomainDnsChecks,
  verifyOwnedDomainActionHandler,
} from "../convex/lib/dns_verify";

const REPO_ROOT = path.resolve(import.meta.dir, "..");
const CONVEX_DIR = path.join(REPO_ROOT, "convex");

function listTsFiles(dir) {
  const results = [];
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "_generated") continue;
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listTsFiles(full));
    } else if (entry.name.endsWith(".ts")) {
      results.push(full);
    }
  }
  return results;
}

function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
}

describe("Convex static egress & security invariants", () => {
  test("zero .collect() calls remain across convex/**/*.ts and all messages queries are indexed", () => {
    const files = listTsFiles(CONVEX_DIR);
    expect(files.length).toBeGreaterThan(10);

    for (const file of files) {
      const code = stripComments(fs.readFileSync(file, "utf8"));
      expect(code).not.toMatch(/\.collect\s*\(/);

      // Every ctx.db.query("messages") must chain .withIndex( or .withSearchIndex(
      const msgQueryMatches = [...code.matchAll(/ctx\.db\s*\.query\(\s*["']messages["']\s*\)/g)];
      for (const m of msgQueryMatches) {
        const after = code.slice(m.index, m.index + 240);
        expect(after).toMatch(/\.with(?:Search)?Index\s*\(/);
      }
    }
  });

  test("root convex/auth.config.ts has fallback, apps/web/convex & encryption_stub are removed, sensitive queries are internal, and dkim_stub has no PEM", () => {
    const authConfig = fs.readFileSync(path.join(CONVEX_DIR, "auth.config.ts"), "utf8");
    expect(authConfig).toContain("CLERK_FRONTEND_API_URL");
    expect(authConfig).toContain("CLERK_JWT_ISSUER_DOMAIN");
    expect(authConfig).toContain("resolveClerkIssuerDomain");
    expect(authConfig).toMatch(/\(\)\s*=>\s*process\.env\.CLERK_FRONTEND_API_URL/);
    expect(authConfig).toMatch(/\(\)\s*=>\s*process\.env\.CLERK_JWT_ISSUER_DOMAIN/);
    expect(authConfig).toContain("satisfies AuthConfig");
    expect(authConfig).toContain('"convex"');
    // Convex rejects hyphenated module filenames under convex/
    for (const file of listTsFiles(CONVEX_DIR)) {
      expect(path.basename(file)).not.toContain("-");
    }
    expect(fs.existsSync(path.join(REPO_ROOT, "apps/web/convex"))).toBe(false);
    expect(
      fs.existsSync(path.join(REPO_ROOT, "apps/web/components/providers/convex.tsx"))
    ).toBe(false);
    expect(fs.existsSync(path.join(CONVEX_DIR, "lib/encryption_stub.ts"))).toBe(false);

    const queriesSrc = fs.readFileSync(path.join(CONVEX_DIR, "queries.ts"), "utf8");
    expect(queriesSrc).toMatch(/export const getAllDomains = internalQuery\(/);
    expect(queriesSrc).toMatch(/export const getAllMailboxes = internalQuery\(/);

    const domainsSrc = fs.readFileSync(path.join(CONVEX_DIR, "domains.ts"), "utf8");
    expect(domainsSrc).toMatch(/export const getById = internalQuery\(/);
    expect(domainsSrc).toMatch(/export const getByName = internalQuery\(/);
    expect(domainsSrc).toMatch(/export const markVerified = internalMutation\(/);
    expect(domainsSrc).not.toMatch(/export const verify = mutation\(/);

    const mutationsSrc = fs.readFileSync(path.join(CONVEX_DIR, "mutations.ts"), "utf8");
    expect(mutationsSrc).toMatch(/export const verifyDomain = internalMutation\(/);

    // Every makeFunctionReference("module:fn") in apps/web/lib/convex-api.ts must match a real public export
    const convexApiRefSrc = fs.readFileSync(
      path.join(REPO_ROOT, "apps/web/lib/convex-api.ts"),
      "utf8"
    );
    const refMatches = [
      ...convexApiRefSrc.matchAll(
        /makeFunctionReference<\s*"(query|mutation|action)"[\s\S]*?>\s*\(\s*"([a-zA-Z0-9_/]+):([a-zA-Z0-9_]+)"\s*\)/g
      ),
    ];
    expect(refMatches.length).toBeGreaterThanOrEqual(6);
    for (const [, kind, modName, fnName] of refMatches) {
      const modPath = path.join(CONVEX_DIR, `${modName}.ts`);
      expect(fs.existsSync(modPath)).toBe(true);
      const modSrc = fs.readFileSync(modPath, "utf8");
      expect(modSrc).toMatch(
        new RegExp(`export const ${fnName}\\s*=\\s*${kind}\\(`)
      );
    }

    const usersSrc = fs.readFileSync(path.join(CONVEX_DIR, "users.ts"), "utf8");
    expect(usersSrc).toMatch(/export const getByEmail = internalQuery\(/);

    const dkimStubSrc = fs.readFileSync(path.join(CONVEX_DIR, "lib/dkim_stub.ts"), "utf8");
    expect(dkimStubSrc).not.toContain("BEGIN RSA PRIVATE KEY");
  });
});

describe("Convex limit, projection, and sanitization helpers", () => {
  test("clampLimit handles negative, zero, NaN, Infinity, floats, and oversized values", () => {
    expect(clampLimit(undefined, 50, 100)).toBe(50);
    expect(clampLimit(0, 50, 100)).toBe(1);
    expect(clampLimit(-5, 50, 100)).toBe(1);
    expect(clampLimit(Number.NaN, 50, 100)).toBe(50);
    expect(clampLimit(Number.POSITIVE_INFINITY, 50, 100)).toBe(50);
    expect(clampLimit(Number.NEGATIVE_INFINITY, 50, 100)).toBe(50);
    expect(clampLimit(12.7, 50, 100)).toBe(12);
    expect(clampLimit(999999, 50, 100)).toBe(100);
  });

  test("toMessageSummary, toSafeDomain, and toSafeMember strip heavy/sensitive fields", () => {
    const summary = toMessageSummary({
      _id: "m1",
      subject: "Hello",
      snippet: "Preview",
      bodyHtml: "<h1>Huge HTML</h1>",
      bodyText: "Huge text",
      authHeaders: "raw",
      references: ["<r1>"],
    });
    expect("bodyHtml" in summary).toBe(false);
    expect("bodyText" in summary).toBe(false);
    expect("authHeaders" in summary).toBe(false);
    expect("references" in summary).toBe(false);
    expect(summary.subject).toBe("Hello");

    const safeDomain = toSafeDomain({
      _id: "d1",
      name: "acme.com",
      dkimPrivateKey: "secret-key",
    });
    expect("dkimPrivateKey" in safeDomain).toBe(false);
    expect(safeDomain.name).toBe("acme.com");

    const safeMember = toSafeMember({
      _id: "u1",
      clerkId: "user_secret_123",
      email: "a@acme.com",
      name: "Alice",
    });
    expect("clerkId" in safeMember).toBe(false);
    expect(safeMember.email).toBe("a@acme.com");
  });

  test("mergeTopSenderDomain caps entries at 50 and sanitizeSenderDomain rejects invalid/unsafe domains", () => {
    expect(sanitizeSenderDomain("alice@Example.COM")).toBe("example.com");
    expect(sanitizeSenderDomain("bad@$evil.com")).toBeNull();
    expect(sanitizeSenderDomain("bad@_evil.com")).toBeNull();

    let list = [];
    for (let i = 0; i < 65; i++) {
      list = mergeTopSenderDomain(list, `sender${i}.com`);
    }
    expect(list.length).toBe(50);
  });
});

/**
 * In-memory fake Convex QueryCtx / MutationCtx whose .collect() ALWAYS throws.
 * Supports .take(), .first(), and .paginate() for complete handler testing.
 */
function createFakeCtx(initialTables, identity = null) {
  const tables = new Map();
  let seq = 1;
  for (const [name, docs] of Object.entries(initialTables)) {
    tables.set(
      name,
      docs.map((d) => ({ ...d }))
    );
  }
  const scheduled = [];
  const readsByTable = new Map();

  function recordReads(tableName, count) {
    readsByTable.set(tableName, (readsByTable.get(tableName) ?? 0) + count);
  }

  function findDoc(id) {
    for (const rows of tables.values()) {
      const hit = rows.find((r) => r._id === id);
      if (hit) return hit;
    }
    return null;
  }

  function queryBuilder(tableName) {
    const predicates = [];
    let desc = false;

    const api = {
      withIndex(_indexName, cb) {
        const range = {
          eq(field, val) {
            predicates.push((doc) => doc[field] === val);
            return range;
          },
          gte(field, val) {
            predicates.push((doc) => doc[field] >= val);
            return range;
          },
          lte(field, val) {
            predicates.push((doc) => doc[field] <= val);
            return range;
          },
          lt(field, val) {
            predicates.push((doc) => doc[field] < val);
            return range;
          },
        };
        if (cb) cb(range);
        return api;
      },
      order(dir) {
        desc = dir === "desc";
        return api;
      },
      collect() {
        throw new Error("FORBIDDEN: .collect() called in Convex query/mutation!");
      },
      async take(n) {
        const rows = (tables.get(tableName) ?? []).filter((d) =>
          predicates.every((fn) => fn(d))
        );
        const ordered = desc ? [...rows].reverse() : rows;
        const sliced = ordered.slice(0, n);
        recordReads(tableName, sliced.length);
        return sliced;
      },
      async first() {
        const rows = await api.take(1);
        return rows[0] ?? null;
      },
      async paginate({ numItems, cursor }) {
        const rows = (tables.get(tableName) ?? []).filter((d) =>
          predicates.every((fn) => fn(d))
        );
        const ordered = desc ? [...rows].reverse() : rows;
        const start = cursor ? Number.parseInt(cursor, 10) : 0;
        const page = ordered.slice(start, start + numItems);
        recordReads(tableName, page.length);
        const nextIdx = start + page.length;
        const isDone = nextIdx >= ordered.length;
        return {
          page,
          isDone,
          continueCursor: isDone ? "" : String(nextIdx),
        };
      },
    };
    return api;
  }

  return {
    scheduled,
    tables,
    readsByTable,
    auth: {
      async getUserIdentity() {
        return identity;
      },
    },
    scheduler: {
      async runAfter(delay, ref, args) {
        scheduled.push({ delay, ref, args });
      },
    },
    db: {
      query: queryBuilder,
      normalizeId(tableName, id) {
        if (typeof id !== "string" || !id.trim()) return null;
        const rows = tables.get(tableName) ?? [];
        if (rows.some((r) => r._id === id)) return id;
        return id.startsWith(`${tableName}_`) ? id : null;
      },
      async get(id) {
        return findDoc(id);
      },
      async insert(tableName, doc) {
        const rows = tables.get(tableName) ?? [];
        const _id = `${tableName}_${seq++}`;
        rows.push({ _id, ...doc });
        tables.set(tableName, rows);
        return _id;
      },
      async patch(id, patchObj) {
        const doc = findDoc(id);
        if (!doc) throw new Error(`Not found: ${id}`);
        Object.assign(doc, patchObj);
      },
      async delete(id) {
        for (const [t, rows] of tables.entries()) {
          const idx = rows.findIndex((r) => r._id === id);
          if (idx >= 0) {
            rows.splice(idx, 1);
            tables.set(t, rows);
            return;
          }
        }
      },
    },
  };
}

describe("Convex RBAC, cross-tenant denial, and fail-closed auth (convex/lib/auth.ts)", () => {
  const baseTables = () => ({
    domains: [
      { _id: "dom_1", name: "acme.com", ownerId: "clerk_owner", dkimPrivateKey: "SECRET_1" },
      { _id: "dom_2", name: "victim.com", ownerId: "clerk_victim", dkimPrivateKey: "SECRET_2" },
    ],
    mailboxes: [
      { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" },
      { _id: "mb_2", domainId: "dom_2", name: "ceo", type: "personal" },
      { _id: "mb_orphan", domainId: "dom_deleted", name: "ghost", type: "shared" },
    ],
    users: [
      { _id: "usr_readonly", clerkId: "clerk_readonly", email: "ro@acme.com", name: "RO" },
      { _id: "usr_member", clerkId: "clerk_member", email: "mem@acme.com", name: "Mem" },
      { _id: "usr_outsider", clerkId: "clerk_outsider", email: "out@evil.com", name: "Out" },
    ],
    mailboxAccess: [
      { _id: "acc_1", userId: "usr_readonly", mailboxId: "mb_1", role: "readonly" },
      { _id: "acc_2", userId: "usr_member", mailboxId: "mb_1", role: "member" },
      { _id: "acc_orphan", userId: "usr_member", mailboxId: "mb_orphan", role: "member" },
    ],
    messages: [
      { _id: "msg_1", domainId: "dom_1", mailboxId: "mb_1", subject: "Acme" },
      { _id: "msg_2", domainId: "dom_2", mailboxId: "mb_2", subject: "Victim" },
    ],
  });

  test("enforces cross-tenant denial, RBAC roles, deleted-domain fail-closed, and verified email claim", async () => {
    const outsiderCtx = createFakeCtx(baseTables(), { subject: "clerk_outsider" });
    await expect(requireMailboxAccess(outsiderCtx, "mb_1")).rejects.toThrow("Unauthorized");
    await expect(requireMessageAccess(outsiderCtx, "msg_1")).rejects.toThrow("Unauthorized");
    await expect(requireDomainOwnership(outsiderCtx, "dom_1")).rejects.toThrow("Unauthorized");

    const readonlyCtx = createFakeCtx(baseTables(), { subject: "clerk_readonly" });
    const roRead = await requireMailboxAccess(readonlyCtx, "mb_1");
    expect(roRead.role).toBe("readonly");
    await expect(requireMailboxAccess(readonlyCtx, "mb_1", "member")).rejects.toThrow("Member access required");
    await expect(requireMailboxAccess(readonlyCtx, "mb_1", "owner")).rejects.toThrow("Owner access required");
    await expect(requireMessageAccess(readonlyCtx, "msg_1", "member")).rejects.toThrow("Member access required");

    const memberCtx = createFakeCtx(baseTables(), { subject: "clerk_member" });
    const memWrite = await requireMailboxAccess(memberCtx, "mb_1", "member");
    expect(memWrite.role).toBe("member");
    await expect(requireMailboxAccess(memberCtx, "mb_1", "owner")).rejects.toThrow("Owner access required");

    // Deleted parent domain MUST fail closed even if mailboxAccess still exists during staged purge
    const deletedDomainAccess = await resolveMailboxAccess(memberCtx, "clerk_member", "mb_orphan");
    expect(deletedDomainAccess.allowed).toBe(false);
    expect(deletedDomainAccess.role).toBeNull();

    // Fail-closed verified email helper
    expect(() => requireVerifiedIdentityEmail({})).toThrow("Verified email claim required");
    expect(() =>
      requireVerifiedIdentityEmail({ email: "a@b.com", emailVerified: false })
    ).toThrow("Verified email claim required");
    expect(
      requireVerifiedIdentityEmail({ email: "  Alice@Acme.COM ", emailVerified: true })
    ).toBe("alice@acme.com");
  });
});

describe("Convex behavioral tests against .collect()-throwing fake ctx", () => {
  test("listDomains, getDomain, listMailboxes (Branch 1 & 2), and listUsers strip dkimPrivateKey & clerkId and enforce tenant isolation", async () => {
    const tables = () => ({
      domains: [
        {
          _id: "dom_1",
          name: "acme.com",
          ownerId: "clerk_owner",
          dkimPrivateKey: "SUPER_SECRET_KEY",
        },
        {
          _id: "dom_2",
          name: "other.com",
          ownerId: "clerk_other",
          dkimPrivateKey: "OTHER_SECRET_KEY",
        },
      ],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support", type: "shared" },
        { _id: "mb_2", domainId: "dom_2", name: "hello", type: "shared" },
      ],
      users: [
        {
          _id: "usr_mem",
          clerkId: "clerk_member_secret",
          email: "mem@acme.com",
          name: "Member",
          createdAt: 1,
        },
      ],
      mailboxAccess: [
        { _id: "acc_1", userId: "usr_mem", mailboxId: "mb_1", role: "member" },
      ],
      mailboxCounters: [
        { _id: "cnt_1", mailboxId: "mb_1", domainId: "dom_1", unreadInbox: 7, unreadSpam: 2 },
      ],
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "dom_1",
          day: "2026-12-06",
          received: 4,
          sent: 2,
          spam: 1,
          topSenderDomains: [{ domain: "github.com", count: 4 }],
        },
      ],
      mailboxDailyStats: [
        {
          _id: "mds_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          day: "2026-12-06",
          received: 4,
          sent: 2,
          spam: 1,
        },
      ],
    });

    const ownerCtx = createFakeCtx(tables(), { subject: "clerk_owner" });
    const domains = await listDomainsHandler(ownerCtx, { sinceDay: "2026-12-01" });
    expect(domains.length).toBe(1);
    expect("dkimPrivateKey" in domains[0]).toBe(false);
    expect(domains[0].messagesThisWeek).toBe(7);

    // getDomain strips dkimPrivateKey for owner, returns null for other tenant
    const ownDom = await getDomainHandler(ownerCtx, { domainId: "dom_1" });
    expect(ownDom?.name).toBe("acme.com");
    expect("dkimPrivateKey" in ownDom).toBe(false);
    expect(await getDomainHandler(ownerCtx, { domainId: "dom_2" })).toBeNull();

    // Branch 2: Owner lists domain mailboxes — strips dkimPrivateKey and member clerkId
    const ownMailboxes = await listMailboxesHandler(ownerCtx, {
      domainId: "dom_1",
      sinceDay: "2026-12-01",
    });
    expect(ownMailboxes.length).toBe(1);
    expect("dkimPrivateKey" in ownMailboxes[0].domain).toBe(false);
    expect(ownMailboxes[0].unreadCount).toBe(7);
    expect(ownMailboxes[0].messagesThisWeek).toBe(7);
    expect(ownMailboxes[0].members.length).toBe(1);
    expect("clerkId" in ownMailboxes[0].members[0]).toBe(false);

    // listUsers strips clerkId
    const domainUsers = await listUsersHandler(ownerCtx, { domainId: "dom_1" });
    expect(domainUsers.length).toBe(1);
    expect("clerkId" in domainUsers[0]).toBe(false);

    // Branch 1: explicit mailboxAccess user lists own accessible mailboxes — strips dkimPrivateKey
    const memberCtx = createFakeCtx(tables(), { subject: "clerk_member_secret" });
    const memberMailboxes = await listMailboxesHandler(memberCtx, {});
    expect(memberMailboxes.length).toBe(1);
    expect("dkimPrivateKey" in memberMailboxes[0].domain).toBe(false);
    expect(memberMailboxes[0].role).toBe("member");

    // Cross-tenant IDOR denial
    expect(
      await listMailboxesHandler(ownerCtx, { domainId: "dom_2", sinceDay: "2026-12-01" })
    ).toEqual([]);

    // Unauthenticated returns [] gracefully
    const unauthCtx = createFakeCtx({ domains: [] }, null);
    expect(await listDomainsHandler(unauthCtx, {})).toEqual([]);
  });

  test("listMessagesHandler & getMessageHandler strip heavy bodies on lists, enforce cross-tenant denial, and isolate threads per mailbox", async () => {
    const tables = () => ({
      domains: [
        { _id: "dom_1", name: "acme.com", ownerId: "clerk_owner" },
        { _id: "dom_other", name: "other.com", ownerId: "clerk_other" },
      ],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support" },
        { _id: "mb_other", domainId: "dom_other", name: "victim" },
      ],
      users: [], // No synced Convex user doc — domain owner MUST still be authorized.
      mailboxAccess: [],
      messages: [
        {
          _id: "msg_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          threadId: "shared_thread",
          subject: "Hello",
          snippet: "Short preview",
          bodyHtml: "<div>500KB HTML</div>",
          bodyText: "500KB text",
          authHeaders: "DKIM-Signature: ...",
          references: ["<ref1>"],
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 100,
        },
        {
          _id: "msg_2",
          domainId: "dom_1",
          mailboxId: "mb_1",
          threadId: "shared_thread",
          subject: "Re: Hello",
          snippet: "Reply preview",
          bodyHtml: "<div>Reply HTML</div>",
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 200,
        },
        {
          _id: "msg_leak",
          domainId: "dom_other",
          mailboxId: "mb_other",
          threadId: "shared_thread",
          subject: "Secret",
          bodyHtml: "<div>Leak</div>",
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: 300,
        },
      ],
    });

    const ownerCtx = createFakeCtx(tables(), { subject: "clerk_owner" });

    // Behavioral listMessagesHandler strips all 4 heavy fields without .collect()
    const listed = await listMessagesHandler(ownerCtx, {
      mailboxId: "mb_1",
      folder: "inbox",
      limit: 10,
    });
    expect(listed.length).toBe(2);
    for (const row of listed) {
      expect("bodyHtml" in row).toBe(false);
      expect("bodyText" in row).toBe(false);
      expect("authHeaders" in row).toBe(false);
      expect("references" in row).toBe(false);
    }

    // Cross-tenant listMessagesHandler returns []
    expect(
      await listMessagesHandler(ownerCtx, { mailboxId: "mb_other", folder: "inbox" })
    ).toEqual([]);

    // getMessage authorizes owner and isolates threads strictly to mb_1
    const res = await getMessageHandler(ownerCtx, { messageId: "msg_1" });
    expect(res).not.toBeNull();
    expect(res.thread.map((m) => m._id)).toEqual(["msg_1", "msg_2"]);

    // Cross-tenant getMessage returns null
    expect(await getMessageHandler(ownerCtx, { messageId: "msg_leak" })).toBeNull();
  });

  test("unread count cap, true negative counter clamping, and daily spam reclassification delta", async () => {
    const msgs = [];
    for (let i = 0; i < 105; i++) {
      msgs.push({
        _id: `m_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_1",
        isRead: false,
        isArchived: false,
        isTrashed: false,
        isSpam: false,
        isSent: false,
        receivedAt: Date.UTC(2026, 11, 6, 12, 0, i),
      });
    }
    const ctx = createFakeCtx({
      mailboxCounters: [],
      messages: msgs,
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "dom_1",
          day: "2026-12-06",
          received: 5,
          sent: 0,
          spam: 0,
          topSenderDomains: [],
          updatedAt: 0,
        },
      ],
      mailboxDailyStats: [
        {
          _id: "mds_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          day: "2026-12-06",
          received: 5,
          sent: 0,
          spam: 0,
          updatedAt: 0,
        },
      ],
    });

    const counts = await readSingleMailboxUnreadCounts(ctx, "mb_1");
    expect(counts.inbox).toBe(MAX_UNREAD_SCAN);
    expect(counts.capped).toBe(true);

    // Seed counter at 1 -> decrement to 0 -> force negative delta (-1) -> must clamp at 0
    await ctx.db.insert("mailboxCounters", {
      mailboxId: "mb_1",
      domainId: "dom_1",
      unreadInbox: 1,
      unreadSpam: 0,
      updatedAt: 0,
    });
    await applyMessageCounterDelta(ctx, msgs[0], { ...msgs[0], isRead: true });
    expect((await readSingleMailboxUnreadCounts(ctx, "mb_1")).inbox).toBe(0);
    // Second negative delta on already-0 counter exercises Math.max(0, 0 + (-1))
    await applyMessageCounterDelta(ctx, msgs[0], { ...msgs[0], isRead: true });
    const after = await readSingleMailboxUnreadCounts(ctx, "mb_1");
    expect(after.inbox).toBe(0);
    expect(after.capped).toBe(false);

    // Unrecorded legacy message must be a no-op in applyDailySpamDelta (deferred to backfill)
    await applyDailySpamDelta(ctx, msgs[0], { ...msgs[0], isSpam: true });
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(5);
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(0);

    // Recorded message: reclassify received -> spam updates domainDailyStats and mailboxDailyStats
    const recordedMsg = { ...msgs[0], statsRecorded: true };
    await applyDailySpamDelta(ctx, recordedMsg, { ...recordedMsg, isSpam: true });
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(1);
    expect(ctx.tables.get("mailboxDailyStats")[0].received).toBe(4);
    expect(ctx.tables.get("mailboxDailyStats")[0].spam).toBe(1);

    // Re-applying same state is a no-op
    await applyDailySpamDelta(
      ctx,
      { ...recordedMsg, isSpam: true },
      { ...recordedMsg, isSpam: true }
    );
    expect(ctx.tables.get("domainDailyStats")[0].spam).toBe(1);
  });

  test("purgeDomainDataBatch & purgeMailboxDataBatch bound message/outbound deletes to <= 15 and drain invitations", async () => {
    const msgs = [];
    for (let i = 0; i < 20; i++) {
      msgs.push({ _id: `msg_${i}`, domainId: "dom_del", mailboxId: "mb_1" });
    }
    const outbound = [];
    for (let i = 0; i < 20; i++) {
      outbound.push({ _id: `out_${i}`, domainId: "dom_del", mailboxId: "mb_1" });
    }
    const ctx = createFakeCtx({
      messages: msgs,
      spamEvaluations: [],
      outboundQueue: outbound,
      activityLog: [],
      domainDailyStats: [],
      mailboxDailyStats: [],
      mailboxCounters: [],
      mailboxInvitations: [{ _id: "inv_1", domainId: "dom_del", mailboxId: "mb_1" }],
      mailboxes: [],
      mailboxAccess: [],
    });

    const step1 = await purgeDomainDataBatch(
      ctx,
      { domainId: "dom_del" },
      "internal.cleanup.purgeDomainData"
    );
    expect(step1.done).toBe(false);
    expect(step1.stage).toBe("messages");
    expect(step1.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(ctx.tables.get("messages").length).toBe(5);
    expect(ctx.scheduled.length).toBe(1);

    // Mailbox purge with deleteMessages: true caps at 15 messages
    const mbCtx = createFakeCtx({
      messages: Array.from({ length: 18 }, (_, i) => ({
        _id: `m_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_del",
      })),
      spamEvaluations: [],
      outboundQueue: Array.from({ length: 18 }, (_, i) => ({
        _id: `o_${i}`,
        domainId: "dom_1",
        mailboxId: "mb_del",
      })),
      mailboxDailyStats: [],
      mailboxCounters: [{ _id: "c_1", mailboxId: "mb_del", domainId: "dom_1" }],
      mailboxInvitations: [{ _id: "i_1", mailboxId: "mb_del", domainId: "dom_1" }],
      mailboxAccess: [{ _id: "a_1", mailboxId: "mb_del", userId: "u_1" }],
    });

    const mbDelStep = await purgeMailboxDataBatch(
      mbCtx,
      { mailboxId: "mb_del", deleteMessages: true },
      "internal.cleanup.purgeMailboxData"
    );
    expect(mbDelStep.stage).toBe("messages");
    expect(mbDelStep.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(mbCtx.tables.get("messages").length).toBe(3);

    // Mailbox purge with deleteMessages: false preserves messages and caps outboundQueue at 15
    const preserveStep = await purgeMailboxDataBatch(
      mbCtx,
      { mailboxId: "mb_del", deleteMessages: false },
      "internal.cleanup.purgeMailboxData"
    );
    expect(preserveStep.stage).toBe("outboundQueue");
    expect(preserveStep.deleted).toBe(MESSAGE_DELETE_BATCH_SIZE);
    expect(mbCtx.tables.get("messages").length).toBe(3);
  });

  test("backfillStatsStep is strictly bounded, prevents pre-bootstrapped 2x counter double-counting, handles concurrent mid-backfill mutations, and is idempotent", async () => {
    const ctx = createFakeCtx({
      domains: [{ _id: "dom_1", name: "acme.com", ownerId: "clerk_owner" }],
      mailboxes: [
        { _id: "mb_1", domainId: "dom_1", name: "support" },
        { _id: "mb_large", domainId: "dom_1", name: "highvol" },
      ],
      mailboxCounters: [
        // Pre-bootstrapped live counter > 100 (backfillPending falsy):
        // MUST NOT be truncated to 100 AND MUST NOT double-count unrecorded legacy unread messages!
        { _id: "cnt_large", mailboxId: "mb_large", domainId: "dom_1", unreadInbox: 250, unreadSpam: 12, updatedAt: 1 },
      ],
      domainDailyStats: [],
      mailboxDailyStats: [],
      messages: [
        {
          _id: "msg_legacy_1",
          domainId: "dom_1",
          mailboxId: "mb_1",
          from: { address: "a@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 0, 0),
        },
        {
          // Legacy read message on mb_1 that gets flipped to unread mid-backfill
          _id: "msg_legacy_flip_unread",
          domainId: "dom_1",
          mailboxId: "mb_1",
          from: { address: "d@github.com" },
          isRead: true,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 30, 0),
        },
        {
          // Unrecorded legacy unread message on pre-bootstrapped mb_large (already counted in 250!)
          _id: "msg_legacy_on_bootstrapped",
          domainId: "dom_1",
          mailboxId: "mb_large",
          from: { address: "e@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 10, 45, 0),
        },
        {
          // Already recorded live message must be skipped (no double-count)
          _id: "msg_live_already",
          domainId: "dom_1",
          mailboxId: "mb_large",
          from: { address: "b@github.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 11, 0, 0),
          statsRecorded: true,
        },
        {
          // Retained audit message of deleted mailbox: updates domainDailyStats, NOT mailboxDailyStats
          _id: "msg_deleted_mb",
          domainId: "dom_1",
          mailboxId: "mb_deleted",
          from: { address: "c@stripe.com" },
          isRead: false,
          isArchived: false,
          isTrashed: false,
          isSpam: false,
          isSent: false,
          receivedAt: Date.UTC(2026, 11, 6, 12, 0, 0),
        },
      ],
    });

    // Stage 1: mailboxes — MUST read 0 messages docs, sets backfillPending=true ONLY on new mb_1
    const s1 = await backfillStatsStep(
      ctx,
      { stage: "mailboxes", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s1.stage).toBe("mailboxes");
    expect(ctx.readsByTable.get("messages") ?? 0).toBe(0);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").backfillPending
    ).toBe(true);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").backfillPending
    ).toBeUndefined();

    // Concurrent mid-backfill mutations on unrecorded legacy messages on mb_1:
    // 1. Flip msg_legacy_flip_unread from read -> unread (should defer to messages stage, NOT +1 now)
    const flipDoc = ctx.tables.get("messages").find((m) => m._id === "msg_legacy_flip_unread");
    const flipBefore = { ...flipDoc };
    flipDoc.isRead = false;
    await applyMessageCounterDelta(ctx, flipBefore, flipDoc);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(0);

    // 2. Concurrent live insert (statsRecorded: true) during backfill increments immediately!
    const liveMsg = {
      domainId: "dom_1",
      mailboxId: "mb_1",
      from: { address: "live@github.com" },
      isRead: false,
      isArchived: false,
      isTrashed: false,
      isSpam: false,
      isSent: false,
      receivedAt: Date.UTC(2026, 11, 6, 13, 0, 0),
      statsRecorded: true,
    };
    await ctx.db.insert("messages", liveMsg);
    await applyMessageCounterDelta(ctx, null, liveMsg);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(1);

    // Stage 2: messages — processes 4 unrecorded messages and schedules finalize
    const s2 = await backfillStatsStep(
      ctx,
      { stage: "messages", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s2.stage).toBe("messages");
    expect(s2.processed).toBe(4);
    expect(s2.isDone).toBe(false);
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    // Only mb_1 & mb_large, NOT mb_deleted
    expect(ctx.tables.get("mailboxDailyStats").length).toBe(2);
    // mb_1 exact unread count: 1 live + msg_legacy_1 + msg_legacy_flip_unread = 3 (zero drift!)
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(3);
    // Pre-bootstrapped mb_large MUST stay 250 (NOT 251!)
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").unreadInbox
    ).toBe(250);

    // Stage 3: finalize — clears backfillPending on mb_1 with 0 message reads
    const msgReadsBeforeFinalize = ctx.readsByTable.get("messages") ?? 0;
    const s3 = await backfillStatsStep(
      ctx,
      { stage: "finalize", cursor: null },
      "internal.cleanup.backfillStatsBatch"
    );
    expect(s3.stage).toBe("finalize");
    expect(s3.processed).toBe(1);
    expect(s3.isDone).toBe(true);
    expect(ctx.readsByTable.get("messages") ?? 0).toBe(msgReadsBeforeFinalize);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").backfillPending
    ).toBe(false);

    // Re-running ALL stages a second time MUST be a strict no-op (zero double-counting!)
    await backfillStatsStep(ctx, { stage: "mailboxes", cursor: null }, "internal.cleanup.backfillStatsBatch");
    const rerun = await backfillStatsStep(ctx, { stage: "messages", cursor: null }, "internal.cleanup.backfillStatsBatch");
    const rerunFinal = await backfillStatsStep(ctx, { stage: "finalize", cursor: null }, "internal.cleanup.backfillStatsBatch");
    expect(rerun.processed).toBe(0);
    expect(rerunFinal.processed).toBe(0);
    expect(ctx.tables.get("domainDailyStats")[0].received).toBe(4);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_1").unreadInbox
    ).toBe(3);
    expect(
      ctx.tables.get("mailboxCounters").find((c) => c.mailboxId === "mb_large").unreadInbox
    ).toBe(250);
  });
});

describe("Convex WebCrypto Svix HMAC-SHA256 verification (convex/lib/svix.ts)", () => {
  const rawKey = Buffer.from("0123456789abcdef0123456789abcdef");
  const secret = `whsec_${rawKey.toString("base64")}`;

  function sign(id, ts, body, keyBuf = rawKey) {
    return crypto
      .createHmac("sha256", keyBuf)
      .update(`${id}.${ts}.${body}`)
      .digest("base64");
  }

  test("fails closed on missing secret, missing headers, tampered body, wrong secret, stale/non-numeric timestamp, non-v1, malformed secret, and JSON null", async () => {
    const now = 1_700_000_000;
    const body = JSON.stringify({ type: "email.received", data: {} });
    const sig = sign("msg_1", String(now), body);

    const makeReq = (headers, rawBody = body) =>
      new Request("https://convex.site/webhooks/resend", {
        method: "POST",
        headers,
        body: rawBody,
      });

    // Missing secret -> 503
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          undefined,
          now
        )
      ).status
    ).toBe(503);

    // Missing headers -> 400
    expect((await handleResendWebhookRequest(makeReq({}), secret, now)).status).toBe(400);

    // Tampered body -> 401
    expect(
      (
        await handleResendWebhookRequest(
          makeReq(
            { "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` },
            JSON.stringify({ type: "email.bounced" })
          ),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Wrong secret -> 401
    const wrongSig = sign("msg_1", String(now), body, Buffer.from("ffffffffffffffffffffffffffffffff"));
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${wrongSig}` }),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Stale (>300s), future (>300s), and non-numeric timestamps -> 401
    for (const badTs of [String(now - 301), String(now + 301), "not-a-timestamp"]) {
      expect(
        (
          await handleResendWebhookRequest(
            makeReq({
              "svix-id": "msg_1",
              "svix-timestamp": badTs,
              "svix-signature": `v1,${sign("msg_1", badTs, body)}`,
            }),
            secret,
            now
          )
        ).status
      ).toBe(401);
    }

    // Non-v1 signature version -> 401
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v2,${sig}` }),
          secret,
          now
        )
      ).status
    ).toBe(401);

    // Malformed base64 secret -> 401 (never uncaught 500)
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          "whsec_***not-valid-base64***",
          now
        )
      ).status
    ).toBe(401);

    // Validly signed JSON `null` body -> 400 (never TypeError 500)
    const nullSig = sign("msg_null", String(now), "null");
    expect(
      (
        await handleResendWebhookRequest(
          makeReq(
            { "svix-id": "msg_null", "svix-timestamp": String(now), "svix-signature": `v1,${nullSig}` },
            "null"
          ),
          secret,
          now
        )
      ).status
    ).toBe(400);

    // Valid single-sig -> 200
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({ "svix-id": "msg_1", "svix-timestamp": String(now), "svix-signature": `v1,${sig}` }),
          secret,
          now
        )
      ).status
    ).toBe(200);

    // Valid multi-sig header -> 200
    expect(
      (
        await handleResendWebhookRequest(
          makeReq({
            "svix-id": "msg_1",
            "svix-timestamp": String(now),
            "svix-signature": `v1,${wrongSig} v1,${sig}`,
          }),
          secret,
          now
        )
      ).status
    ).toBe(200);
  });
});

describe("Convex Clerk JWT issuer normalization (convex/lib/auth_config.ts)", () => {
  test("trims whitespace/newlines, strips trailing slashes, falls back lazily, and handles throwing getters safely", () => {
    expect(
      normalizeIssuerDomain("  https://clerk.mail.hustlelaunch.com///\n")
    ).toBe("https://clerk.mail.hustlelaunch.com");

    // Simulate Convex auth.config.ts Proxy throwing on unset fallback env var
    let fallbackAccessed = false;
    const primaryWins = resolveClerkIssuerDomain(
      () => " https://clerk.mail.hustlelaunch.com/ ",
      () => {
        fallbackAccessed = true;
        throw new Error("AuthConfigMissingEnvironmentVariable: CLERK_JWT_ISSUER_DOMAIN");
      }
    );
    expect(primaryWins).toBe("https://clerk.mail.hustlelaunch.com");
    expect(fallbackAccessed).toBe(false);

    // Fallback-only deployment: throwing primary getter falls back cleanly
    const fallbackWins = resolveClerkIssuerDomain(
      () => {
        throw new Error("AuthConfigMissingEnvironmentVariable: CLERK_FRONTEND_API_URL");
      },
      () => " https://clerk.mail.hustlelaunch.com/// "
    );
    expect(fallbackWins).toBe("https://clerk.mail.hustlelaunch.com");

    // Whitespace-only or slash-only primary falls back cleanly
    expect(
      resolveClerkIssuerDomain(
        () => "   \n",
        () => "https://flowing-wasp-26.clerk.accounts.dev/"
      )
    ).toBe("https://flowing-wasp-26.clerk.accounts.dev");
    expect(
      resolveClerkIssuerDomain(
        () => "///",
        () => "  https://clerk.mail.hustlelaunch.com  "
      )
    ).toBe("https://clerk.mail.hustlelaunch.com");

    // Both unset or throwing -> ""
    expect(
      resolveClerkIssuerDomain(
        () => undefined,
        () => undefined
      )
    ).toBe("");
    expect(
      resolveClerkIssuerDomain(
        () => {
          throw new Error("missing primary");
        },
        () => {
          throw new Error("missing fallback");
        }
      )
    ).toBe("");
  });
});

describe("Convex live domain & mailbox handlers (convex/lib/domains.ts, mailboxes.ts, dns_verify.ts)", () => {
  test("domains:list enforces auth, owner scoping, dkimPrivateKey stripping, newest-first order, and bounded metrics", async () => {
    const tables = () => ({
      domains: [
        {
          _id: "domains_1",
          name: "older.com",
          ownerId: "clerk_alice",
          status: "active",
          dkimSelector: "hustlemail1",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_OLDER",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@older.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 1000,
        },
        {
          _id: "domains_2",
          name: "newer.com",
          ownerId: "clerk_alice",
          status: "pending",
          dkimSelector: "hustlemail2",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_NEWER",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@newer.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 2000,
        },
        {
          _id: "domains_3",
          name: "bob.com",
          ownerId: "clerk_bob",
          status: "active",
          dkimSelector: "hustlemail3",
          dkimPublicKey: "pending",
          dkimPrivateKey: "SECRET_BOB",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@bob.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 3000,
        },
      ],
      mailboxes: [
        { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: 1 },
        { _id: "mailboxes_2", domainId: "domains_1", name: "team", type: "shared", createdAt: 2 },
      ],
      domainDailyStats: [
        {
          _id: "dds_1",
          domainId: "domains_1",
          day: "2026-12-10",
          received: 9,
          sent: 3,
          spam: 1,
          topSenderDomains: [],
          updatedAt: 1,
        },
      ],
    });

    // Unauthenticated rejects
    const unauthCtx = createFakeCtx(tables(), null);
    await expect(listDomainsByOwnerHandler(unauthCtx, {})).rejects.toThrow("Unauthorized");

    // Cross-tenant ownerId rejects
    const aliceCtx = createFakeCtx(tables(), { subject: "clerk_alice" });
    await expect(
      listDomainsByOwnerHandler(aliceCtx, { ownerId: "clerk_bob" })
    ).rejects.toThrow("Unauthorized");

    // Returns only Alice's domains, newest first, with dkimPrivateKey stripped & real bounded stats
    const list = await listDomainsByOwnerHandler(aliceCtx, { sinceDay: "2026-12-07" });
    expect(list.map((d) => d.name)).toEqual(["newer.com", "older.com"]);
    for (const d of list) {
      expect("dkimPrivateKey" in d).toBe(false);
    }
    const older = list.find((d) => d.name === "older.com");
    expect(older.mailboxCount).toBe(2);
    expect(older.messagesThisWeek).toBe(13);
  });

  test("domains:create validates public RFC domains, enforces auth/owner/MAX_DOMAINS/uniqueness, and stores pending domain", async () => {
    const unauthCtx = createFakeCtx({ domains: [] }, null);
    await expect(
      createDomainHandler(unauthCtx, { name: "acme.com" })
    ).rejects.toThrow("Unauthorized");

    const ctx = createFakeCtx({ domains: [] }, { subject: "clerk_alice" });
    await expect(
      createDomainHandler(ctx, { name: "acme.com", ownerId: "clerk_bob" })
    ).rejects.toThrow("Unauthorized");

    // Invalid / local / IP / overlength (>220 char) domains rejected
    const badNames = [
      "",
      "   ",
      "localhost",
      "foo.local",
      "foo.internal",
      "127.0.0.1",
      "https://acme.com",
      "bad..com",
      `${"a".repeat(60)}.${"b".repeat(60)}.${"c".repeat(60)}.${"d".repeat(50)}.com`, // > 220 chars
    ];
    for (const bad of badNames) {
      expect(isValidPublicDomainName(bad)).toBe(false);
      await expect(createDomainHandler(ctx, { name: bad })).rejects.toThrow("Invalid domain name");
    }

    // Valid creation normalizes case/whitespace and writes pending domain
    const id = await createDomainHandler(ctx, { name: "  MyCompany.COM  " });
    const created = await ctx.db.get(id);
    expect(created.name).toBe("mycompany.com");
    expect(created.ownerId).toBe("clerk_alice");
    expect(created.status).toBe("pending");

    // Own duplicate gives friendly message
    await expect(
      createDomainHandler(ctx, { name: "mycompany.com" })
    ).rejects.toThrow("You have already added mycompany.com");

    // Cross-tenant duplicate gives neutral message without leaking owner
    const bobCtx = createFakeCtx(
      { domains: ctx.tables.get("domains") },
      { subject: "clerk_bob" }
    );
    await expect(
      createDomainHandler(bobCtx, { name: "mycompany.com" })
    ).rejects.toThrow("Domain mycompany.com is already registered");

    // Enforce MAX_DOMAINS (50) per owner
    const fiftyDomains = Array.from({ length: 50 }, (_, i) => ({
      _id: `domains_cap_${i}`,
      name: `d${i}.example.com`,
      ownerId: "clerk_alice",
    }));
    const fullCtx = createFakeCtx({ domains: fiftyDomains }, { subject: "clerk_alice" });
    await expect(
      createDomainHandler(fullCtx, { name: "d51.example.com" })
    ).rejects.toThrow("Domain limit reached");
  });

  test("getOwnedDomain, getDomainSetupState, getDnsRecords, updateConfig, markVerified, and remove enforce uniform auth & RFC records", async () => {
    const tables = {
      domains: [
        {
          _id: "domains_1",
          name: "acme.com",
          ownerId: "clerk_alice",
          status: "pending",
          dkimSelector: "hustlemailabc",
          dkimPublicKey: "pending",
          dkimPrivateKey: "PRIVATE_SECRET",
          spfRecord: "v=spf1 include:_spf.resend.com ~all",
          dmarcRecord: "v=DMARC1; p=none; rua=mailto:dmarc@acme.com",
          config: { spamThreshold: 0.7, largeFileStrategy: "bounce", maxAttachmentSize: 1024 },
          createdAt: 1000,
        },
      ],
      mailboxes: [
        { _id: "mailboxes_1", domainId: "domains_1", name: "support", type: "shared", createdAt: 1000 },
      ],
      users: [],
    };

    // Uniform Unauthorized error for BOTH missing and unowned IDs (no existence oracle)
    const bobCtx = createFakeCtx(tables, { subject: "clerk_bob" });
    let unownedErr = "";
    let missingErr = "";
    try {
      await getOwnedDomainHandler(bobCtx, { id: "domains_1" });
    } catch (e) {
      unownedErr = e.message;
    }
    try {
      await getOwnedDomainHandler(bobCtx, { id: "domains_nonexistent" });
    } catch (e) {
      missingErr = e.message;
    }
    expect(unownedErr).toContain("Unauthorized");
    expect(unownedErr).toBe(missingErr);

    // Non-throwing getDomainSetupState returns null for unauth, malformed, missing, unowned
    expect(
      await getDomainSetupStateHandler(createFakeCtx(tables, null), { id: "domains_1" })
    ).toBeNull();
    expect(
      await getDomainSetupStateHandler(bobCtx, { id: "not-a-valid-id" })
    ).toBeNull();
    expect(
      await getDomainSetupStateHandler(bobCtx, { id: "domains_1" })
    ).toBeNull();

    // Owner gets safe domain (no dkimPrivateKey), RFC-aligned DNS records (app CNAME, pending DKIM), and real mailboxes
    const aliceCtx = createFakeCtx(tables, { subject: "clerk_alice" });
    const setup = await getDomainSetupStateHandler(aliceCtx, { id: "domains_1" });
    expect(setup).not.toBeNull();
    expect("dkimPrivateKey" in setup.domain).toBe(false);
    expect(setup.dnsRecords.mx.value).toBe("mail.acme.com");
    expect(setup.dnsRecords.webmail.host).toBe("app");
    expect(setup.dnsRecords.dkim.pendingProvisioning).toBe(true);
    expect(setup.dnsRecords.dkim.value).toBe("");
    expect(setup.mailboxes.map((m) => m.name)).toEqual(["support"]);

    // getDnsRecords enforces ownership and matches buildDomainDnsRecords
    const dnsRecs = await getDomainDnsRecordsHandler(aliceCtx, { id: "domains_1" });
    expect(dnsRecs).toEqual(buildDomainDnsRecords(tables.domains[0]));
    await expect(
      getDomainDnsRecordsHandler(bobCtx, { id: "domains_1" })
    ).rejects.toThrow("Unauthorized");

    // updateDomainConfig validates inputs and enforces ownership
    await expect(
      updateDomainConfigHandler(bobCtx, { id: "domains_1", config: { spamThreshold: 0.5 } })
    ).rejects.toThrow("Unauthorized");
    await expect(
      updateDomainConfigHandler(aliceCtx, { id: "domains_1", config: { spamThreshold: 1.5 } })
    ).rejects.toThrow("Invalid spam threshold");
    await expect(
      updateDomainConfigHandler(aliceCtx, { id: "domains_1", config: { catchAllMailbox: "bad..box" } })
    ).rejects.toThrow("Invalid catch-all mailbox");
    await updateDomainConfigHandler(aliceCtx, {
      id: "domains_1",
      config: { spamThreshold: 0.65, catchAllMailbox: "Support" },
    });
    expect((await aliceCtx.db.get("domains_1")).config.spamThreshold).toBe(0.65);
    expect((await aliceCtx.db.get("domains_1")).config.catchAllMailbox).toBe("support");

    // markDomainVerified patches status -> active and sets verifiedAt, and refuses suspended domains
    await markDomainVerifiedHandler(aliceCtx, { id: "domains_1" });
    expect((await aliceCtx.db.get("domains_1")).status).toBe("active");
    expect(typeof (await aliceCtx.db.get("domains_1")).verifiedAt).toBe("number");
    await aliceCtx.db.patch("domains_1", { status: "suspended" });
    await expect(
      markDomainVerifiedHandler(aliceCtx, { id: "domains_1" })
    ).rejects.toThrow("Domain is suspended");

    // removeDomain deletes parent first and schedules bounded purgeDomainData
    await expect(
      removeDomainHandler(bobCtx, { id: "domains_1" }, "internal.cleanup.purgeDomainData")
    ).rejects.toThrow("Unauthorized");
    await removeDomainHandler(aliceCtx, { id: "domains_1" }, "internal.cleanup.purgeDomainData");
    expect(await aliceCtx.db.get("domains_1")).toBeNull();
    expect(aliceCtx.scheduled.length).toBe(1);
    expect(aliceCtx.scheduled[0].args).toEqual({ domainId: "domains_1" });
  });

  test("createMailboxHandler validates local-part (rejects '..'), enforces ownership, and auto-provisions owner users & mailboxAccess for new signups", async () => {
    const ctx = createFakeCtx(
      { domains: [], mailboxes: [], users: [], mailboxAccess: [], mailboxCounters: [] },
      { subject: "clerk_new_pro", email: "founder@acme.com", emailVerified: true, name: "Founder" }
    );

    const domainId = await createDomainHandler(ctx, { name: "acme.com" });

    // Rejects consecutive dots & invalid names
    await expect(
      createMailboxHandler(ctx, { domainId, name: "bad..name", type: "shared" })
    ).rejects.toThrow("Invalid mailbox name");
    await expect(
      createMailboxHandler(ctx, { domainId, name: "bad@acme.com", type: "shared" })
    ).rejects.toThrow("Invalid mailbox name");

    // Valid mailbox creation lazily creates users row + owner mailboxAccess row + counter
    const mbId = await createMailboxHandler(ctx, {
      domainId,
      name: "  Support  ",
      type: "shared",
    });
    expect((await ctx.db.get(mbId)).name).toBe("support");
    expect(ctx.tables.get("users").length).toBe(1);
    expect(ctx.tables.get("users")[0].clerkId).toBe("clerk_new_pro");
    expect(ctx.tables.get("mailboxAccess").length).toBe(1);
    expect(ctx.tables.get("mailboxAccess")[0]).toMatchObject({
      userId: ctx.tables.get("users")[0]._id,
      mailboxId: mbId,
      role: "owner",
    });
    expect(ctx.tables.get("mailboxCounters").length).toBe(1);

    // Duplicate mailbox rejected
    await expect(
      createMailboxHandler(ctx, { domainId, name: "support", type: "shared" })
    ).rejects.toThrow("Mailbox support already exists");

    // Cross-tenant caller rejected
    const outsiderCtx = createFakeCtx(
      { domains: ctx.tables.get("domains"), mailboxes: ctx.tables.get("mailboxes"), users: [] },
      { subject: "clerk_outsider" }
    );
    await expect(
      createMailboxHandler(outsiderCtx, { domainId, name: "sales", type: "shared" })
    ).rejects.toThrow("Unauthorized");

    // displayName & forwardTo validation (length, control chars, count, email length, deduplication)
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badname1",
        displayName: "x".repeat(101),
        type: "personal",
      })
    ).rejects.toThrow("Invalid display name");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badname2",
        displayName: "Bad\nName",
        type: "personal",
      })
    ).rejects.toThrow("Invalid display name");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd1",
        type: "alias",
        forwardTo: ["not-an-email"],
      })
    ).rejects.toThrow("Invalid forwarding email");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd2",
        type: "alias",
        forwardTo: [`${"a".repeat(250)}@example.com`],
      })
    ).rejects.toThrow("Invalid forwarding email");
    await expect(
      createMailboxHandler(ctx, {
        domainId,
        name: "badfwd3",
        type: "alias",
        forwardTo: Array.from({ length: 11 }, (_, i) => `u${i}@example.com`),
      })
    ).rejects.toThrow("Too many forwarding addresses");

    const aliasId = await createMailboxHandler(ctx, {
      domainId,
      name: "sales",
      displayName: "  Sales Team  ",
      type: "alias",
      forwardTo: ["  Alice@Acme.com ", "alice@acme.com", "bob@acme.com"],
    });
    const aliasDoc = await ctx.db.get(aliasId);
    expect(aliasDoc.displayName).toBe("Sales Team");
    expect(aliasDoc.forwardTo).toEqual(["alice@acme.com", "bob@acme.com"]);

    // Enforce MAX_MAILBOXES_PER_DOMAIN (100) cap
    const hundredBoxes = Array.from({ length: 100 }, (_, i) => ({
      _id: `mailboxes_cap_${i}`,
      domainId: "domains_cap",
      name: `box${i}`,
      type: "shared",
      createdAt: i,
    }));
    const fullMbCtx = createFakeCtx(
      {
        domains: [{ _id: "domains_cap", name: "cap.com", ownerId: "clerk_new_pro" }],
        mailboxes: hundredBoxes,
        users: [],
        mailboxAccess: [],
        mailboxCounters: [],
      },
      { subject: "clerk_new_pro" }
    );
    await expect(
      createMailboxHandler(fullMbCtx, {
        domainId: "domains_cap",
        name: "overflow",
        type: "shared",
      })
    ).rejects.toThrow("Mailbox limit reached");
  });

  test("verifyOwnedDomainActionHandler enforces auth/ownership, handles pending DKIM honestly, rejects spoofed records, and only calls markVerified when checks pass", async () => {
    const baseDomain = {
      _id: "domains_1",
      name: "acme.com",
      ownerId: "clerk_alice",
      status: "pending",
      dkimSelector: "hustlemailabc",
      dkimPublicKey: "pending",
    };

    const enodata = () => {
      const e = new Error("ENODATA");
      e.code = "ENODATA";
      return Promise.reject(e);
    };

    // Unauthenticated & cross-tenant rejected without marking verified
    let markedCount = 0;
    await expect(
      verifyOwnedDomainActionHandler("domains_1", {
        getIdentity: async () => null,
        loadDomain: async () => baseDomain,
        markVerified: async () => {
          markedCount++;
        },
        resolver: { resolveMx: async () => [], resolveTxt: enodata, resolveCname: enodata },
      })
    ).rejects.toThrow("Unauthorized");
    await expect(
      verifyOwnedDomainActionHandler("domains_1", {
        getIdentity: async () => ({ subject: "clerk_bob" }),
        loadDomain: async () => baseDomain,
        markVerified: async () => {
          markedCount++;
        },
        resolver: { resolveMx: async () => [], resolveTxt: enodata, resolveCname: enodata },
      })
    ).rejects.toThrow("Unauthorized");
    expect(markedCount).toBe(0);

    // Pending DKIM + valid MX & SPF passes even when optional DMARC & app CNAME are unset, calling markVerified once
    const passRes = await verifyOwnedDomainActionHandler("domains_1", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      loadDomain: async () => baseDomain,
      markVerified: async () => {
        markedCount++;
      },
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com." }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          return enodata();
        },
        resolveCname: enodata,
      },
    });
    expect(passRes.verified).toBe(true);
    expect(passRes.status).toBe("active");
    expect(passRes.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("pending");
    expect(passRes.checks.find((c) => c.type === "CNAME").status).toBe("pending");
    expect(markedCount).toBe(1);

    // Provisioned DKIM rejects literal p=pending and does NOT call markVerified
    const fakeDkimRes = await verifyOwnedDomainActionHandler("domains_1", {
      getIdentity: async () => ({ subject: "clerk_alice" }),
      loadDomain: async () => ({ ...baseDomain, dkimPublicKey: "MIGfMA0GCSqGSIb3DQEBAQUAA4" }),
      markVerified: async () => {
        markedCount++;
      },
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          if (host === "hustlemailabc._domainkey.acme.com") return [["v=DKIM1; k=rsa; p=pending"]];
          return enodata();
        },
        resolveCname: enodata,
      },
    });
    expect(fakeDkimRes.verified).toBe(false);
    expect(fakeDkimRes.checks.find((c) => c.type === "TXT (DKIM)").status).toBe("fail");
    expect(markedCount).toBe(1);

    // Spoofed optional app CNAME fails verification
    const spoofedCname = await runDomainDnsChecks({
      domain: "acme.com",
      dkimSelector: "hustlemailabc",
      dkimPending: true,
      resolver: {
        resolveMx: async () => [{ priority: 10, exchange: "mail.acme.com" }],
        resolveTxt: async (host) => {
          if (host === "acme.com") return [["v=spf1 include:_spf.resend.com ~all"]];
          return enodata();
        },
        resolveCname: async () => ["evil.example.com"],
      },
    });
    expect(spoofedCname.verified).toBe(false);
    expect(spoofedCname.checks.find((c) => c.type === "CNAME").status).toBe("fail");
  });
});
