import type { ReactNode } from "react";
import { GlobalAlertDialog } from "@/components/global-alert-dialog";
import { UserProfileProvider } from "./user-profile-provider";

type AuthenticatedShellProps = {
  children: ReactNode;
  name: string | null | undefined;
  email: string | null | undefined;
  image: string | null | undefined;
};

export function AuthenticatedShell({
  children,
  name,
  email,
  image,
}: AuthenticatedShellProps) {
  return (
    <UserProfileProvider user={{ name, email, image }}>
      {children}
      <GlobalAlertDialog />
    </UserProfileProvider>
  );
}
