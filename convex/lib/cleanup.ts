/**
 * Pure testable single-budget-per-invocation cascade cleanup helpers.
 * Wrapped by internalMutation definitions in convex/cleanup.ts.
 * Parent documents are deleted first by the authenticated entry mutation;
 * each scheduled step drains ONE stage within safe Convex read/write limits.
 */

import { FunctionReference } from "convex/server";
import { MutationCtx } from "../_generated/server";
import { Id } from "../_generated/dataModel";
import {
  DELETE_BATCH_SIZE,
  MESSAGE_DELETE_BATCH_SIZE,
  SPAM_EVAL_DELETE_BATCH,
  STORAGE_DELETE_BATCH_SIZE,
} from "./limits";
import { deleteStorageBlobIfUnreferenced } from "./attachments";
import {
  applyOutboundCounterDelta,
  applyUserDraftCounterDelta,
  incrementMailboxCounterForMessage,
  recordDailyMessageStat,
} from "./stats";

export async function purgeDomainDataBatch(
  ctx: MutationCtx,
  args: { domainId: Id<"domains"> },
  nextRef: FunctionReference<"mutation", "internal", { domainId: Id<"domains"> }>
): Promise<{ done: boolean; stage: string; deleted: number }> {
  // Stage 0: Drain encrypted DKIM private keys FIRST so key material is wiped immediately
  const dkimKeys = await ctx.db
    .query("domainDkimKeys")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (dkimKeys.length > 0) {
    for (const keyRow of dkimKeys) await ctx.db.delete(keyRow._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "domainDkimKeys", deleted: dkimKeys.length };
  }

  // Stage 1: Drain messages (<= 15 per invocation -> safe under 16 MiB BytesRead)
  const messages = await ctx.db
    .query("messages")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (messages.length > 0) {
    let deleted = 0;

    for (const msg of messages) {
      const evals = await ctx.db
        .query("spamEvaluations")
        .withIndex("by_message", (q) => q.eq("messageId", msg._id))
        .take(SPAM_EVAL_DELETE_BATCH);

      for (const ev of evals) {
        await ctx.db.delete(ev._id);
        deleted++;
      }

      if (evals.length < SPAM_EVAL_DELETE_BATCH) {
        await ctx.db.delete(msg._id);
        deleted++;
      }
    }

    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "messages", deleted };
  }

  // Stage 2: Drain outboundQueue via by_domain (<= 15 per invocation since rows store bodyHtml/bodyText)
  const outbound = await ctx.db
    .query("outboundQueue")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MESSAGE_DELETE_BATCH_SIZE);
  if (outbound.length > 0) {
    for (const item of outbound) await ctx.db.delete(item._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "outboundQueue", deleted: outbound.length };
  }

  // Stage 2a: Drain drafts via by_domain (<= 15 per invocation since rows store bodyHtml/bodyText)
  const drafts = await ctx.db
    .query("drafts")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(MESSAGE_DELETE_BATCH_SIZE);
  if (drafts.length > 0) {
    for (const draft of drafts) await ctx.db.delete(draft._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "drafts", deleted: drafts.length };
  }

  // Stage 2b: Drain storedAttachments via by_domain (<= 20 per invocation, refcounted blob deletion)
  const storedAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(STORAGE_DELETE_BATCH_SIZE);
  if (storedAtts.length > 0) {
    const sids = new Set<Id<"_storage">>();
    for (const row of storedAtts) {
      sids.add(row.storageId);
      await ctx.db.delete(row._id);
    }
    for (const sid of sids) {
      await deleteStorageBlobIfUnreferenced(ctx, sid);
    }
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "storedAttachments", deleted: storedAtts.length };
  }

  // Stage 2c: Drain suppressions via by_domain_created
  const suppressions = await ctx.db
    .query("suppressions")
    .withIndex("by_domain_created", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (suppressions.length > 0) {
    for (const s of suppressions) await ctx.db.delete(s._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "suppressions", deleted: suppressions.length };
  }

  // Stage 2d: Drain deliveryEvents via by_domain
  const deliveryEvents = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (deliveryEvents.length > 0) {
    for (const ev of deliveryEvents) await ctx.db.delete(ev._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "deliveryEvents",
      deleted: deliveryEvents.length,
    };
  }

  // Stage 3: Drain activityLog via by_domain
  const logs = await ctx.db
    .query("activityLog")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (logs.length > 0) {
    for (const log of logs) await ctx.db.delete(log._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "activityLog", deleted: logs.length };
  }

  // Stage 4: Drain domainDailyStats
  const domainStats = await ctx.db
    .query("domainDailyStats")
    .withIndex("by_domain_day", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (domainStats.length > 0) {
    for (const s of domainStats) await ctx.db.delete(s._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "domainDailyStats", deleted: domainStats.length };
  }

  // Stage 5: Drain mailboxDailyStats
  const mbStats = await ctx.db
    .query("mailboxDailyStats")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (mbStats.length > 0) {
    for (const s of mbStats) await ctx.db.delete(s._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "mailboxDailyStats", deleted: mbStats.length };
  }

  // Stage 6: Drain mailboxCounters
  const counters = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (counters.length > 0) {
    for (const c of counters) await ctx.db.delete(c._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "mailboxCounters", deleted: counters.length };
  }

  // Stage 6a: Drain userDraftCounters
  const draftCounters = await ctx.db
    .query("userDraftCounters")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (draftCounters.length > 0) {
    for (const c of draftCounters) await ctx.db.delete(c._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "userDraftCounters",
      deleted: draftCounters.length,
    };
  }

  // Stage 6b: Drain mailboxInvitations via by_domain
  const invitations = await ctx.db
    .query("mailboxInvitations")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (invitations.length > 0) {
    for (const inv of invitations) await ctx.db.delete(inv._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "mailboxInvitations",
      deleted: invitations.length,
    };
  }

  // Stage 6c: Drain messageLabels via by_domain
  const msgLabels = await ctx.db
    .query("messageLabels")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (msgLabels.length > 0) {
    for (const row of msgLabels) await ctx.db.delete(row._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "messageLabels",
      deleted: msgLabels.length,
    };
  }

  // Stage 6d: Drain inboxRules via by_domain
  const rules = await ctx.db
    .query("inboxRules")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (rules.length > 0) {
    for (const rule of rules) await ctx.db.delete(rule._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "inboxRules",
      deleted: rules.length,
    };
  }

  // Stage 6e: Drain labels via by_domain
  const domainLabels = await ctx.db
    .query("labels")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);
  if (domainLabels.length > 0) {
    for (const lbl of domainLabels) await ctx.db.delete(lbl._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "labels",
      deleted: domainLabels.length,
    };
  }

  // Stage 7: Drain mailboxAccess + mailboxes within a SINGLE total budget (<= 100 ops)
  const mailboxes = await ctx.db
    .query("mailboxes")
    .withIndex("by_domain", (q) => q.eq("domainId", args.domainId))
    .take(DELETE_BATCH_SIZE);

  if (mailboxes.length > 0) {
    let budget = DELETE_BATCH_SIZE;
    let deleted = 0;

    for (const mb of mailboxes) {
      if (budget <= 0) break;
      const accessRows = await ctx.db
        .query("mailboxAccess")
        .withIndex("by_mailbox", (q) => q.eq("mailboxId", mb._id))
        .take(budget);

      for (const a of accessRows) {
        await ctx.db.delete(a._id);
        budget--;
        deleted++;
      }

      // Only delete the mailbox doc once its mailboxAccess rows are completely drained
      if (accessRows.length === 0 && budget > 0) {
        await ctx.db.delete(mb._id);
        budget--;
        deleted++;
      }
    }

    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "mailboxes", deleted };
  }

  return { done: true, stage: "complete", deleted: 0 };
}

