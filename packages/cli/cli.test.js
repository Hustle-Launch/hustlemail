import { describe, expect, test } from "bun:test";
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync,
} from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { generateExampleConfig } from "@hustlemail/config";
import {
  CANONICAL_DKIM_HOST,
  CANONICAL_DKIM_PLACEHOLDER,
  CANONICAL_DKIM_SELECTORS,
  CANONICAL_DMARC_HOST,
  CANONICAL_INBOUND_MX_HOST,
  CANONICAL_MX_PRIORITY,
  CANONICAL_RESEND_SEND_MX_HOST,
  CANONICAL_RESEND_SEND_SPF_VALUE,
  CANONICAL_ROOT_SPF_VALUE,
  CANONICAL_WEBMAIL_CNAME_TARGET,
  CANONICAL_WEBMAIL_SUBDOMAIN_LABEL,
  DEFAULT_CLOUDFLARE_TIMEOUT_MS,
  DEFAULT_SUBPROCESS_MAX_BUFFER,
  DEFAULT_SUBPROCESS_TIMEOUT_MS,
  MAX_MAIL_CONFIG_BYTES,
  NPM_INSTALL_TIMEOUT_MS,
  appendSecretToEnvFile,
  buildCanonicalDnsRecords,
  buildCanonicalEmailDnsRecords,
  buildCloudflareAuthHeaders,
  buildDmarcRecordValue,
  buildWebmailCnameRecord,
  createCloudflareRecord,
  extractDomainFromMailConfig,
  findDmarcRecords,
  findResendDomain,
  findSpfRecords,
  getCloudflareZoneId,
  hasAuthorizedSpfInclude,
  installResendCli,
  isCiEnvironment,
  isEnvFileGitignored,
  isNonInteractive,
  isValidDkimTxtRecord,
  isValidDmarcTxtRecord,
  joinTxtRecords,
  loadAndValidateMailConfig,
  parseAndValidateMailConfigSource,
  parseResendDomainDetail,
  parseResendDomainList,
  parseStaticMailConfigSource,
  redactSecrets,
  resolveCloudflareAuth,
  runResendCli,
  sanitizeTerminalText,
  validateCloudflareZoneId,
  validateDisplayName,
  validateDkimRecordValue,
  validateDnsProvider,
  validateDomainName,
  validateEmailAddress,
  validateMailboxLocalPart,
  validateProviderOption,
  validateResendApiKey,
  validateResendDomainId,
  validateSubdomainHost,
  writeMailConfigFileSafe,
} from "./src/helpers";

const CLI_ROOT = import.meta.dir;
const CLI_SRC_DIR = join(CLI_ROOT, "src");

// Synthetic runtime fixture builders (zero high-entropy secret literals in source)
const makeSyntheticLegacyKey = () => "a".repeat(37);
const makeSyntheticResendKey = (tag) => ["re", tag, "00000000"].join("_");
const makeSyntheticCfToken = (tag) => ["cf", tag, "0000000000"].join("_");

function collectTsFiles(dir) {
  const files = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectTsFiles(full));
    } else if (/\.tsx?$/.test(entry.name) && !entry.name.includes(".test.")) {
      files.push(full);
    }
  }
  return files;
}

function stripCommentsUrlSafe(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:])\/\/.*$/gm, "$1");
}

