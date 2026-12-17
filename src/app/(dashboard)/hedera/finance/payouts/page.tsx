import { HEDERA_LIVE, HEDERA_MANUAL_PAYOUTS, requireHedera } from "@/lib/hedera/mode";
import type { Metadata } from "next";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { getPayouts, getTreasuryAccount, hederaReady } from "@/lib/api/hedera";
import { formatCount, formatHbar } from "@/lib/format";
import { cantSendPrizes, prizeFunds, prizeWalletName } from "@/lib/hedera/finance";
import { approvalBlocker, identityStatus } from "@/lib/hedera/payouts";
import { RefreshWhile } from "../../refresh-while";
import { PayoutsTable, type PayoutRow } from "./payouts-table";

export const metadata: Metadata = { title: "Payouts · Finance" };

/** Lagos month of an instant, "2026-11". */
const month = (at: string) => new Date(Date.parse(at) + 3_600_000).toISOString().slice(0, 7);

/**
 * Finance's Payouts tab (Glory, 2026-12-08: the payout page belongs in
 * Finance; it was its own page at /hedera/payouts, which redirects here).
 * Tournament prizes paid in HBAR. Results come from the game backend; above
 * the threshold the winner completes a light identity check; then they're
 * paid, to the winner's verified wallet only, one of two ways on either
 * network (the user, 2026-12-15): an admin approves and the Hedera service
 * sends it, or an admin pays it from their own wallet and records it here.
 * Testnet sends from its test wallet, mainnet from the Payout wallet.
 */
export default async function PayoutsPage() {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const [payouts, treasury] = await Promise.all([getPayouts(), getTreasuryAccount()]);
  const threshold = treasury.identityThreshold;
  const rows: PayoutRow[] = payouts
    .map((p) => ({ ...p, identityStatus: identityStatus(p, threshold), blocker: approvalBlocker(p, threshold) }))
    // What needs an admin first: ready to approve, then identity checks to review, then the rest by date.
    .sort((a, b) => rank(a) - rank(b) || b.updatedAt.localeCompare(a.updatedAt));
  const ready = rows.filter((r) => r.status === "awaitingApproval" && !r.blocker);
  const toReview = rows.filter((r) => r.identityStatus === "toReview" && r.status !== "sent");
  const waitingPlayer = rows.filter((r) => r.status === "awaitingApproval" && (r.identityStatus === "waiting" || r.identityStatus === "rejected" || !r.wallet));
  const held = rows.filter((r) => r.status === "held");
  const thisMonth = month(new Date().toISOString());
  const sent = rows.filter((r) => r.status === "sent" && r.sentAt && month(r.sentAt) === thisMonth);
  const sum = (list: PayoutRow[]) => list.reduce((s, r) => s + r.hbar, 0);
  const wallet = prizeWalletName(treasury);
  const free = prizeFunds(treasury);

  return (
    <>
      <p className="text-sm text-muted-foreground">
        HBAR tournament prizes, paid to the winner&apos;s verified wallet only. Approve one and it&apos;s sent from the {wallet}, or pay it yourself and record it with Paid by
        hand. Prizes over {formatHbar(threshold)} need the winner&apos;s identity check first (
        <Link href="/hedera/finance" className="font-medium text-signal hover:underline">
          change it on Overview
        </Link>
        ).
      </p>

      <RefreshWhile active={rows.some((r) => r.status === "sending")} />

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label="Ready to approve"
          value={formatCount(ready.length)}
          tone={ready.length ? "warning" : "default"}
          footer={`${formatHbar(sum(ready))}${free === null ? "" : ` · the ${wallet} has ${formatHbar(free)} free`}`}
        />
        <StatCard
          label="Identity checks to review"
          value={formatCount(toReview.length)}
          tone={toReview.length ? "warning" : "default"}
          footer={`${formatCount(waitingPlayer.length)} waiting for the winner`}
        />
        <StatCard label="On hold" value={formatCount(held.length)} footer={held.length ? formatHbar(sum(held)) : "Nothing held"} />
        <StatCard label="Sent this month" value={formatHbar(sum(sent))} footer={`${formatCount(sent.length)} ${sent.length === 1 ? "prize" : "prizes"}`} />
      </div>

      <PayoutsTable
        rows={rows}
        network={treasury.network}
        from={{ name: wallet, accountId: treasury.prizes.accountId, free, cantSend: cantSendPrizes(treasury) }}
        can={{ rejectAndRetry: HEDERA_LIVE, payByHand: HEDERA_MANUAL_PAYOUTS }}
      />
    </>
  );
}

function rank(r: PayoutRow): number {
  if (r.status === "awaitingApproval" && !r.blocker) return 0;
  if (r.identityStatus === "toReview" && r.status === "awaitingApproval") return 1;
  if (r.status === "failed") return 2;
  if (r.status === "awaitingApproval" || r.status === "held" || r.status === "sending") return 3;
  return 4;
}