export async function purgeMailboxDataBatch(
  ctx: MutationCtx,
  args: { mailboxId: Id<"mailboxes">; deleteMessages: boolean },
  nextRef: FunctionReference<
    "mutation",
    "internal",
    { mailboxId: Id<"mailboxes">; deleteMessages: boolean }
  >
): Promise<{ done: boolean; stage: string; deleted: number }> {
  // Stage 1 (optional): Drain messages + spamEvaluations via by_mailbox
  if (args.deleteMessages) {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
      .take(MESSAGE_DELETE_BATCH_SIZE);

    if (messages.length > 0) {
      let deleted = 0;
      for (const msg of messages) {
        const evals = await ctx.db
          .query("spamEvaluations")
          .withIndex("by_message", (q) => q.eq("messageId", msg._id))
          .take(SPAM_EVAL_DELETE_BATCH);

        for (const ev of evals) {
          await ctx.db.delete(ev._id);
          deleted++;
        }

        if (evals.length < SPAM_EVAL_DELETE_BATCH) {
          await ctx.db.delete(msg._id);
          deleted++;
        }
      }

      await ctx.scheduler.runAfter(0, nextRef, args);
      return { done: false, stage: "messages", deleted };
    }
  }

  // Stage 2: Drain outboundQueue via by_mailbox (<= 15 per invocation since rows store bodyHtml/bodyText)
  const outbound = await ctx.db
    .query("outboundQueue")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MESSAGE_DELETE_BATCH_SIZE);
  if (outbound.length > 0) {
    for (const item of outbound) await ctx.db.delete(item._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "outboundQueue", deleted: outbound.length };
  }

  // Stage 2a: Drain drafts ALWAYS via by_mailbox (<= 15 per invocation)
  const drafts = await ctx.db
    .query("drafts")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(MESSAGE_DELETE_BATCH_SIZE);
  if (drafts.length > 0) {
    for (const draft of drafts) await ctx.db.delete(draft._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "drafts", deleted: drafts.length };
  }

  // Stage 2b: Drain pending storedAttachments ALWAYS (even when deleteMessages === false)
  const pendingAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_mailbox_status", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("status", "pending")
    )
    .take(STORAGE_DELETE_BATCH_SIZE);
  if (pendingAtts.length > 0) {
    const sids = new Set<Id<"_storage">>();
    for (const row of pendingAtts) {
      sids.add(row.storageId);
      await ctx.db.delete(row._id);
    }
    for (const sid of sids) {
      await deleteStorageBlobIfUnreferenced(ctx, sid);
    }
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "storedAttachments_pending",
      deleted: pendingAtts.length,
    };
  }

  // Stage 2b2: Drain draft storedAttachments ALWAYS (even when deleteMessages === false)
  const draftAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_mailbox_status", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("status", "draft")
    )
    .take(STORAGE_DELETE_BATCH_SIZE);
  if (draftAtts.length > 0) {
    const sids = new Set<Id<"_storage">>();
    for (const row of draftAtts) {
      sids.add(row.storageId);
      await ctx.db.delete(row._id);
    }
    for (const sid of sids) {
      await deleteStorageBlobIfUnreferenced(ctx, sid);
    }
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "storedAttachments_draft",
      deleted: draftAtts.length,
    };
  }

  // Stage 2b3: Drain queued storedAttachments ALWAYS (even when deleteMessages === false)
  const queuedAtts = await ctx.db
    .query("storedAttachments")
    .withIndex("by_mailbox_status", (q) =>
      q.eq("mailboxId", args.mailboxId).eq("status", "queued")
    )
    .take(STORAGE_DELETE_BATCH_SIZE);
  if (queuedAtts.length > 0) {
    const sids = new Set<Id<"_storage">>();
    for (const row of queuedAtts) {
      sids.add(row.storageId);
      await ctx.db.delete(row._id);
    }
    for (const sid of sids) {
      await deleteStorageBlobIfUnreferenced(ctx, sid);
    }
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "storedAttachments_queued",
      deleted: queuedAtts.length,
    };
  }

  // Stage 2c: Drain attached storedAttachments ONLY when deleteMessages === true
  if (args.deleteMessages) {
    const attachedAtts = await ctx.db
      .query("storedAttachments")
      .withIndex("by_mailbox_status", (q) =>
        q.eq("mailboxId", args.mailboxId).eq("status", "attached")
      )
      .take(STORAGE_DELETE_BATCH_SIZE);
    if (attachedAtts.length > 0) {
      const sids = new Set<Id<"_storage">>();
      for (const row of attachedAtts) {
        sids.add(row.storageId);
        await ctx.db.delete(row._id);
      }
      for (const sid of sids) {
        await deleteStorageBlobIfUnreferenced(ctx, sid);
      }
      await ctx.scheduler.runAfter(0, nextRef, args);
      return {
        done: false,
        stage: "storedAttachments_attached",
        deleted: attachedAtts.length,
      };
    }
  }

  // Stage 3: Drain mailboxDailyStats
  const mbStats = await ctx.db
    .query("mailboxDailyStats")
    .withIndex("by_mailbox_day", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (mbStats.length > 0) {
    for (const s of mbStats) await ctx.db.delete(s._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "mailboxDailyStats", deleted: mbStats.length };
  }

  // Stage 4: Drain mailboxCounters
  const counters = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (counters.length > 0) {
    for (const c of counters) await ctx.db.delete(c._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, stage: "mailboxCounters", deleted: counters.length };
  }

  // Stage 4a: Drain userDraftCounters
  const draftCounters = await ctx.db
    .query("userDraftCounters")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (draftCounters.length > 0) {
    for (const c of draftCounters) await ctx.db.delete(c._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "userDraftCounters",
      deleted: draftCounters.length,
    };
  }

  // Stage 4b: Drain mailboxInvitations
  const invitations = await ctx.db
    .query("mailboxInvitations")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (invitations.length > 0) {
    for (const inv of invitations) await ctx.db.delete(inv._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "mailboxInvitations",
      deleted: invitations.length,
    };
  }

  // Stage 4c: Drain messageLabels ALWAYS (uses by_mailbox_label_received prefix; BEFORE Stage 5 early return)
  const msgLabels = await ctx.db
    .query("messageLabels")
    .withIndex("by_mailbox_label_received", (q) =>
      q.eq("mailboxId", args.mailboxId)
    )
    .take(DELETE_BATCH_SIZE);
  if (msgLabels.length > 0) {
    for (const row of msgLabels) await ctx.db.delete(row._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "messageLabels",
      deleted: msgLabels.length,
    };
  }

  // Stage 4d: Drain inboxRules ALWAYS (BEFORE Stage 5 early return)
  const rules = await ctx.db
    .query("inboxRules")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (rules.length > 0) {
    for (const rule of rules) await ctx.db.delete(rule._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "inboxRules",
      deleted: rules.length,
    };
  }

  // Stage 4e: Drain labels ALWAYS (BEFORE Stage 5 early return)
  const mbLabels = await ctx.db
    .query("labels")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (mbLabels.length > 0) {
    for (const lbl of mbLabels) await ctx.db.delete(lbl._id);
    await ctx.scheduler.runAfter(0, nextRef, args);
    return {
      done: false,
      stage: "labels",
      deleted: mbLabels.length,
    };
  }

  // Stage 5: Drain mailboxAccess
  const accessRows = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_mailbox", (q) => q.eq("mailboxId", args.mailboxId))
    .take(DELETE_BATCH_SIZE);
  if (accessRows.length > 0) {
    for (const a of accessRows) await ctx.db.delete(a._id);
    if (accessRows.length === DELETE_BATCH_SIZE) {
      await ctx.scheduler.runAfter(0, nextRef, args);
      return { done: false, stage: "mailboxAccess", deleted: accessRows.length };
    }
    return { done: true, stage: "mailboxAccess", deleted: accessRows.length };
  }

  return { done: true, stage: "complete", deleted: 0 };
}

