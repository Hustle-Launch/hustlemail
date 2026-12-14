/**
 * Injectable handler for `POST /api/mail/rules` (Pro-gated inbox rule writes).
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Clerk Pro plan entitlement `has({ plan: PRO_PLAN_SLUG })` (403 + upgradeUrl `/dashboard/billing`)
 *   3. JSON parse + strict action, ID regex, conditions, and actions validation (400)
 *   4. Convex URL + HMAC Pro-gate secret + Clerk Convex JWT (503 / 401)
 *   5. Mint 5-min domain-separated HMAC `proGateToken` bound to `(userId, mailboxId, action, targetId)`
 *      and execute Convex mutation server-to-server (token NEVER returned to browser).
 */

import { NextRequest, NextResponse } from "next/server";
import { auth } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { PRO_PLAN_SLUG } from "@/lib/billing";
import { normalizeConvexDeploymentUrl } from "@/lib/convex-url";
import {
  rulesCreateRef,
  rulesReorderRef,
  rulesUpdateRef,
  type InboxRuleItem,
} from "@/lib/convex-api";
import {
  MAX_RULE_CONDITION_CHARS,
  MAX_RULE_NAME_CHARS,
  MAX_RULES_PER_MAILBOX,
  type RuleMatchMode,
} from "@/lib/labels";
import {
  resolveProGateSecret,
  signProGateToken,
  type ProGateAction,
} from "@/lib/pro-gate";
import type { MailProAuthContext } from "@/lib/api/mail-labels";

const CONVEX_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const CONTROL_CHAR_RE = /[\u0000-\u001f\u007f]/;

export const MAIL_RULES_PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie, Authorization",
};

interface SanitizedRuleInput {
  name: string;
  enabled: boolean;
  matchMode: RuleMatchMode;
  conditions: {
    fromContains?: string;
    toContains?: string;
    subjectContains?: string;
    hasAttachment?: boolean;
  };
  actions: {
    applyLabelId?: string;
    archive?: boolean;
    markRead?: boolean;
    star?: boolean;
  };
  stopProcessing: boolean;
}

export interface MailRulesHandlerDeps {
  getAuth?: () => Promise<MailProAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
  callCreate?: (args: {
    mailboxId: string;
    rule: SanitizedRuleInput;
    proGateToken: string;
    token: string;
  }) => Promise<InboxRuleItem>;
  callUpdate?: (args: {
    mailboxId: string;
    ruleId: string;
    rule: SanitizedRuleInput;
    proGateToken: string;
    token: string;
  }) => Promise<InboxRuleItem>;
  callReorder?: (args: {
    mailboxId: string;
    orderedRuleIds: string[];
    proGateToken: string;
    token: string;
  }) => Promise<{ success: boolean }>;
}

function validateIdField(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !CONVEX_ID_RE.test(trimmed)) return null;
  return trimmed;
}

