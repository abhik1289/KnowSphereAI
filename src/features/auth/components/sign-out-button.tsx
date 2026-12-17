"use client";

import type { ComponentProps } from "react";
import { LogOut } from "lucide-react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";
import { useAlertDialogStore } from "@/stores/alert-dialog-store";

export function SignOutButton({
  className,
  size = "icon",
  variant = "ghost",
}: Pick<ComponentProps<typeof Button>, "className" | "size" | "variant">) {
  const openAlertDialog = useAlertDialogStore((state) => state.openAlertDialog);

  return (
    <Button
      aria-label="Sign out"
      className={className}
      onClick={() => {
        openAlertDialog({
          title: "Sign out?",
          description: "Are you sure you want to sign out of your account?",
          confirmLabel: "Sign out",
          variant: "destructive",
          onConfirm: async () => {
            await signOut({ redirectTo: "/login" });
          },
        });
      }}
      size={size}
      type="button"
      variant={variant}
    >
      <LogOut aria-hidden="true" className="size-4" />
    </Button>
  );
}
