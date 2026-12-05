import { requireHedera } from "@/lib/hedera/mode";
import { TriangleAlert } from "lucide-react";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { StatCard } from "@/components/shared/stat-card";
import { getCollections, getHbarRate, getStoreItems, getStoreStats, getTreasuryAccount, hederaReady } from "@/lib/api/hedera";
import { formatCount, formatHbar } from "@/lib/format";
import { storeItemState } from "@/lib/hedera/catalogue";
import { ASSET_COLLECTION } from "@/lib/labels";
import { ASSET_FAMILIES } from "@/types/hedera";
import { CollectionsPanel } from "./collections-panel";
import { StoreTable, type StoreRow } from "./store-table";

export const metadata: Metadata = { title: "Game store" };

/** "Skins", "Skins and Weapons", "Skins, Weapons and Characters". */
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);

/**
 * The game store's Hedera exclusives: skins, weapons and characters, sold for
 * HBAR on the website or free to every player who links a wallet. Prices are
 * set in naira or dollars; the website shows them in HBAR with a quote that
 * expires. Under them, the collection each family mints into.
 */
export default async function GameStorePage({ searchParams }: PageProps<"/hedera/store">) {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const { saved } = await searchParams;
  const [items, stats, rate, treasury, collections] = await Promise.all([getStoreItems(), getStoreStats(), getHbarRate(), getTreasuryAccount(), getCollections()]);
  const rows: StoreRow[] = items.map((i) => ({ ...i, state: storeItemState(i) }));
  const missing = ASSET_FAMILIES.filter((f) => !collections.some((c) => c.family === f)).map((f) => ASSET_COLLECTION[f]);

  return (
    <>
      <PageHeader
        title="Game store"
        description="Hedera exclusives for the game store. They're cosmetic: none gives an advantage in a match. Ownership is public on Hedera."
      />

      {missing.length > 0 && (
        <p role="alert" className="flex items-start gap-2.5 rounded-lg bg-amber-soft px-4 py-3 text-sm text-amber-ink">
          <TriangleAlert className="mt-0.5 size-4 shrink-0" aria-hidden />
          <span>
            <span className="font-medium">
              {listed(missing)} {missing.length === 1 ? "has" : "have"} no collection yet.
            </span>{" "}
            The store won&apos;t take an exclusive of {missing.length === 1 ? "that family" : "those families"} until its collection is created under Collections, below: one click each.
          </span>
        </p>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="On the store" value={formatCount(stats.live)} footer={`${formatCount(stats.scheduled)} scheduled · ${formatCount(stats.soldOut)} sold out`} />
        <StatCard label="Sold this month" value={formatCount(stats.salesThisMonth)} footer={`${formatHbar(stats.hbarThisMonth)} into the treasury`} />
        <StatCard
          label="Ending in 7 days"
          value={formatCount(stats.endingSoon)}
          tone={stats.endingSoon ? "warning" : "default"}
          footer="Limited-time sales about to close"
        />
        <StatCard label="Off the store" value={formatCount(stats.drafts)} footer="Drafts and unpublished items" />
      </div>

      <StoreTable rows={rows} rate={rate} network={treasury.network} saved={typeof saved === "string" ? saved : undefined} />

      <CollectionsPanel collections={collections} network={treasury.network} />
    </>
  );
}
