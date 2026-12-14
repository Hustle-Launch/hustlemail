/**
 * Lifted Create, Rename, and Delete Custom Label dialogs mounted once in `MailLayoutShell`.
 * Avoids nested Radix Dialog focus-trap conflicts when opened from the mobile drawer sidebar.
 */

"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useMutation } from "convex/react";
import { AlertCircle, Check, Loader2, Lock, Tag, Trash } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useMailWorkspace } from "@/components/mail/mail-workspace-provider";
import { labelsRemoveRef } from "@/lib/convex-api";
import { formatConvexError } from "@/lib/domains";
import {
  LABEL_COLORS,
  LABEL_COLOR_META,
  MAX_LABEL_NAME_CHARS,
  validateLabelNameClient,
  type LabelColor,
} from "@/lib/labels";
import { buildMailRouteHref } from "@/lib/mail";
import { cn } from "@/lib/utils";

function ColorRadioGroup({
  value,
  onChange,
  disabled,
}: {
  value: LabelColor;
  onChange: (color: LabelColor) => void;
  disabled: boolean;
}) {
  return (
    <fieldset className="space-y-2">
      <legend className="text-sm font-medium text-foreground">Color</legend>
      <div
        role="radiogroup"
        aria-label="Label color"
        className="flex flex-wrap items-center gap-2"
      >
        {LABEL_COLORS.map((color) => {
          const meta = LABEL_COLOR_META[color];
          const selected = value === color;
          return (
            <label
              key={color}
              className={cn(
                "relative inline-flex h-8 w-8 items-center justify-center rounded-full border-2 transition-transform cursor-pointer focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2 focus-within:ring-offset-background",
                meta.swatchClass,
                selected ? "scale-110 ring-2 ring-white/80" : "opacity-80 hover:opacity-100",
                disabled && "opacity-50 cursor-not-allowed"
              )}
              title={meta.label}
            >
              <input
                type="radio"
                name="label-color"
                value={color}
                checked={selected}
                disabled={disabled}
                aria-label={meta.label}
                onChange={() => onChange(color)}
                className="sr-only"
              />
              {selected && (
                <Check className="h-4 w-4 text-white drop-shadow" aria-hidden="true" />
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}

function LabelManagementDialogsLive() {
  const router = useRouter();
  const pathname = usePathname();
  const {
    selectedMailboxId,
    isPro,
    isProLoading,
    labelDialog,
    setDeletingLabelId,
    closeLabelDialog,
  } = useMailWorkspace();

  const removeLabelMutation = useMutation(labelsRemoveRef);

  const [name, setName] = useState("");
  const [color, setColor] = useState<LabelColor>("indigo");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [upgradeUrl, setUpgradeUrl] = useState<string | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [statusAnnouncement, setStatusAnnouncement] = useState("");
  const submittingRef = useRef(false);

  useEffect(() => {
    if (!labelDialog) return;
    setErrorMsg(null);
    setUpgradeUrl(null);
    submittingRef.current = false;
    setIsSubmitting(false);

    if (labelDialog.kind === "create") {
      setName("");
      setColor("indigo");
    } else if (labelDialog.kind === "rename") {
      setName(labelDialog.label.name);
      setColor(labelDialog.label.color);
    }
  }, [labelDialog]);

  const showProGateNotice = !isProLoading && !isPro;

  const handleSaveLabel = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!labelDialog || labelDialog.kind === "delete" || !selectedMailboxId) {
      return;
    }
    if (submittingRef.current) return;

    if (showProGateNotice) {
      setErrorMsg("HustleMail Pro is required to create or rename custom labels.");
      setUpgradeUrl("/dashboard/billing");
      return;
    }

    const check = validateLabelNameClient(name);
    if (!check.valid) {
      setErrorMsg(check.error);
      return;
    }

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);
    setUpgradeUrl(null);

    const targetMailboxId =
      labelDialog.kind === "rename"
        ? labelDialog.label.mailboxId
        : selectedMailboxId;
    if (!targetMailboxId) return;

    try {
      const payload =
        labelDialog.kind === "create"
          ? {
              action: "create",
              mailboxId: targetMailboxId,
              name: check.name,
              color,
            }
          : {
              action: "rename",
              mailboxId: targetMailboxId,
              labelId: labelDialog.label._id,
              name: check.name,
              color,
            };

      const res = await fetch("/api/mail/labels", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      let data: { error?: string; upgradeUrl?: string } | null = null;
      try {
        data = await res.json();
      } catch {
        data = null;
      }

      if (!res.ok) {
        setErrorMsg(
          data?.error || "Could not save label right now. Please try again."
        );
        if (
          res.status === 403 &&
          typeof data?.upgradeUrl === "string" &&
          data.upgradeUrl.startsWith("/")
        ) {
          setUpgradeUrl(data.upgradeUrl);
        }
        return;
      }

      setStatusAnnouncement(
        labelDialog.kind === "create"
          ? `Created label "${check.name}".`
          : `Renamed label to "${check.name}".`
      );
      closeLabelDialog();
    } catch {
      setErrorMsg("Network error while saving label. Please try again.");
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!labelDialog || labelDialog.kind !== "delete") {
      return;
    }
    if (submittingRef.current) return;

    submittingRef.current = true;
    setIsSubmitting(true);
    setErrorMsg(null);

    const target = labelDialog.label;
    const targetMailboxId = target.mailboxId;
    const isViewingDeletedLabel =
      pathname === `/mail/label/${encodeURIComponent(target._id)}` ||
      pathname === `/mail/label/${target._id}`;

    if (isViewingDeletedLabel) {
      setDeletingLabelId(target._id);
    }

    try {
      await removeLabelMutation({
        mailboxId: targetMailboxId,
        labelId: target._id,
      });
      setStatusAnnouncement(`Deleted label "${target.name}".`);
      closeLabelDialog();
      if (isViewingDeletedLabel) {
        router.push(buildMailRouteHref("/mail/inbox", targetMailboxId));
      }
    } catch (err: unknown) {
      if (isViewingDeletedLabel) {
        setDeletingLabelId(null);
      }
      setErrorMsg(
        formatConvexError(err, "Could not delete label right now. Please try again.")
      );
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
    }
  };

  return (
    <>
      <div role="status" aria-live="polite" className="sr-only">
        {statusAnnouncement}
      </div>

      {/* Create / Rename Label Dialog */}
      <Dialog
        open={labelDialog?.kind === "create" || labelDialog?.kind === "rename"}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) closeLabelDialog();
        }}
      >
        <DialogContent
          disableClose={isSubmitting}
          data-testid="label-editor-dialog"
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Tag className="h-4 w-4 text-indigo-400" aria-hidden="true" />
              {labelDialog?.kind === "rename" ? "Edit label" : "Create label"}
            </DialogTitle>
            <DialogDescription>
              {labelDialog?.kind === "rename"
                ? "Rename or recolor this label. Changes apply immediately to all labeled messages."
                : "Create a custom label folder for this mailbox."}
            </DialogDescription>
          </DialogHeader>

          {showProGateNotice && (
            <div
              data-testid="label-editor-pro-banner"
              className="flex items-start justify-between gap-3 rounded-lg border border-indigo-500/40 bg-indigo-950/40 px-3 py-2.5 text-xs text-indigo-100"
            >
              <div className="flex items-start gap-2">
                <Lock
                  className="mt-0.5 h-3.5 w-3.5 shrink-0 text-indigo-300"
                  aria-hidden="true"
                />
                <span>
                  HustleMail Pro is required to create and rename custom labels.
                </span>
              </div>
              <Link
                href="/dashboard/billing"
                className="shrink-0 font-medium text-indigo-200 underline hover:text-white"
              >
                Upgrade
              </Link>
            </div>
          )}

          <form onSubmit={(e) => void handleSaveLabel(e)} className="space-y-4">
            <div className="space-y-1.5">
              <label
                htmlFor="custom-label-name"
                className="block text-sm font-medium text-foreground"
              >
                Label name
              </label>
              <Input
                id="custom-label-name"
                type="text"
                maxLength={MAX_LABEL_NAME_CHARS}
                placeholder="e.g. Receipts, Clients, VIP"
                value={name}
                disabled={isSubmitting || showProGateNotice}
                onChange={(e) => {
                  setName(e.target.value);
                  setErrorMsg(null);
                }}
              />
            </div>

            <ColorRadioGroup
              value={color}
              onChange={setColor}
              disabled={isSubmitting || showProGateNotice}
            />

            {errorMsg && (
              <div
                role="alert"
                className="flex items-start justify-between gap-2 rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
              >
                <div className="flex items-start gap-2">
                  <AlertCircle
                    className="mt-0.5 h-3.5 w-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  <span>{errorMsg}</span>
                </div>
                {upgradeUrl && (
                  <Link
                    href={upgradeUrl}
                    className="shrink-0 font-medium underline hover:text-foreground"
                  >
                    Upgrade to Pro
                  </Link>
                )}
              </div>
            )}

            <DialogFooter className="gap-2">
              <Button
                type="button"
                variant="outline"
                disabled={isSubmitting}
                onClick={closeLabelDialog}
              >
                Cancel
              </Button>
              {showProGateNotice ? (
                <Button asChild>
                  <Link href="/dashboard/billing">Upgrade to Pro</Link>
                </Button>
              ) : (
                <Button type="submit" disabled={isSubmitting}>
                  {isSubmitting ? (
                    <>
                      <Loader2
                        className="mr-2 h-4 w-4 animate-spin"
                        aria-hidden="true"
                      />
                      Saving…
                    </>
                  ) : labelDialog?.kind === "rename" ? (
                    "Save changes"
                  ) : (
                    "Create label"
                  )}
                </Button>
              )}
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* Delete Label Confirmation Dialog */}
      <Dialog
        open={labelDialog?.kind === "delete"}
        onOpenChange={(open) => {
          if (!open && !isSubmitting) closeLabelDialog();
        }}
      >
        <DialogContent
          disableClose={isSubmitting}
          data-testid="label-delete-dialog"
          className="max-w-md"
        >
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Trash className="h-4 w-4 text-destructive" aria-hidden="true" />
              Delete label?
            </DialogTitle>
            <DialogDescription>
              Deleting{" "}
              <strong className="text-foreground">
                {labelDialog?.kind === "delete" ? labelDialog.label.name : ""}
              </strong>{" "}
              removes this label from messages and inbox rules.{" "}
              <strong>No emails will be deleted.</strong>
            </DialogDescription>
          </DialogHeader>

          {errorMsg && (
            <div
              role="alert"
              className="rounded-lg border border-destructive/40 bg-destructive/10 px-3 py-2 text-xs text-destructive"
            >
              {errorMsg}
            </div>
          )}

          <DialogFooter className="gap-2">
            <Button
              type="button"
              variant="outline"
              disabled={isSubmitting}
              onClick={closeLabelDialog}
            >
              Cancel
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={isSubmitting}
              onClick={() => void handleConfirmDelete()}
            >
              {isSubmitting ? (
                <>
                  <Loader2
                    className="mr-2 h-4 w-4 animate-spin"
                    aria-hidden="true"
                  />
                  Deleting…
                </>
              ) : (
                "Delete label"
              )}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export function LabelManagementDialogs() {
  const { convexEnabled } = useMailWorkspace();
  if (!convexEnabled) return null;
  return <LabelManagementDialogsLive />;
}
