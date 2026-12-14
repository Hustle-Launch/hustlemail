/**
 * Live Trash folder page backed by auth-scoped Convex messages.
 * @module app/(private)/mail/trash/page
 */

"use client";

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function TrashPage() {
  return <MailFolderView folder="trash" />;
}
