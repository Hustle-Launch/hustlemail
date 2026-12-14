/**
 * Live Compose page wired to auth-scoped Convex mailboxes/messages (`queries:getMessage`,
 * `attachments:generateUploadUrl`, `attachments:registerPendingAttachment`,
 * `attachments:deletePendingAttachment`, `mutations:recordSentMessage`) and `POST /api/send`.
 * - Uploads attachments directly to Convex File Storage (bypassing Vercel 4.5 MB ceiling),
 *   sending only verified `{ storageId }` references to `POST /api/send`.
 * - Preserves `storageId` in `FrozenSentRecord` so "Retry Save to Sent" matches the HMAC receipt.
 * - Maps HTTP 422 suppressed-recipient errors with owner-only `/dashboard/security` CTAs.
 * @module app/(private)/mail/compose/page
 */

"use client";

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery } from "convex/react";
import { AlertCircle, ArrowLeft, Eye, Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  DashboardErrorBoundary,
  DashboardUnauthenticatedState,
} from "@/components/dashboard/dashboard-convex-states";
import {
  MailFolderLoadingSkeleton,
  MailNoMailboxesState,
  MailUnavailableState,
  useMailWorkspace,
} from "@/components/mail/mail-workspace-provider";
import {
  ComposeEditor,
  type ComposeErrorBanner,
  type ComposeSubmitPayload,
  type DeliveredRecoveryState,
  type UploadedComposeAttachment,
} from "@/components/mail/compose-editor";
import {
  attachmentsDeletePendingRef,
  attachmentsGenerateUploadUrlRef,
  attachmentsRegisterPendingRef,
  mutationsRecordSentMessageRef,
  queriesGetMessageRef,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  buildForwardHtml,
  buildForwardSubject,
  buildMailRouteHref,
  buildOutboundReferences,
  buildQuotedReplyHtml,
  buildReplyRecipients,
  buildReplySubject,
  formatMailSendApiError,
  getMailboxEmailAddress,
  sanitizeAttachmentMimeType,
  sanitizeOutboundHeaderMessageId,
} from "@/lib/mail";

type ComposeMode = "new" | "reply" | "replyAll" | "forward";

interface FrozenSentRecord {
  mailboxId: string;
  to: string[];
  cc: string[];
  subject: string;
  bodyText: string;
  bodyHtml: string;
  inReplyTo?: string;
  providerMessageId: string;
  deliveryReceipt: string;
  attachments: Array<{
    filename: string;
    contentType: string;
    size: number;
    storageId?: string;
  }>;
  errorMessage: string;
}

function ComposeLiveInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    isAuthLoading,
    isAuthenticated,
    mailboxesLoading,
    webmailMailboxes,
    writableMailboxes,
    selectedMailboxId,
    onlyAliases,
  } = useMailWorkspace();

  const replyToId = searchParams.get("replyTo")?.trim() || null;
  const replyAllId = searchParams.get("replyAll")?.trim() || null;
  const forwardId = searchParams.get("forward")?.trim() || null;

  const mode: ComposeMode = replyAllId
    ? "replyAll"
    : replyToId
      ? "reply"
      : forwardId
        ? "forward"
        : "new";
  const sourceMessageId = replyAllId ?? replyToId ?? forwardId;

  const originalMessage = useQuery(
    queriesGetMessageRef,
    isAuthenticated && sourceMessageId
      ? { messageId: sourceMessageId, includeThread: false }
      : "skip"
  );

  const generateUploadUrl = useMutation(attachmentsGenerateUploadUrlRef);
  const registerPendingAttachment = useMutation(attachmentsRegisterPendingRef);
  const deletePendingAttachment = useMutation(attachmentsDeletePendingRef);
  const recordSentMessage = useMutation(mutationsRecordSentMessageRef);

  const [submitError, setSubmitError] = useState<ComposeErrorBanner | null>(
    null
  );
  const [frozenSent, setFrozenSent] = useState<FrozenSentRecord | null>(null);
  const [isRetryingSave, setIsRetryingSave] = useState(false);
  const [isRedirectingAfterSend, setIsRedirectingAfterSend] = useState(false);
  const [resetCounter, setResetCounter] = useState(0);
  const sendingRef = useRef(false);
  const retryingSaveRef = useRef(false);
  const redirectingRef = useRef(false);

  // Clear stale error/recovery state whenever compose mode or source message changes
  useEffect(() => {
    setSubmitError(null);
    setFrozenSent(null);
    setIsRedirectingAfterSend(false);
    sendingRef.current = false;
    retryingSaveRef.current = false;
    redirectingRef.current = false;
  }, [mode, sourceMessageId]);

  const defaultMailboxId = useMemo(() => {
    if (
      originalMessage &&
      writableMailboxes.some((mb) => mb._id === originalMessage.mailboxId)
    ) {
      return originalMessage.mailboxId;
    }
    if (
      selectedMailboxId &&
      writableMailboxes.some((mb) => mb._id === selectedMailboxId)
    ) {
      return selectedMailboxId;
    }
    return writableMailboxes[0]?._id ?? "";
  }, [originalMessage, writableMailboxes, selectedMailboxId]);

  const defaultMailboxAddress = useMemo(() => {
    const mb = writableMailboxes.find((item) => item._id === defaultMailboxId);
    return mb ? getMailboxEmailAddress(mb) : null;
  }, [writableMailboxes, defaultMailboxId]);

  const initialComposeFields = useMemo(() => {
    if (!originalMessage || mode === "new") {
      return {
        modeTitle: "New Message",
        initialTo: "",
        initialCc: "",
        initialSubject: "",
        initialBodyHtml: "",
      };
    }

    if (mode === "forward") {
      return {
        modeTitle: "Forward",
        initialTo: "",
        initialCc: "",
        initialSubject: buildForwardSubject(originalMessage.subject),
        initialBodyHtml: buildForwardHtml(originalMessage),
      };
    }

    const recipients = buildReplyRecipients(
      originalMessage,
      mode === "replyAll" ? "replyAll" : "reply",
      defaultMailboxAddress
    );

    return {
      modeTitle: mode === "replyAll" ? "Reply All" : "Reply",
      initialTo: recipients.to.join(", "),
      initialCc: recipients.cc.join(", "),
      initialSubject: buildReplySubject(originalMessage.subject),
      initialBodyHtml: buildQuotedReplyHtml(originalMessage),
    };
  }, [originalMessage, mode, defaultMailboxAddress]);

  const handleUploadAttachment = useCallback(
    async (
      targetMailboxId: string,
      file: File,
      signal: AbortSignal
    ): Promise<UploadedComposeAttachment> => {
      let uploadUrl: string;
      try {
        const res = await generateUploadUrl({ mailboxId: targetMailboxId });
        uploadUrl = res.uploadUrl;
      } catch (err: unknown) {
        throw new Error(
          formatConvexError(err, "Could not prepare attachment upload.")
        );
      }

      if (signal.aborted) {
        throw new DOMException("Upload aborted", "AbortError");
      }

      const safeMime =
        sanitizeAttachmentMimeType(file.type) ?? "application/octet-stream";

      const uploadRes = await fetch(uploadUrl, {
        method: "POST",
        headers: {
          "Content-Type": safeMime,
        },
        body: file,
        signal,
      });

      if (!uploadRes.ok) {
        throw new Error("Could not upload attachment to storage.");
      }

      const uploadJson = (await uploadRes.json()) as { storageId?: unknown };
      const storageId =
        typeof uploadJson?.storageId === "string"
          ? uploadJson.storageId.trim()
          : "";
      if (!storageId) {
        throw new Error("Storage did not return an attachment identifier.");
      }

      try {
        return await registerPendingAttachment({
          mailboxId: targetMailboxId,
          storageId,
          filename: file.name.trim(),
          contentType: safeMime,
        });
      } catch (err: unknown) {
        throw new Error(
          formatConvexError(err, "Attachment did not pass validation.")
        );
      }
    },
    [generateUploadUrl, registerPendingAttachment]
  );

  const handleDeletePendingAttachment = useCallback(
    async (storageId: string) => {
      await deletePendingAttachment({ storageId });
    },
    [deletePendingAttachment]
  );

  const handleSend = useCallback(
    async (data: ComposeSubmitPayload) => {
      if (
        sendingRef.current ||
        redirectingRef.current ||
        isRedirectingAfterSend
      ) {
        return;
      }
      sendingRef.current = true;
      setSubmitError(null);

      try {
        const inReplyTo =
          (mode === "reply" || mode === "replyAll") &&
          originalMessage &&
          originalMessage.mailboxId === data.mailboxId
            ? sanitizeOutboundHeaderMessageId(originalMessage.messageId)
            : undefined;
        const references = inReplyTo
          ? buildOutboundReferences(originalMessage?.references, inReplyTo)
          : undefined;

        const storageRefs = data.attachments.map((att) => ({
          storageId: att.storageId,
        }));
        const fallbackAttachmentMeta = data.attachments.map((att) => ({
          filename: att.filename,
          contentType: att.contentType,
          size: att.size,
          storageId: att.storageId,
        }));

        let res: Response;
        try {
          res = await fetch("/api/send", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              mailboxId: data.mailboxId,
              to: data.to,
              cc: data.cc.length > 0 ? data.cc : undefined,
              bcc: data.bcc.length > 0 ? data.bcc : undefined,
              subject: data.subject,
              text: data.bodyText,
              html: data.bodyHtml,
              inReplyTo,
              references,
              attachments: storageRefs.length > 0 ? storageRefs : undefined,
            }),
          });
        } catch {
          setSubmitError({
            message:
              "Network error while contacting the outbound email relay. Your draft is intact—please try again.",
          });
          return;
        }

        type SendApiResponseBody = {
          success?: boolean;
          id?: string | null;
          deliveryReceipt?: string | null;
          attachments?: Array<{
            filename: string;
            contentType: string;
            size: number;
            storageId?: string;
          }>;
          error?: unknown;
          upgradeUrl?: unknown;
          suppressedRecipients?: unknown;
        };
        const parsedBody: SendApiResponseBody | null = await (async () => {
          try {
            const rawText = await res.text();
            if (!rawText) return null;
            return JSON.parse(rawText) as SendApiResponseBody;
          } catch {
            return null;
          }
        })();

        if (!res.ok) {
          setSubmitError(
            formatMailSendApiError(res.status, parsedBody, {
              isDomainOwner: data.mailboxRole === "owner",
              domainId: data.domainId,
            })
          );
          return;
        }

        const providerMessageId =
          typeof parsedBody?.id === "string" ? parsedBody.id.trim() : "";
        const deliveryReceipt =
          typeof parsedBody?.deliveryReceipt === "string"
            ? parsedBody.deliveryReceipt.trim()
            : "";
        const attachmentMeta = Array.isArray(parsedBody?.attachments)
          ? parsedBody.attachments
          : fallbackAttachmentMeta;

        if (!providerMessageId || !deliveryReceipt) {
          setFrozenSent({
            mailboxId: data.mailboxId,
            to: data.to,
            cc: data.cc,
            subject: data.subject,
            bodyText: data.bodyText,
            bodyHtml: data.bodyHtml,
            inReplyTo,
            providerMessageId,
            deliveryReceipt,
            attachments: attachmentMeta,
            errorMessage:
              "Relay confirmed delivery without a verifiable save receipt.",
          });
          return;
        }

        // Persist sent message in Convex Sent folder using the server-minted receipt
        try {
          await recordSentMessage({
            mailboxId: data.mailboxId,
            to: data.to,
            cc: data.cc.length > 0 ? data.cc : undefined,
            subject: data.subject,
            bodyText: data.bodyText,
            bodyHtml: data.bodyHtml,
            inReplyTo,
            providerMessageId,
            deliveryReceipt,
            attachments:
              attachmentMeta.length > 0 ? attachmentMeta : undefined,
          });
          redirectingRef.current = true;
          setIsRedirectingAfterSend(true);
          router.push(buildMailRouteHref("/mail/sent", data.mailboxId));
        } catch (err: unknown) {
          setFrozenSent({
            mailboxId: data.mailboxId,
            to: data.to,
            cc: data.cc,
            subject: data.subject,
            bodyText: data.bodyText,
            bodyHtml: data.bodyHtml,
            inReplyTo,
            providerMessageId,
            deliveryReceipt,
            attachments: attachmentMeta,
            errorMessage: formatConvexError(
              err,
              "Temporary backend error while recording Sent message."
            ),
          });
        }
      } finally {
        sendingRef.current = false;
      }
    },
    [isRedirectingAfterSend, mode, originalMessage, recordSentMessage, router]
  );

  const handleRetrySaveToSent = useCallback(async () => {
    if (
      !frozenSent ||
      retryingSaveRef.current ||
      redirectingRef.current ||
      isRedirectingAfterSend
    ) {
      return;
    }
    if (!frozenSent.providerMessageId || !frozenSent.deliveryReceipt) {
      setFrozenSent((prev) =>
        prev
          ? {
              ...prev,
              errorMessage:
                "No valid delivery receipt is available for retry. Your email was already delivered.",
            }
          : null
      );
      return;
    }

    retryingSaveRef.current = true;
    setIsRetryingSave(true);
    try {
      await recordSentMessage({
        mailboxId: frozenSent.mailboxId,
        to: frozenSent.to,
        cc: frozenSent.cc.length > 0 ? frozenSent.cc : undefined,
        subject: frozenSent.subject,
        bodyText: frozenSent.bodyText,
        bodyHtml: frozenSent.bodyHtml,
        inReplyTo: frozenSent.inReplyTo,
        providerMessageId: frozenSent.providerMessageId,
        deliveryReceipt: frozenSent.deliveryReceipt,
        attachments:
          frozenSent.attachments.length > 0
            ? frozenSent.attachments
            : undefined,
      });
      redirectingRef.current = true;
      setIsRedirectingAfterSend(true);
      router.push(buildMailRouteHref("/mail/sent", frozenSent.mailboxId));
    } catch (err: unknown) {
      setFrozenSent((prev) =>
        prev
          ? {
              ...prev,
              errorMessage: formatConvexError(
                err,
                "Could not save Sent copy yet. Please retry."
              ),
            }
          : null
      );
    } finally {
      retryingSaveRef.current = false;
      setIsRetryingSave(false);
    }
  }, [frozenSent, isRedirectingAfterSend, recordSentMessage, router]);

  const handleDismissRecovery = useCallback(() => {
    if (redirectingRef.current || isRedirectingAfterSend) return;
    setFrozenSent(null);
    setSubmitError(null);
    setResetCounter((c) => c + 1);
    router.replace(buildMailRouteHref("/mail/compose", selectedMailboxId));
  }, [isRedirectingAfterSend, router, selectedMailboxId]);

  const handleDiscard = useCallback(() => {
    if (redirectingRef.current || isRedirectingAfterSend) return;
    router.push(buildMailRouteHref("/mail/inbox", selectedMailboxId));
  }, [isRedirectingAfterSend, router, selectedMailboxId]);

  if (
    isAuthLoading ||
    mailboxesLoading ||
    (isAuthenticated &&
      Boolean(sourceMessageId) &&
      originalMessage === undefined)
  ) {
    return (
      <div className="flex flex-col h-full">
        <div className="px-4 py-3 border-b shrink-0">
          <h1 className="font-semibold text-base">Compose</h1>
        </div>
        <MailFolderLoadingSkeleton label="Loading compose workspace…" />
      </div>
    );
  }

  if (!isAuthenticated) {
    return (
      <div className="flex h-full items-center justify-center p-6">
        <div className="w-full max-w-lg">
          <DashboardUnauthenticatedState
            redirectPath={buildMailRouteHref("/mail/compose", selectedMailboxId)}
            resourceLabel="compose"
            testId="mail-compose-unauthenticated"
          />
        </div>
      </div>
    );
  }

  if (webmailMailboxes.length === 0) {
    return <MailNoMailboxesState onlyAliases={onlyAliases} />;
  }

  if (writableMailboxes.length === 0) {
    return (
      <div
        data-testid="mail-compose-readonly-state"
        className="flex h-full flex-col items-center justify-center p-8 text-center"
      >
        <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-muted">
          <Eye className="h-6 w-6 text-muted-foreground" aria-hidden="true" />
        </div>
        <h1 className="text-lg font-semibold">Read-only mailbox access</h1>
        <p className="mt-2 max-w-md text-sm text-muted-foreground">
          You currently have read-only access to your assigned mailboxes. Ask a
          domain owner to grant member access, or create your own mailbox to
          send email.
        </p>
        <div className="mt-5 flex flex-wrap items-center justify-center gap-3">
          <Button asChild variant="outline">
            <Link href={buildMailRouteHref("/mail/inbox", selectedMailboxId)}>
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden="true" />
              Back to Inbox
            </Link>
          </Button>
          <Button asChild>
            <Link href="/dashboard/mailboxes">Manage Mailboxes</Link>
          </Button>
        </div>
      </div>
    );
  }

  const missingSourceNotice =
    Boolean(sourceMessageId) && originalMessage === null;

  const deliveredRecovery: DeliveredRecoveryState | null = frozenSent
    ? {
        recipientSummary: frozenSent.to.join(", "),
        subject: frozenSent.subject,
        errorMessage: frozenSent.errorMessage,
      }
    : null;

  return (
    <div className="flex flex-col h-full">
      {missingSourceNotice && (
        <div
          role="status"
          className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-200 shrink-0"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>
            The original message could not be loaded for quoting. Starting a
            blank message instead.
          </span>
        </div>
      )}

      <div className="flex-1 min-h-0">
        <ComposeEditor
          key={`${mode}:${sourceMessageId ?? "new"}:${resetCounter}`}
          modeTitle={initialComposeFields.modeTitle}
          mailboxes={writableMailboxes}
          initialMailboxId={defaultMailboxId}
          initialTo={initialComposeFields.initialTo}
          initialCc={initialComposeFields.initialCc}
          initialSubject={initialComposeFields.initialSubject}
          initialBodyHtml={initialComposeFields.initialBodyHtml}
          submitError={submitError}
          deliveredRecovery={deliveredRecovery}
          isRetryingSave={isRetryingSave}
          isRedirecting={isRedirectingAfterSend}
          onUploadAttachment={handleUploadAttachment}
          onDeletePendingAttachment={handleDeletePendingAttachment}
          onRetrySaveToSent={handleRetrySaveToSent}
          onDismissRecovery={handleDismissRecovery}
          onSend={handleSend}
          onDiscard={handleDiscard}
        />
      </div>
    </div>
  );
}

export default function ComposePage() {
  const { convexEnabled, selectedMailboxId } = useMailWorkspace();

  if (!convexEnabled) {
    return (
      <MailUnavailableState
        title="Live email compose is unavailable"
        testId="mail-compose-backend-unavailable"
      />
    );
  }

  return (
    <DashboardErrorBoundary
      resetKey={`compose:${selectedMailboxId ?? ""}`}
      title="Unable to load compose editor"
      fallbackMessage="We could not prepare the compose workspace right now. Please try again."
      testId="mail-compose-error-state"
    >
      <Suspense
        fallback={
          <div className="flex h-full items-center justify-center">
            <Loader2
              className="h-8 w-8 animate-spin text-muted-foreground"
              aria-hidden="true"
            />
          </div>
        }
      >
        <ComposeLiveInner />
      </Suspense>
    </DashboardErrorBoundary>
  );
}