export async function purgeUserAccessBatch(
  ctx: MutationCtx,
  args: { userId: Id<"users">; clerkId?: string },
  nextRef: FunctionReference<
    "mutation",
    "internal",
    { userId: Id<"users">; clerkId?: string }
  >
): Promise<{ done: boolean; deleted: number }> {
  // Stage 1: Drain deleted user's private drafts + draft attachments (dual budget)
  if (args.clerkId) {
    const userDrafts = await ctx.db
      .query("drafts")
      .withIndex("by_owner_updated", (q) => q.eq("ownerClerkId", args.clerkId!))
      .take(MESSAGE_DELETE_BATCH_SIZE);

    if (userDrafts.length > 0) {
      let storageBudget = STORAGE_DELETE_BATCH_SIZE;
      let deleted = 0;

      for (const draft of userDrafts) {
        if (storageBudget <= 0) break;
        const attRows = await ctx.db
          .query("storedAttachments")
          .withIndex("by_draft", (q) => q.eq("draftId", draft._id))
          .take(storageBudget + 1);

        const hasMoreAtts = attRows.length > storageBudget;
        const toProcess = hasMoreAtts
          ? attRows.slice(0, storageBudget)
          : attRows;

        const sids = new Set<Id<"_storage">>();
        for (const row of toProcess) {
          if (row.status === "draft") {
            sids.add(row.storageId);
            await ctx.db.delete(row._id);
            deleted++;
          }
        }
        for (const sid of sids) {
          await deleteStorageBlobIfUnreferenced(ctx, sid);
          storageBudget--;
        }

        if (!hasMoreAtts) {
          await ctx.db.delete(draft._id);
          deleted++;
        } else {
          break;
        }
      }

      await ctx.scheduler.runAfter(0, nextRef, args);
      return { done: false, deleted };
    }

    const userCounters = await ctx.db
      .query("userDraftCounters")
      .withIndex("by_owner", (q) => q.eq("ownerClerkId", args.clerkId!))
      .take(DELETE_BATCH_SIZE);
    if (userCounters.length > 0) {
      for (const c of userCounters) await ctx.db.delete(c._id);
      await ctx.scheduler.runAfter(0, nextRef, args);
      return { done: false, deleted: userCounters.length };
    }
  }

  const accessRows = await ctx.db
    .query("mailboxAccess")
    .withIndex("by_user", (q) => q.eq("userId", args.userId))
    .take(DELETE_BATCH_SIZE);

  for (const a of accessRows) {
    await ctx.db.delete(a._id);
  }

  if (accessRows.length === DELETE_BATCH_SIZE) {
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, deleted: accessRows.length };
  }

  return { done: true, deleted: accessRows.length };
}

