import type { Metadata } from "next";
import { getCollections, getTreasuryAccount, hederaReady } from "@/lib/api/hedera";
import { requireHedera } from "@/lib/hedera/mode";
import { CollectionsPanel } from "../../collections-panel";

export const metadata: Metadata = { title: "Collections · Game store" };

/** The Collections tab: the HTS token each family mints into. Set up once per family; the store won't take an item until its family has one. */
export default async function StoreCollectionsPage() {
  requireHedera();
  if (!(await hederaReady())) return null;
  const [collections, treasury] = await Promise.all([getCollections(), getTreasuryAccount()]);
  return <CollectionsPanel collections={collections} network={treasury.network} />;
}
