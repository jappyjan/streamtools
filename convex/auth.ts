import { convexAuth } from "@convex-dev/auth/server";
import { Password } from "@convex-dev/auth/providers/Password";
import { ConvexError } from "convex/values";
import bcrypt from "bcryptjs";

// Passwords are hashed with bcrypt so the hashes imported from Supabase
// (auth.users.encrypted_password, also bcrypt) keep working unchanged.
export const { auth, signIn, signOut, store, isAuthenticated } = convexAuth({
  providers: [
    Password({
      profile(params) {
        return { email: String(params.email).trim().toLowerCase() };
      },
      validatePasswordRequirements(password: string) {
        if (password.length < 6) {
          throw new ConvexError("Password must be at least 6 characters");
        }
      },
      // Sync variants: Convex Auth may call these inside a mutation, where the
      // async bcryptjs API (which uses setTimeout) is not allowed.
      crypto: {
        hashSecret: async (password: string) => bcrypt.hashSync(password, 10),
        verifySecret: async (password: string, hash: string) => bcrypt.compareSync(password, hash),
      },
    }),
  ],
});
