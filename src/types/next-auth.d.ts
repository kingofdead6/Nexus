import type { DefaultSession } from "next-auth";

/** Adds the database user id to the session, which callers rely on. */
declare module "next-auth" {
  interface Session {
    user: { id: string } & DefaultSession["user"];
  }
}

export {};