export type BackfillStage = "mailboxes" | "messages" | "finalize";

/**
 * Strictly bounded, idempotent, concurrency-safe backfill for mailboxCounters,
 * domainDailyStats, and mailboxDailyStats:
 * - Stage "mailboxes": reads 0 messages docs; initializes missing mailboxCounters to 0
 *   with `backfillPending: true` (existing/pre-bootstrapped rows stay untouched and falsy,
 *   preventing >100 truncation and preventing 2x double-counting of legacy unreads).
 * - Stage "messages": reads <= MESSAGE_DELETE_BATCH_SIZE (15) messages per transaction,
 *   skips rows already stamped `statsRecorded === true`, verifies parent domain/mailbox
 *   still exist, updates daily rollups, increments `mailboxCounters` ONLY when
 *   `counter?.backfillPending === true`, and atomically stamps `statsRecorded: true`.
 * - Stage "finalize": paginates `mailboxCounters` (0 messages reads) and clears
 *   `backfillPending: false` so subsequent live mutations apply deltas normally.
 */
export async function backfillStatsStep(
  ctx: MutationCtx,
  args: { stage?: BackfillStage; cursor: string | null },
  nextRef: FunctionReference<
    "mutation",
    "internal",
    { stage?: BackfillStage; cursor: string | null }
  >
): Promise<{ stage: string; processed: number; isDone: boolean }> {
  const stage: BackfillStage = args.stage ?? "mailboxes";

  if (stage === "mailboxes") {
    const page = await ctx.db
      .query("mailboxes")
      .withIndex("by_creation_time")
      .order("asc")
      .paginate({ numItems: DELETE_BATCH_SIZE, cursor: args.cursor });

    const now = Date.now();
    for (const mb of page.page) {
      const existing = await ctx.db
        .query("mailboxCounters")
        .withIndex("by_mailbox", (q) => q.eq("mailboxId", mb._id))
        .first();
      if (!existing) {
        await ctx.db.insert("mailboxCounters", {
          mailboxId: mb._id,
          domainId: mb.domainId,
          unreadInbox: 0,
          unreadSpam: 0,
          updatedAt: now,
          backfillPending: true,
        });
      }
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, nextRef, {
        stage: "mailboxes",
        cursor: page.continueCursor,
      });
      return { stage: "mailboxes", processed: page.page.length, isDone: false };
    }

    await ctx.scheduler.runAfter(0, nextRef, {
      stage: "messages",
      cursor: null,
    });
    return { stage: "mailboxes", processed: page.page.length, isDone: false };
  }

  if (stage === "messages") {
    const page = await ctx.db
      .query("messages")
      .withIndex("by_creation_time")
      .order("asc")
      .paginate({ numItems: MESSAGE_DELETE_BATCH_SIZE, cursor: args.cursor });

    let processed = 0;
    for (const msg of page.page) {
      if (msg.statsRecorded === true) {
        continue;
      }

      const domain = await ctx.db.get(msg.domainId);
      if (!domain) {
        await ctx.db.patch(msg._id, { statsRecorded: true });
        continue;
      }

      const mailbox = await ctx.db.get(msg.mailboxId);
      const hasMailbox = Boolean(mailbox);

      await recordDailyMessageStat(ctx, msg, { includeMailbox: hasMailbox });
      if (hasMailbox) {
        const counter = await ctx.db
          .query("mailboxCounters")
          .withIndex("by_mailbox", (q) => q.eq("mailboxId", msg.mailboxId))
          .first();
        if (counter?.backfillPending === true) {
          await incrementMailboxCounterForMessage(ctx, msg);
        }
      }
      await ctx.db.patch(msg._id, { statsRecorded: true });
      processed++;
    }

    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, nextRef, {
        stage: "messages",
        cursor: page.continueCursor,
      });
      return { stage: "messages", processed, isDone: false };
    }

    await ctx.scheduler.runAfter(0, nextRef, {
      stage: "finalize",
      cursor: null,
    });
    return { stage: "messages", processed, isDone: false };
  }

  // Stage "finalize": clear backfillPending on mailboxCounters (0 messages reads)
  const page = await ctx.db
    .query("mailboxCounters")
    .withIndex("by_creation_time")
    .order("asc")
    .paginate({ numItems: DELETE_BATCH_SIZE, cursor: args.cursor });

  let finalized = 0;
  for (const counter of page.page) {
    if (counter.backfillPending === true) {
      await ctx.db.patch(counter._id, { backfillPending: false });
      finalized++;
    }
  }

  if (!page.isDone) {
    await ctx.scheduler.runAfter(0, nextRef, {
      stage: "finalize",
      cursor: page.continueCursor,
    });
  }

  return { stage: "finalize", processed: finalized, isDone: page.isDone };
}

