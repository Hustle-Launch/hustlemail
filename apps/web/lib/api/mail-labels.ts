/**
 * Injectable handler for `POST /api/mail/labels` (Pro-gated custom label writes).
 * Enforces strict check order:
 *   1. Clerk auth (401)
 *   2. Clerk Pro plan entitlement `has({ plan: PRO_PLAN_SLUG })` (403 + upgradeUrl `/dashboard/billing`)
 *   3. JSON parse + strict action, ID regex, name & color validation (400)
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
  labelsApplyToMessageRef,
  labelsBulkApplyToMessagesRef,
  labelsCreateRef,
  labelsRenameRef,
  type LabelItem,
} from "@/lib/convex-api";
import {
  isLabelColor,
  validateLabelNameClient,
  type LabelColor,
} from "@/lib/labels";
import {
  buildBulkLabelTargetId,
  resolveProGateSecret,
  signProGateToken,
  type ProGateAction,
} from "@/lib/pro-gate";

const CONVEX_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
export const MAX_BULK_LABEL_BATCH = 15;

export const MAIL_LABELS_PRIVATE_HEADERS = {
  "Cache-Control": "no-store, private",
  "X-Content-Type-Options": "nosniff",
  Vary: "Cookie, Authorization",
};

export interface MailProAuthContext {
  userId: string | null;
  has: (params: { feature?: string; plan?: string }) => boolean;
  getToken: (options?: { template?: string }) => Promise<string | null>;
}

export interface MailLabelsHandlerDeps {
  getAuth?: () => Promise<MailProAuthContext>;
  getEnv?: () => Record<string, string | undefined>;
  nowMs?: () => number;
  callCreate?: (args: {
    mailboxId: string;
    name: string;
    color: LabelColor;
    proGateToken: string;
    token: string;
  }) => Promise<LabelItem>;
  callRename?: (args: {
    mailboxId: string;
    labelId: string;
    name: string;
    color?: LabelColor;
    proGateToken: string;
    token: string;
  }) => Promise<LabelItem>;
  callApply?: (args: {
    mailboxId: string;
    messageId: string;
    labelId: string;
    proGateToken: string;
    token: string;
  }) => Promise<{ success: boolean; alreadyApplied?: boolean }>;
  callBulkApply?: (args: {
    mailboxId: string;
    messageIds: string[];
    labelId: string;
    proGateToken: string;
    token: string;
  }) => Promise<{
    success: boolean;
    appliedCount: number;
    alreadyAppliedCount: number;
  }>;
}

function mapConvexLabelError(err: unknown): { status: number; error: string } {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  if (/Label name already exists/i.test(raw)) {
    return { status: 409, error: "A label with that name already exists in this mailbox." };
  }
  if (/Label limit reached/i.test(raw)) {
    return { status: 400, error: "You have reached the maximum of 50 custom labels for this mailbox." };
  }
  if (/Message label limit reached/i.test(raw)) {
    return { status: 400, error: "One or more selected messages have reached the maximum of 20 labels." };
  }
  if (/At least one message is required/i.test(raw)) {
    return { status: 400, error: "Select at least one message first." };
  }
  if (/Batch size exceeds maximum/i.test(raw)) {
    return {
      status: 400,
      error: `Select at most ${MAX_BULK_LABEL_BATCH} messages per batch.`,
    };
  }
  if (/Invalid label name|Invalid label color|ArgumentValidationError|Value does not match validator|Expected ID for table/i.test(raw)) {
    return { status: 400, error: "Enter a valid label name, color, and identifier." };
  }
  if (/Alias mailboxes cannot manage labels/i.test(raw)) {
    return { status: 403, error: "Forwarding aliases cannot manage labels." };
  }
  if (/Unauthorized/i.test(raw)) {
    return { status: 403, error: "You do not have permission to manage labels on this mailbox." };
  }
  return { status: 502, error: "Could not update labels right now. Please try again." };
}

function validateIdField(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const trimmed = raw.trim();
  if (!trimmed || !CONVEX_ID_RE.test(trimmed)) return null;
  return trimmed;
}

export async function handleMailLabelsPost(
  request: NextRequest,
  deps: MailLabelsHandlerDeps = {}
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
      { status: 401, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  // 2. Enforce Pro plan entitlement (matches dashboard/layout.tsx & billing-server.ts)
  if (!has({ plan: PRO_PLAN_SLUG })) {
    return NextResponse.json(
      {
        error: "HustleMail Pro is required to create, rename, and apply custom labels.",
        upgradeUrl: "/dashboard/billing",
      },
      { status: 403, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  // 3. Parse JSON body
  let body: Record<string, unknown>;
  try {
    const parsed = await request.json();
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return NextResponse.json(
        { error: "Invalid JSON request body" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    body = parsed as Record<string, unknown>;
  } catch {
    return NextResponse.json(
      { error: "Invalid JSON request body" },
      { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  const action = typeof body.action === "string" ? body.action.trim() : "";
  const mailboxId = validateIdField(body.mailboxId);
  if (!mailboxId) {
    return NextResponse.json(
      { error: "A valid mailboxId is required" },
      { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  if (
    action !== "create" &&
    action !== "rename" &&
    action !== "apply" &&
    action !== "bulkApply"
  ) {
    return NextResponse.json(
      { error: "Unsupported label action" },
      { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  // Pre-validate action-specific parameters before touching Convex
  let gateAction: ProGateAction;
  let targetId: string;
  let validatedName = "";
  let validatedColor: LabelColor | undefined;
  let labelId = "";
  let messageId = "";
  let bulkMessageIds: string[] = [];

  if (action === "create") {
    const nameCheck = validateLabelNameClient(
      typeof body.name === "string" ? body.name : ""
    );
    if (!nameCheck.valid) {
      return NextResponse.json(
        { error: nameCheck.error ?? "Invalid label name" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    if (!isLabelColor(body.color)) {
      return NextResponse.json(
        { error: "Select a valid label color" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    validatedName = nameCheck.name;
    validatedColor = body.color;
    gateAction = "labels:create";
    targetId = nameCheck.normalizedName;
  } else if (action === "rename") {
    const cleanLabelId = validateIdField(body.labelId);
    if (!cleanLabelId) {
      return NextResponse.json(
        { error: "A valid labelId is required" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    const nameCheck = validateLabelNameClient(
      typeof body.name === "string" ? body.name : ""
    );
    if (!nameCheck.valid) {
      return NextResponse.json(
        { error: nameCheck.error ?? "Invalid label name" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    if (body.color !== undefined && !isLabelColor(body.color)) {
      return NextResponse.json(
        { error: "Select a valid label color" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    labelId = cleanLabelId;
    validatedName = nameCheck.name;
    validatedColor = body.color as LabelColor | undefined;
    gateAction = "labels:rename";
    targetId = cleanLabelId;
  } else if (action === "apply") {
    const cleanMessageId = validateIdField(body.messageId);
    const cleanLabelId = validateIdField(body.labelId);
    if (!cleanMessageId || !cleanLabelId) {
      return NextResponse.json(
        { error: "Valid messageId and labelId are required" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    messageId = cleanMessageId;
    labelId = cleanLabelId;
    gateAction = "labels:apply";
    targetId = `${cleanMessageId}:${cleanLabelId}`;
  } else {
    const cleanLabelId = validateIdField(body.labelId);
    if (!cleanLabelId) {
      return NextResponse.json(
        { error: "A valid labelId is required" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    if (!Array.isArray(body.messageIds) || body.messageIds.length === 0) {
      return NextResponse.json(
        { error: "At least one messageId is required" },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    // Validate raw batch length BEFORE deduplicating so duplicate-ID padding cannot bypass limits
    if (body.messageIds.length > MAX_BULK_LABEL_BATCH) {
      return NextResponse.json(
        { error: `Select at most ${MAX_BULK_LABEL_BATCH} messages per batch.` },
        { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }
    const seen = new Set<string>();
    const uniqueIds: string[] = [];
    for (const rawId of body.messageIds) {
      const cleanId = validateIdField(rawId);
      if (!cleanId) {
        return NextResponse.json(
          { error: "All messageIds must be valid identifiers" },
          { status: 400, headers: MAIL_LABELS_PRIVATE_HEADERS }
        );
      }
      if (!seen.has(cleanId)) {
        seen.add(cleanId);
        uniqueIds.push(cleanId);
      }
    }
    labelId = cleanLabelId;
    bulkMessageIds = uniqueIds;
    gateAction = "labels:bulkApply";
    targetId = buildBulkLabelTargetId(cleanLabelId, uniqueIds);
  }

  // 4. Verify signing secret, Convex URL, and Clerk Convex JWT
  const secret = resolveProGateSecret(env);
  if (!secret) {
    return NextResponse.json(
      { error: "Label service is not configured in this environment" },
      { status: 503, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }

  const hasInjectedCallerForAction =
    (action === "create" && Boolean(deps.callCreate)) ||
    (action === "rename" && Boolean(deps.callRename)) ||
    (action === "apply" && Boolean(deps.callApply)) ||
    (action === "bulkApply" && Boolean(deps.callBulkApply));

  const convexUrl = normalizeConvexDeploymentUrl(env.NEXT_PUBLIC_CONVEX_URL);
  if (!convexUrl && !hasInjectedCallerForAction) {
    return NextResponse.json(
      { error: "Backend service is not configured in this environment" },
      { status: 503, headers: MAIL_LABELS_PRIVATE_HEADERS }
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
      { status: 401, headers: MAIL_LABELS_PRIVATE_HEADERS }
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
      const label = deps.callCreate
        ? await deps.callCreate({
            mailboxId,
            name: validatedName,
            color: validatedColor!,
            proGateToken,
            token: convexToken,
          })
        : await makeClient().mutation(labelsCreateRef, {
            mailboxId,
            name: validatedName,
            color: validatedColor!,
            proGateToken,
          });
      return NextResponse.json(
        { success: true, label },
        { status: 200, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }

    if (action === "rename") {
      const label = deps.callRename
        ? await deps.callRename({
            mailboxId,
            labelId,
            name: validatedName,
            color: validatedColor,
            proGateToken,
            token: convexToken,
          })
        : await makeClient().mutation(labelsRenameRef, {
            mailboxId,
            labelId,
            name: validatedName,
            ...(validatedColor ? { color: validatedColor } : {}),
            proGateToken,
          });
      return NextResponse.json(
        { success: true, label },
        { status: 200, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }

    if (action === "apply") {
      const result = deps.callApply
        ? await deps.callApply({
            mailboxId,
            messageId,
            labelId,
            proGateToken,
            token: convexToken,
          })
        : await makeClient().mutation(labelsApplyToMessageRef, {
            mailboxId,
            messageId,
            labelId,
            proGateToken,
          });
      return NextResponse.json(
        { success: true, alreadyApplied: Boolean(result.alreadyApplied) },
        { status: 200, headers: MAIL_LABELS_PRIVATE_HEADERS }
      );
    }

    const bulkResult = deps.callBulkApply
      ? await deps.callBulkApply({
          mailboxId,
          messageIds: bulkMessageIds,
          labelId,
          proGateToken,
          token: convexToken,
        })
      : await makeClient().mutation(labelsBulkApplyToMessagesRef, {
          mailboxId,
          messageIds: bulkMessageIds,
          labelId,
          proGateToken,
        });
    return NextResponse.json(
      {
        success: true,
        appliedCount: Number(bulkResult.appliedCount ?? 0),
        alreadyAppliedCount: Number(bulkResult.alreadyAppliedCount ?? 0),
      },
      { status: 200, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  } catch (err: unknown) {
    const mapped = mapConvexLabelError(err);
    return NextResponse.json(
      { error: mapped.error },
      { status: mapped.status, headers: MAIL_LABELS_PRIVATE_HEADERS }
    );
  }
}
