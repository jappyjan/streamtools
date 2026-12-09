import { createContext, useContext, useMemo, ReactNode } from "react";
import { useConvexAuth, useQuery } from "convex/react";
import { useAuthActions } from "@convex-dev/auth/react";
import { api } from "@convex/_generated/api";
import { errorMessage } from "@/lib/convex";

export interface AuthUser {
  id: string;
  email: string;
}

interface AuthContextType {
  user: AuthUser | null;
  signIn: (email: string, password: string) => Promise<{ error: { message: string } | null }>;
  signUp: (email: string, password: string) => Promise<{ error: { message: string } | null }>;
  signOut: () => Promise<void>;
  loading: boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

function friendlyAuthError(err: unknown, flow: "signIn" | "signUp") {
  const msg = errorMessage(err, "Authentication failed");
  if (/InvalidSecret|InvalidAccountId|Invalid credentials/i.test(msg)) return "Invalid email or password";
  if (flow === "signUp" && /already exists/i.test(msg)) return "An account with this email already exists";
  if (/TooManyFailedAttempts/i.test(msg)) return "Too many failed attempts. Please try again later.";
  return msg;
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const { isLoading, isAuthenticated } = useConvexAuth();
  const { signIn: convexSignIn, signOut: convexSignOut } = useAuthActions();
  const viewer = useQuery(api.users.viewer, isAuthenticated ? {} : "skip");

  const loading = isLoading || (isAuthenticated && viewer === undefined);
  const userId = viewer?.id;
  const userEmail = viewer?.email;
  const user = useMemo<AuthUser | null>(
    () => (userId ? { id: userId, email: userEmail ?? "" } : null),
    [userId, userEmail],
  );

  const run = async (flow: "signIn" | "signUp", email: string, password: string) => {
    try {
      await convexSignIn("password", { email, password, flow });
      return { error: null };
    } catch (err) {
      return { error: { message: friendlyAuthError(err, flow) } };
    }
  };

  const value: AuthContextType = {
    user,
    loading,
    signIn: (email, password) => run("signIn", email, password),
    signUp: (email, password) => run("signUp", email, password),
    signOut: () => convexSignOut(),
  };

  // Hold rendering until we know whether someone is signed in, so pages that
  // redirect to /auth when `user` is null don't fire before the session loads.
  if (loading) return null;

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error("useAuth must be used within an AuthProvider");
  }
  return context;
}
