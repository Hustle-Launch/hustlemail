/**
 * Scheduled Convex maintenance jobs:
 * - Hourly cleanup of expired pending attachment uploads (>2h old)
 * - Hourly pruning of stale deliveryEvents (>24h unapplied or >30d applied)
 */

import { cronJobs } from "convex/server";
import { internal } from "./_generated/api";

const crons = cronJobs();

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
