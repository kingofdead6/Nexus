import { cn } from "@/lib/utils/cn";

/**
 * The Nexus mark: a central node with linked satellites — connected sources
 * feeding one knowledge base. Drawn in currentColor so it inherits context.
 */
export function NexusMark({ className }: { className?: string }) {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      className={cn("text-accent", className)}
      aria-hidden="true"
    >
      <path
        d="M12 12 5 6.5M12 12l7-5.5M12 12l-5 6.5M12 12l6 5"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        className="opacity-45"
      />
      <circle cx="12" cy="12" r="3" fill="currentColor" />
      <circle cx="5" cy="6.5" r="1.9" fill="currentColor" className="opacity-75" />
      <circle cx="19" cy="6.5" r="1.9" fill="currentColor" className="opacity-75" />
      <circle cx="7" cy="18.5" r="1.9" fill="currentColor" className="opacity-75" />
      <circle cx="18" cy="17" r="1.9" fill="currentColor" className="opacity-75" />
    </svg>
  );
}
