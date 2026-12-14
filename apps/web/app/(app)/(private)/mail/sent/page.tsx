/**
 * Live Sent folder page backed by auth-scoped Convex messages.
 * @module app/(private)/mail/sent/page
 */

"use client";

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function SentPage() {
  return <MailFolderView folder="sent" />;
}
