import { requireHedera } from "@/lib/hedera/mode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { getCollections, getHbarRate, getSeasons, getStoreItem, hederaReady } from "@/lib/api/hedera";
import { formatCount } from "@/lib/format";
import { storeItemState } from "@/lib/hedera/catalogue";
import { itemStateLabel } from "@/lib/labels";
import { StoreItemForm } from "../store-item-form";

export const metadata: Metadata = { title: "Edit exclusive" };

export default async function EditStoreItemPage({ params }: PageProps<"/hedera/store/[id]">) {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const { id } = await params;
  const [item, rate, collections, seasons] = await Promise.all([getStoreItem(decodeURIComponent(id)), getHbarRate(), getCollections(), getSeasons()]);
  if (!item) notFound();

  return (
    <>
      <PageHeader
        back={{ href: "/hedera/store", label: "Game store" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {item.name}
            <StatusBadge {...itemStateLabel(item, storeItemState(item))} className="font-sans text-xs tracking-normal normal-case" />
          </span>
        }
        description={`${item.familyName} · ${formatCount(item.sold)} ${item.access === "sale" ? "sold" : "claimed"} · ${item.id}`}
      />
      <StoreItemForm item={item} rate={rate} collections={collections} seasons={seasons} />
    </>
  );
}
