/**
 * Loading skeleton for `/mail/drafts`.
 */

import { MailFolderLoadingSkeleton } from "@/components/mail/mail-workspace-provider";

export default function DraftsLoading() {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b shrink-0">
        <div className="h-6 w-24 rounded bg-muted animate-pulse" />
      </div>
      <MailFolderLoadingSkeleton label="Loading drafts…" />
    </div>
  );
}
