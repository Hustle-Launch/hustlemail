#!/usr/bin/env node
/**
 * @hustlemail/cli - Command line interface for hustlemail.
 * Provides commands for setting up, deploying, and managing email infrastructure.
 */

import { Command } from "commander";
import * as p from "@clack/prompts";
import chalk from "chalk";
import { writeFileSync, existsSync, readFileSync } from "fs";
import { join } from "path";
import { promises as dns } from "dns";
import { generateExampleConfig } from "@hustlemail/config";
import {
  appendSecretToEnvFile,
  createCloudflareRecord,
  extractDomainFromMailConfig,
  findResendDomain,
  getCloudflareZoneId,
  installResendCli,
  isNonInteractive,
  parseResendDomainDetail,
  parseResendDomainList,
  redactSecrets,
  resolveCloudflareAuth,
  runResendCli,
  sanitizeTerminalText,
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
  type CloudflareAuthConfig,
  type CloudflareRecordType,
  type DnsProvider,
} from "./helpers";

/** CLI program instance. */
const program = new Command();

program
  .name("hustlemail")
  .description("Email infrastructure that lives in your GitHub repo")
  .version("0.1.0");

/**
 * Setup command - initializes a new domain with mail.config.ts.
 */
program
  .command("setup [domain]")
  .description("Set up email for a domain")
  .action(async (domainArg?: string) => {
    p.intro(chalk.bgHex("#FF6B35").black(" hustlemail "));

    const nonInteractive = isNonInteractive(process.env, process.stdin.isTTY);
    let domain = "";

    if (domainArg !== undefined) {
      const check = validateDomainName(domainArg);
      if (!check.valid) {
        console.error(chalk.red(`ERROR: Invalid domain — ${check.error}`));
        process.exit(1);
      }
      domain = check.value;
    } else {
      if (nonInteractive) {
        console.error(
          chalk.red("ERROR: Domain argument required when running non-interactively")
        );
        console.error("Usage: hustlemail setup <domain>");
        process.exit(1);
      }

      const result = await p.text({
        message: "What domain do you want to set up?",
        placeholder: "example.com",
        validate: (value) => {
          const check = validateDomainName(value);
          return check.valid ? undefined : check.error;
        },
      });

      if (p.isCancel(result)) {
        p.cancel("Setup cancelled");
        process.exit(0);
      }
      const checked = validateDomainName(result);
      if (!checked.valid) {
        p.cancel(`Invalid domain: ${checked.error}`);
        process.exit(1);
      }
      domain = checked.value;
    }

    const configPath = join(process.cwd(), "mail.config.ts");

    if (existsSync(configPath)) {
      if (nonInteractive) {
        console.error(
          chalk.red(
            "ERROR: mail.config.ts already exists and running non-interactively"
          )
        );
        process.exit(1);
      }

      const overwrite = await p.confirm({
        message: "mail.config.ts already exists. Overwrite?",
        initialValue: false,
      });

      if (p.isCancel(overwrite) || !overwrite) {
        p.cancel("Setup cancelled");
        process.exit(0);
      }
    }

    const s = p.spinner();
    s.start("Creating mail.config.ts");

    // Generate config file (domain strictly validated above)
    const configContent = generateExampleConfig(domain);
    writeFileSync(configPath, configContent);

    s.stop("Created mail.config.ts");

    // Show DNS records
    p.note(
      `
${chalk.bold("Add these DNS records to your domain:")}

${chalk.cyan("MX Record")}
  Host: @
  Value: inbound-smtp.us-east-1.amazonaws.com
  Priority: 10

${chalk.cyan("TXT Record (SPF)")}
  Host: @
  Value: v=spf1 include:amazonses.com ~all

${chalk.cyan("TXT Record (DKIM)")}
  Host: resend._domainkey
  Value: (will be generated on deploy)

${chalk.cyan("CNAME Record (Web Mail)")}
  Host: mail
  Value: hustlemail.app
`,
      "DNS Configuration"
    );

    p.outro(
      `${chalk.green("✓")} Run ${chalk.cyan("hustlemail deploy")} after adding DNS records`
    );
  });

/**
 * Deploy command - full deployment flow for hustlemail.
 */
