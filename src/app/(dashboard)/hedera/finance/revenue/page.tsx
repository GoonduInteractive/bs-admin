import type { Metadata } from "next";
import { SectionHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { getRevenueWallet, type StoreRevenue } from "@/lib/api/finance";
import { hederaReady } from "@/lib/api/hedera";
import { formatCount, formatHbar, formatNaira, formatNairaCompact } from "@/lib/format";
import { requireHedera } from "@/lib/hedera/mode";
import { SampleBadge, SampleNote } from "../sample";
import { RevenueTable } from "./revenue-table";

export const metadata: Metadata = { title: "Revenue · Finance" };

/** A card's label, with the Sample pill when its figure is one. */
const label = (text: string, sample: boolean) => (
  <>
    {text}
    {sample && <SampleBadge className="ml-2" />}
  </>
);

/** One store's card: what it was paid this month. */
function StoreCard({ name, revenue: { totals, totalsSample } }: { name: string; revenue: StoreRevenue }) {
  return (
    <StatCard
      label={label(`${name} this month`, totalsSample)}
      value={formatNairaCompact(totals.thisMonth)}
      tone="success"
      footer={`${formatCount(totals.thisMonthCount)} ${totals.thisMonthCount === 1 ? "payment" : "payments"} · ${formatNairaCompact(totals.allTime)} all time`}
    />
  );
}

/**
 * The Revenue wallet (the doc): money from players who buy on the website,
 * on the NOWPayments side. Both stores' checkouts go through NOWPayments: the
 * merch store's HBAR orders, and every game store order (2026-12-15). Each
 * store's payments come from the one ledger (`/v1/admin/transactions`,
 * provider `nowpayments`), in naira as charged and in what the player sent.
 * What the wallet holds and each store's totals come from
 * `/v1/admin/hedera/revenue`, where the API has them; else samples on testnet
 * (`lib/api/finance.ts`).
 */
export default async function FinanceRevenuePage() {
  requireHedera();
  if (!(await hederaReady())) return null;
  const { balance, pendingOnNowPayments, balanceError, merch, gameStore } = await getRevenueWallet();
  const pending = merch.totals.pending + gameStore.totals.pending;
  const pendingCount = merch.totals.pendingCount + gameStore.totals.pendingCount;

  return (
    <>
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard
          label={label("Balance", !!balance?.sample)}
          value={balance ? formatHbar(balance.value) : "—"}
          tone={balanceError ? "warning" : "default"}
          footer={
            balanceError
              ? `NOWPayments didn't say: ${balanceError}`
              : balance && !balance.sample
                ? `Held on NOWPayments${pendingOnNowPayments ? ` · ${formatHbar(pendingOnNowPayments)} pending` : ""}`
                : "Held on NOWPayments. Not in this API yet."
          }
        />
        <StoreCard name="Merch store" revenue={merch} />
        <StoreCard name="Game store" revenue={gameStore} />
        <StatCard
          label={label("Pending", merch.totalsSample || gameStore.totalsSample)}
          value={formatCount(pendingCount)}
          tone={pendingCount ? "warning" : "default"}
          footer={`${formatNaira(pending)} not confirmed yet, in both stores`}
        />
      </div>

      <div className="flex flex-col gap-1">
        <SectionHeader title="Merch store, through NOWPayments" />
        <p className="text-sm text-muted-foreground">
          Merch and comics orders paid in HBAR at the merch store&apos;s checkout. Paid in is what the player sent, as NOWPayments counts it.
        </p>
      </div>
      {merch.sample && (
        <SampleNote>
          No merch store payments through NOWPayments in the ledger yet, so these rows are samples, to show what goes here, Paid in included. They go when the
          first real one comes in.
        </SampleNote>
      )}
      <RevenueTable store="merch" payments={merch.payments} sample={merch.sample} />

      <div className="flex flex-col gap-1">
        <SectionHeader title="Game store, through NOWPayments" />
        <p className="text-sm text-muted-foreground">
          Exclusives and bundles. Every game store order is paid for through NOWPayments, and its NFTs are minted once the payment is confirmed.
        </p>
      </div>
      {gameStore.sample && (
        <SampleNote>No game store payments in the ledger yet, so these rows are samples, to show what goes here. They go when the first real one comes in.</SampleNote>
      )}
      <RevenueTable store="game" payments={gameStore.payments} sample={gameStore.sample} />
    </>
  );
}