function parseRulePayload(
  body: Record<string, unknown>
): { ok: true; value: SanitizedRuleInput } | { ok: false; error: string } {
  if (typeof body.name !== "string" || CONTROL_CHAR_RE.test(body.name)) {
    return { ok: false, error: "Enter a valid rule name." };
  }
  const name = body.name.trim();
  if (!name || name.length > MAX_RULE_NAME_CHARS) {
    return {
      ok: false,
      error: `Rule name must be 1-${MAX_RULE_NAME_CHARS} characters.`,
    };
  }

  const matchMode = body.matchMode === "any" ? "any" : body.matchMode === "all" ? "all" : null;
  if (!matchMode) {
    return { ok: false, error: "Match mode must be 'all' or 'any'." };
  }

  const rawConds =
    body.conditions && typeof body.conditions === "object" && !Array.isArray(body.conditions)
      ? (body.conditions as Record<string, unknown>)
      : null;
  if (!rawConds) {
    return { ok: false, error: "Rule conditions are required." };
  }

  const parseOptionalText = (key: string, label: string) => {
    const val = rawConds[key];
    if (val === undefined || val === null || val === "") {
      return { ok: true as const, value: undefined };
    }
    if (typeof val !== "string" || CONTROL_CHAR_RE.test(val)) {
      return { ok: false as const, error: `Invalid ${label} condition.` };
    }
    const trimmed = val.trim();
    if (!trimmed) return { ok: true as const, value: undefined };
    if (trimmed.length > MAX_RULE_CONDITION_CHARS) {
      return {
        ok: false as const,
        error: `${label} condition must be ${MAX_RULE_CONDITION_CHARS} characters or fewer.`,
      };
    }
    return { ok: true as const, value: trimmed };
  };

  const fromRes = parseOptionalText("fromContains", "From");
  if (!fromRes.ok) return fromRes;
  const toRes = parseOptionalText("toContains", "To");
  if (!toRes.ok) return toRes;
  const subjRes = parseOptionalText("subjectContains", "Subject");
  if (!subjRes.ok) return subjRes;

  let hasAttachment: boolean | undefined;
  if (rawConds.hasAttachment !== undefined && rawConds.hasAttachment !== null) {
    if (typeof rawConds.hasAttachment !== "boolean") {
      return { ok: false, error: "Invalid attachment condition." };
    }
    hasAttachment = rawConds.hasAttachment;
  }

  const conditions: SanitizedRuleInput["conditions"] = {
    ...(fromRes.value !== undefined ? { fromContains: fromRes.value } : {}),
    ...(toRes.value !== undefined ? { toContains: toRes.value } : {}),
    ...(subjRes.value !== undefined ? { subjectContains: subjRes.value } : {}),
    ...(hasAttachment !== undefined ? { hasAttachment } : {}),
  };

  if (
    !conditions.fromContains &&
    !conditions.toContains &&
    !conditions.subjectContains &&
    conditions.hasAttachment === undefined
  ) {
    return {
      ok: false,
      error: "Add at least one match condition (From, To, Subject, or Attachment).",
    };
  }

  const rawActions =
    body.actions && typeof body.actions === "object" && !Array.isArray(body.actions)
      ? (body.actions as Record<string, unknown>)
      : null;
  if (!rawActions) {
    return { ok: false, error: "Rule actions are required." };
  }

  let applyLabelId: string | undefined;
  if (
    rawActions.applyLabelId !== undefined &&
    rawActions.applyLabelId !== null &&
    rawActions.applyLabelId !== ""
  ) {
    const cleanLabelId = validateIdField(rawActions.applyLabelId);
    if (!cleanLabelId) {
      return { ok: false, error: "Invalid label selected for rule action." };
    }
    applyLabelId = cleanLabelId;
  }

  const archive = rawActions.archive === true ? true : undefined;
  const markRead = rawActions.markRead === true ? true : undefined;
  const star = rawActions.star === true ? true : undefined;

  const actions: SanitizedRuleInput["actions"] = {
    ...(applyLabelId ? { applyLabelId } : {}),
    ...(archive ? { archive: true } : {}),
    ...(markRead ? { markRead: true } : {}),
    ...(star ? { star: true } : {}),
  };

  if (!actions.applyLabelId && !actions.archive && !actions.markRead && !actions.star) {
    return {
      ok: false,
      error: "Choose at least one action (Apply label, Archive, Mark read, or Star).",
    };
  }

  return {
    ok: true,
    value: {
      name,
      enabled: body.enabled !== false,
      matchMode,
      conditions,
      actions,
      stopProcessing: body.stopProcessing === true,
    },
  };
}

function mapConvexRuleError(err: unknown): { status: number; error: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (/Rule limit reached/i.test(raw)) {
    return {
      status: 400,
      error: `You have reached the maximum of ${MAX_RULES_PER_MAILBOX} inbox rules for this mailbox.`,
    };
  }
  if (/Rule requires at least one condition|Rule requires at least one action|Invalid rule|Duplicate rule|ArgumentValidationError|Value does not match validator|Expected ID for table/i.test(raw)) {
    return { status: 400, error: "Please check your rule name, conditions, actions, and identifiers." };
  }
  if (/Alias mailboxes cannot manage inbox rules/i.test(raw)) {
    return { status: 403, error: "Forwarding aliases cannot manage inbox rules." };
  }
  if (/Unauthorized/i.test(raw)) {
    return { status: 403, error: "You do not have permission to manage inbox rules on this mailbox." };
  }
  return { status: 502, error: "Could not save inbox rule right now. Please try again." };
}