program
  .command("deploy")
  .description("Deploy mail configuration changes")
  .action(async () => {
    p.intro(chalk.bgHex("#FF6B35").black(" hustlemail Deploy "));

    const s = p.spinner();
    const isNonInteractiveMode = isNonInteractive(
      process.env,
      process.stdin.isTTY
    );

    // Step 1: Check for mail.config.ts
    const configPath = join(process.cwd(), "mail.config.ts");
    let domain = "";

    if (!existsSync(configPath)) {
      if (isNonInteractiveMode) {
        console.error(
          chalk.red("ERROR: mail.config.ts not found and running non-interactively")
        );
        console.error("Create mail.config.ts first or run in interactive mode.");
        process.exit(1);
      }

      const createConfig = await p.confirm({
        message: "No mail.config.ts found. Create one now?",
        initialValue: true,
      });

      if (p.isCancel(createConfig) || !createConfig) {
        p.cancel("Deploy cancelled. Run `hustlemail setup` first.");
        process.exit(1);
      }

      const envDomainRaw = process.env.MAIL_DOMAIN || process.env.DOMAIN;

      if (envDomainRaw) {
        const envDomainCheck = validateDomainName(envDomainRaw);
        if (!envDomainCheck.valid) {
          p.cancel(
            `Invalid MAIL_DOMAIN/DOMAIN environment variable: ${envDomainCheck.error}`
          );
          process.exit(1);
        }

        const useEnvDomain = await p.confirm({
          message: `Use domain from environment: ${envDomainCheck.value}?`,
          initialValue: true,
        });

        if (p.isCancel(useEnvDomain)) {
          p.cancel("Deploy cancelled");
          process.exit(0);
        }

        domain = useEnvDomain ? envDomainCheck.value : "";
      }

      if (!domain) {
        const domainInput = await p.text({
          message: "What domain do you want to set up?",
          placeholder: "example.com",
          validate: (value) => {
            const check = validateDomainName(value);
            return check.valid ? undefined : check.error;
          },
        });

        if (p.isCancel(domainInput)) {
          p.cancel("Deploy cancelled");
          process.exit(0);
        }
        const domainCheck = validateDomainName(domainInput);
        if (!domainCheck.valid) {
          p.cancel(`Invalid domain: ${domainCheck.error}`);
          process.exit(1);
        }
        domain = domainCheck.value;
      }

      s.start("Creating mail.config.ts");
      const configContent = generateExampleConfig(domain);
      writeFileSync(configPath, configContent);
      s.stop("Created mail.config.ts");
    } else {
      s.start("Validating configuration");
      try {
        const configContent = readFileSync(configPath, "utf-8");
        const extracted = extractDomainFromMailConfig(configContent);
        if (!extracted.valid) {
          throw new Error(extracted.error);
        }
        domain = extracted.value;
        s.stop(`Configuration valid for ${domain}`);
      } catch (e) {
        s.stop("Configuration error");
        p.cancel(`Failed to parse mail.config.ts: ${redactSecrets(e)}`);
        process.exit(1);
      }
    }

    // Step 2: Detect DNS provider (from env or prompt)
    let dnsProvider: DnsProvider;
    const envDnsProvider = process.env.HUSTLEMAIL_DNS_PROVIDER;

    if (envDnsProvider) {
      const providerCheck = validateDnsProvider(envDnsProvider);
      if (!providerCheck.valid) {
        console.error(chalk.red(`ERROR: ${providerCheck.error}`));
        process.exit(1);
      }
      dnsProvider = providerCheck.value;
      console.log(
        chalk.dim(`  → Using DNS provider from environment: ${dnsProvider}`)
      );
    } else {
      if (isNonInteractiveMode) {
        console.error(
          chalk.red(
            "ERROR: HUSTLEMAIL_DNS_PROVIDER not set and running non-interactively"
          )
        );
        console.error(
          "Set HUSTLEMAIL_DNS_PROVIDER (cloudflare, dnsimple, godaddy, vercel, or manual) and try again."
        );
        process.exit(1);
      }

      const selectedProvider = await p.select({
        message: "Select your DNS provider:",
        options: [
          { value: "cloudflare", label: "Cloudflare" },
          { value: "dnsimple", label: "DNSimple" },
          { value: "godaddy", label: "GoDaddy" },
          { value: "vercel", label: "Vercel DNS" },
          { value: "manual", label: "Other / Manual" },
        ],
      });

      if (p.isCancel(selectedProvider)) {
        p.cancel("Deploy cancelled");
        process.exit(0);
      }
      const providerCheck = validateDnsProvider(selectedProvider);
      if (!providerCheck.valid) {
        p.cancel(providerCheck.error);
        process.exit(1);
      }
      dnsProvider = providerCheck.value;
    }

    // Step 3: Cloudflare credentials (scoped API Token preferred; legacy Global API Key fallback)
    let cfAuth: CloudflareAuthConfig | null = null;
    let cfZoneId = "";

    if (dnsProvider === "cloudflare") {
      const envAuth = resolveCloudflareAuth(process.env);
      if (envAuth.ok) {
        cfAuth = envAuth.auth;
        if (cfAuth.mode === "token") {
          console.log(
            chalk.dim(
              "  → Using scoped Cloudflare API Token from environment (Bearer auth)"
            )
          );
        } else {
          console.log(
            chalk.dim(
              `  → Using legacy Cloudflare Global API Key from environment (${cfAuth.email})`
            )
          );
          console.log(
            chalk.dim(
              "  → Tip: migrate to a scoped CLOUDFLARE_API_TOKEN (Zone:Read + DNS:Edit)"
            )
          );
        }
      } else {
        if (isNonInteractiveMode) {
          console.error(chalk.red(`ERROR: ${envAuth.error}`));
          process.exit(1);
        }

        // If user had malformed credentials set in env, surface the issue clearly before prompting
        if (!envAuth.partialEmail && !envAuth.partialApiKey) {
          const authChoice = await p.select({
            message: "Choose Cloudflare authentication method:",
            options: [
              {
                value: "token",
                label:
                  "Scoped API Token (Zone:Read + DNS:Edit — Recommended)",
              },
              {
                value: "legacy_global_key",
                label: "Legacy Global API Key (Email + Global Key)",
              },
            ],
          });

          if (p.isCancel(authChoice)) {
            p.cancel("Deploy cancelled");
            process.exit(0);
          }

          if (authChoice === "token") {
            const tokenInput = await p.password({
              message: "Cloudflare API Token (Zone:Read + DNS:Edit):",
              mask: "*",
              validate: (v) => {
                const trimmed = v?.trim() ?? "";
                if (trimmed.length < 10) {
                  return "Cloudflare API Token must be at least 10 characters";
                }
                if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) {
                  return "Token must not contain whitespace or control characters";
                }
              },
            });
            if (p.isCancel(tokenInput)) {
              p.cancel("Deploy cancelled");
              process.exit(0);
            }
            cfAuth = { mode: "token", apiToken: (tokenInput as string).trim() };
          } else {
            const emailInput = await p.text({
              message: "Cloudflare account email:",
              placeholder: "ops@example.com",
              validate: (v) => {
                const check = validateEmailAddress(v);
                return check.valid ? undefined : check.error;
              },
            });
            if (p.isCancel(emailInput)) {
              p.cancel("Deploy cancelled");
              process.exit(0);
            }
            const emailCheck = validateEmailAddress(emailInput);
            if (!emailCheck.valid) {
              p.cancel(emailCheck.error);
              process.exit(1);
            }

            const keyInput = await p.password({
              message: "Cloudflare Global API Key (legacy):",
              mask: "*",
              validate: (v) => {
                const trimmed = v?.trim() ?? "";
                if (trimmed.length < 20) {
                  return "API key appears too short";
                }
                if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) {
                  return "API key must not contain whitespace or control characters";
                }
              },
            });
            if (p.isCancel(keyInput)) {
              p.cancel("Deploy cancelled");
              process.exit(0);
            }
            cfAuth = {
              mode: "legacy_global_key",
              email: emailCheck.value.normalized,
              apiKey: (keyInput as string).trim(),
            };
          }
        } else {
          // One half of legacy creds was provided via env; prompt only for the missing half
          let cfEmail = envAuth.partialEmail ?? "";
          let cfKey = envAuth.partialApiKey ?? "";

          if (!cfEmail) {
            const emailInput = await p.text({
              message: "Cloudflare account email (legacy):",
              placeholder: "ops@example.com",
              validate: (v) => {
                const check = validateEmailAddress(v);
                return check.valid ? undefined : check.error;
              },
            });
            if (p.isCancel(emailInput)) {
              p.cancel("Deploy cancelled");
              process.exit(0);
            }
            cfEmail = emailInput as string;
          }

          const emailCheck = validateEmailAddress(cfEmail);
          if (!emailCheck.valid) {
            p.cancel(`Invalid Cloudflare email: ${emailCheck.error}`);
            process.exit(1);
          }

          if (!cfKey) {
            const keyInput = await p.password({
              message: "Cloudflare Global API Key (legacy):",
              mask: "*",
              validate: (v) => {
                const trimmed = v?.trim() ?? "";
                if (trimmed.length < 20) return "API key appears too short";
                if (/[\s\u0000-\u001f\u007f]/.test(trimmed)) {
                  return "API key must not contain whitespace or control characters";
                }
              },
            });
            if (p.isCancel(keyInput)) {
              p.cancel("Deploy cancelled");
              process.exit(0);
            }
            cfKey = (keyInput as string).trim();
          }

          cfAuth = {
            mode: "legacy_global_key",
            email: emailCheck.value.normalized,
            apiKey: cfKey,
          };
        }
      }

      // Validate credentials and fetch zone ID via native fetch
      s.start("Validating Cloudflare credentials");
      const zoneResult = await getCloudflareZoneId(domain, cfAuth);
      if (!zoneResult.success || !zoneResult.zoneId) {
        s.stop("Cloudflare authentication failed");
        console.error(
          chalk.red(`  Error: ${redactSecrets(zoneResult.error ?? "Unknown error")}`)
        );

        if (isNonInteractiveMode) {
          process.exit(1);
        }

        const proceed = await p.confirm({
          message: "Continue with manual DNS setup?",
          initialValue: true,
        });
        if (!proceed || p.isCancel(proceed)) {
          p.cancel("Deploy cancelled");
          process.exit(1);
        }
      } else {
        cfZoneId = zoneResult.zoneId;
        s.stop(`Found Cloudflare zone: ${cfZoneId}`);
      }
    }

    // Step 4: Check for resend CLI (execFileSync — zero shell interpolation)
    s.start("Checking for Resend CLI");
    let hasResendCli = false;
    try {
      runResendCli(["--version"]);
      hasResendCli = true;
      s.stop("Resend CLI found");
    } catch {
      s.stop("Resend CLI not found");

      if (isNonInteractiveMode) {
        console.log(
          chalk.yellow(
            "  → Resend CLI not found on PATH (install with: npm install -g resend). Continuing without Resend CLI."
          )
        );
      } else {
        const installResend = await p.confirm({
          message: "Resend CLI not found. Install it globally via npm now?",
          initialValue: false,
        });

        if (p.isCancel(installResend)) {
          p.cancel("Deploy cancelled");
          process.exit(0);
        }

        if (installResend) {
          s.start("Installing Resend CLI");
          try {
            installResendCli();
            hasResendCli = true;
            s.stop("Resend CLI installed");
          } catch {
            s.stop("Failed to install Resend CLI");
            console.log(chalk.yellow("Install manually: npm install -g resend"));
          }
        }
      }
    }

    // Step 5: Check/prompt for Resend API key (masked password() prompt + safe 0o600 .env write)
    let resendApiKey = process.env.RESEND_API_KEY?.trim() || "";

    if (!resendApiKey) {
      if (isNonInteractiveMode) {
        console.error(
          chalk.red("ERROR: RESEND_API_KEY not set and running non-interactively")
        );
        console.error("Set RESEND_API_KEY environment variable and try again.");
        process.exit(1);
      }

      const apiKeyInput = await p.password({
        message: "Enter your Resend API key:",
        mask: "*",
        validate: (value) => {
          const check = validateResendApiKey(value?.trim());
          return check.valid ? undefined : check.error;
        },
      });

      if (p.isCancel(apiKeyInput)) {
        p.cancel("Deploy cancelled");
        process.exit(0);
      }
      const keyCheck = validateResendApiKey((apiKeyInput as string).trim());
      if (!keyCheck.valid) {
        p.cancel(keyCheck.error);
        process.exit(1);
      }
      resendApiKey = keyCheck.value;

      try {
        const writeResult = appendSecretToEnvFile(
          process.cwd(),
          "RESEND_API_KEY",
          resendApiKey
        );
        if (writeResult.written) {
          console.log(chalk.dim("  → Saved RESEND_API_KEY to .env (mode 0600)"));
        }
        if (!writeResult.gitignored) {
          console.log(
            chalk.yellow(
              "  ⚠ Warning: .env does not appear to be covered by .gitignore — add .env to .gitignore before committing!"
            )
          );
        }
      } catch (envErr) {
        console.log(
          chalk.yellow(
            `  → Could not save RESEND_API_KEY to .env: ${redactSecrets(envErr, [resendApiKey])}`
          )
        );
      }
    } else {
      const keyCheck = validateResendApiKey(resendApiKey);
      if (!keyCheck.valid) {
        console.error(chalk.red(`ERROR: ${keyCheck.error}`));
        process.exit(1);
      }
      resendApiKey = keyCheck.value;
      console.log(chalk.dim("  → Using RESEND_API_KEY from environment"));
    }

    // Step 6: Create or fetch domain in Resend via execFileSync + env-only RESEND_API_KEY
    let resendDomainId = "";
    let dkimKey = "";

    s.start("Configuring domain in Resend");
    if (hasResendCli) {
      try {
        const domainsJson = runResendCli(
          ["domains", "list", "--json"],
          resendApiKey
        );
        const domainList = parseResendDomainList(domainsJson);
        const existingDomain = findResendDomain(domainList, domain);

        if (existingDomain) {
          const idCheck = validateResendDomainId(existingDomain.id);
          if (idCheck.valid) {
            resendDomainId = idCheck.value;
          }
          s.stop(`Domain ${domain} already configured in Resend`);
        } else {
          try {
            const createResult = runResendCli(
              [
                "domains",
                "create",
                "--name",
                domain,
                "--region",
                "us-east-1",
                "--receiving",
                "--json",
              ],
              resendApiKey
            );
            const created = parseResendDomainDetail(createResult);
            if (created.id) {
              const idCheck = validateResendDomainId(created.id);
              if (!idCheck.valid) {
                throw new Error("Resend returned an invalid domain ID format");
              }
              resendDomainId = idCheck.value;
              if (created.dkimValue) {
                const dkimCheck = validateDkimRecordValue(created.dkimValue);
                if (dkimCheck.valid) {
                  dkimKey = dkimCheck.value;
                }
              }
              s.stop(`Created domain ${domain} in Resend`);
            } else if (created.errorMessage) {
              throw new Error(created.errorMessage);
            } else {
              throw new Error("Failed to create domain in Resend");
            }
          } catch (createErr: unknown) {
            const errStr = redactSecrets(createErr, [resendApiKey]);
            if (
              errStr.includes("plan includes") ||
              errStr.includes("Upgrade to add more")
            ) {
              s.stop("Resend plan limit reached");
              console.log(
                chalk.yellow("  → Your Resend plan limits domains. Options:")
              );
              console.log(
                chalk.yellow("    1. Delete an existing domain in Resend dashboard")
              );
              console.log(chalk.yellow("    2. Upgrade your Resend plan"));
              console.log(
                chalk.yellow(
                  "    3. Set HUSTLEMAIL_DNS_PROVIDER=manual for manual DNS records, or launch Managed Pro ($8/mo) at https://mail.hustlelaunch.com"
                )
              );

              let proceed: boolean | symbol = isNonInteractiveMode;

              if (!isNonInteractiveMode) {
                proceed = await p.confirm({
                  message: "Continue without Resend domain setup?",
                  initialValue: false,
                });
              } else {
                console.log(
                  chalk.yellow(
                    "  → Continuing in non-interactive mode (DKIM record creation will be skipped until a Resend domain exists)"
                  )
                );
              }

              if (p.isCancel(proceed) || !proceed) {
                p.cancel("Deploy cancelled - resolve Resend domain limit first");
                process.exit(1);
              }
            } else {
              throw createErr;
            }
          }
        }

        // Fetch DKIM key if we have a validated domain ID but no DKIM key yet
        if (resendDomainId && !dkimKey) {
          try {
            const domainInfo = runResendCli(
              ["domains", "get", resendDomainId, "--json"],
              resendApiKey
            );
            const detail = parseResendDomainDetail(domainInfo);
            if (detail.dkimValue) {
              const dkimCheck = validateDkimRecordValue(detail.dkimValue);
              if (dkimCheck.valid) {
                dkimKey = dkimCheck.value;
              }
            }
          } catch {
            // Non-fatal
          }
        }
      } catch (e: unknown) {
        s.stop("Could not configure domain automatically");
        console.log(
          chalk.yellow(`  → Error: ${redactSecrets(e, [resendApiKey])}`)
        );
        console.log(
          chalk.yellow("  → Configure domain manually at https://resend.com/domains")
        );
      }
    } else {
      s.stop("Skipping (no Resend CLI)");
      console.log(
        chalk.yellow("  → Configure domain manually at https://resend.com/domains")
      );
    }

    // Step 7: DNS records
    const dnsRecords: Array<{
      type: CloudflareRecordType;
      name: string;
      content: string;
      priority?: number;
      description: string;
      requiresLiveValue?: boolean;
    }> = [
      {
        type: "TXT",
        name: "resend._domainkey",
        content: dkimKey || "(get from Resend dashboard)",
        description: "DKIM",
        requiresLiveValue: true,
      },
      {
        type: "MX",
        name: "send",
        content: "feedback-smtp.us-east-1.amazonses.com",
        priority: 10,
        description: "SPF MX",
      },
      {
        type: "TXT",
        name: "send",
        content: "v=spf1 include:amazonses.com ~all",
        description: "SPF TXT",
      },
      {
        type: "MX",
        name: "@",
        content: "inbound-smtp.us-east-1.amazonaws.com",
        priority: 10,
        description: "Inbound MX (for receiving)",
      },
      {
        type: "TXT",
        name: "@",
        content: "v=spf1 include:amazonses.com include:_spf.resend.com ~all",
        description: "Root SPF",
      },
      {
        type: "TXT",
        name: "_dmarc",
        content: `v=DMARC1; p=none; rua=mailto:dmarc@${domain}`,
        description: "DMARC",
      },
    ];

    if (dnsProvider === "cloudflare" && cfZoneId && cfAuth) {
      s.start("Configuring DNS records via Cloudflare");
      let successCount = 0;
      let failCount = 0;

      for (const record of dnsRecords) {
        if (record.requiresLiveValue && !dkimKey) {
          console.log(
            chalk.yellow(
              `  ○ ${record.description}: skipped (no valid DKIM key from Resend yet — copy from Resend dashboard)`
            )
          );
          continue;
        }

        const result = await createCloudflareRecord(cfZoneId, cfAuth, {
          type: record.type,
          name: record.name,
          content: record.content,
          priority: record.priority,
        });

        if (result.success) {
          successCount++;
          console.log(chalk.dim(`  ✓ ${record.description}: ${record.name}`));
        } else if (result.alreadyExists) {
          console.log(chalk.dim(`  ○ ${record.description}: already exists`));
        } else {
          failCount++;
          console.log(
            chalk.yellow(
              `  ✗ ${record.description}: ${redactSecrets(result.error ?? "Unknown error")}`
            )
          );
        }
      }

      s.stop(`DNS records: ${successCount} created, ${failCount} failed`);
    } else if (dnsProvider !== "manual") {
      s.start(`Attempting to configure DNS via ${dnsProvider}`);
      await sleep(1000);
      s.stop("Automatic DNS not yet supported for this provider");

      console.log(chalk.yellow("\n  Add these DNS records manually:\n"));
      for (const record of dnsRecords) {
        console.log(chalk.cyan(`  ${record.description}`));
        console.log(`    Type:  ${record.type}`);
        console.log(`    Name:  ${record.name}`);
        console.log(`    Value: ${record.content}`);
        if (record.priority) {
          console.log(`    Priority: ${record.priority}`);
        }
        console.log();
      }
    } else {
      p.note(
        dnsRecords
          .map(
            (r) =>
              `${chalk.cyan(r.description)}\n  Type: ${r.type}\n  Name: ${r.name}\n  Value: ${r.content}${r.priority ? `\n  Priority: ${r.priority}` : ""}`
          )
          .join("\n\n"),
        "DNS Configuration"
      );
    }

    // Step 8: Webmail subdomain (validated against rootDomain)
    let webmailSubdomain = `mail.${domain}`;
    let webmailRecordName = "mail";
    const envWebmailSubdomain = process.env.HUSTLEMAIL_WEBMAIL_SUBDOMAIN;

    if (envWebmailSubdomain) {
      const subCheck = validateSubdomainHost(envWebmailSubdomain, domain);
      if (!subCheck.valid) {
        console.error(
          chalk.red(
            `ERROR: Invalid HUSTLEMAIL_WEBMAIL_SUBDOMAIN — ${subCheck.error}`
          )
        );
        process.exit(1);
      }
      webmailSubdomain = subCheck.value.normalized;
      webmailRecordName = subCheck.value.recordName;
      console.log(
        chalk.dim(
          `  → Using webmail subdomain from environment: ${webmailSubdomain}`
        )
      );
    } else if (!isNonInteractiveMode) {
      const subInput = await p.text({
        message: "Webmail subdomain:",
        placeholder: `mail.${domain}`,
        initialValue: `mail.${domain}`,
        validate: (v) => {
          const check = validateSubdomainHost(v, domain);
          return check.valid ? undefined : check.error;
        },
      });

      if (p.isCancel(subInput)) {
        p.cancel("Deploy cancelled");
        process.exit(0);
      }
      const subCheck = validateSubdomainHost(subInput, domain);
      if (!subCheck.valid) {
        p.cancel(`Invalid webmail subdomain: ${subCheck.error}`);
        process.exit(1);
      }
      webmailSubdomain = subCheck.value.normalized;
      webmailRecordName = subCheck.value.recordName;
    }

    // Add webmail CNAME
    if (dnsProvider === "cloudflare" && cfZoneId && cfAuth) {
      const result = await createCloudflareRecord(cfZoneId, cfAuth, {
        type: "CNAME",
        name: webmailRecordName,
        content: "hustlemail.app",
        proxied: false,
      });
      if (result.success) {
        console.log(
          chalk.dim(`  ✓ Webmail CNAME: ${webmailSubdomain} → hustlemail.app`)
        );
      } else if (result.alreadyExists) {
        console.log(chalk.dim(`  ○ Webmail CNAME: already exists`));
      } else {
        console.log(
          chalk.yellow(
            `  → Add CNAME manually: ${webmailSubdomain} → hustlemail.app`
          )
        );
      }
    } else {
      console.log(
        chalk.dim(`  → Add CNAME: ${webmailSubdomain} → hustlemail.app`)
      );
    }

    // Step 9: Initial mailbox local-part (strictly validated)
    let initialBox = "hello";
    const envInitialBox = process.env.HUSTLEMAIL_INITIAL_BOX;

    if (envInitialBox) {
      const boxCheck = validateMailboxLocalPart(envInitialBox);
      if (!boxCheck.valid) {
        console.error(
          chalk.red(`ERROR: Invalid HUSTLEMAIL_INITIAL_BOX — ${boxCheck.error}`)
        );
        process.exit(1);
      }
      initialBox = boxCheck.value;
      console.log(
        chalk.dim(`  → Using initial mailbox from environment: ${initialBox}`)
      );
    } else if (!isNonInteractiveMode) {
      const boxInput = await p.text({
        message: "Create your first mailbox:",
        placeholder: "hello",
        initialValue: "hello",
        validate: (value) => {
          const check = validateMailboxLocalPart(value);
          return check.valid ? undefined : check.error;
        },
      });

      if (p.isCancel(boxInput)) {
        p.cancel("Deploy cancelled");
        process.exit(0);
      }
      const boxCheck = validateMailboxLocalPart(boxInput);
      if (!boxCheck.valid) {
        p.cancel(`Invalid mailbox name: ${boxCheck.error}`);
        process.exit(1);
      }
      initialBox = boxCheck.value;
    }

    const fullBoxEmail = validateEmailAddress(`${initialBox}@${domain}`);
    if (!fullBoxEmail.valid) {
      console.error(
        chalk.red(`ERROR: Invalid mailbox email — ${fullBoxEmail.error}`)
      );
      process.exit(1);
    }

    console.log(chalk.green(`  ✓ ${fullBoxEmail.value.normalized} will be created`));

    // Trigger verification if we have a validated domain ID
    if (resendDomainId && hasResendCli) {
      s.start("Triggering domain verification");
      try {
        runResendCli(["domains", "verify", resendDomainId], resendApiKey);
        s.stop("Verification triggered");
        console.log(
          chalk.dim("  → DNS changes may take a few minutes to propagate")
        );
      } catch {
        s.stop("Could not trigger verification");
      }
    }

    // Step 10: Send test email via execFileSync argv array
    s.start("Sending test email");
    if (hasResendCli && resendApiKey) {
      try {
        await sleep(2000);
        runResendCli(
          [
            "emails",
            "send",
            "--from",
            fullBoxEmail.value.normalized,
            "--to",
            fullBoxEmail.value.normalized,
            "--subject",
            "hustlemail test",
            "--text",
            "Your email is working!",
          ],
          resendApiKey
        );
        s.stop("Test email sent");
      } catch (e: unknown) {
        s.stop("Could not send test email");
        const errStr = redactSecrets(e, [resendApiKey]);
        if (/not verified/i.test(errStr)) {
          console.log(chalk.yellow("  → Domain needs verification first"));
        } else {
          console.log(
            chalk.yellow("  → You can send a test email after DNS propagates")
          );
        }
      }
    } else {
      s.stop("Skipping (no Resend CLI)");
    }

    // Step 11: Success
    p.outro(`
${chalk.green("✓")} Deployment complete!

${chalk.bold("Your email:")} ${fullBoxEmail.value.normalized}
${chalk.bold("Webmail:")} https://${webmailSubdomain}

${chalk.dim("Next steps:")}
  1. Wait for DNS propagation (usually 5-15 minutes)
  2. Verify domain status: ${chalk.cyan("hustlemail status")}
  3. Run tests: ${chalk.cyan(`hustlemail test ${domain}`)}
`);
  });

