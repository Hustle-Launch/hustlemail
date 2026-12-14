import { MailFolderLoadingSkeleton } from "@/components/mail/mail-workspace-provider";

export default function LabelFolderLoading() {
  return (
    <div className="flex flex-col h-full">
      <div className="px-4 py-3 border-b shrink-0">
        <div className="h-6 w-36 rounded bg-muted animate-pulse" />
      </div>
      <MailFolderLoadingSkeleton label="Loading labeled messages…" />
    </div>
  );
}
