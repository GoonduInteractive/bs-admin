"use client";

import { Gem, MoreHorizontal, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useTransition } from "react";
import { toast } from "sonner";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { formatCount, formatDate, formatHbar } from "@/lib/format";
import { formatPrice, itemHbar, supplyLabel } from "@/lib/hedera/catalogue";
import { hashscanUrl } from "@/lib/hedera/links";
import { ASSET_ACCESS, ASSET_RARITY, itemStateLabel, STORE_ITEM_STATE } from "@/lib/labels";
import { ASSET_RARITIES, type HbarRate, type HederaNetwork, type HederaSeason, type StoreItem, type StoreItemState } from "@/types/hedera";
import { setStoreItemPublishedAction } from "../actions";
import { NO_SEASON } from "./bundles-table";
import { ItemArt } from "./item-art";

export type StoreRow = StoreItem & { state: StoreItemState };

/** What the Status filter goes by: a published trophy is claimable, never "On the store". */
const stateKey = (r: StoreRow) => (r.access === "earned" && r.state === "live" ? "claimable" : r.state);

/** "Always", "Until Dec 5, 2026", "Dec 1, 2026 – Dec 9, 2026"; "—" for a trophy, which is never on sale. */
function windowLabel(i: StoreItem): string {
  if (i.access === "earned") return "—";
  if (i.saleStartsAt && i.saleEndsAt) return `${formatDate(i.saleStartsAt)} – ${formatDate(i.saleEndsAt)}`;
  if (i.saleStartsAt) return `From ${formatDate(i.saleStartsAt)}`;
  if (i.saleEndsAt) return `Until ${formatDate(i.saleEndsAt)}`;
  return "Always";
}

function RowMenu({ row, network }: { row: StoreRow; network: HederaNetwork }) {
  const [pending, start] = useTransition();
  const publish = !row.published;
  return (
    <div className="flex justify-end">
      <DropdownMenu>
        <DropdownMenuTrigger render={<Button variant="ghost" size="icon" aria-label={`Actions for ${row.name}`} disabled={pending} />}>
          <MoreHorizontal />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          <DropdownMenuItem render={<Link href={`/hedera/store/${row.id}`} />}>Edit</DropdownMenuItem>
          <DropdownMenuItem
            onClick={() =>
              start(async () => {
                const res = await setStoreItemPublishedAction(row.id, publish);
                if ("error" in res) toast.error(res.error);
                else toast.success(publish ? `${row.name} is published` : `${row.name} is off the store. Players who have it keep it.`);
              })
            }
          >
            {publish ? "Publish" : "Unpublish"}
          </DropdownMenuItem>
          {row.tokenId && (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem render={<a href={hashscanUrl(network, "token", row.tokenId)} target="_blank" rel="noreferrer" />}>
                {row.familyName} collection on HashScan
              </DropdownMenuItem>
            </>
          )}
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  );
}

