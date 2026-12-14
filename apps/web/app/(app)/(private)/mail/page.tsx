/**
 * Root `/mail` route redirect — forwards cleanly to `/mail/inbox` while preserving `?mailboxId=`.
 * @module app/(private)/mail/page
 */

import { redirect } from "next/navigation";
import { buildMailRouteHref } from "@/lib/mail";

export default async function MailIndexPage({
  searchParams,
}: {
  searchParams: Promise<{ mailboxId?: string | string[] }>;
}) {
  const params = await searchParams;
  const rawMailboxId = Array.isArray(params.mailboxId)
    ? params.mailboxId[0]
    : params.mailboxId;
  redirect(buildMailRouteHref("/mail/inbox", rawMailboxId ?? null));
}
