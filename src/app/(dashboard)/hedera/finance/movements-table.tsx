"use client";

import { ExternalLink, Fuel } from "lucide-react";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { formatDateTime, formatHbar } from "@/lib/format";
import { hashscanUrl } from "@/lib/hedera/links";
import { MOVEMENT_KIND } from "@/lib/labels";
import { cn } from "@/lib/utils";
import type { HederaNetwork, TreasuryMovement, TreasuryMovementKind } from "@/types/hedera";

/**
 * HBAR movements on the Operator account, newest first: what came in, what
 * went out. The page passes the kinds that belong to it (top-ups and fees);
 * with more than one kind the table offers a Kind filter. Sample rows
 * (`lib/hedera/finance-samples.ts`) link nowhere and don't export. The empty
 * state's icon is picked here: a server page can't hand a client component
 * an icon component.
 */
export function MovementsTable({
  rows,
  network,
  kinds,
  exportName,
  exportTitle,
  empty,
  sample = false,
}: {
  rows: TreasuryMovement[];
  network: HederaNetwork;
  kinds: TreasuryMovementKind[];
  exportName: string;
  exportTitle: string;
  empty: { title: string; description: string };
  sample?: boolean;
}) {
  const several = kinds.length > 1;
  const columns: Column<TreasuryMovement>[] = [
    { id: "at", header: "When", cell: (m) => <span className="text-muted-foreground">{formatDateTime(m.at)}</span>, sortValue: (m) => m.at, csv: (m) => m.at },
    ...(several
      ? [{ id: "kind", header: "Kind", cell: (m: TreasuryMovement) => MOVEMENT_KIND[m.kind], sortValue: (m: TreasuryMovement) => m.kind, csv: (m: TreasuryMovement) => MOVEMENT_KIND[m.kind] }]
      : []),
    {
      id: "label",
      header: "What",
      cell: (m) => (
        <span>
          <span className="block">{m.label}</span>
          {m.ref && <span className="block font-mono text-xs text-muted-foreground">{m.ref}</span>}
        </span>
      ),
      csv: (m) => (m.ref ? `${m.label} (${m.ref})` : m.label),
    },
    {
      id: "hbar",
      header: "HBAR",
      cell: (m) => (
        <span className={cn("font-medium tabular", m.hbar > 0 ? "text-moss" : "text-foreground")}>
          {m.hbar > 0 ? "+" : "−"}
          {formatHbar(Math.abs(m.hbar))}
        </span>
      ),
      sortValue: (m) => m.hbar,
      csv: (m) => m.hbar,
      pdf: (m) => `${m.hbar > 0 ? "+" : "-"}${formatHbar(Math.abs(m.hbar))}`,
      className: "text-right",
      headClassName: "text-right",
    },
    {
      id: "tx",
      header: "Transaction",
      cell: (m) => {
        if (m.paidByHand) return <span className="text-xs text-muted-foreground">By hand</span>;
        if (!m.txId) return <span className="text-xs text-muted-foreground">Rolled up</span>;
        const short = m.txId.includes("@") ? m.txId.split("@")[1] : m.txId;
        return sample ? (
          <span className="font-mono text-xs text-muted-foreground">{short}</span>
        ) : (
          <a href={hashscanUrl(network, "transaction", m.txId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-signal hover:underline">
            {short}
            <ExternalLink className="size-3" />
          </a>
        );
      },
      csv: (m) => m.txId ?? "",
    },
  ];
  const filters: Filter<TreasuryMovement>[] = several
    ? [{ id: "kind", label: "Kind", options: kinds.map((k) => ({ value: k, label: MOVEMENT_KIND[k] })), predicate: (m, v) => m.kind === v }]
    : [];
  return (
    <DataTable
      rows={rows.filter((m) => kinds.includes(m.kind))}
      columns={columns}
      getRowId={(m) => m.id}
      searchText={(m) => `${m.label} ${m.ref ?? ""} ${m.txId ?? ""}`}
      searchPlaceholder="Search movements…"
      filters={filters}
      exportName={sample ? undefined : exportName}
      exportTitle={exportTitle}
      empty={{ icon: Fuel, ...empty }}
    />
  );
}
