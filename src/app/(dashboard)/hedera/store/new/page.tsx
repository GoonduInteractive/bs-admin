import { requireHedera } from "@/lib/hedera/mode";
import type { Metadata } from "next";
import { PageHeader } from "@/components/shared/page-header";
import { getCollections, getHbarRate, getSeasons, hederaReady } from "@/lib/api/hedera";
import { StoreItemForm } from "../store-item-form";

export const metadata: Metadata = { title: "New exclusive" };

export default async function NewStoreItemPage() {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const [rate, collections, seasons] = await Promise.all([getHbarRate(), getCollections(), getSeasons()]);
  return (
    <>
      <PageHeader back={{ href: "/hedera/store", label: "Game store" }} title="New exclusive" />
      <StoreItemForm rate={rate} collections={collections} seasons={seasons} />
    </>
  );
}
