/**
 * Live Starred folder page backed by auth-scoped Convex messages.
 * @module app/(private)/mail/starred/page
 */

"use client";

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function StarredPage() {
  return <MailFolderView folder="starred" />;
}