export function StoreTable({
  rows,
  rate,
  network,
  seasons,
  saved,
}: {
  rows: StoreRow[];
  rate: HbarRate | null;
  network: HederaNetwork;
  /** Null: the API has no seasons yet, so no season filter. */
  seasons: HederaSeason[] | null;
  saved?: string;
}) {
  // Back from the form: say it saved, once (the id keeps a second run of the effect from adding a second toast).
  useEffect(() => {
    const item = saved && rows.find((r) => r.id === saved);
    if (item) toast.success(`${item.name} saved`, { id: `saved:${item.id}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [saved]);

  const columns: Column<StoreRow>[] = [
    {
      id: "item",
      header: "Item",
      cell: (r) => (
        <span className="flex items-center gap-3">
          <ItemArt src={r.image} alt={r.imageAlt} />
          <span className="min-w-0">
            <span className="block font-medium">{r.name}</span>
            <span className="block font-mono text-xs text-muted-foreground">{r.id}</span>
            {r.season && <span className="block text-xs text-muted-foreground">{r.season.name}</span>}
          </span>
        </span>
      ),
      sortValue: (r) => r.name,
      csv: (r) => `${r.name} (${r.id})`,
    },
    // Family over rarity, so nine columns fit a 1440 screen with the sidebar open; the export keeps them apart.
    {
      id: "kind",
      header: "Kind",
      cell: (r) => (
        <span className="flex flex-col items-start gap-1">
          <span>{r.familyName}</span>
          <StatusBadge {...ASSET_RARITY[r.rarity]} />
        </span>
      ),
      sortValue: (r) => `${r.family} ${ASSET_RARITIES.indexOf(r.rarity)}`,
    },
    { id: "family", header: "Family", cell: () => null, csv: (r) => r.familyName, exportOnly: true },
    { id: "rarity", header: "Rarity", cell: () => null, csv: (r) => ASSET_RARITY[r.rarity].label, exportOnly: true },
    { id: "season", header: "Season", cell: () => null, csv: (r) => r.season?.name ?? "", exportOnly: true },
    {
      id: "price",
      header: "Price",
      cell: (r) =>
        r.price ? (
          <span>
            <span className="block font-medium tabular">{formatPrice(r.price)}</span>
            {itemHbar(r, rate) !== null && <span className="block text-xs text-muted-foreground tabular">≈ {formatHbar(itemHbar(r, rate) ?? 0)}</span>}
          </span>
        ) : (
          <span className="text-muted-foreground">{ASSET_ACCESS[r.access]}</span>
        ),
      sortValue: (r) => itemHbar(r, rate) ?? r.price?.amount ?? 0,
      csv: (r) => (r.price ? formatPrice(r.price) : r.access === "earned" ? "Earned" : "Free"),
    },
    { id: "supply", header: "Supply", cell: (r) => <span className="tabular">{supplyLabel(r)}</span>, csv: (r) => supplyLabel(r) },
    {
      id: "window",
      header: "Sale window",
      // Both ends: one per line.
      cell: (r) =>
        r.access !== "earned" && r.saleStartsAt && r.saleEndsAt ? (
          <span className="text-muted-foreground">
            <span className="block whitespace-nowrap">{formatDate(r.saleStartsAt)} –</span>
            <span className="block whitespace-nowrap">{formatDate(r.saleEndsAt)}</span>
          </span>
        ) : (
          <span className="whitespace-nowrap text-muted-foreground">{windowLabel(r)}</span>
        ),
      csv: (r) => windowLabel(r),
    },
    {
      id: "sold",
      header: "Sold",
      cell: (r) => (
        <span className="tabular">
          {formatCount(r.sold)} <span className="text-muted-foreground">{r.access === "sale" ? "sold" : "claimed"}</span>
        </span>
      ),
      sortValue: (r) => r.sold,
      csv: (r) => r.sold,
    },
    {
      id: "state",
      header: "Status",
      cell: (r) => <StatusBadge {...itemStateLabel(r, r.state)} />,
      sortValue: stateKey,
      csv: (r) => itemStateLabel(r, r.state).label,
    },
    { id: "actions", header: <span className="sr-only">Actions</span>, cell: (r) => <RowMenu row={r} network={network} />, className: "w-12" },
  ];

  const filters: Filter<StoreRow>[] = [
    {
      id: "state",
      label: "Status",
      options: [
        ...Object.entries(STORE_ITEM_STATE).map(([value, s]) => ({ value, label: s.label })),
        ...(rows.some((r) => r.access === "earned") ? [{ value: "claimable", label: itemStateLabel({ access: "earned" }, "live").label }] : []),
      ],
      predicate: (r, v) => stateKey(r) === v,
    },
    {
      id: "family",
      label: "Family",
      options: [...new Map(rows.map((r) => [r.family, r.familyName]))].map(([value, label]) => ({ value, label })),
      predicate: (r, v) => r.family === v,
    },
    ...(seasons?.length
      ? [
          {
            id: "season",
            label: "Season",
            options: [...seasons.map((s) => ({ value: s.id, label: s.name })), { value: NO_SEASON, label: "No season" }],
            predicate: (r: StoreRow, v: string) => (r.season?.id ?? NO_SEASON) === v,
          },
        ]
      : []),
    {
      id: "access",
      label: "Access",
      options: Object.entries(ASSET_ACCESS).map(([value, label]) => ({ value, label })),
      predicate: (r, v) => r.access === v,
    },
  ];

  const add = (
    <Button render={<Link href="/hedera/store/new" />}>
      <Plus />
      Add item
    </Button>
  );

  return (
    <DataTable
      rows={rows}
      columns={columns}
      getRowId={(r) => r.id}
      rowHref={(r) => `/hedera/store/${r.id}`}
      searchText={(r) => `${r.name} ${r.id} ${r.season?.name ?? ""}`}
      searchPlaceholder="Search by name or asset ID…"
      filters={filters}
      toolbar={add}
      exportName="game-store"
      exportTitle="Game store catalogue"
      empty={{ icon: Gem, title: "No exclusives yet", description: "Add the first one for the game store: a skin, a weapon, a trophy.", action: add }}
    />
  );
}