describe("@hustlemail/cli source-code security regression guards", () => {
  test("packages/cli/src/** contains 0 execSync, 0 exec(), 0 shell:true, 0 curl subprocesses, and 0 stale hints", () => {
    const files = collectTsFiles(CLI_SRC_DIR);
    expect(files.length).toBeGreaterThanOrEqual(2);

    let combinedRaw = "";
    let combinedCode = "";
    for (const file of files) {
      const raw = readFileSync(file, "utf8");
      const code = stripCommentsUrlSafe(raw);
      combinedRaw += `\n${raw}`;
      combinedCode += `\n${code}`;

      expect(code).not.toMatch(/\bexecSync\b/);
      expect(code).not.toMatch(/\bexec\s*\(/);
      expect(code).not.toMatch(/\bshell\s*:\s*true\b/);
      expect(code).not.toMatch(/\bcurl\b/i);
      expect(code).not.toMatch(/\beval\s*\(/);
      expect(code).not.toMatch(/\bnew\s+Function\b/);
      expect(code).not.toMatch(/(?<!\w)Function\s*\(/);
      expect(code).not.toMatch(/from\s+["'](?:node:)?vm["']/);
      expect(code).not.toMatch(/require\s*\(\s*["'](?:node:)?vm["']\s*\)/);
      expect(code).not.toMatch(/\bimport\s*\(/);
      expect(raw).not.toContain("hustlemail verify");
      expect(raw).not.toContain("--skip-resend");
      expect(raw).not.toContain("hustlemail.app");
    }

    expect(combinedCode).toContain("execFileSync");
    expect(combinedCode).toContain("AbortSignal.timeout");
    expect(combinedCode).toContain('redirect: "error"');
    expect(combinedCode).toContain("p.password(");
    expect(combinedCode).toContain("parseMailConfig");
    expect(combinedRaw).toContain("hustlemail test ");

    // packages/cli/src/index.ts must consume single-source DNS builders & loadAndValidateMailConfig
    const indexRaw = readFileSync(join(CLI_SRC_DIR, "index.ts"), "utf8");
    const indexCode = stripCommentsUrlSafe(indexRaw);
    expect(indexCode).not.toContain("v=spf1");
    expect(indexCode).not.toContain("v=DMARC1");
    expect(indexCode).not.toContain("inbound-smtp.us-east-1.amazonaws.com");
    expect(indexCode).not.toContain("feedback-smtp.us-east-1.amazonses.com");
    expect(indexCode).not.toContain("extractDomainFromMailConfig");
    expect(indexCode).toContain("loadAndValidateMailConfig");
    expect(indexCode).toContain("buildCanonicalDnsRecords");
    expect(indexCode).toContain("buildCanonicalEmailDnsRecords");
    expect(indexCode).toContain("buildWebmailCnameRecord");
    expect(indexCode).toContain("CANONICAL_ROOT_SPF_VALUE");
  });

  test("preserves all 8 shipped Commander leaf commands and 3 options in packages/cli/src/index.ts", () => {
    const indexSrc = readFileSync(join(CLI_SRC_DIR, "index.ts"), "utf8");
    const indexCode = stripCommentsUrlSafe(indexSrc);

    const topCommands = [
      ...indexCode.matchAll(/\bprogram\s*\.\s*command\s*\(\s*["']([^"']+)["']\s*\)/g),
    ].map((m) => m[1]);
    const userSubCommands = [
      ...indexCode.matchAll(/\busers\s*\.\s*command\s*\(\s*["']([^"']+)["']\s*\)/g),
    ].map((m) => `users ${m[1]}`);

    const leafCommands = [
      ...topCommands.filter((sig) => sig !== "users"),
      ...userSubCommands,
    ].sort();

    expect(leafCommands).toEqual([
      "deploy",
      "dns",
      "logs",
      "setup [domain]",
      "status",
      "test <domain>",
      "users add <email>",
      "users list",
    ]);

    const options = [
      ...indexCode.matchAll(/\.option\s*\(\s*["']([^"']+)["']/g),
    ]
      .map((m) => m[1])
      .sort();
    expect(options).toEqual([
      "--provider <provider>",
      "-f, --follow",
      "-n, --name <name>",
    ]);
  });
});

describe("CI & non-interactive environment detection", () => {
  test("handles CI=false and CI=0 accurately without false positives", () => {
    expect(isCiEnvironment({})).toBe(false);
    expect(isCiEnvironment({ CI: "" })).toBe(false);
    expect(isCiEnvironment({ CI: "   " })).toBe(false);
    expect(isCiEnvironment({ CI: "false" })).toBe(false);
    expect(isCiEnvironment({ CI: "FALSE" })).toBe(false);
    expect(isCiEnvironment({ CI: "0" })).toBe(false);
    expect(isCiEnvironment({ CI: "true" })).toBe(true);
    expect(isCiEnvironment({ CI: "1" })).toBe(true);
    expect(isNonInteractive({ CI: "false" }, true)).toBe(false);
    expect(isNonInteractive({ CI: "true" }, true)).toBe(true);
    expect(isNonInteractive({ CI: "false" }, false)).toBe(true);
  });
});

describe("Cloudflare auth resolver & header builder", () => {
  test("prefers scoped CLOUDFLARE_API_TOKEN (and CF_API_TOKEN) Bearer auth over legacy Global API Key", () => {
    const tokenVal = makeSyntheticCfToken("scoped");
    const legacyKey = makeSyntheticLegacyKey();

    const res = resolveCloudflareAuth({
      CLOUDFLARE_API_TOKEN: tokenVal,
      CLOUDFLARE_EMAIL: "ops@example.com",
      CLOUDFLARE_GLOBAL_API_KEY: legacyKey,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.auth).toEqual({ mode: "token", apiToken: tokenVal });
      const headers = buildCloudflareAuthHeaders(res.auth);
      expect(headers.Authorization).toBe(`Bearer ${tokenVal}`);
      expect(headers["Content-Type"]).toBe("application/json");
      expect(headers["X-Auth-Email"]).toBeUndefined();
      expect(headers["X-Auth-Key"]).toBeUndefined();
    }

    const aliasToken = makeSyntheticCfToken("alias");
    const aliasRes = resolveCloudflareAuth({
      CF_API_TOKEN: `  ${aliasToken}  `,
    });
    expect(aliasRes.ok).toBe(true);
    if (aliasRes.ok) {
      expect(aliasRes.auth.mode).toBe("token");
      expect(buildCloudflareAuthHeaders(aliasRes.auth).Authorization).toBe(
        `Bearer ${aliasToken}`
      );
    }
  });

  test("falls back cleanly to legacy X-Auth-Email + X-Auth-Key when token is absent or whitespace-only", () => {
    const legacyKey = makeSyntheticLegacyKey();
    const res = resolveCloudflareAuth({
      CLOUDFLARE_API_TOKEN: "   ",
      CF_EMAIL: "ops+cf@example.com",
      CF_API_KEY: legacyKey,
    });
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.auth).toEqual({
        mode: "legacy_global_key",
        email: "ops+cf@example.com",
        apiKey: legacyKey,
      });
      const headers = buildCloudflareAuthHeaders(res.auth);
      expect(headers["X-Auth-Email"]).toBe("ops+cf@example.com");
      expect(headers["X-Auth-Key"]).toBe(legacyKey);
      expect(headers.Authorization).toBeUndefined();
    }
  });

  test("fails cleanly with non-secret error on missing credentials or CR/LF header injection", () => {
    const missing = resolveCloudflareAuth({});
    expect(missing.ok).toBe(false);
    if (!missing.ok) {
      expect(missing.error).toContain("CLOUDFLARE_API_TOKEN");
    }

    const badToken = resolveCloudflareAuth({
      CLOUDFLARE_API_TOKEN: "cf_token_1234\r\nX-Evil: injected",
    });
    expect(badToken.ok).toBe(false);
    if (!badToken.ok) {
      expect(badToken.error).not.toContain("cf_token_1234");
    }

    expect(() =>
      buildCloudflareAuthHeaders({
        mode: "token",
        apiToken: "token_with_newline\nX-Injected: 1",
      })
    ).toThrow();
    expect(() =>
      buildCloudflareAuthHeaders({
        mode: "legacy_global_key",
        email: "ops@example.com\r\nBcc: evil@example.org",
        apiKey: makeSyntheticLegacyKey(),
      })
    ).toThrow();
  });
});

describe("Cloudflare native fetch client (offline mocked fetch)", () => {
  test("getCloudflareZoneId uses URLSearchParams, Bearer header, redirect:error, AbortSignal, and exact zone match", async () => {
    const calls = [];
    const mockFetch = async (url, init) => {
      calls.push({ url, init });
      return new Response(
        JSON.stringify({
          success: true,
          result: [
            { id: "wrongzoneid00000000000000000000", name: "sub.example.com" },
            { id: "0123456789abcdef0123456789abcdef", name: "example.com" },
          ],
        }),
        { status: 200, headers: { "Content-Type": "application/json" } }
      );
    };

    const res = await getCloudflareZoneId(
      "Example.COM",
      { mode: "token", apiToken: "cf_secret_token_999999999" },
      { fetchImpl: mockFetch, timeoutMs: DEFAULT_CLOUDFLARE_TIMEOUT_MS }
    );
    expect(res).toEqual({
      success: true,
      zoneId: "0123456789abcdef0123456789abcdef",
    });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe(
      "https://api.cloudflare.com/client/v4/zones?name=example.com"
    );
    expect(calls[0].init.method).toBe("GET");
    expect(calls[0].init.redirect).toBe("error");
    expect(calls[0].init.signal).toBeDefined();
    expect(calls[0].init.headers.Authorization).toBe(
      "Bearer cf_secret_token_999999999"
    );
    expect(calls[0].init.headers["X-Auth-Key"]).toBeUndefined();
  });

  test("handles HTTP 502 non-JSON, AbortError timeout, auth errors, duplicate codes 81057/81058, and pre-fetch validation", async () => {
    let fetchCalls = 0;
    const countingFetch = async () => {
      fetchCalls++;
      return new Response("<html>502 Bad Gateway</html>", { status: 502 });
    };

    // Pre-fetch validation prevents any network call on bad domain / zoneId / placeholder DKIM
    const badDom = await getCloudflareZoneId(
      "example.com;id",
      { mode: "token", apiToken: "cf_secret_token_999999999" },
      { fetchImpl: countingFetch }
    );
    expect(badDom.success).toBe(false);
    expect(fetchCalls).toBe(0);

    const badZone = await createCloudflareRecord(
      "../zones",
      { mode: "token", apiToken: "cf_secret_token_999999999" },
      { type: "TXT", name: "@", content: "v=spf1 ~all" },
      { fetchImpl: countingFetch }
    );
    expect(badZone.success).toBe(false);
    expect(fetchCalls).toBe(0);

    const placeholderDkim = await createCloudflareRecord(
      "0123456789abcdef0123456789abcdef",
      { mode: "token", apiToken: "cf_secret_token_999999999" },
      {
        type: "TXT",
        name: "resend._domainkey",
        content: "(get from Resend dashboard)",
      },
      { fetchImpl: countingFetch }
    );
    expect(placeholderDkim.success).toBe(false);
    expect(fetchCalls).toBe(0);

    // Non-JSON 502 handled cleanly
    const badGateway = await getCloudflareZoneId(
      "example.com",
      { mode: "token", apiToken: "cf_secret_token_999999999" },
      { fetchImpl: countingFetch }
    );
    expect(badGateway.success).toBe(false);
    expect(badGateway.error).toContain("502");
    expect(fetchCalls).toBe(1);

    // Thrown timeout / network error with secret leaked inside message is redacted
    const secretTok = "cf_super_secret_token_xyz123";
    const timeoutRes = await getCloudflareZoneId(
      "example.com",
      { mode: "token", apiToken: secretTok },
      {
        fetchImpl: async () => {
          const err = new Error(`AbortError while sending Authorization: Bearer ${secretTok}`);
          err.name = "AbortError";
          throw err;
        },
      }
    );
    expect(timeoutRes.success).toBe(false);
    expect(timeoutRes.error).not.toContain(secretTok);
    expect(timeoutRes.error).toContain("[REDACTED]");

    // Duplicate record code 81057 / 81058 sets alreadyExists: true
    for (const code of [81057, 81058]) {
      const dupRes = await createCloudflareRecord(
        "0123456789abcdef0123456789abcdef",
        { mode: "token", apiToken: secretTok },
        {
          type: "CNAME",
          name: "mail",
          content: CANONICAL_WEBMAIL_CNAME_TARGET,
          proxied: false,
        },
        {
          fetchImpl: async () =>
            new Response(
              JSON.stringify({
                success: false,
                errors: [{ code, message: "Record already exists." }],
              }),
              { status: 400 }
            ),
        }
      );
      expect(dupRes.success).toBe(false);
      expect(dupRes.alreadyExists).toBe(true);
      expect(dupRes.errorCode).toBe(code);
    }

    // Conflict code 81053 (A/AAAA/CNAME collision) sets conflict: true
    const conflictRes = await createCloudflareRecord(
      "0123456789abcdef0123456789abcdef",
      { mode: "token", apiToken: secretTok },
      {
        type: "CNAME",
        name: "mail",
        content: CANONICAL_WEBMAIL_CNAME_TARGET,
        proxied: false,
      },
      {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              success: false,
              errors: [{ code: 81053, message: "An A, AAAA, or CNAME record with that host already exists." }],
            }),
            { status: 400 }
          ),
      }
    );
    expect(conflictRes.success).toBe(false);
    expect(conflictRes.conflict).toBe(true);
    expect(conflictRes.alreadyExists).toBe(false);
    expect(conflictRes.errorCode).toBe(81053);

    // HTTP 401 returns non-secret auth hint
    const authFail = await getCloudflareZoneId(
      "example.com",
      { mode: "token", apiToken: secretTok },
      {
        fetchImpl: async () =>
          new Response(
            JSON.stringify({
              success: false,
              errors: [{ code: 10000, message: "Authentication error" }],
            }),
            { status: 401 }
          ),
      }
    );
    expect(authFail.success).toBe(false);
    expect(authFail.error).toContain("Zone:Read + DNS:Edit");
    expect(authFail.error).not.toContain(secretTok);
  });
});

describe("strict input validators & mail.config.ts extraction", () => {
  test("validates domains, subdomains, mailboxes, emails, IDs, providers, keys, DKIM, and config extraction", () => {
    // Valid RFC-2606 & punycode domains
    for (const ok of [
      "example.com",
      "mail.example.com",
      "acme-studio.example",
      "sub.a-b.example.org",
      "example.xn--p1ai",
    ]) {
      const res = validateDomainName(ok);
      expect(res.valid).toBe(true);
    }

    // Malicious & invalid domains
    for (const bad of [
      "",
      "localhost",
      "example.com;id",
      "`whoami`.example.com",
      "$(id).example.com",
      "example.com|cat",
      "example.com&true",
      '"example.com"',
      "'example.com'",
      "example.com\nfoo",
      "example.com\rfoo",
      "example.com foo",
      "../example.com",
      "a..b.com",
      "-bad.example.com",
      "bad-.example.com",
      ".example.com",
      "example.com.",
      "example.123",
    ]) {
      expect(validateDomainName(bad).valid).toBe(false);
    }

    // Subdomains
    expect(validateSubdomainHost("mail.example.com", "example.com")).toEqual({
      valid: true,
      value: { normalized: "mail.example.com", recordName: "mail" },
    });
    expect(validateSubdomainHost("webmail", "example.com")).toEqual({
      valid: true,
      value: { normalized: "webmail.example.com", recordName: "webmail" },
    });
    expect(validateSubdomainHost("app.mail.example.com", "example.com")).toEqual({
      valid: true,
      value: { normalized: "app.mail.example.com", recordName: "app.mail" },
    });
    for (const badSub of [
      "example.com",
      "@",
      "mail.evil.com",
      "a.b",
      "*.example.com",
      "mail.example.com;id",
      "mail\n.example.com",
      "-mail.example.com",
    ]) {
      expect(validateSubdomainHost(badSub, "example.com").valid).toBe(false);
    }

    // Mailbox local parts & emails
    expect(validateMailboxLocalPart("hello").valid).toBe(true);
    expect(validateMailboxLocalPart("ops+alerts").valid).toBe(true);
    expect(validateMailboxLocalPart("a").valid).toBe(true);
    for (const badBox of [
      "",
      "-flag",
      ".hidden",
      "trail.",
      "a..b",
      "ops;id",
      "ops@example.com",
      "ops\nhello",
      "ops hello",
    ]) {
      expect(validateMailboxLocalPart(badBox).valid).toBe(false);
    }

    expect(validateEmailAddress("ops@example.com").valid).toBe(true);
    expect(validateEmailAddress("ops+cf@acme-studio.example").valid).toBe(true);
    expect(validateEmailAddress("ops@example.com;id").valid).toBe(false);
    expect(validateEmailAddress("ops\n@example.com").valid).toBe(false);

    // Resend IDs & CF Zone IDs
    expect(validateResendDomainId("dom_1234-abcDEF").valid).toBe(true);
    expect(
      validateCloudflareZoneId("0123456789abcdef0123456789abcdef").valid
    ).toBe(true);
    for (const badId of [
      "",
      "--help",
      "-v",
      "../zones",
      "id;rm -rf /",
      "id\nfoo",
      "id space",
    ]) {
      expect(validateResendDomainId(badId).valid).toBe(false);
      expect(validateCloudflareZoneId(badId).valid).toBe(false);
    }

    // DNS provider, Resend key, DKIM, display name, provider option
    expect(validateDnsProvider("Cloudflare")).toEqual({
      valid: true,
      value: "cloudflare",
    });
    expect(validateDnsProvider("cloudflare;id").valid).toBe(false);
    expect(validateResendApiKey("re_test_12345678").valid).toBe(true);
    expect(validateResendApiKey("re_test_1234\nINJECT=1").valid).toBe(false);
    expect(validateResendApiKey("bad_prefix_12345").valid).toBe(false);
    expect(validateDkimRecordValue("v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG").valid).toBe(
      true
    );
    expect(validateDkimRecordValue("(get from Resend dashboard)").valid).toBe(
      false
    );
    expect(validateDisplayName("Operations Lead").valid).toBe(true);
    expect(validateDisplayName("Ops\x1b[31mEvil").valid).toBe(false);
    expect(validateProviderOption("Resend")).toEqual({
      valid: true,
      value: "resend",
    });
    expect(validateProviderOption("resend;id").valid).toBe(false);

    // Comment-stripped mail.config.ts domain extraction
    const cfg = `
      // domain: "evil.example.org"
      /* domain: "commented.example.org" */
      const url = "https://mail.hustlelaunch.com";
      export default { domain: "example.com" };
    `;
    expect(extractDomainFromMailConfig(cfg)).toEqual({
      valid: true,
      value: "example.com",
    });
    expect(
      extractDomainFromMailConfig(`export default { domain: "example.com;id" };`)
        .valid
    ).toBe(false);
  });
});

describe("safe execFileSync subprocess wrappers & Resend JSON parsers", () => {
  test("runResendCli passes RESEND_API_KEY only via env, strips CF secrets, never sets shell, and redacts thrown buffers", () => {
    const prevKey = process.env.RESEND_API_KEY;
    const prevCf = process.env.CLOUDFLARE_API_TOKEN;
    process.env.CLOUDFLARE_API_TOKEN = makeSyntheticCfToken("parent");

    try {
      const captured = [];
      const key = makeSyntheticResendKey("unit");
      const out = runResendCli(["domains", "list", "--json"], key, {
        execFileSyncImpl: (bin, args, opts) => {
          captured.push({ bin, args, opts });
          return '[{"id":"dom_1","name":"example.com","status":"verified"}]';
        },
      });

      expect(out).toContain("example.com");
      expect(captured).toHaveLength(1);
      expect(captured[0].bin).toBe("resend");
      expect(captured[0].args).toEqual(["domains", "list", "--json"]);
      expect(captured[0].args.join(" ")).not.toContain(key);
      expect(captured[0].opts.shell).toBeUndefined();
      expect(captured[0].opts.stdio).toBe("pipe");
      expect(captured[0].opts.timeout).toBe(DEFAULT_SUBPROCESS_TIMEOUT_MS);
      expect(captured[0].opts.maxBuffer).toBe(DEFAULT_SUBPROCESS_MAX_BUFFER);
      expect(captured[0].opts.env.RESEND_API_KEY).toBe(key);
      expect(captured[0].opts.env.CLOUDFLARE_API_TOKEN).toBeUndefined();
      // Never mutates parent process.env
      expect(process.env.RESEND_API_KEY).toBe(prevKey);

      // Omitting apiKey deletes RESEND_API_KEY from child env (never sets "undefined")
      const versionCalls = [];
      runResendCli(["--version"], undefined, {
        execFileSyncImpl: (bin, args, opts) => {
          versionCalls.push({ bin, args, opts });
          return "1.0.0";
        },
      });
      expect(versionCalls[0].opts.env.RESEND_API_KEY).toBeUndefined();

      // installResendCli strips ALL secrets including RESEND_API_KEY
      const installCalls = [];
      installResendCli({
        execFileSyncImpl: (bin, args, opts) => {
          installCalls.push({ bin, args, opts });
          return "installed";
        },
      });
      expect(installCalls[0].bin).toBe("npm");
      expect(installCalls[0].args).toEqual(["install", "-g", "resend"]);
      expect(installCalls[0].opts.timeout).toBe(NPM_INSTALL_TIMEOUT_MS);
      expect(installCalls[0].opts.env.RESEND_API_KEY).toBeUndefined();
      expect(installCalls[0].opts.env.CLOUDFLARE_API_TOKEN).toBeUndefined();

      // Thrown error with Buffer stderr/stdout containing key is redacted
      expect(() =>
        runResendCli(["domains", "list", "--json"], key, {
          execFileSyncImpl: () => {
            const err = new Error(`Command failed with ${key}`);
            err.stderr = Buffer.from(`RESEND_API_KEY=${key} plan includes 1 domain`);
            err.stdout = Buffer.from(`{"token":"${key}"}`);
            throw err;
          },
        })
      ).toThrow(/plan includes 1 domain/);

      try {
        runResendCli(["domains", "list", "--json"], key, {
          execFileSyncImpl: () => {
            const err = new Error(`Command failed with ${key}`);
            err.stderr = Buffer.from(`RESEND_API_KEY=${key} unauthorized`);
            throw err;
          },
        });
      } catch (caught) {
        expect(caught.message).not.toContain(key);
        expect(caught.message).toContain("[REDACTED]");
      }
    } finally {
      if (prevCf === undefined) delete process.env.CLOUDFLARE_API_TOKEN;
      else process.env.CLOUDFLARE_API_TOKEN = prevCf;
    }
  });

  test("Resend JSON parsers handle flat, nested data, null, and case-insensitive domain lookup", () => {
    expect(
      parseResendDomainList('[{"id":"d1","name":"Example.COM","status":"verified"}]')
    ).toHaveLength(1);
    expect(
      parseResendDomainList(
        '{"data":{"data":[{"id":"d2","name":"acme-studio.example","status":"pending"}]}}'
      )
    ).toEqual([{ id: "d2", name: "acme-studio.example", status: "pending" }]);
    expect(parseResendDomainList("null")).toEqual([]);
    expect(parseResendDomainList("not json")).toEqual([]);

    const list = parseResendDomainList(
      '{"data":[{"id":"d1","name":"Example.COM","status":"verified"}]}'
    );
    expect(findResendDomain(list, "example.com")?.id).toBe("d1");

    expect(
      parseResendDomainDetail(
        JSON.stringify({
          data: {
            id: "dom_99",
            records: [{ record: "DKIM", value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN" }],
          },
        })
      )
    ).toEqual({
      id: "dom_99",
      dkimValue: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN",
      errorMessage: undefined,
    });
  });
});

describe("secret redaction & terminal sanitization", () => {
  test("scrubs explicit secrets (including regex metachars & URL-encoded forms), Bearer, X-Auth-Key, JSON, re_, and 37-hex keys", () => {
    const weirdSecret = ["sec", "+$[a/b]?=", "000000"].join("");
    const cfGlobal = makeSyntheticLegacyKey();
    const resendKey = makeSyntheticResendKey("redact");
    const cfTokenSample = makeSyntheticCfToken("json");
    const sample = [
      `first=${weirdSecret}`,
      `second=${weirdSecret}`,
      `encoded=${encodeURIComponent(weirdSecret)}`,
      `Authorization: Bearer ${makeSyntheticCfToken("hdr")}`,
      `X-Auth-Key: ${cfGlobal}`,
      `RESEND_API_KEY=${resendKey}`,
      `{"CLOUDFLARE_API_TOKEN":"${cfTokenSample}"}`,
      `tiny=abc`,
    ].join(" ");

    const cleaned = redactSecrets(sample, [weirdSecret, "", "abc"]);
    expect(cleaned).not.toContain(weirdSecret);
    expect(cleaned).not.toContain(encodeURIComponent(weirdSecret));
    expect(cleaned).not.toContain(makeSyntheticCfToken("hdr"));
    expect(cleaned).not.toContain(cfGlobal);
    expect(cleaned).not.toContain(resendKey);
    expect(cleaned).not.toContain(cfTokenSample);
    expect(cleaned).toContain("tiny=abc");

    expect(sanitizeTerminalText("ok\u001b[31mred\u001b[0m\u202e\n")).toBe("okred");
  });
});

describe("hardened .env writer & .gitignore detector", () => {
  test("rejects newline injection and symlinks, enforces 0o600 on new & existing files, avoids duplicates, and parses .gitignore accurately", () => {
    const dir = mkdtempSync(join(tmpdir(), "hustlemail-cli-test-"));
    try {
      // 1. Newline / CR / NUL injection rejected before creating .env
      for (const badVal of [
        "re_good\nEVIL=1",
        "re_good\rEVIL=1",
        "re_good\u0000evil",
      ]) {
        expect(() =>
          appendSecretToEnvFile(dir, "RESEND_API_KEY", badVal)
        ).toThrow();
      }

      // 2. Creates new .env with mode 0o600 and gitignored: false when no .gitignore exists
      const safeKey1 = makeSyntheticResendKey("safe");
      const first = appendSecretToEnvFile(dir, "RESEND_API_KEY", safeKey1);
      expect(first.written).toBe(true);
      expect(first.alreadyPresent).toBe(false);
      expect(first.gitignored).toBe(false);
      expect(statSync(first.envPath).mode & 0o777).toBe(0o600);
      expect(readFileSync(first.envPath, "utf8")).toBe(
        `RESEND_API_KEY="${safeKey1}"\n`
      );

      // 3. Anchored duplicate check skips when already set
      const dup = appendSecretToEnvFile(
        dir,
        "RESEND_API_KEY",
        makeSyntheticResendKey("other")
      );
      expect(dup.written).toBe(false);
      expect(dup.alreadyPresent).toBe(true);

      // 4. Existing permissive (0o644) .env with comment line and NO trailing newline gets tightened to 0o600 and appends cleanly
      const dir2 = mkdtempSync(join(tmpdir(), "hustlemail-cli-test2-"));
      try {
        const env2 = join(dir2, ".env");
        const safeKey2 = makeSyntheticResendKey("second");
        writeFileSync(env2, "# RESEND_API_KEY=commented\nFOO=bar", {
          mode: 0o644,
        });
        chmodSync(env2, 0o644);
        const res2 = appendSecretToEnvFile(dir2, "RESEND_API_KEY", safeKey2);
        expect(res2.written).toBe(true);
        expect(statSync(env2).mode & 0o777).toBe(0o600);
        expect(readFileSync(env2, "utf8")).toBe(
          `# RESEND_API_KEY=commented\nFOO=bar\nRESEND_API_KEY="${safeKey2}"\n`
        );
      } finally {
        rmSync(dir2, { recursive: true, force: true });
      }

      // 5. Symlink .env is strictly refused
      const dirSym = mkdtempSync(join(tmpdir(), "hustlemail-cli-sym-"));
      try {
        const target = join(dirSym, "victim.txt");
        writeFileSync(target, "original\n");
        symlinkSync(target, join(dirSym, ".env"));
        expect(() =>
          appendSecretToEnvFile(
            dirSym,
            "RESEND_API_KEY",
            makeSyntheticResendKey("sym")
          )
        ).toThrow(/symlink/i);
        expect(readFileSync(target, "utf8")).toBe("original\n");
      } finally {
        rmSync(dirSym, { recursive: true, force: true });
      }

      // 6. .gitignore parsing edge cases (CRLF, comments, .env.*, negation, ancestor .git root)
      const dirGit = mkdtempSync(join(tmpdir(), "hustlemail-cli-git-"));
      try {
        mkdirSync(join(dirGit, ".git"));
        const sub = join(dirGit, "packages", "app");
        mkdirSync(sub, { recursive: true });

        writeFileSync(join(dirGit, ".gitignore"), "# .env\r\n.env.*\r\n.env.local\r\n");
        expect(isEnvFileGitignored(sub)).toBe(false);

        writeFileSync(join(dirGit, ".gitignore"), ".env\r\n");
        expect(isEnvFileGitignored(sub)).toBe(true);

        writeFileSync(join(dirGit, ".gitignore"), ".env\r\n!.env\r\n");
        expect(isEnvFileGitignored(sub)).toBe(false);

        writeFileSync(join(dirGit, ".gitignore"), ".env\r\n");
        writeFileSync(join(sub, ".gitignore"), "!.env\r\n");
        expect(isEnvFileGitignored(sub)).toBe(false);
      } finally {
        rmSync(dirGit, { recursive: true, force: true });
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("single-source canonical DNS defaults, builders, and verification helpers", () => {
  test("exports unified canonical DNS defaults and builds consistent records across setup/deploy/dns", () => {
    expect(CANONICAL_INBOUND_MX_HOST).toBe("inbound-smtp.us-east-1.amazonaws.com");
    expect(CANONICAL_RESEND_SEND_MX_HOST).toBe("feedback-smtp.us-east-1.amazonses.com");
    expect(CANONICAL_MX_PRIORITY).toBe(10);
    expect(CANONICAL_RESEND_SEND_SPF_VALUE).toBe("v=spf1 include:amazonses.com ~all");
    expect(CANONICAL_ROOT_SPF_VALUE).toBe(
      "v=spf1 include:amazonses.com include:_spf.resend.com ~all"
    );
    expect(CANONICAL_DKIM_HOST).toBe("resend._domainkey");
    expect(CANONICAL_DKIM_SELECTORS).toEqual(["resend", "hustlemail"]);
    expect(CANONICAL_DMARC_HOST).toBe("_dmarc");
    expect(CANONICAL_WEBMAIL_SUBDOMAIN_LABEL).toBe("mail");
    expect(CANONICAL_WEBMAIL_CNAME_TARGET).toBe("mail.hustlelaunch.com");

    expect(buildDmarcRecordValue("Example.COM")).toBe(
      "v=DMARC1; p=none; rua=mailto:dmarc@example.com"
    );
    expect(() => buildDmarcRecordValue("example.com;id")).toThrow();

    const all7 = buildCanonicalDnsRecords("Example.COM");
    expect(all7).toHaveLength(7);
    const email6 = buildCanonicalEmailDnsRecords("Example.COM");
    expect(email6).toHaveLength(6);

    const dkimRec = all7.find((r) => r.name === CANONICAL_DKIM_HOST);
    expect(dkimRec?.content).toBe(CANONICAL_DKIM_PLACEHOLDER);
    expect(dkimRec?.requiresLiveValue).toBe(true);

    const rootSpf = all7.find((r) => r.type === "TXT" && r.name === "@");
    expect(rootSpf?.content).toBe(CANONICAL_ROOT_SPF_VALUE);

    const sendSpf = all7.find((r) => r.type === "TXT" && r.name === "send");
    expect(sendSpf?.content).toBe(CANONICAL_RESEND_SEND_SPF_VALUE);

    const rootMx = all7.find((r) => r.type === "MX" && r.name === "@");
    expect(rootMx?.content).toBe(CANONICAL_INBOUND_MX_HOST);
    expect(rootMx?.priority).toBe(10);

    const dmarc = all7.find((r) => r.name === "_dmarc");
    expect(dmarc?.content).toBe("v=DMARC1; p=none; rua=mailto:dmarc@example.com");

    const cname = all7.find((r) => r.type === "CNAME");
    expect(cname).toEqual(buildWebmailCnameRecord("mail"));
    expect(cname?.content).toBe("mail.hustlelaunch.com");
    expect(cname?.proxied).toBe(false);

    // Live region overrides + valid live DKIM + custom webmail record name
    const custom = buildCanonicalDnsRecords("acme-studio.example", {
      dkimValue: "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A",
      sendMxHost: "feedback-smtp.eu-west-1.amazonses.com",
      sendMxPriority: 20,
      sendSpfValue: "v=spf1 include:amazonses.com ~all",
      webmailRecordName: "app",
    });
    expect(custom.find((r) => r.name === "resend._domainkey")?.content).toBe(
      "v=DKIM1; k=rsa; p=MIIBIjANBgkqhkiG9w0BAQEFAAOCAQ8A"
    );
    expect(custom.find((r) => r.type === "MX" && r.name === "send")?.content).toBe(
      "feedback-smtp.eu-west-1.amazonses.com"
    );
    expect(custom.find((r) => r.type === "MX" && r.name === "send")?.priority).toBe(20);
    expect(custom.find((r) => r.type === "CNAME")?.name).toBe("app");

    // Revoked/placeholder DKIM falls back to placeholder and never passes validation
    const revoked = buildCanonicalDnsRecords("example.com", {
      dkimValue: "v=DKIM1; k=rsa; p=",
    });
    expect(revoked.find((r) => r.name === "resend._domainkey")?.content).toBe(
      CANONICAL_DKIM_PLACEHOLDER
    );
    expect(() => buildCanonicalDnsRecords("bad domain")).toThrow();
    expect(() => buildWebmailCnameRecord("bad host")).toThrow();
  });

  test("handles multi-chunk TXT joins, anchored SPF spoof rejection, revoked DKIM rejection, anchored DMARC, and live Resend region parsing", () => {
    const joinedSpf = joinTxtRecords([
      ["v=spf1 ", "include:_spf.resend.com ~all"],
      ["other-txt"],
    ]);
    expect(findSpfRecords(joinedSpf)).toEqual(["v=spf1 include:_spf.resend.com ~all"]);
    expect(hasAuthorizedSpfInclude(joinedSpf[0])).toBe(true);

    // Valid authorized SPF includes
    expect(hasAuthorizedSpfInclude("v=spf1 include:amazonses.com include:_spf.resend.com ~all")).toBe(true);
    expect(hasAuthorizedSpfInclude("v=spf1 +include:amazonses.com ~all")).toBe(true);
    expect(hasAuthorizedSpfInclude("v=spf1 include:resend.com ~all")).toBe(true);

    // Spoofed / negated / unanchored SPF must FAIL
    for (const badSpf of [
      "v=spf1 include:_spf.resend.com.evil.com ~all",
      "v=spf1 include:amazonses.com.attacker.test ~all",
      "v=spf1 -include:amazonses.com ~all",
      "v=spf1 ~include:_spf.resend.com ~all",
      "v=spf1 include:mailgun.org ~all",
      "prefix v=spf1 include:_spf.resend.com ~all",
    ]) {
      expect(hasAuthorizedSpfInclude(badSpf)).toBe(false);
    }

    // DKIM joined multi-chunk + revoked key rejection
    const joinedDkim = joinTxtRecords([
      ["v=DKIM1; ", "k=rsa; p=MIIBIjANBgkqhkiG"],
      ["v=DKIM1; ", "k=rsa; p="],
    ]);
    expect(isValidDkimTxtRecord(joinedDkim[0])).toBe(true);
    expect(isValidDkimTxtRecord(joinedDkim[1])).toBe(false);
    expect(isValidDkimTxtRecord("p=<your-public-key> (get from Resend dashboard)")).toBe(false);
    expect(isValidDkimTxtRecord("p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN")).toBe(true);

    // DMARC joined multi-chunk + anchored policy check
    const joinedDmarc = joinTxtRecords([
      ["v=DMARC", "1; p=none; rua=mailto:dmarc@example.com"],
      ["note v=DMARC1; p=none"],
      ["v=DMARC1; p=invalid"],
    ]);
    expect(findDmarcRecords(joinedDmarc)).toEqual([
      "v=DMARC1; p=none; rua=mailto:dmarc@example.com",
      "v=DMARC1; p=invalid",
    ]);
    expect(isValidDmarcTxtRecord(joinedDmarc[0])).toBe(true);
    expect(isValidDmarcTxtRecord(joinedDmarc[1])).toBe(false);
    expect(isValidDmarcTxtRecord(joinedDmarc[2])).toBe(false);

    // parseResendDomainDetail extracts live region SPF MX/TXT alongside DKIM
    const regionDetail = parseResendDomainDetail(
      JSON.stringify({
        data: {
          id: "dom_eu1",
          records: [
            { record: "DKIM", type: "TXT", value: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN" },
            {
              record: "SPF",
              type: "MX",
              value: "feedback-smtp.eu-west-1.amazonses.com",
              priority: "10",
            },
            {
              record: "SPF",
              type: "TXT",
              value: "v=spf1 include:amazonses.com ~all",
            },
          ],
        },
      })
    );
    expect(regionDetail).toEqual({
      id: "dom_eu1",
      dkimValue: "p=MIGfMA0GCSqGSIb3DQEBAQUAA4GN",
      sendMxHost: "feedback-smtp.eu-west-1.amazonses.com",
      sendMxPriority: 10,
      sendSpfValue: "v=spf1 include:amazonses.com ~all",
      errorMessage: undefined,
    });
  });
});

describe("zero-code-execution mail.config.ts parser & @hustlemail/config parseMailConfig() loader", () => {
  test("validates generateExampleConfig(), repo root mail.config.ts, and all valid TS static export forms", () => {
    // 1. generateExampleConfig("example.com")
    const starter = parseAndValidateMailConfigSource(
      generateExampleConfig("example.com")
    );
    expect(starter.ok).toBe(true);
    if (starter.ok) {
      expect(starter.value.domain).toBe("example.com");
      expect(starter.value.boxNames).toEqual(["hello", "support", "team"]);
      expect(starter.value.boxCount).toBe(3);
      expect(starter.value.hasInlineOutboundApiKey).toBe(false);
      // parseMailConfig defaults populated
      expect(starter.value.config.spam?.model).toBe(
        "meta-llama/llama-3.2-3b-instruct:free"
      );
      expect(starter.value.config.attachments?.storageProvider).toBe("convex");
    }

    // 2. Actual repository root mail.config.ts (`export const mail = { ... }`)
    const rootConfigPath = join(CLI_ROOT, "../../mail.config.ts");
    const rootLoaded = loadAndValidateMailConfig(rootConfigPath);
    expect(rootLoaded.ok).toBe(true);
    if (rootLoaded.ok) {
      expect(rootLoaded.value.domain).toBe("t3.chat");
      expect(rootLoaded.value.boxCount).toBe(14);
    }

    // 3. Rich TS syntax: inline type imports, comments & URLs inside strings, escaped quotes,
    //    plain backticks with \${literal}, contextual `type:` keys, leading-dot float,
    //    numeric separators, trailing commas, `as const satisfies MailConfig`, BOM
    const richTs = `\uFEFFimport { defineMailConfig, type MailConfig, } from "@hustlemail/config";
import type * as Cfg from "@hustlemail/config";

const cfg: Cfg.MailConfig = defineMailConfig({
  domain: "Acme-Studio.Example", // trailing comment
  boxes: [
    "hello@acme-studio.example",
    {
      name: "support",
      displayName: "Ops \\"Lead\\" 'Team\\'s'",
      type: "shared",
      forwardTo: ["founder", "ops@example.org"],
    },
  ],
  routes: {
    support: ["support"],
    "*": ["hello"],
  },
  spam: {
    provider: "openrouter",
    threshold: .7,
  },
  attachments: {
    maxSize: 10_485_760,
    largeFileStrategy: "bounce",
    bounceMessage: \`See https://mail.hustlelaunch.com /* ok */ \\$\{static}\`,
  },
  outbound: {
    provider: "resend",
    replyTo: "support@acme-studio.example",
  },
}) as const satisfies Cfg.MailConfig;

export default cfg;
// trailing comment without newline`;

    const richRes = parseAndValidateMailConfigSource(richTs);
    expect(richRes.ok).toBe(true);
    if (richRes.ok) {
      expect(richRes.value.domain).toBe("acme-studio.example");
      expect(richRes.value.boxNames).toEqual(["hello", "support"]);
      expect(richRes.value.config.attachments?.bounceMessage).toBe(
        "See https://mail.hustlelaunch.com /* ok */ ${static}"
      );
    }

    // 4. `export const config: MailConfig = { ... }` + deprecated `mailboxes` normalization
    const namedExport = parseAndValidateMailConfigSource(`
      export const config: MailConfig = {
        domain: "example.org",
        mailboxes: ["ops", { name: "triage", type: "shared" }],
      };
    `);
    expect(namedExport.ok).toBe(true);
    if (namedExport.ok) {
      expect(namedExport.value.domain).toBe("example.org");
      expect(namedExport.value.boxNames).toEqual(["ops", "triage"]);
    }

    // 5. `const c = { ... }; export default defineMailConfig(c);`
    const constWrapped = parseAndValidateMailConfigSource(`
      const c = { domain: "example.com", boxes: ["hello"] };
      export default defineMailConfig(c);
    `);
    expect(constWrapped.ok).toBe(true);
  });

  test("fails fast on schema & semantic errors (bad domain, empty/invalid/duplicate boxes, forwardTo, spam, attachments, replyTo)", () => {
    const invalidCases = [
      // Missing domain
      `export default defineMailConfig({ boxes: ["hello"] });`,
      // Invalid domain
      `export default defineMailConfig({ domain: "example.com;id", boxes: ["hello"] });`,
      // Missing boxes/mailboxes
      `export default defineMailConfig({ domain: "example.com" });`,
      // Empty boxes
      `export default defineMailConfig({ domain: "example.com", boxes: [] });`,
      // Invalid box local-part
      `export default defineMailConfig({ domain: "example.com", boxes: ["bad;box"] });`,
      `export default defineMailConfig({ domain: "example.com", boxes: ["has space"] });`,
      // Cross-domain box email
      `export default defineMailConfig({ domain: "example.com", boxes: ["ops@other.example"] });`,
      // Duplicate boxes (case-insensitive)
      `export default defineMailConfig({ domain: "example.com", boxes: ["support", "Support"] });`,
      // Duplicate boxes (local-part vs same-domain full email)
      `export default defineMailConfig({ domain: "example.com", boxes: ["support", "support@example.com"] });`,
      // Invalid forwardTo
      `export default defineMailConfig({ domain: "example.com", boxes: [{ name: "hello", type: "alias", forwardTo: ["bad email@"] }] });`,
      // Invalid displayName with ANSI/control
      `export default defineMailConfig({ domain: "example.com", boxes: [{ name: "hello", displayName: "Ops\\u001b[31m" }] });`,
      // Invalid spam.threshold (>1 and <0)
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], spam: { threshold: 1.5 } });`,
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], spam: { threshold: -0.1 } });`,
      // Invalid users[].email
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], users: [{ email: "not-an-email", name: "Ops" }] });`,
      // Invalid outbound.replyTo & provider
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], outbound: { provider: "resend", replyTo: "bad-reply" } });`,
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], outbound: { provider: "smtp" } });`,
      // Invalid attachments.maxSize (bad string and negative number)
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], attachments: { maxSize: "huge" } });`,
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], attachments: { maxSize: -5 } });`,
    ];

    for (const src of invalidCases) {
      const res = parseAndValidateMailConfigSource(src);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("validation_error");
        expect(res.error.length).toBeGreaterThan(0);
      }
    }
  });

  test("rejects arbitrary code execution, template interpolation, prototype pollution, duplicate keys, nesting DoS, and never leaks inline apiKey", () => {
    const inlineNonReSecret = ["super", "secret", "token", "999999"].join("_");
    const inlineReSecret = makeSyntheticResendKey("inline");

    const maliciousPayloads = [
      // Leading executable statement (must NEVER execute process.exit(99))
      `process.exit(99); export default defineMailConfig({ domain: "example.com", boxes: ["hello"] });`,
      // Trailing executable statement
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"] }); process.exit(99);`,
      // Inline IIFE
      `export default defineMailConfig({ domain: (() => { process.exit(99); return "example.com"; })(), boxes: ["hello"] });`,
      // Template literal interpolation
      `export default defineMailConfig({ domain: \`\${process.exit(99)}.example.com\`, boxes: ["hello"] });`,
      // Dynamic environment reference
      `export default defineMailConfig({ domain: "example.com", boxes: ["hello"], outbound: { provider: "resend", apiKey: process.env.RESEND_API_KEY } });`,
      // Bare side-effect import
      `import "./pwn.js"; export default { domain: "example.com", boxes: ["hello"] };`,
      // Prototype pollution (plain & unicode/hex-escaped keys)
      `export default { domain: "example.com", boxes: ["hello"], "__proto__": { polluted: true } };`,
      `export default { domain: "example.com", boxes: ["hello"], "\\u005f_proto__": { polluted: true } };`,
      `export default { domain: "example.com", boxes: ["hello"], "\\x5f_proto__": { polluted: true } };`,
      `export default { domain: "example.com", boxes: ["hello"], constructor: {} };`,
      `export default { domain: "example.com", boxes: ["hello"], prototype: {} };`,
      // Duplicate object keys
      `export default { domain: "a.example.com", domain: "b.example.com", boxes: ["hello"] };`,
      // Sparse array
      `export default { domain: "example.com", boxes: [, "hello"] };`,
      // Method / shorthand
      `export default { domain: "example.com", boxes: ["hello"], hack() {} };`,
      // NUL byte & NUL escape
      `export default { domain: "example.com\u0000", boxes: ["hello"] };`,
      `export default { domain: "example.com\\u0000", boxes: ["hello"] };`,
      `export default { domain: "example.com\\x00", boxes: ["hello"] };`,
      // Nesting depth DoS (>16 levels)
      `export default { domain: "example.com", boxes: ${"[".repeat(20)}"hello"${"]".repeat(20)} };`,
      // Non-finite numeric overflow
      `export default { domain: "example.com", boxes: ["hello"], spam: { threshold: 1e309 } };`,
      // Malformed numeric suffix
      `export default { domain: "example.com", boxes: ["hello"], spam: { threshold: 123abc } };`,
      // Unterminated block comment
      `/* never closed export default { domain: "example.com", boxes: ["hello"] };`,
    ];

    for (const payload of maliciousPayloads) {
      const res = parseAndValidateMailConfigSource(payload);
      expect(res.ok).toBe(false);
      if (!res.ok) {
        expect(res.code).toBe("parse_error");
      }
    }

    // Direct parser smoke check returns null-prototype object
    const parsedObj = parseStaticMailConfigSource(
      `export default { domain: "example.com", boxes: ["hello"] };`
    );
    expect(Object.getPrototypeOf(parsedObj)).toBeNull();

    // Inline outbound.apiKey must NEVER leak on syntax errors OR Zod validation errors
    const syntaxWithSecret = parseAndValidateMailConfigSource(`
      export default defineMailConfig({
        domain: "example.com",
        boxes: ["hello"],
        outbound: { provider: "resend", apiKey: "${inlineNonReSecret}" },
        broken: @@@
      });
    `);
    expect(syntaxWithSecret.ok).toBe(false);
    if (!syntaxWithSecret.ok) {
      expect(syntaxWithSecret.error).not.toContain(inlineNonReSecret);
    }

    const zodErrWithSecret = parseAndValidateMailConfigSource(`
      export default defineMailConfig({
        domain: "example.com",
        boxes: ["hello"],
        outbound: { provider: "bad_${inlineNonReSecret}", apiKey: "${inlineNonReSecret}" },
      });
    `);
    expect(zodErrWithSecret.ok).toBe(false);
    if (!zodErrWithSecret.ok) {
      expect(zodErrWithSecret.error).not.toContain(inlineNonReSecret);
    }

    const validWithSecret = parseAndValidateMailConfigSource(`
      export default defineMailConfig({
        domain: "example.com",
        boxes: ["hello"],
        outbound: { provider: "resend", apiKey: "${inlineReSecret}" },
      });
    `);
    expect(validWithSecret.ok).toBe(true);
    if (validWithSecret.ok) {
      expect(validWithSecret.value.hasInlineOutboundApiKey).toBe(true);
    }
  });

  test("loadAndValidateMailConfig() & writeMailConfigFileSafe() enforce ENOENT, O_NOFOLLOW symlink rejection, regular-file check, and 128 KiB cap", () => {
    const dir = mkdtempSync(join(tmpdir(), "hustlemail-cfg-io-"));
    try {
      // 1. Missing file -> code: "not_found"
      const missing = loadAndValidateMailConfig(join(dir, "mail.config.ts"));
      expect(missing.ok).toBe(false);
      if (!missing.ok) expect(missing.code).toBe("not_found");

      // 2. Directory named mail.config.ts -> code: "io_error"
      const dirAsFile = join(dir, "dir-config");
      mkdirSync(dirAsFile);
      const dirRes = loadAndValidateMailConfig(dirAsFile);
      expect(dirRes.ok).toBe(false);
      if (!dirRes.ok) expect(dirRes.code).toBe("io_error");

      // 3. Symlinked mail.config.ts -> rejected on BOTH read and write
      const realTarget = join(dir, "target.ts");
      writeFileSync(realTarget, generateExampleConfig("example.com"));
      const symPath = join(dir, "sym.config.ts");
      symlinkSync(realTarget, symPath);
      const symRead = loadAndValidateMailConfig(symPath);
      expect(symRead.ok).toBe(false);
      if (!symRead.ok) {
        expect(symRead.code).toBe("io_error");
        expect(symRead.error).toMatch(/symlink/i);
      }
      expect(() => writeMailConfigFileSafe(symPath, "overwrite")).toThrow(
        /symlink/i
      );
      expect(readFileSync(realTarget, "utf8")).toContain("example.com");

      // 4. Oversized file (> 128 KiB) -> rejected before parsing
      const bigPath = join(dir, "big.config.ts");
      const padding = " ".repeat(MAX_MAIL_CONFIG_BYTES + 256);
      writeFileSync(
        bigPath,
        `${padding}export default { domain: "example.com", boxes: ["hello"] };`
      );
      const bigRes = loadAndValidateMailConfig(bigPath);
      expect(bigRes.ok).toBe(false);
      if (!bigRes.ok) {
        expect(bigRes.code).toBe("io_error");
        expect(bigRes.error).toMatch(/size limit/i);
      }

      // 5. Valid regular file written safely -> loads cleanly
      const validPath = join(dir, "mail.config.ts");
      writeMailConfigFileSafe(validPath, generateExampleConfig("example.com"));
      const loaded = loadAndValidateMailConfig(validPath);
      expect(loaded.ok).toBe(true);
      if (loaded.ok) {
        expect(loaded.value.domain).toBe("example.com");
        expect(loaded.value.boxCount).toBe(3);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("offline CLI subprocess smoke checks", () => {
  test("dns prints unified canonical SPF & mail.hustlelaunch.com, and malicious mail.config.ts exits 1 (never 99) without leaking inline apiKey", () => {
    const cliEntry = join(CLI_ROOT, "src/index.ts");
    const validDir = mkdtempSync(join(tmpdir(), "hustlemail-cli-e2e-ok-"));
    const evilDir = mkdtempSync(join(tmpdir(), "hustlemail-cli-e2e-evil-"));
    const leakSentinel = ["inline", "secret", "sentinel", "777777"].join("_");

    try {
      writeFileSync(
        join(validDir, "mail.config.ts"),
        generateExampleConfig("example.com")
      );
      const dnsRun = Bun.spawnSync(["bun", cliEntry, "dns"], {
        cwd: validDir,
        stdout: "pipe",
        stderr: "pipe",
      });
      const dnsOut = dnsRun.stdout.toString();
      expect(dnsRun.exitCode).toBe(0);
      expect(dnsOut).toContain(CANONICAL_ROOT_SPF_VALUE);
      expect(dnsOut).toContain(CANONICAL_WEBMAIL_CNAME_TARGET);
      expect(dnsOut).toContain("3 validated boxes");
      expect(dnsOut).not.toContain("hustlemail.app");

      // Malicious payload attempting process.exit(99) + inline secret
      writeFileSync(
        join(evilDir, "mail.config.ts"),
        `process.exit(99);
export default defineMailConfig({
  domain: "example.com",
  boxes: ["hello"],
  outbound: { provider: "resend", apiKey: "${leakSentinel}" },
});`
      );

      for (const args of [["dns"], ["status"], ["deploy"]]) {
        const res = Bun.spawnSync(["bun", cliEntry, ...args], {
          cwd: evilDir,
          env: {
            ...process.env,
            CI: "true",
            HUSTLEMAIL_DNS_PROVIDER: "manual",
            RESEND_API_KEY: makeSyntheticResendKey("smoke"),
          },
          stdout: "pipe",
          stderr: "pipe",
        });
        const combined = `${res.stdout.toString()}\n${res.stderr.toString()}`;
        expect(res.exitCode).toBe(1);
        expect(res.exitCode).not.toBe(99);
        expect(combined).not.toContain(leakSentinel);
      }
    } finally {
      rmSync(validDir, { recursive: true, force: true });
      rmSync(evilDir, { recursive: true, force: true });
    }
  });
});
