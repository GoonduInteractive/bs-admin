"use client";

import { ExternalLink, Gem } from "lucide-react";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCount } from "@/lib/format";
import { hashscanUrl } from "@/lib/hedera/links";
import { ASSET_ACCESS, MINT_STATUS } from "@/lib/labels";
import type { HederaNetwork, NftRow } from "@/types/hedera";
import { ItemArt } from "../../store/item-art";

const minted = (n: NftRow) => (n.edition === null ? formatCount(n.minted) : `${formatCount(n.minted)} of ${formatCount(n.edition)}`);

/**
 * Every exclusive the Treasury mints: its token, how many have minted, and
 * where it stands. A row opens the item; sample rows (`lib/hedera/finance-samples.ts`)
 * open nothing and don't export.
 */
export function NftTable({ rows, network, sample = false }: { rows: NftRow[]; network: HederaNetwork; sample?: boolean }) {
  const columns: Column<NftRow>[] = [
    {
      id: "item",
      header: "Exclusive",
      cell: (n) => (
        <span className="flex items-center gap-3">
          <ItemArt src={n.image} alt={n.imageAlt} />
          <span className="min-w-0">
            <span className="block font-medium">{n.name}</span>
            <span className="block text-xs text-muted-foreground">
              <span className="font-mono">{n.id}</span> · {ASSET_ACCESS[n.access]}
            </span>
          </span>
        </span>
      ),
      sortValue: (n) => n.name,
      csv: (n) => n.name,
    },
    { id: "assetId", header: "Asset ID", cell: (n) => n.id, csv: (n) => n.id, exportOnly: true },
    { id: "family", header: "Family", cell: (n) => n.familyName, sortValue: (n) => n.familyName, csv: (n) => n.familyName },
    {
      id: "token",
      header: "Token ID",
      cell: (n) =>
        n.tokenId ? (
          <a href={hashscanUrl(network, "token", n.tokenId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-signal hover:underline">
            {n.tokenId}
            <ExternalLink className="size-3" />
          </a>
        ) : (
          <span className="text-xs text-muted-foreground">None yet</span>
        ),
      sortValue: (n) => n.tokenId,
      csv: (n) => n.tokenId,
    },
    {
      id: "minted",
      header: "Minted",
      cell: (n) => <span className="tabular">{minted(n)}</span>,
      sortValue: (n) => n.minted,
      csv: (n) => n.minted,
      pdf: minted,
      className: "text-right",
      headClassName: "text-right",
    },
    { id: "edition", header: "Edition", cell: (n) => n.edition ?? "", csv: (n) => n.edition ?? "Unlimited", exportOnly: true },
    {
      id: "status",
      header: "Status",
      cell: (n) => (
        <StatusBadge {...MINT_STATUS[n.status]} label={n.status === "failed" && n.failed > 1 ? `${n.failed} mints failed` : MINT_STATUS[n.status].label} />
      ),
      sortValue: (n) => n.status,
      csv: (n) => (n.status === "failed" ? `${MINT_STATUS.failed.label} (${n.failed})` : MINT_STATUS[n.status].label),
    },
  ];
  const filters: Filter<NftRow>[] = [
    { id: "family", label: "Family", options: [...new Map(rows.map((n) => [n.family, n.familyName]))].map(([value, label]) => ({ value, label })), predicate: (n, v) => n.family === v },
    {
      id: "status",
      label: "Status",
      options: Object.entries(MINT_STATUS).map(([value, s]) => ({ value, label: s.label })),
      predicate: (n, v) => n.status === v,
    },
  ];
  return (
    <DataTable
      rows={rows}
      columns={columns}
      getRowId={(n) => n.id}
      rowHref={sample ? undefined : (n) => `/hedera/store/${encodeURIComponent(n.id)}`}
      searchText={(n) => `${n.name} ${n.id} ${n.tokenId}`}
      searchPlaceholder="Search exclusives or token IDs…"
      filters={filters}
      exportName={sample ? undefined : "treasury-nfts"}
      exportTitle="Treasury NFTs"
      empty={{ icon: Gem, title: "No exclusives yet", description: "Add one on Game store. Its NFTs mint into its family's collection when players buy or claim it." }}
    />
  );
}