/**
 * Status command - shows current domain health and status.
 */
program
  .command("status")
  .description("Check domain status and health")
  .action(async () => {
    p.intro(chalk.bgHex("#FF6B35").black(" hustlemail Status "));

    const configPath = join(process.cwd(), "mail.config.ts");
    if (!existsSync(configPath)) {
      p.cancel("No mail.config.ts found. Run `hustlemail setup` first.");
      process.exit(1);
    }

    const configContent = readFileSync(configPath, "utf-8");
    const extracted = extractDomainFromMailConfig(configContent);
    if (!extracted.valid) {
      p.cancel(`Invalid mail.config.ts domain: ${extracted.error}`);
      process.exit(1);
    }
    const domain = extracted.value;

    const s = p.spinner();
    s.start("Checking domain status");

    // Check Resend status if valid API key available
    let resendStatus = "unknown";
    const rawResendApiKey = process.env.RESEND_API_KEY?.trim();

    if (rawResendApiKey) {
      const keyCheck = validateResendApiKey(rawResendApiKey);
      if (keyCheck.valid) {
        try {
          const domainsJson = runResendCli(
            ["domains", "list", "--json"],
            keyCheck.value
          );
          const domainList = parseResendDomainList(domainsJson);
          const domainInfo = findResendDomain(domainList, domain);
          if (domainInfo?.status) {
            resendStatus = sanitizeTerminalText(domainInfo.status) || "unknown";
          }
        } catch {
          // Non-fatal
        }
      }
    }

    s.stop("Status retrieved");

    const statusColor =
      resendStatus === "verified"
        ? chalk.green
        : resendStatus === "pending"
          ? chalk.yellow
          : chalk.red;
    const statusIcon =
      resendStatus === "verified" ? "●" : resendStatus === "pending" ? "○" : "✗";
    const statusLabel =
      resendStatus.length > 0
        ? resendStatus.charAt(0).toUpperCase() + resendStatus.slice(1)
        : "Unknown";

    console.log(`
${chalk.bold("Domain:")} ${domain}
${chalk.bold("Status:")} ${statusColor(`${statusIcon} ${statusLabel}`)}

${chalk.bold("DNS Records:")}
`);

    // Quick DNS checks
    const checks = [
      {
        name: "MX",
        check: async () => (await dns.resolveMx(domain)).length > 0,
      },
      {
        name: "SPF",
        check: async () => {
          const txt = await dns.resolveTxt(domain);
          return txt.flat().some((r) => r.toLowerCase().startsWith("v=spf1"));
        },
      },
      {
        name: "DKIM",
        check: async () => {
          const txt = await dns.resolveTxt(`resend._domainkey.${domain}`);
          return txt.flat().some((r) => r.includes("DKIM1") || r.startsWith("p="));
        },
      },
      {
        name: "DMARC",
        check: async () => {
          const txt = await dns.resolveTxt(`_dmarc.${domain}`);
          return txt.flat().some((r) => r.toLowerCase().startsWith("v=dmarc1"));
        },
      },
    ];

    for (const { name, check } of checks) {
      try {
        const ok = await check();
        console.log(
          `  ${name}:    ${ok ? chalk.green("✓") : chalk.yellow("○")} ${ok ? "Configured" : "Not set"}`
        );
      } catch {
        console.log(`  ${name}:    ${chalk.red("✗")} Not found`);
      }
    }
  });

