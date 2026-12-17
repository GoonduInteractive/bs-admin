import { requireHedera } from "@/lib/hedera/mode";
import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { StatCard } from "@/components/shared/stat-card";
import { getCollections, getHbarRate, getSeasons, getStoreItems, getStoreStats, getTreasuryAccount, hederaReady } from "@/lib/api/hedera";
import { formatCount } from "@/lib/format";
import { storeItemState } from "@/lib/hedera/catalogue";
import { StoreTable, type StoreRow } from "../store-table";

export const metadata: Metadata = { title: "Game store" };

/**
 * The Items tab: the game store's Hedera exclusives, sold for HBAR on the
 * website, free to every player who links a wallet, or earned in the game
 * (trophies). Prices are set in naira or dollars; players pay in HBAR through
 * NOWPayments. The store's figures sit above the list.
 */
export default async function GameStorePage({ searchParams }: PageProps<"/hedera/store">) {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const { saved } = await searchParams;
  const [items, stats, rate, treasury, collections, seasons] = await Promise.all([
    getStoreItems(),
    getStoreStats(),
    getHbarRate(),
    getTreasuryAccount(),
    getCollections(),
    getSeasons(),
  ]);
  const rows: StoreRow[] = items.map((i) => ({ ...i, state: storeItemState(i) }));
  const soldFooter = (
    <>
      Paid through NOWPayments, into{" "}
      <Link href="/hedera/finance/revenue" className="font-medium text-signal hover:underline">
        Revenue
      </Link>
    </>
  );

  return (
    <>
      {!collections.length && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-amber-soft px-4 py-3 text-sm text-amber-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">There are no collections yet.</span> Every exclusive mints into its family&apos;s collection, so create the first one in the{" "}
            <Link href="/hedera/store/collections" className="font-medium underline underline-offset-2">
              Collections tab
            </Link>{" "}
            before adding an item.
          </span>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="On the store" value={formatCount(stats.live)} footer={`${formatCount(stats.scheduled)} scheduled · ${formatCount(stats.soldOut)} sold out`} />
        <StatCard label="Sold this month" value={formatCount(stats.salesThisMonth)} footer={soldFooter} />
        <StatCard
          label="Ending in 7 days"
          value={formatCount(stats.endingSoon)}
          tone={stats.endingSoon ? "warning" : "default"}
          footer="Limited-time sales about to close"
        />
        <StatCard label="Off the store" value={formatCount(stats.drafts)} footer="Drafts and unpublished items" />
      </div>

      <StoreTable rows={rows} rate={rate} network={treasury.network} seasons={seasons} saved={typeof saved === "string" ? saved : undefined} />
    </>
  );
}
