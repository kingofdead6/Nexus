"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/**
 * Refreshes the activity view while jobs are in flight.
 *
 * Polling stops entirely once nothing is running, so an idle page issues no
 * requests.
 */
export function ActivityRefresher({ active }: { active: boolean }) {
  const router = useRouter();

  useEffect(() => {
    if (!active) return;
    const timer = setInterval(() => router.refresh(), 2500);
    return () => clearInterval(timer);
  }, [active, router]);

  return null;
}
