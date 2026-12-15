/**
 * Live Compose page wired to:
 * - Private per-user server draft autosave (`drafts:save`, `drafts:get`, `drafts:discard`)
 *   with zero-remount `?draftId=` adoption and offline `localStorage` reconciliation.
 * - Direct Convex File Storage uploads (`attachments:generateUploadUrl`,
 *   `attachments:registerPendingAttachment`, `attachments:deletePendingAttachment`).
 * - Resilient queued outbound sending (`POST /api/send` with `deliveryMode: "queued"`,
 *   stable `idempotencyKey`, and atomic server-side draft cleanup) redirecting to `/mail/sent`.
 * @module app/(private)/mail/compose/page
 */

"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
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
  type SaveDraftCallbackArgs,
  type UploadedComposeAttachment,
} from "@/components/mail/compose-editor";
import {
  attachmentsDeletePendingRef,
  attachmentsGenerateUploadUrlRef,
  attachmentsRegisterPendingRef,
  draftsDiscardRef,
  draftsGetRef,
  draftsSaveRef,
  mutationsRecordSentMessageRef,
  queriesGetMessageRef,
  type DraftComposeMode,
} from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  buildDraftSlotKey,
  loadLocalDraftBackup,
  reconcileDraftState,
} from "@/lib/draft-autosave";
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

function getModeTitle(mode: DraftComposeMode): string {
  switch (mode) {
    case "replyAll":
      return "Reply All";
    case "reply":
      return "Reply";
    case "forward":
      return "Forward";
    case "new":
    default:
      return "New Message";
  }
}

