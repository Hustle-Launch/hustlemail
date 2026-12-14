/**
 * Loading skeleton for `/mail/spam`.
 */

import { MailFolderLoadingSkeleton } from "@/components/mail/mail-workspace-provider";

export default function SpamLoading() {
  return <MailFolderLoadingSkeleton label="Loading spam messages…" />;
}