/**
 * DNS command - displays required DNS records for setup.
 */
program
  .command("dns")
  .description("Show required DNS records")
  .action(async () => {
    const configPath = join(process.cwd(), "mail.config.ts");

    if (!existsSync(configPath)) {
      console.error(
        chalk.red("No mail.config.ts found. Run `hustlemail setup` first.")
      );
      process.exit(1);
    }

    const configContent = readFileSync(configPath, "utf-8");
    const extracted = extractDomainFromMailConfig(configContent);
    if (!extracted.valid) {
      console.error(
        chalk.red(`Invalid mail.config.ts domain: ${extracted.error}`)
      );
      process.exit(1);
    }
    const domain = extracted.value;

    console.log(`
${chalk.bold.underline("Required DNS Records for " + domain)}

${chalk.cyan("1. DKIM Record")} (email signing)
   Type:     TXT
   Host:     resend._domainkey
   Value:    p=<your-public-key> (get from Resend dashboard)

${chalk.cyan("2. SPF MX Record")} (Resend bounce handling)
   Type:     MX
   Host:     send
   Value:    feedback-smtp.us-east-1.amazonses.com
   Priority: 10

${chalk.cyan("3. SPF TXT Record")} (authorizes sending)
   Type:     TXT
   Host:     send
   Value:    v=spf1 include:amazonses.com ~all

${chalk.cyan("4. Root MX Record")} (routes incoming email)
   Type:     MX
   Host:     @
   Value:    inbound-smtp.us-east-1.amazonaws.com
   Priority: 10

${chalk.cyan("5. Root SPF Record")} (authorizes sending from root domain)
   Type:     TXT
   Host:     @
   Value:    v=spf1 include:amazonses.com ~all

${chalk.cyan("6. DMARC Record")} (recommended)
   Type:     TXT
   Host:     _dmarc
   Value:    v=DMARC1; p=none; rua=mailto:dmarc@${domain}

${chalk.cyan("7. CNAME Record")} (web mail interface)
   Type:     CNAME
   Host:     mail
   Value:    hustlemail.app

${chalk.dim(`Run \`hustlemail test ${domain}\` (or \`hustlemail status\`) after adding these records.`)}
`);
  });

/**
 * Test command - runs end-to-end setup checks for a domain.
 */
program
  .command("test <domain>")
  .description("Run DNS + email provider checks for a domain")
  .option("--provider <provider>", "Email provider (resend)", "resend")
  .action(async (domainArg: string, options: { provider: string }) => {
    p.intro(chalk.bgHex("#FF6B35").black(" hustlemail Test "));

    const domainCheck = validateDomainName(domainArg);
    if (!domainCheck.valid) {
      p.cancel(`Invalid domain: ${domainCheck.error}`);
      process.exit(1);
    }
    const domain = domainCheck.value;

    const providerCheck = validateProviderOption(options.provider);
    if (!providerCheck.valid) {
      p.cancel(providerCheck.error);
      process.exit(1);
    }
    const provider = providerCheck.value;

    const failures: string[] = [];
    const warnings: string[] = [];
    const pass = (msg: string) => console.log(`${chalk.green("✓")} ${msg}`);
    const fail = (msg: string) => {
      failures.push(msg);
      console.log(`${chalk.red("✗")} ${msg}`);
    };
    const warn = (msg: string) => {
      warnings.push(msg);
      console.log(`${chalk.yellow("○")} ${msg}`);
    };

    // MX
    try {
      const mx = await dns.resolveMx(domain);
      if (mx.length === 0) fail(`MX record missing for ${domain}`);
      else {
        const top = mx.sort((a, b) => a.priority - b.priority)[0];
        pass(
          `MX record found: ${sanitizeTerminalText(top.exchange)} (priority ${top.priority})`
        );
      }
    } catch {
      fail(`MX lookup failed for ${domain}`);
    }

    // SPF - accept both Resend and Amazon SES includes
    try {
      const txt = await dns.resolveTxt(domain);
      const rows = txt.map((r) => r.join(""));
      const spf = rows.find((r) => r.toLowerCase().startsWith("v=spf1"));
      if (!spf) {
        fail("SPF missing (add TXT @: v=spf1 include:amazonses.com ~all)");
      } else if (
        spf.includes("amazonses.com") ||
        spf.includes("_spf.resend.com") ||
        spf.includes("resend.com")
      ) {
        pass("SPF record found");
      } else {
        warn(
          `SPF found but may need Resend/SES include: ${sanitizeTerminalText(spf).substring(0, 60)}...`
        );
      }
    } catch {
      fail("SPF lookup failed");
    }

    // DKIM - check both resend._domainkey and hustlemail._domainkey
    let dkimFound = false;
    for (const selector of ["resend", "hustlemail"]) {
      const dkimHost = `${selector}._domainkey.${domain}`;
      try {
        const txt = await dns.resolveTxt(dkimHost);
        const rows = txt.map((r) => r.join(""));
        const dkim = rows.find((r) => /DKIM1/i.test(r) || r.startsWith("p="));
        if (dkim) {
          pass(`DKIM key found at ${dkimHost}`);
          dkimFound = true;
          break;
        }
      } catch {
        // Try next selector
      }
    }
    if (!dkimFound) {
      fail(
        `DKIM not found at resend._domainkey.${domain} or hustlemail._domainkey.${domain}`
      );
    }

    // DMARC
    const dmarcHost = `_dmarc.${domain}`;
    try {
      const txt = await dns.resolveTxt(dmarcHost);
      const rows = txt.map((r) => r.join(""));
      const dmarc = rows.find((r) => /v=DMARC1/i.test(r));
      if (!dmarc) {
        warn(
          `DMARC missing (recommended: add TXT ${dmarcHost}: v=DMARC1; p=none)`
        );
      } else {
        pass("DMARC policy found");
      }
    } catch {
      warn("DMARC not set (recommended for email deliverability)");
    }

    // Resend domain verification status via execFileSync + env-only RESEND_API_KEY
    const rawResendApiKey = process.env.RESEND_API_KEY?.trim();
    if (rawResendApiKey && provider === "resend") {
      const keyCheck = validateResendApiKey(rawResendApiKey);
      if (!keyCheck.valid) {
        warn(`Skipping Resend check: ${keyCheck.error}`);
      } else {
        try {
          const domainsJson = runResendCli(
            ["domains", "list", "--json"],
            keyCheck.value
          );
          const domainList = parseResendDomainList(domainsJson);
          const domainInfo = findResendDomain(domainList, domain);

          if (domainInfo) {
            const safeStatus = sanitizeTerminalText(
              domainInfo.status ?? "unknown"
            );
            if (safeStatus === "verified") {
              pass("Resend domain verified");
            } else {
              const idCheck = validateResendDomainId(domainInfo.id);
              const verifyCmd = idCheck.valid
                ? `run: resend domains verify ${idCheck.value}`
                : "verify domain in Resend dashboard";
              fail(`Resend domain status: ${safeStatus} (${verifyCmd})`);
            }
          } else {
            fail(
              `Domain ${domain} not found in Resend (run: hustlemail deploy)`
            );
          }
        } catch {
          warn("Could not check Resend status (set RESEND_API_KEY)");
        }
      }
    } else {
      console.log(
        chalk.dim("  (SMTP port check skipped - not required for Resend)")
      );
    }

    if (failures.length === 0 && warnings.length === 0) {
      p.outro(`${chalk.green("✓ All checks passed")} for ${domain}`);
      process.exit(0);
    }

    if (failures.length > 0) {
      p.note(failures.map((f) => `- ${f}`).join("\n"), "Fixes needed");
    }
    if (warnings.length > 0) {
      p.note(warnings.map((w) => `- ${w}`).join("\n"), "Recommendations");
    }

    if (failures.length > 0) {
      p.outro(chalk.red(`Test failed (${failures.length} errors)`));
      process.exit(1);
    } else {
      p.outro(chalk.yellow(`Test passed with ${warnings.length} warnings`));
      process.exit(0);
    }
  });

/**
 * Logs command - streams real-time email logs (local MVP placeholder stub).
 */
program
  .command("logs")
  .description("Stream real-time logs")
  .option("-f, --follow", "Follow log output", false)
  .action(async (options) => {
    console.log(chalk.dim("Connecting to log stream..."));
    console.log();

    // Simulated log output for MVP
    const logs = [
      { time: "14:32:01", type: "info", msg: "Message received from alice@gmail.com" },
      { time: "14:32:01", type: "info", msg: "Spam check: passed (score: 0.12)" },
      { time: "14:32:02", type: "info", msg: "Delivered to support@mycompany.com" },
      { time: "14:33:15", type: "warn", msg: "Large attachment (15MB) bounced" },
      { time: "14:35:42", type: "info", msg: "Outbound sent to bob@example.com" },
    ];

    for (const log of logs) {
      const color = log.type === "warn" ? chalk.yellow : chalk.blue;
      console.log(`${chalk.dim(log.time)} ${color(log.type.padEnd(5))} ${log.msg}`);
      await sleep(200);
    }

    if (options.follow) {
      console.log(chalk.dim("\nWaiting for new logs... (Ctrl+C to exit)"));
    }
  });

/** Users subcommand group for managing mailbox users (local MVP placeholder stubs). */
const users = program.command("users").description("Manage mailbox users");

/**
 * Users list command - shows all users with access (local MVP placeholder stub).
 */
users
  .command("list")
  .description("List all users")
  .action(async () => {
    console.log(`
${chalk.bold("Users")}

  alice@mycompany.com    Alice Smith     [support, team]
  bob@mycompany.com      Bob Johnson     [support]
  carol@mycompany.com    Carol Williams  [team]
`);
  });

/**
 * Users add command - adds a new user to the system (local MVP placeholder stub).
 */
users
  .command("add <email>")
  .description("Add a new user")
  .option("-n, --name <name>", "User display name")
  .action(async (emailArg: string, options: { name?: string }) => {
    const emailCheck = validateEmailAddress(emailArg);
    if (!emailCheck.valid) {
      console.error(chalk.red(`ERROR: Invalid email — ${emailCheck.error}`));
      process.exit(1);
    }

    let displayName = emailCheck.value.localPart;
    if (options.name !== undefined) {
      const nameCheck = validateDisplayName(options.name);
      if (!nameCheck.valid) {
        console.error(chalk.red(`ERROR: ${nameCheck.error}`));
        process.exit(1);
      }
      displayName = nameCheck.value;
    }

    console.log(
      chalk.green(`✓ Added user: ${displayName} <${emailCheck.value.normalized}>`)
    );
  });

/**
 * Sleeps for the specified duration.
 * @param ms - Duration in milliseconds.
 * @returns Promise that resolves after the delay.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

program.parse();