export const MAX_CRON_CHAIN_DEPTH = 10;
export const UNAPPLIED_DELIVERY_EVENT_TTL_MS = 24 * 60 * 60 * 1000;
export const APPLIED_DELIVERY_EVENT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const STALE_DRAFT_TTL_MS = 30 * 24 * 60 * 60 * 1000;
export const TERMINAL_SENT_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const TERMINAL_CANCELLED_QUEUE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
export const TERMINAL_FAILED_QUEUE_TTL_MS = 14 * 24 * 60 * 60 * 1000;

/**
 * Bounded hourly cleanup draining expired `status === "pending"` `storedAttachments`
 * via `by_status_expires` with a positive lower bound (<= 20 per invocation to stay safely
 * inside Convex's 1s mutation budget), self-scheduling up to `MAX_CRON_CHAIN_DEPTH` when full.
 */
export async function purgeExpiredPendingAttachmentsBatch(
  ctx: MutationCtx,
  args: { depth?: number },
  nextRef: FunctionReference<"mutation", "internal", { depth?: number }>,
  nowMs: number = Date.now()
): Promise<{ done: boolean; deleted: number }> {
  const depth = Math.max(0, Math.floor(args.depth ?? 0));
  const expired = await ctx.db
    .query("storedAttachments")
    .withIndex("by_status_expires", (q) =>
      q.eq("status", "pending").gt("expiresAt", 0).lt("expiresAt", nowMs)
    )
    .take(STORAGE_DELETE_BATCH_SIZE);

  if (expired.length === 0) {
    return { done: true, deleted: 0 };
  }

  const sids = new Set<Id<"_storage">>();
  for (const row of expired) {
    sids.add(row.storageId);
    await ctx.db.delete(row._id);
  }
  for (const sid of sids) {
    await deleteStorageBlobIfUnreferenced(ctx, sid);
  }

  const hasMore = expired.length === STORAGE_DELETE_BATCH_SIZE;
  if (hasMore && depth + 1 < MAX_CRON_CHAIN_DEPTH) {
    await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
    return { done: false, deleted: expired.length };
  }

  return { done: !hasMore, deleted: expired.length };
}

