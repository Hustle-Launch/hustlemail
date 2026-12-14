/**
 * Scheduled Convex maintenance and verification jobs:
 * - Every 10 minutes: bounded DNS/DKIM verification batch (<= 10 due domains, max 12 retries)
 * - Hourly cleanup of expired pending attachment uploads (>2h old)
 * - Hourly pruning of stale deliveryEvents (>24h unapplied or >30d applied)
 */

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

crons.interval(
  "verify pending domain dns",
  { minutes: 10 },
  internal.domainActions.runScheduledVerificationBatch,
  {}
);

crons.hourly(
  "purge expired pending attachments",
  { minuteUTC: 15 },
  internal.cleanup.purgeExpiredPendingAttachments,
  { depth: 0 }
);

crons.hourly(
  "prune old delivery events",
  { minuteUTC: 45 },
  internal.cleanup.pruneOldDeliveryEvents,
  { depth: 0 }
);

export default crons;
