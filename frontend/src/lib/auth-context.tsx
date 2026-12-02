import { useState, type ReactNode } from "react";
import { AuthContext, type AuthSession } from "./auth-state";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(null);

  return (
    <AuthContext.Provider
      value={{
        session,
        signIn: setSession,
        signOut: () => setSession(null),
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