export async function handleMailRulesPost(
  request: NextRequest,
  deps: MailRulesHandlerDeps = {}
): Promise<NextResponse> {
  const getAuthFn =
    deps.getAuth ??
    (async () => {
      const a = await auth();
      return { userId: a.userId, has: a.has, getToken: a.getToken };
    });
  const env = deps.getEnv ? deps.getEnv() : process.env;

  // 1. Require authenticated Clerk session
  const { userId, has, getToken } = await getAuthFn();
  if (!userId) {
    return NextResponse.json(
      { error: "Authentication required" },
      { status: 401, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  // 2. Enforce Pro plan entitlement (matches dashboard/layout.tsx & billing-server.ts)
  if (!has({ plan: PRO_PLAN_SLUG })) {
    return NextResponse.json(
      {
        error: "HustleMail Pro is required to create and edit inbox rules.",
        upgradeUrl: "/dashboard/billing",
      },
      { status: 403, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  // 3. Parse JSON body
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const mailboxId = validateIdField(body.mailboxId);
  if (!mailboxId) {
    return NextResponse.json(
      { error: "A valid mailboxId is required" },
      { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  if (action !== "create" && action !== "update" && action !== "reorder") {
    return NextResponse.json(
      { error: "Unsupported rule action" },
      { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  let gateAction: ProGateAction;
  let targetId = "";
  let ruleId = "";
  let sanitizedRule: SanitizedRuleInput | null = null;
  let orderedRuleIds: string[] = [];

  if (action === "create") {
    const parsed = parseRulePayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }
    sanitizedRule = parsed.value;
    gateAction = "rules:create";
    targetId = parsed.value.name.toLowerCase();
  } else if (action === "update") {
    const cleanRuleId = validateIdField(body.ruleId);
    if (!cleanRuleId) {
      return NextResponse.json(
        { error: "A valid ruleId is required" },
        { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }
    const parsed = parseRulePayload(body);
    if (!parsed.ok) {
      return NextResponse.json(
        { error: parsed.error },
        { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }
    ruleId = cleanRuleId;
    sanitizedRule = parsed.value;
    gateAction = "rules:update";
    targetId = cleanRuleId;
  } else {
    if (
      !Array.isArray(body.orderedRuleIds) ||
      body.orderedRuleIds.length === 0 ||
      body.orderedRuleIds.length > MAX_RULES_PER_MAILBOX
    ) {
      return NextResponse.json(
        { error: "A valid orderedRuleIds list is required" },
        { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }
    const seen = new Set<string>();
    for (const rawId of body.orderedRuleIds) {
      const cleanId = validateIdField(rawId);
      if (!cleanId || seen.has(cleanId)) {
        return NextResponse.json(
          { error: "orderedRuleIds contains invalid or duplicate identifiers" },
          { status: 400, headers: MAIL_RULES_PRIVATE_HEADERS }
        );
      }
      seen.add(cleanId);
      orderedRuleIds.push(cleanId);
    }
    gateAction = "rules:reorder";
    targetId = orderedRuleIds.join(",");
  }

  // 4. Verify signing secret, Convex URL, and Clerk Convex JWT
  const secret = resolveProGateSecret(env);
  if (!secret) {
    return NextResponse.json(
      { error: "Inbox rules service is not configured in this environment" },
      { status: 503, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  const convexUrl = normalizeConvexDeploymentUrl(env.NEXT_PUBLIC_CONVEX_URL);
  if (!convexUrl && !deps.callCreate && !deps.callUpdate && !deps.callReorder) {
    return NextResponse.json(
      { error: "Backend service is not configured in this environment" },
      { status: 503, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  let convexToken: string | null = null;
  try {
    convexToken = await getToken({ template: "convex" });
  } catch {
    convexToken = null;
  }
  if (!convexToken) {
    return NextResponse.json(
      { error: "Authentication session could not be verified with the backend" },
      { status: 401, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }

  const proGateToken = await signProGateToken({
    secret,
    payload: {
      userId,
      mailboxId,
      action: gateAction,
      targetId,
    },
    nowMs: deps.nowMs ? deps.nowMs() : undefined,
  });

  const makeClient = () => {
    const client = new ConvexHttpClient(convexUrl!);
    client.setAuth(convexToken!);
    return client;
  };

  try {
    if (action === "create") {
      const rule = deps.callCreate
        ? await deps.callCreate({
            mailboxId,
            rule: sanitizedRule!,
            proGateToken,
            token: convexToken,
          })
        : await makeClient().mutation(rulesCreateRef, {
            mailboxId,
            name: sanitizedRule!.name,
            enabled: sanitizedRule!.enabled,
            matchMode: sanitizedRule!.matchMode,
            conditions: sanitizedRule!.conditions,
            actions: sanitizedRule!.actions,
            stopProcessing: sanitizedRule!.stopProcessing,
            proGateToken,
          });
      return NextResponse.json(
        { success: true, rule },
        { status: 200, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }

    if (action === "update") {
      const rule = deps.callUpdate
        ? await deps.callUpdate({
            mailboxId,
            ruleId,
            rule: sanitizedRule!,
            proGateToken,
            token: convexToken,
          })
        : await makeClient().mutation(rulesUpdateRef, {
            mailboxId,
            ruleId,
            name: sanitizedRule!.name,
            enabled: sanitizedRule!.enabled,
            matchMode: sanitizedRule!.matchMode,
            conditions: sanitizedRule!.conditions,
            actions: sanitizedRule!.actions,
            stopProcessing: sanitizedRule!.stopProcessing,
            proGateToken,
          });
      return NextResponse.json(
        { success: true, rule },
        { status: 200, headers: MAIL_RULES_PRIVATE_HEADERS }
      );
    }

    if (deps.callReorder) {
      await deps.callReorder({
        mailboxId,
        orderedRuleIds,
        proGateToken,
        token: convexToken,
      });
    } else {
      await makeClient().mutation(rulesReorderRef, {
        mailboxId,
        orderedRuleIds,
        proGateToken,
      });
    }
    return NextResponse.json(
      { success: true },
      { status: 200, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  } catch (err: unknown) {
    const mapped = mapConvexRuleError(err);
    return NextResponse.json(
      { error: mapped.error },
      { status: mapped.status, headers: MAIL_RULES_PRIVATE_HEADERS }
    );
  }
}
