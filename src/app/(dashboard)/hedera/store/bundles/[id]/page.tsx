import { requireHedera } from "@/lib/hedera/mode";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader } from "@/components/shared/page-header";
import { StatusBadge } from "@/components/shared/status-badge";
import { getBundle, getHbarRate, getSeasons, getStoreItems, hederaReady } from "@/lib/api/hedera";
import { formatCount } from "@/lib/format";
import { bundleState } from "@/lib/hedera/catalogue";
import { BUNDLE_STATE } from "@/lib/labels";
import { BundleForm } from "../../bundle-form";

export const metadata: Metadata = { title: "Edit bundle" };

export default async function EditBundlePage({ params }: PageProps<"/hedera/store/bundles/[id]">) {
  requireHedera();
  // The layout shows why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const { id } = await params;
  const [bundle, items, seasons, rate] = await Promise.all([getBundle(decodeURIComponent(id)), getStoreItems(), getSeasons(), getHbarRate()]);
  if (!bundle) notFound();

  return (
    <>
      <PageHeader
        back={{ href: "/hedera/store/bundles", label: "Bundles" }}
        title={
          <span className="flex flex-wrap items-center gap-3">
            {bundle.name}
            <StatusBadge {...BUNDLE_STATE[bundleState(bundle, items)]} className="font-sans text-xs tracking-normal normal-case" />
          </span>
        }
        description={`${formatCount(bundle.assetIds.length)} items · ${formatCount(bundle.sold)} bought · ${bundle.id}`}
      />
      <BundleForm bundle={bundle} items={items} seasons={seasons} rate={rate} />
    </>
  );
}
