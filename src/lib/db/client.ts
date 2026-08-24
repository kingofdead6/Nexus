import { PrismaClient } from "@prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";

/**
 * Prisma 7 requires a driver adapter for a direct database connection.
 * In development the client is cached on globalThis so hot reload does not
 * exhaust the connection pool.
 */

declare global {
  var __nexusPrisma: PrismaClient | undefined;
}

function createClient(): PrismaClient {
  const connectionString = process.env.DATABASE_URL;
  if (!connectionString) {
    throw new Error(
      "DATABASE_URL is not set. Copy .env.example to .env and provide a " +
        "PostgreSQL connection string with the pgvector extension available.",
    );
  }

  const adapter = new PrismaPg({ connectionString });

  return new PrismaClient({
    adapter,
    log:
      process.env.NODE_ENV === "development"
        ? [{ emit: "stdout", level: "warn" }, { emit: "stdout", level: "error" }]
        : [{ emit: "stdout", level: "error" }],
  });
}

export const prisma: PrismaClient = globalThis.__nexusPrisma ?? createClient();

if (process.env.NODE_ENV !== "production") {
  globalThis.__nexusPrisma = prisma;
}
