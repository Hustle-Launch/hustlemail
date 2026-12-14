/**
 * Live Inbox page backed by auth-scoped Convex messages.
 * @module app/(private)/mail/inbox/page
 */

"use client";

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function InboxPage() {
  return <MailFolderView folder="inbox" />;
}