/**
 * Bounded hourly cleanup pruning old `deliveryEvents` via zero-filter `by_applied_created_at`:
 * - Unapplied (`applied: false`) older than 24h (abandoned early webhooks)
 * - Applied (`applied: true`) older than 30 days
 * Self-schedules up to `MAX_CRON_CHAIN_DEPTH`.
 */
export async function pruneOldDeliveryEventsBatch(
  ctx: MutationCtx,
  args: { depth?: number },
  nextRef: FunctionReference<"mutation", "internal", { depth?: number }>,
  nowMs: number = Date.now()
): Promise<{ done: boolean; stage: string; deleted: number }> {
  const depth = Math.max(0, Math.floor(args.depth ?? 0));
  const unappliedCutoff = nowMs - UNAPPLIED_DELIVERY_EVENT_TTL_MS;
  const appliedCutoff = nowMs - APPLIED_DELIVERY_EVENT_TTL_MS;

  const staleUnapplied = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_applied_created_at", (q) =>
      q.eq("applied", false).lt("createdAt", unappliedCutoff)
    )
    .take(DELETE_BATCH_SIZE);

  if (staleUnapplied.length > 0) {
    for (const row of staleUnapplied) {
      await ctx.db.delete(row._id);
    }
    const continueChain = depth + 1 < MAX_CRON_CHAIN_DEPTH;
    if (continueChain) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
    }
    return {
      done: !continueChain,
      stage: "unapplied",
      deleted: staleUnapplied.length,
    };
  }

  const staleApplied = await ctx.db
    .query("deliveryEvents")
    .withIndex("by_applied_created_at", (q) =>
      q.eq("applied", true).lt("createdAt", appliedCutoff)
    )
    .take(DELETE_BATCH_SIZE);

  if (staleApplied.length > 0) {
    for (const row of staleApplied) {
      await ctx.db.delete(row._id);
    }
    const hasMore = staleApplied.length === DELETE_BATCH_SIZE;
    if (hasMore && depth + 1 < MAX_CRON_CHAIN_DEPTH) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
      return { done: false, stage: "applied", deleted: staleApplied.length };
    }
    return { done: !hasMore, stage: "applied", deleted: staleApplied.length };
  }

  return { done: true, stage: "complete", deleted: 0 };
}

/**
 * Dual-budget bounded hourly retention cleanup (`maxDocs = 15`, `maxStorageDeletes = 20`)
 * pruning:
 * 1. Abandoned `drafts` older than 30 days (`by_updated_at`) + their `"draft"` blobs + O(1) `userDraftCounters`.
 * 2. Terminal `outboundQueue` rows via `by_status_updated` (with positive lower bound):
 *    - `sent` > 7 days
 *    - `cancelled` > 7 days
 *    - `failed` > 14 days (drains `"queued"` blobs + decrements `mailboxCounters.outboundFailed`).
 */
