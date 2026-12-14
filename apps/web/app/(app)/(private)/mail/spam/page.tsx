/**
 * Live Spam folder view backed by `queries:listMessages` (`folder: "spam"`).
 * @module app/(private)/mail/spam/page
 */

import { MailFolderView } from "@/components/mail/mail-folder-view";

export default function SpamPage() {
  return <MailFolderView folder="spam" />;
}
