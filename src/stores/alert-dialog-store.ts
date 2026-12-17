import { create } from "zustand";

export type AlertDialogVariant = "default" | "destructive";

export interface OpenAlertDialogOptions {
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  variant?: AlertDialogVariant;
  onConfirm: () => Promise<void> | void;
}

interface AlertDialogState {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel: string;
  variant: AlertDialogVariant;
  isPending: boolean;
  error: string | null;
  onConfirm: (() => Promise<void> | void) | null;
  openAlertDialog: (options: OpenAlertDialogOptions) => void;
  closeAlertDialog: () => void;
  confirmAlertDialog: () => Promise<void>;
}

const initialState = {
  open: false,
  title: "",
  description: "",
  confirmLabel: "Confirm",
  cancelLabel: "Cancel",
  variant: "default" as AlertDialogVariant,
  isPending: false,
  error: null as string | null,
  onConfirm: null as (() => Promise<void> | void) | null,
};

export const useAlertDialogStore = create<AlertDialogState>((set, get) => ({
  ...initialState,

  openAlertDialog: ({
    title,
    description,
    confirmLabel = "Confirm",
    cancelLabel = "Cancel",
    variant = "default",
    onConfirm,
  }) => {
    set({
      open: true,
      title,
      description,
      confirmLabel,
      cancelLabel,
      variant,
      isPending: false,
      error: null,
      onConfirm,
    });
  },

  closeAlertDialog: () => {
    if (get().isPending) return;
    set(initialState);
  },

  confirmAlertDialog: async () => {
    const { onConfirm, isPending } = get();
    if (!onConfirm || isPending) return;

    set({ isPending: true, error: null });
    try {
      await onConfirm();
      set(initialState);
    } catch (error) {
      set({
        isPending: false,
        error:
          error instanceof Error
            ? error.message
            : "Could not complete the action.",
      });
    }
  },
}));
