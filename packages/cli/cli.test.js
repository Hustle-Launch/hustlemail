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
import {
  DEFAULT_CLOUDFLARE_TIMEOUT_MS,
  DEFAULT_SUBPROCESS_MAX_BUFFER,
  DEFAULT_SUBPROCESS_TIMEOUT_MS,
  NPM_INSTALL_TIMEOUT_MS,
  appendSecretToEnvFile,
  buildCloudflareAuthHeaders,
  createCloudflareRecord,
  extractDomainFromMailConfig,
  findResendDomain,
  getCloudflareZoneId,
  installResendCli,
  isCiEnvironment,
  isEnvFileGitignored,
  isNonInteractive,
  parseResendDomainDetail,
  parseResendDomainList,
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
      expect(raw).not.toContain("hustlemail verify");
      expect(raw).not.toContain("--skip-resend");
    }

    expect(combinedCode).toContain("execFileSync");
    expect(combinedCode).toContain("AbortSignal.timeout");
    expect(combinedCode).toContain('redirect: "error"');
    expect(combinedCode).toContain("p.password(");
    expect(combinedRaw).toContain("hustlemail test ");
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
        { type: "CNAME", name: "mail", content: "hustlemail.app", proxied: false },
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
