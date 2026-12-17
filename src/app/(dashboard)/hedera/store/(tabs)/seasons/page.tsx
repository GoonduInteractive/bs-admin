import type { Metadata } from "next";
import { getBundles, getSeasons, getStoreItems, hederaReady } from "@/lib/api/hedera";
import { requireHedera } from "@/lib/hedera/mode";
import { SeasonsPanel } from "../../seasons-panel";

export const metadata: Metadata = { title: "Seasons · Game store" };

/** The Seasons tab: the season tags players filter the store by, with how many items and bundles carry each. */
export default async function StoreSeasonsPage() {
  requireHedera();
  if (!(await hederaReady())) return null;
  const [seasons, items, bundles] = await Promise.all([getSeasons(), getStoreItems(), getBundles()]);
  return <SeasonsPanel seasons={seasons} items={items} bundles={bundles ?? []} />;
}