function ComposeLiveInner() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const {
    isAuthLoading,
    isAuthenticated,
    currentUserId,
    hasManagedOutbound,
    isProLoading,
    mailboxesLoading,
    webmailMailboxes,
    writableMailboxes,
    selectedMailboxId,
    onlyAliases,
  } = useMailWorkspace();

  const urlDraftId = searchParams.get("draftId")?.trim() || null;
  const replyToId = searchParams.get("replyTo")?.trim() || null;
  const replyAllId = searchParams.get("replyAll")?.trim() || null;
  const forwardId = searchParams.get("forward")?.trim() || null;

  const urlMode: DraftComposeMode = replyAllId
    ? "replyAll"
    : replyToId
      ? "reply"
      : forwardId
        ? "forward"
        : "new";
  const sourceMessageId = replyAllId ?? replyToId ?? forwardId;

  // Track draftId adopted by THIS live ComposeEditor session so router.replace(?draftId=...)
  // NEVER triggers a loading skeleton flash or remounts TipTap mid-typing!
  // `seenInUrl` prevents reactive Convex counter updates (which re-render before async
  // router.replace commits searchParams) from wiping the pending adoption!
  const adoptedDraftIdRef = useRef<{ id: string; seenInUrl: boolean } | null>(
    null
  );
  const adopted = adoptedDraftIdRef.current;
  if (adopted) {
    if (urlDraftId === adopted.id) {
      if (!adopted.seenInUrl) {
        adoptedDraftIdRef.current = { id: adopted.id, seenInUrl: true };
      }
    } else if (urlDraftId && urlDraftId !== adopted.id) {
      // Navigated externally to a different draft
      adoptedDraftIdRef.current = null;
    } else if (!urlDraftId && adopted.seenInUrl) {
      // URL previously had the adopted draftId and user navigated back to a blank compose URL
      adoptedDraftIdRef.current = null;
    }
  }
  const isAdoptedSelfNav = Boolean(
    urlDraftId && adoptedDraftIdRef.current?.id === urlDraftId
  );

  const serverDraft = useQuery(
    draftsGetRef,
    isAuthenticated && urlDraftId && !isAdoptedSelfNav
      ? { draftId: urlDraftId }
      : "skip"
  );

  const originalMessage = useQuery(
    queriesGetMessageRef,
    isAuthenticated && sourceMessageId && !urlDraftId
      ? { messageId: sourceMessageId, includeThread: false }
      : "skip"
  );

  const generateUploadUrl = useMutation(attachmentsGenerateUploadUrlRef);
  const registerPendingAttachment = useMutation(attachmentsRegisterPendingRef);
  const deletePendingAttachment = useMutation(attachmentsDeletePendingRef);
  const saveDraftMutation = useMutation(draftsSaveRef);
  const discardDraftMutation = useMutation(draftsDiscardRef);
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

  // Stable editor session key: changes ONLY on external navigation to a different draft/source/reset,
  // NEVER when first-save adopts `?draftId=`!
  const effectiveExternalDraftKey = isAdoptedSelfNav ? "session" : (urlDraftId ?? "session");
  const editorSessionKey = `${effectiveExternalDraftKey}:${urlMode}:${sourceMessageId ?? "new"}:${resetCounter}`;

  // Clear transient error/recovery state when switching external compose sessions
  useEffect(() => {
    setSubmitError(null);
    setFrozenSent(null);
    setIsRedirectingAfterSend(false);
    sendingRef.current = false;
    retryingSaveRef.current = false;
    redirectingRef.current = false;
  }, [editorSessionKey]);

  const defaultMailboxId = useMemo(() => {
    if (
      serverDraft &&
      writableMailboxes.some((mb) => mb._id === serverDraft.mailboxId)
    ) {
      return serverDraft.mailboxId;
    }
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
  }, [serverDraft, originalMessage, writableMailboxes, selectedMailboxId]);

  const defaultMailboxAddress = useMemo(() => {
    const mb = writableMailboxes.find((item) => item._id === defaultMailboxId);
    return mb ? getMailboxEmailAddress(mb) : null;
  }, [writableMailboxes, defaultMailboxId]);

  // Reconcile server draft + localStorage offline backup (supports both `?draftId=` reload
  // and pre-1000ms / offline brand-new compose reload!).
  const reconciledCompose = useMemo(() => {
    const slotKey = buildDraftSlotKey({
      draftId: urlDraftId,
      mode: urlMode,
      sourceMessageId,
    });
    const localBackup =
      currentUserId && defaultMailboxId
        ? loadLocalDraftBackup(currentUserId, defaultMailboxId, slotKey)
        : null;

    const reconciled = reconcileDraftState(
      urlDraftId && !isAdoptedSelfNav ? (serverDraft ?? null) : null,
      localBackup
    );

    if (reconciled.action === "use_server" || reconciled.action === "use_local_flush") {
      const d = reconciled.draft;
      return {
        modeTitle: getModeTitle(d.mode),
        draftMode: d.mode,
        sourceMessageId: d.sourceMessageId,
        inReplyTo: d.inReplyTo,
        references: d.references,
        composeKey: d.composeKey,
        draftId: d.draftId ?? null,
        revision: d.revision,
        initialTo: d.to,
        initialCc: d.cc,
        initialSubject: d.subject,
        initialBodyHtml: d.bodyHtml,
        initialBodyText: d.bodyText,
        initialAttachments: d.attachments,
        autoFlush: reconciled.action === "use_local_flush",
        conflictDraft: null,
      };
    }

    if (reconciled.action === "conflict") {
      const loc = reconciled.localDraft;
      return {
        modeTitle: getModeTitle(loc.mode),
        draftMode: loc.mode,
        sourceMessageId: loc.sourceMessageId,
        inReplyTo: loc.inReplyTo,
        references: loc.references,
        composeKey: loc.composeKey,
        draftId: reconciled.serverDraft.draftId ?? loc.draftId ?? null,
        revision: reconciled.serverDraft.revision,
        initialTo: loc.to,
        initialCc: loc.cc,
        initialSubject: loc.subject,
        initialBodyHtml: loc.bodyHtml,
        initialBodyText: loc.bodyText,
        initialAttachments: loc.attachments,
        autoFlush: false,
        conflictDraft: reconciled.serverDraft,
      };
    }

    // No restored draft — initialize from Reply / Reply All / Forward or blank New Message
    if (!originalMessage || urlMode === "new") {
      return {
        modeTitle: "New Message",
        draftMode: "new" as DraftComposeMode,
        sourceMessageId: undefined,
        inReplyTo: undefined,
        references: undefined,
        composeKey: undefined,
        draftId: null,
        revision: 0,
        initialTo: "",
        initialCc: "",
        initialSubject: "",
        initialBodyHtml: "",
        initialBodyText: "",
        initialAttachments: [],
        autoFlush: false,
        conflictDraft: null,
      };
    }

    const inReplyToHeader =
      (urlMode === "reply" || urlMode === "replyAll") &&
      originalMessage.mailboxId === defaultMailboxId
        ? sanitizeOutboundHeaderMessageId(originalMessage.messageId)
        : undefined;
    const referencesHeader = inReplyToHeader
      ? buildOutboundReferences(originalMessage.references, inReplyToHeader)
      : undefined;

    if (urlMode === "forward") {
      return {
        modeTitle: "Forward",
        draftMode: "forward" as DraftComposeMode,
        sourceMessageId: originalMessage._id,
        inReplyTo: undefined,
        references: undefined,
        composeKey: undefined,
        draftId: null,
        revision: 0,
        initialTo: "",
        initialCc: "",
        initialSubject: buildForwardSubject(originalMessage.subject),
        initialBodyHtml: buildForwardHtml(originalMessage),
        initialBodyText: undefined,
        initialAttachments: [],
        autoFlush: false,
        conflictDraft: null,
      };
    }

    const recipients = buildReplyRecipients(
      originalMessage,
      urlMode === "replyAll" ? "replyAll" : "reply",
      defaultMailboxAddress
    );

    return {
      modeTitle: urlMode === "replyAll" ? "Reply All" : "Reply",
      draftMode: urlMode,
      sourceMessageId: originalMessage._id,
      inReplyTo: inReplyToHeader,
      references: referencesHeader,
      composeKey: undefined,
      draftId: null,
      revision: 0,
      initialTo: recipients.to.join(", "),
      initialCc: recipients.cc.join(", "),
      initialSubject: buildReplySubject(originalMessage.subject),
      initialBodyHtml: buildQuotedReplyHtml(originalMessage),
      initialBodyText: undefined,
      initialAttachments: [],
      autoFlush: false,
      conflictDraft: null,
    };
  }, [
    currentUserId,
    defaultMailboxAddress,
    defaultMailboxId,
    isAdoptedSelfNav,
    originalMessage,
    serverDraft,
    sourceMessageId,
    urlDraftId,
    urlMode,
  ]);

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
      return await deletePendingAttachment({ storageId });
    },
    [deletePendingAttachment]
  );

  const handleSaveDraft = useCallback(
    async (args: SaveDraftCallbackArgs) => {
      return await saveDraftMutation(args);
    },
    [saveDraftMutation]
  );

  const handleDraftAdopted = useCallback(
    (newDraftId: string) => {
      adoptedDraftIdRef.current = { id: newDraftId, seenInUrl: false };
      const nextParams = new URLSearchParams(searchParams.toString());
      nextParams.set("draftId", newDraftId);
      if (defaultMailboxId && !nextParams.get("mailboxId")) {
        nextParams.set("mailboxId", defaultMailboxId);
      }
      router.replace(`/mail/compose?${nextParams.toString()}`, {
        scroll: false,
      });
    },
    [defaultMailboxId, router, searchParams]
  );

  const handleDiscardDraft = useCallback(
    async (args: {
      draftId?: string;
      mailboxId: string;
      composeKey: string;
    }) => {
      adoptedDraftIdRef.current = null;
      await discardDraftMutation({
        draftId: args.draftId,
        mailboxId: args.mailboxId,
        composeKey: args.composeKey,
      });
    },
    [discardDraftMutation]
  );

  const handleSend = useCallback(
    async (data: ComposeSubmitPayload): Promise<boolean> => {
      if (
        sendingRef.current ||
        redirectingRef.current ||
        isRedirectingAfterSend
      ) {
        return false;
      }
      sendingRef.current = true;
      setSubmitError(null);

      try {
        const inReplyTo =
          data.inReplyTo ??
          ((urlMode === "reply" || urlMode === "replyAll") &&
          originalMessage &&
          originalMessage.mailboxId === data.mailboxId
            ? sanitizeOutboundHeaderMessageId(originalMessage.messageId)
            : undefined);
        const references =
          data.references ??
          (inReplyTo
            ? buildOutboundReferences(originalMessage?.references, inReplyTo)
            : undefined);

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
              deliveryMode: "queued",
              idempotencyKey: data.idempotencyKey,
              draftId: data.draftId,
              composeKey: data.composeKey,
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
          return false;
        }

        type SendApiResponseBody = {
          success?: boolean;
          queued?: boolean;
          queueId?: string | null;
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
          return false;
        }

        // Durable queued path (HTTP 202): server atomically enqueued + deleted draft
        if (res.status === 202 || parsedBody?.queued) {
          redirectingRef.current = true;
          setIsRedirectingAfterSend(true);
          router.push(buildMailRouteHref("/mail/sent", data.mailboxId));
          return true;
        }

        // Legacy direct fallback (HTTP 200 with deliveryReceipt)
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
          return false;
        }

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
          return true;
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
          return false;
        }
      } finally {
        sendingRef.current = false;
      }
    },
    [
      isRedirectingAfterSend,
      originalMessage,
      recordSentMessage,
      router,
      urlMode,
    ]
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
    adoptedDraftIdRef.current = null;
    setFrozenSent(null);
    setSubmitError(null);
    setResetCounter((c) => c + 1);
    router.replace(buildMailRouteHref("/mail/compose", selectedMailboxId));
  }, [isRedirectingAfterSend, router, selectedMailboxId]);

  const handleCloseKeepDraft = useCallback(
    (hasSavedDraft: boolean) => {
      if (redirectingRef.current || isRedirectingAfterSend) return;
      router.push(
        buildMailRouteHref(
          hasSavedDraft ? "/mail/drafts" : "/mail/inbox",
          selectedMailboxId
        )
      );
    },
    [isRedirectingAfterSend, router, selectedMailboxId]
  );

  const handleDiscard = useCallback(() => {
    if (redirectingRef.current || isRedirectingAfterSend) return;
    adoptedDraftIdRef.current = null;
    router.push(buildMailRouteHref("/mail/inbox", selectedMailboxId));
  }, [isRedirectingAfterSend, router, selectedMailboxId]);

  const isLoadingExternalDraft =
    isAuthenticated &&
    Boolean(urlDraftId) &&
    !isAdoptedSelfNav &&
    serverDraft === undefined;
  const isLoadingSourceMessage =
    isAuthenticated &&
    Boolean(sourceMessageId) &&
    !urlDraftId &&
    originalMessage === undefined;

  if (
    isAuthLoading ||
    mailboxesLoading ||
    isLoadingExternalDraft ||
    isLoadingSourceMessage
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
    Boolean(sourceMessageId) && !urlDraftId && originalMessage === null;
  const missingDraftNotice =
    Boolean(urlDraftId) && !isAdoptedSelfNav && serverDraft === null;

  const deliveredRecovery: DeliveredRecoveryState | null = frozenSent
    ? {
        recipientSummary: frozenSent.to.join(", "),
        subject: frozenSent.subject,
        errorMessage: frozenSent.errorMessage,
      }
    : null;

  return (
    <div className="flex flex-col h-full">
      {missingDraftNotice && (
        <div
          role="status"
          className="mx-4 mt-3 flex items-start gap-2 rounded-lg border border-amber-500/40 bg-amber-950/30 px-3.5 py-2.5 text-sm text-amber-200 shrink-0"
        >
          <AlertCircle
            className="mt-0.5 h-4 w-4 shrink-0"
            aria-hidden="true"
          />
          <span>
            That saved draft was already sent or discarded. Starting a blank
            message instead.
          </span>
        </div>
      )}

      {missingSourceNotice && !missingDraftNotice && (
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
          key={editorSessionKey}
          modeTitle={reconciledCompose.modeTitle}
          mailboxes={writableMailboxes}
          initialMailboxId={defaultMailboxId}
          initialTo={reconciledCompose.initialTo}
          initialCc={reconciledCompose.initialCc}
          initialSubject={reconciledCompose.initialSubject}
          initialBodyHtml={reconciledCompose.initialBodyHtml}
          initialBodyText={reconciledCompose.initialBodyText}
          initialAttachments={reconciledCompose.initialAttachments}
          initialDraftId={reconciledCompose.draftId}
          initialDraftRevision={reconciledCompose.revision}
          initialComposeKey={reconciledCompose.composeKey}
          initialDraftMode={reconciledCompose.draftMode}
          initialSourceMessageId={reconciledCompose.sourceMessageId}
          initialInReplyTo={reconciledCompose.inReplyTo}
          initialReferences={reconciledCompose.references}
          initialAutoFlush={reconciledCompose.autoFlush}
          initialConflictDraft={reconciledCompose.conflictDraft}
          currentUserId={currentUserId}
          hasManagedOutbound={Boolean(hasManagedOutbound)}
          isProLoading={isProLoading}
          submitError={submitError}
          deliveredRecovery={deliveredRecovery}
          isRetryingSave={isRetryingSave}
          isRedirecting={isRedirectingAfterSend}
          onUploadAttachment={handleUploadAttachment}
          onDeletePendingAttachment={handleDeletePendingAttachment}
          onSaveDraft={handleSaveDraft}
          onDraftAdopted={handleDraftAdopted}
          onDiscardDraft={handleDiscardDraft}
          onClose={handleCloseKeepDraft}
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
