import { createContext, useContext } from "react";

export interface AuthSession {
  access_token: string;
  refresh_token: string;
  user: {
    id: number;
    name: string;
    email: string;
    created_at: string;
  };
}

interface AuthContextValue {
  session: AuthSession | null;
  signIn: (session: AuthSession) => void;
  signOut: () => void;
}

export const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error("useAuth must be used within an AuthProvider.");
  }
  return context;
}
