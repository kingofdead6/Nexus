import NextAuth, { type NextAuthConfig } from "next-auth";
import Credentials from "next-auth/providers/credentials";
import bcrypt from "bcryptjs";
import { z } from "zod";
import { prisma } from "@/lib/db/client";
import { logger } from "@/lib/observability/logger";

/**
 * Authentication (spec §22).
 *
 * Credentials provider with bcrypt — password hashing is delegated to a
 * maintained library, never implemented here.
 *
 * JWT session strategy rather than database sessions: the middleware needs to
 * check auth on every request, and a DB round trip per navigation is a poor
 * trade for a self-hosted app. The session cookie is HTTP-only and signed.
 */

const BCRYPT_ROUNDS = 12;

export const credentialsSchema = z.object({
  email: z.string().email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});

export const signUpSchema = credentialsSchema.extend({
  name: z.string().trim().min(1, "Name is required").max(80),
});

export async function hashPassword(password: string): Promise<string> {
  return bcrypt.hash(password, BCRYPT_ROUNDS);
}

export async function verifyPassword(
  password: string,
  hash: string,
): Promise<boolean> {
  return bcrypt.compare(password, hash);
}

export const authConfig: NextAuthConfig = {
  session: { strategy: "jwt", maxAge: 30 * 24 * 60 * 60 },

  pages: {
    signIn: "/login",
    error: "/login",
  },

  providers: [
    Credentials({
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },

      async authorize(raw) {
        const parsed = credentialsSchema.safeParse(raw);
        if (!parsed.success) return null;

        const { email, password } = parsed.data;
        const user = await prisma.user.findUnique({
          where: { email: email.toLowerCase() },
        });

        // Run a comparison even when the user does not exist, so response
        // timing does not reveal which emails are registered.
        const hash = user?.passwordHash ?? "$2a$12$invalidinvalidinvalidinvalidinvalidinvalidinvalidinvalidin";
        const valid = await verifyPassword(password, hash);

        if (!user || !valid) {
          logger.warn("auth.failed_login", { email });
          return null;
        }

        logger.info("auth.login", { userId: user.id });
        return { id: user.id, email: user.email, name: user.name, image: user.image };
      },
    }),
  ],

  callbacks: {
    async jwt({ token, user }) {
      if (user?.id) token.sub = user.id;
      return token;
    },

    async session({ session, token }) {
      if (token.sub) session.user.id = token.sub;
      return session;
    },
  },

  trustHost: true,
};

export const { handlers, auth, signIn, signOut } = NextAuth(authConfig);
