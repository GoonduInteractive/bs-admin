import { requireHedera } from "@/lib/hedera/mode";
import { Layers } from "lucide-react";
import type { Metadata } from "next";
import { EmptyState } from "@/components/shared/empty-state";
import { PageHeader } from "@/components/shared/page-header";
import { getBundles, getHbarRate, getSeasons, getStoreItems, hederaReady } from "@/lib/api/hedera";
import { BundleForm } from "../../bundle-form";

export const metadata: Metadata = { title: "New bundle" };

export default async function NewBundlePage() {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const [items, seasons, rate, bundles] = await Promise.all([getStoreItems(), getSeasons(), getHbarRate(), getBundles()]);
  return (
    <>
      <PageHeader back={{ href: "/hedera/store/bundles", label: "Bundles" }} title="New bundle" />
      {bundles === null ? (
        <div className="rounded-xl bg-card ring-1 ring-foreground/8">
          <EmptyState icon={Layers} title="Waiting on the API" description="Bundles aren't in this API yet, so there's nowhere to save one." />
        </div>
      ) : (
        <BundleForm items={items} seasons={seasons} rate={rate} />
      )}
    </>
  );
}
