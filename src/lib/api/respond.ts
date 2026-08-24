import { NextResponse } from "next/server";
import { ZodError } from "zod";
import { AppError, errors, toAppError } from "@/lib/errors";
import { logger } from "@/lib/observability/logger";

/**
 * Consistent API responses (spec §25).
 *
 * Success:  { data: ... }
 * Failure:  { error: { code, message, action?, details? } }
 */

export function ok<T>(data: T, init?: ResponseInit) {
  return NextResponse.json({ data }, init);
}

export function created<T>(data: T) {
  return NextResponse.json({ data }, { status: 201 });
}

export function fail(error: unknown) {
  // Zod failures become field-level validation messages rather than a 500.
  if (error instanceof ZodError) {
    const appError = errors.validation(
      "Some fields are invalid.",
      error.issues.map((issue) => ({
        field: issue.path.join("."),
        message: issue.message,
      })),
    );
    return NextResponse.json(appError.toResponseBody(), {
      status: appError.status,
    });
  }

  const appError = toAppError(error);

  // Only unexpected failures are logged as errors; a 404 is not an incident.
  if (appError.status >= 500) {
    logger.error("api.error", { code: appError.code, cause: appError.cause });
  }

  return NextResponse.json(appError.toResponseBody(), {
    status: appError.status,
  });
}

/** Wraps a handler so thrown AppErrors become correct HTTP responses. */
export function handler<Args extends unknown[]>(
  fn: (...args: Args) => Promise<Response>,
) {
  return async (...args: Args): Promise<Response> => {
    try {
      return await fn(...args);
    } catch (error) {
      return fail(error);
    }
  };
}

export { AppError };
