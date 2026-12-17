import { Layers } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/shared/empty-state";
import { getBundles, getHbarRate, getSeasons, getStoreItems, hederaReady } from "@/lib/api/hedera";
import { bundleState } from "@/lib/hedera/catalogue";
import { requireHedera } from "@/lib/hedera/mode";
import { BundlesTable, type BundleRow } from "../../bundles-table";
import { SavedToast } from "../../saved-toast";

export const metadata: Metadata = { title: "Bundles · Game store" };

/** The Bundles tab: items sold together under a name and a price of their own. Each item is still sold alone too. */
export default async function StoreBundlesPage({ searchParams }: PageProps<"/hedera/store/bundles">) {
  requireHedera();
  if (!(await hederaReady())) return null;
  const { saved } = await searchParams;
  const [items, bundles, seasons, rate] = await Promise.all([getStoreItems(), getBundles(), getSeasons(), getHbarRate()]);

  if (bundles === null) {
    return (
      <div className="rounded-xl bg-card ring-1 ring-foreground/8">
        <EmptyState
          icon={Layers}
          title="Waiting on the API"
          description="Bundles aren't in this API yet. Once they are, group items for sale here under a name and a price of their own."
        />
      </div>
    );
  }
  const rows: BundleRow[] = bundles.map((b) => ({ ...b, state: bundleState(b, items) }));
  return (
    <>
      <BundlesTable rows={rows} items={items} seasons={seasons} rate={rate} />
      <SavedToast name={rows.find((b) => b.id === saved)?.name} />
    </>
  );
}
