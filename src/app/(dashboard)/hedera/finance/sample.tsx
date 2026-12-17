import { FlaskConical } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * How Finance marks its samples (`lib/hedera/finance-samples.ts`): made-up
 * figures and rows standing in, on testnet, for what the API doesn't send
 * yet. Dashed and amber like the Hedera mock's notice, so nobody reads one as
 * money that moved.
 */

/** Above a table or a set of cards: what's a sample, and why. */
export function SampleNote({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <p role="note" className={cn("flex items-start gap-2.5 rounded-lg border border-dashed border-amber/60 bg-amber-soft px-4 py-2.5 text-sm text-amber-ink", className)}>
      <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <span className="font-medium">Sample data.</span> {children}
      </span>
    </p>
  );
}

/** Beside one figure: this one is a sample. */
export function SampleBadge({ className }: { className?: string }) {
  return (
    <span
      title="A sample: the API doesn't send this yet"
      className={cn(
        "inline-flex h-5 items-center rounded-full border border-dashed border-amber/60 bg-amber-soft px-2 align-middle text-[11px] font-medium tracking-normal text-amber-ink",
        className,
      )}
    >
      Sample
    </span>
  );
}
