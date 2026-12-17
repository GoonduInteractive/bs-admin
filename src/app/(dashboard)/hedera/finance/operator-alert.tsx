import { TriangleAlert } from "lucide-react";
import { formatHbar } from "@/lib/format";
import type { Treasury } from "@/types/hedera";

/**
 * The Operator wallet under its alert line: the old Treasury page's warning,
 * carried over as it was (the doc). If the Operator runs dry, minting and
 * every other transaction fails. Nothing when the balance is fine.
 */
export function OperatorAlert({ treasury }: { treasury: Pick<Treasury, "balance" | "alertBelow"> }) {
  if (treasury.balance >= treasury.alertBelow) return null;
  return (
    <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-flare-soft px-4 py-3 text-sm text-flare">
      <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <span className="font-medium">The Operator wallet is below its alert line.</span> {formatHbar(treasury.balance)} left against{" "}
        {formatHbar(treasury.alertBelow)}. Top it up from Goondu&apos;s funding wallet before it runs out: without it, minting and other transactions fail.
      </span>
    </p>
  );
}