export async function pruneStaleDraftsAndQueueBatch(
  ctx: MutationCtx,
  args: { depth?: number },
  nextRef: FunctionReference<"mutation", "internal", { depth?: number }>,
  nowMs: number = Date.now()
): Promise<{ done: boolean; stage: string; deleted: number }> {
  const depth = Math.max(0, Math.floor(args.depth ?? 0));
  const canChain = depth + 1 < MAX_CRON_CHAIN_DEPTH;

  // Stage 1: Stale drafts (>30d) with dual doc + storage-delete budget
  const draftCutoff = nowMs - STALE_DRAFT_TTL_MS;
  const staleDrafts = await ctx.db
    .query("drafts")
    .withIndex("by_updated_at", (q) => q.lt("updatedAt", draftCutoff))
    .order("asc")
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (staleDrafts.length > 0) {
    let storageRemaining = STORAGE_DELETE_BATCH_SIZE;
    let deleted = 0;
    let exhaustedBudget = false;

    for (const draft of staleDrafts) {
      if (storageRemaining <= 0) {
        exhaustedBudget = true;
        break;
      }
      const boundAtts = await ctx.db
        .query("storedAttachments")
        .withIndex("by_draft", (q) => q.eq("draftId", draft._id))
        .take(storageRemaining + 1);

      const hasMoreAtts = boundAtts.length > storageRemaining;
      const toProcess = hasMoreAtts
        ? boundAtts.slice(0, storageRemaining)
        : boundAtts;

      const sids = new Set<Id<"_storage">>();
      for (const row of toProcess) {
        if (row.status === "draft") {
          sids.add(row.storageId);
          await ctx.db.delete(row._id);
        }
      }
      for (const sid of sids) {
        await deleteStorageBlobIfUnreferenced(ctx, sid);
        storageRemaining--;
      }

      if (!hasMoreAtts) {
        await ctx.db.delete(draft._id);
        await applyUserDraftCounterDelta(
          ctx,
          draft.ownerClerkId,
          draft.mailboxId,
          draft.domainId,
          -1,
          nowMs
        );
        deleted++;
      } else {
        exhaustedBudget = true;
        break;
      }
    }

    const hasMore =
      exhaustedBudget || staleDrafts.length === MESSAGE_DELETE_BATCH_SIZE;
    if (canChain) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
      return { done: false, stage: "drafts", deleted };
    }
    return { done: !hasMore, stage: "drafts", deleted };
  }

  // Stage 2: Terminal `sent` & `cancelled` outboundQueue rows (>7d; no blobs or active counters)
  const sentCutoff = nowMs - TERMINAL_SENT_QUEUE_TTL_MS;
  const staleSent = await ctx.db
    .query("outboundQueue")
    .withIndex("by_status_updated", (q) =>
      q.eq("status", "sent").gte("updatedAt", 1).lt("updatedAt", sentCutoff)
    )
    .order("asc")
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (staleSent.length > 0) {
    for (const row of staleSent) {
      await ctx.db.delete(row._id);
    }
    if (canChain) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
      return { done: false, stage: "outbound_sent", deleted: staleSent.length };
    }
    return {
      done: staleSent.length < MESSAGE_DELETE_BATCH_SIZE,
      stage: "outbound_sent",
      deleted: staleSent.length,
    };
  }

  const cancelledCutoff = nowMs - TERMINAL_CANCELLED_QUEUE_TTL_MS;
  const staleCancelled = await ctx.db
    .query("outboundQueue")
    .withIndex("by_status_updated", (q) =>
      q
        .eq("status", "cancelled")
        .gte("updatedAt", 1)
        .lt("updatedAt", cancelledCutoff)
    )
    .order("asc")
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (staleCancelled.length > 0) {
    for (const row of staleCancelled) {
      await ctx.db.delete(row._id);
    }
    if (canChain) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
      return {
        done: false,
        stage: "outbound_cancelled",
        deleted: staleCancelled.length,
      };
    }
    return {
      done: staleCancelled.length < MESSAGE_DELETE_BATCH_SIZE,
      stage: "outbound_cancelled",
      deleted: staleCancelled.length,
    };
  }

  // Stage 3: Abandoned `failed` outboundQueue rows (>14d) with dual doc + storage-delete budget
  const failedCutoff = nowMs - TERMINAL_FAILED_QUEUE_TTL_MS;
  const staleFailed = await ctx.db
    .query("outboundQueue")
    .withIndex("by_status_updated", (q) =>
      q.eq("status", "failed").gte("updatedAt", 1).lt("updatedAt", failedCutoff)
    )
    .order("asc")
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (staleFailed.length > 0) {
    let storageRemaining = STORAGE_DELETE_BATCH_SIZE;
    let deleted = 0;
    let exhaustedBudget = false;

    for (const item of staleFailed) {
      if (storageRemaining <= 0) {
        exhaustedBudget = true;
        break;
      }
      const boundAtts = await ctx.db
        .query("storedAttachments")
        .withIndex("by_outbound", (q) => q.eq("outboundId", item._id))
        .take(storageRemaining + 1);

      const hasMoreAtts = boundAtts.length > storageRemaining;
      const toProcess = hasMoreAtts
        ? boundAtts.slice(0, storageRemaining)
        : boundAtts;

      const sids = new Set<Id<"_storage">>();
      for (const row of toProcess) {
        if (row.status === "queued") {
          sids.add(row.storageId);
          await ctx.db.delete(row._id);
        }
      }
      for (const sid of sids) {
        await deleteStorageBlobIfUnreferenced(ctx, sid);
        storageRemaining--;
      }

      if (!hasMoreAtts) {
        await ctx.db.delete(item._id);
        await applyOutboundCounterDelta(
          ctx,
          item.mailboxId,
          item.domainId,
          "failed",
          null,
          nowMs
        );
        deleted++;
      } else {
        exhaustedBudget = true;
        break;
      }
    }

    const hasMore =
      exhaustedBudget || staleFailed.length === MESSAGE_DELETE_BATCH_SIZE;
    if (hasMore && canChain) {
      await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
      return { done: false, stage: "outbound_failed", deleted };
    }
    return { done: !hasMore, stage: "outbound_failed", deleted };
  }

  return { done: true, stage: "complete", deleted: 0 };
}


