"use client";

import { createContext, useContext, type ReactNode } from "react";

export interface SessionUserProfile {
  name: string | null | undefined;
  email: string | null | undefined;
  image: string | null | undefined;
}

const UserProfileContext = createContext<SessionUserProfile>({
  name: null,
  email: null,
  image: null,
});

export function UserProfileProvider({
  user,
  children,
}: {
  user: SessionUserProfile;
  children: ReactNode;
}) {
  return (
    <UserProfileContext.Provider value={user}>
      {children}
    </UserProfileContext.Provider>
  );
}

export function useUserProfile() {
  return useContext(UserProfileContext);
}
