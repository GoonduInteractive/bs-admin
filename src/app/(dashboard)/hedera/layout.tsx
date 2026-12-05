import { FlaskConical, PlugZap } from "lucide-react";
import { notFound } from "next/navigation";
import { EmptyState } from "@/components/shared/empty-state";
import { unconfigured } from "@/lib/api/hedera-live";
import { HEDERA_MODE } from "@/lib/hedera/mode";

/**
 * The Hedera screens. Off (no `HEDERA_MODE`), every address under /hedera is
 * the dashboard's 404, as if the section didn't exist. On the mock, every page
 * says plainly that it's mock data, so nobody approves a payout here thinking
 * HBAR moved. Live, it's the real thing and says nothing, unless the backend's
 * Hedera service isn't configured yet: then every page says so, in the
 * backend's words, instead of a generic "couldn't load".
 */
export default async function HederaLayout({ children }: { children: React.ReactNode }) {
  if (HEDERA_MODE === "off") notFound();
  if (HEDERA_MODE === "live") {
    const notReady = await unconfigured();
    if (!notReady) return children;
    return (
      <EmptyState
        icon={PlugZap}
        title="Hedera isn't set up on the server yet"
        description={`The API answered: "${notReady}". These pages work once the backend team configures its Hedera service; nothing here needs changing.`}
      />
    );
  }

  return (
    <>
      <p
        role="note"
        className="-mb-2 flex items-start gap-2.5 rounded-lg border border-dashed border-amber/60 bg-amber-soft px-4 py-2.5 text-sm text-amber-ink"
      >
        <FlaskConical className="mt-0.5 size-4 shrink-0" aria-hidden />
        <span>
          <span className="font-medium">Mock data.</span> The Hedera service isn&apos;t connected yet, so nothing on these pages reaches the network,
          and every change resets when the admin restarts.
        </span>
      </p>
      {children}
    </>
  );
}
