"use client";

import { AlertTriangle, LoaderCircle } from "lucide-react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogMedia,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { useAlertDialogStore } from "@/stores/alert-dialog-store";

export function GlobalAlertDialog() {
  const open = useAlertDialogStore((state) => state.open);
  const title = useAlertDialogStore((state) => state.title);
  const description = useAlertDialogStore((state) => state.description);
  const confirmLabel = useAlertDialogStore((state) => state.confirmLabel);
  const cancelLabel = useAlertDialogStore((state) => state.cancelLabel);
  const variant = useAlertDialogStore((state) => state.variant);
  const isPending = useAlertDialogStore((state) => state.isPending);
  const error = useAlertDialogStore((state) => state.error);
  const closeAlertDialog = useAlertDialogStore(
    (state) => state.closeAlertDialog,
  );
  const confirmAlertDialog = useAlertDialogStore(
    (state) => state.confirmAlertDialog,
  );

  return (
    <AlertDialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) {
          closeAlertDialog();
        }
      }}
    >
      <AlertDialogContent>
        <AlertDialogHeader>
          {variant === "destructive" && (
            <AlertDialogMedia className="bg-destructive/10 text-destructive">
              <AlertTriangle aria-hidden="true" />
            </AlertDialogMedia>
          )}
          <AlertDialogTitle>{title}</AlertDialogTitle>
          <AlertDialogDescription>{description}</AlertDialogDescription>
        </AlertDialogHeader>
        {error && (
          <p
            className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-xs text-destructive"
            role="alert"
          >
            {error}
          </p>
        )}
        <AlertDialogFooter>
          <AlertDialogCancel autoFocus disabled={isPending}>
            {cancelLabel}
          </AlertDialogCancel>
          <AlertDialogAction
            disabled={isPending}
            onClick={() => void confirmAlertDialog()}
            type="button"
            variant={variant}
          >
            {isPending && (
              <LoaderCircle
                aria-hidden="true"
                className="size-4 animate-spin"
              />
            )}
            {confirmLabel}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
