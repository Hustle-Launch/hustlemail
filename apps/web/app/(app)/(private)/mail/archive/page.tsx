/**
 * Live Archive folder page backed by auth-scoped Convex messages.
 * @module app/(private)/mail/archive/page
 */

"use client";

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function ArchivePage() {
  return <MailFolderView folder="archive" />;
}