export const ACTIVITY_LOG_TTL_MS = 90 * 24 * 60 * 60 * 1000;

/**
 * Bounded hourly cleanup pruning `activityLog` rows older than 90 days via `by_created_at`.
 * Self-schedules up to `MAX_CRON_CHAIN_DEPTH` to avoid runaway write spikes.
 */
export async function pruneOldActivityLogBatch(
  ctx: MutationCtx,
  args: { depth?: number },
  nextRef: FunctionReference<"mutation", "internal", { depth?: number }>,
  nowMs: number = Date.now()
): Promise<{ done: boolean; deleted: number }> {
  const depth = Math.max(0, Math.floor(args.depth ?? 0));
  const cutoff = nowMs - ACTIVITY_LOG_TTL_MS;

  const staleLogs = await ctx.db
    .query("activityLog")
    .withIndex("by_created_at", (q) => q.lt("createdAt", cutoff))
    .order("asc")
    .take(DELETE_BATCH_SIZE);

  if (staleLogs.length === 0) {
    return { done: true, deleted: 0 };
  }

  for (const row of staleLogs) {
    await ctx.db.delete(row._id);
  }

  const hasMore = staleLogs.length === DELETE_BATCH_SIZE;
  if (hasMore && depth + 1 < MAX_CRON_CHAIN_DEPTH) {
    await ctx.scheduler.runAfter(0, nextRef, { depth: depth + 1 });
    return { done: false, deleted: staleLogs.length };
  }

  return { done: !hasMore, deleted: staleLogs.length };
}

/**
 * Bounded batch cleanup for a deleted custom label:
 * - Guards against accidental invocation on a still-live label.
 * - Drains `messageLabels` in batches of `MESSAGE_DELETE_BATCH_SIZE` (15) to stay safely
 *   under Convex's 16 MiB BytesRead cap while stripping `labelId` from `messages.labelIds`.
 * - Handles concurrently deleted messages (`ctx.db.get(...) === null`) cleanly without throwing.
 */
export async function purgeLabelDataBatch(
  ctx: MutationCtx,
  args: { labelId: Id<"labels"> },
  nextRef: FunctionReference<"mutation", "internal", { labelId: Id<"labels"> }>
): Promise<{ done: boolean; deleted: number }> {
  // Never purge join rows if the label still exists
  const liveLabel = await ctx.db.get(args.labelId);
  if (liveLabel) {
    return { done: true, deleted: 0 };
  }

  const rows = await ctx.db
    .query("messageLabels")
    .withIndex("by_label", (q) => q.eq("labelId", args.labelId))
    .take(MESSAGE_DELETE_BATCH_SIZE);

  if (rows.length === 0) {
    return { done: true, deleted: 0 };
  }

  const uniqueMessageIds = new Set<Id<"messages">>();
  for (const row of rows) {
    uniqueMessageIds.add(row.messageId);
  }

  for (const messageId of uniqueMessageIds) {
    const msg = await ctx.db.get(messageId);
    if (msg && Array.isArray(msg.labelIds) && msg.labelIds.includes(args.labelId)) {
      await ctx.db.patch(msg._id, {
        labelIds: msg.labelIds.filter((id) => id !== args.labelId),
      });
    }
  }

  for (const row of rows) {
    await ctx.db.delete(row._id);
  }

  const hasMore = rows.length === MESSAGE_DELETE_BATCH_SIZE;
  if (hasMore) {
    await ctx.scheduler.runAfter(0, nextRef, args);
    return { done: false, deleted: rows.length };
  }

  return { done: true, deleted: rows.length };
}
