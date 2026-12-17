"use client";

import { MoreHorizontal, Package, Plus } from "lucide-react";
import Link from "next/link";
import { useTransition } from "react";
import { toast } from "sonner";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatCount, formatDate, formatHbar } from "@/lib/format";
import { bundleItems, bundleWorth, estimateHbar, formatPrice } from "@/lib/hedera/catalogue";
import { BUNDLE_STATE } from "@/lib/labels";
import type { BundleState, HbarRate, HederaSeason, StoreBundle, StoreItem } from "@/types/hedera";
import { setBundlePublishedAction } from "../actions";
import { ItemArt } from "./item-art";

export type BundleRow = StoreBundle & { state: BundleState };

/** The filter's value for an untagged row. */
export const NO_SEASON = "none";

function RowMenu({ row }: { row: BundleRow }) {
  const [pending, start] = useTransition();
  const publish = !row.published;
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${row.name}`} disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-48">
          <DropdownMenuItem render={<Link href={`/hedera/store/bundles/${row.id}`} />}>Edit</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              start(async () => {
                const res = await setBundlePublishedAction(row.id, publish);
                if ("error" in res) toast.error(res.error);
                else toast.success(publish ? `${row.name} is published` : `${row.name} is off the store. Players who bought it keep its items.`);
              })
            }
          >
            {publish ? "Publish" : "Unpublish"}
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

/** The bundle's art: its cover, or its first item's picture. */
function BundleThumb({ row, items }: { row: BundleRow; items: StoreItem[] }) {
  const first = bundleItems(row, items)[0];
  return <ItemArt src={row.image ?? first?.image ?? ""} alt={row.imageAlt} />;
}

/**
 * The store's bundles: what's in each, its season, its price against the
 * items one by one, and where it stands. A bundle can only be sold while
 * every item in it is on the store, which the status says.
 */
export function BundlesTable({ rows, items, seasons, rate }: { rows: BundleRow[]; items: StoreItem[]; seasons: HederaSeason[] | null; rate: HbarRate | null }) {
  const columns: Column<BundleRow>[] = [
    {
      id: "bundle",
      header: "Bundle",
      cell: (r) => (
        <span className="flex items-center gap-3">
          <BundleThumb row={r} items={items} />
          <span className="min-w-0">
            <span className="block font-medium">{r.name}</span>
            <span className="block text-xs text-muted-foreground">{r.season?.name ?? "No season"}</span>
          </span>
        </span>
      ),
      sortValue: (r) => r.name,
      csv: (r) => `${r.name} (${r.id})`,
    },
    {
      id: "items",
      header: "Items",
      cell: (r) => (
        <span className="block max-w-64">
          <span className="block tabular">{formatCount(r.assetIds.length)} items</span>
          <span className="block truncate text-xs text-muted-foreground">
            {bundleItems(r, items)
              .map((i) => i.name)
              .join(", ")}
          </span>
        </span>
      ),
      sortValue: (r) => r.assetIds.length,
      csv: (r) =>
        bundleItems(r, items)
          .map((i) => i.name)
          .join("; "),
    },
    { id: "season", header: "Season", cell: () => null, csv: (r) => r.season?.name ?? "", exportOnly: true },
    {
      id: "price",
      header: "Price",
      cell: (r) => {
        const worth = bundleWorth(r.price.currency, bundleItems(r, items));
        const hbar = rate ? estimateHbar(r.price, rate) : null;
        return (
          <span>
            <span className="block font-medium tabular">{formatPrice(r.price)}</span>
            {hbar !== null && <span className="block text-xs text-muted-foreground tabular">≈ {formatHbar(hbar)}</span>}
            {worth && worth.amount > r.price.amount && (
              <span className="block text-xs text-muted-foreground tabular">{formatPrice(worth)} one by one</span>
            )}
          </span>
        );
      },
      sortValue: (r) => r.price.amount,
      csv: (r) => formatPrice(r.price),
    },
    {
      id: "window",
      header: "Sale ends",
      cell: (r) => <span className="whitespace-nowrap text-muted-foreground">{r.saleEndsAt ? formatDate(r.saleEndsAt) : "Never"}</span>,
      csv: (r) => (r.saleEndsAt ? formatDate(r.saleEndsAt) : "Never"),
    },
    { id: "sold", header: "Sold", cell: (r) => <span className="tabular">{formatCount(r.sold)}</span>, sortValue: (r) => r.sold, csv: (r) => r.sold },
    {
      id: "state",
      header: "Status",
      cell: (r) => <StatusBadge {...BUNDLE_STATE[r.state]} />,
      sortValue: (r) => r.state,
      csv: (r) => BUNDLE_STATE[r.state].label,
    },
    { id: "actions", header: <span className="sr-only">Actions</span>, cell: (r) => <RowMenu row={r} />, className: "w-12" },
  ];

  const filters: Filter<BundleRow>[] = [
    {
      id: "state",
      label: "Status",
      options: Object.entries(BUNDLE_STATE).map(([value, s]) => ({ value, label: s.label })),
      predicate: (r, v) => r.state === v,
    },
    ...(seasons?.length
      ? [
          {
            id: "season",
            label: "Season",
            options: [...seasons.map((s) => ({ value: s.id, label: s.name })), { value: NO_SEASON, label: "No season" }],
            predicate: (r: BundleRow, v: string) => (r.season?.id ?? NO_SEASON) === v,
          },
        ]
      : []),
  ];

  const add = (
    <Button render={<Link href="/hedera/store/bundles/new" />}>
      <Plus />
      Add bundle
    </Button>
  );

  return (
    <DataTable
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/hedera/store/bundles/${r.id}`}
      searchText={(r) => `${r.name} ${r.id} ${r.season?.name ?? ""}`}
      searchPlaceholder="Search bundles…"
      filters={filters}
      toolbar={add}
      exportName="game-store-bundles"
      exportTitle="Game store bundles"
      empty={{ icon: Package, title: "No bundles yet", description: "Group items for sale under a name and a price of their own.", action: add }}
    />
  );
}
