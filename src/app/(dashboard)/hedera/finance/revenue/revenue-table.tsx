"use client";

import { Banknote, Gem } from "lucide-react";
import Link from "next/link";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { ItemNames } from "@/components/shared/item-names";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatDate, formatNaira, formatTime } from "@/lib/format";
import { TRANSACTION_STATUS } from "@/lib/labels";
import { ORDER_ITEMS_TYPE } from "@/lib/order-items";
import type { RevenuePayment } from "@/types/hedera";

const cryptoAmount = new Intl.NumberFormat("en-NG", { maximumFractionDigits: 8 });

/** "75 HBAR", "20.65 USDT"; empty while the ledger doesn't say. */
const paidIn = (t: RevenuePayment) => (t.paid ? `${cryptoAmount.format(t.paid.amount)} ${t.paid.currency}` : "");

const typeLabel = (t: RevenuePayment) => (t.bought.type ? ORDER_ITEMS_TYPE[t.bought.type] : "");

/** How many item names a row shows before "+ N more"; the rest are in its tooltip and the export. */
const SHOWN = 2;

/**
 * One store's payments through NOWPayments: who paid, how much, in what, and
 * what they bought, by item name and, for the merch store, by type (merch or
 * comic; Glory, 2026-12-08). Sample rows (`lib/hedera/finance-samples.ts`)
 * link nowhere and don't export.
 */
export function RevenueTable({ store, payments, sample = false }: { store: "merch" | "game"; payments: RevenuePayment[]; sample?: boolean }) {
  const merch = store === "merch";
  const columns: Column<RevenuePayment>[] = [
    {
      id: "date",
      header: "When",
      cell: (t) => (
        <div className="whitespace-nowrap">
          <p>{formatDate(t.createdAt)}</p>
          <p className="text-xs text-muted-foreground">{formatTime(t.createdAt)}</p>
        </div>
      ),
      sortValue: (t) => t.createdAt,
      csv: (t) => t.createdAt,
    },
    {
      id: "party",
      header: "Paid by",
      cell: (t) => (
        <div>
          <p>{t.party.name}</p>
          <p className="text-xs text-muted-foreground">{t.party.email}</p>
        </div>
      ),
      sortValue: (t) => t.party.name,
      csv: (t) => t.party.name,
    },
    { id: "email", header: "Email", cell: (t) => t.party.email, csv: (t) => t.party.email, exportOnly: true },
    ...(merch
      ? [
          {
            id: "type",
            header: "Type",
            cell: (t: RevenuePayment) => (t.bought.type ? <span className="whitespace-nowrap">{typeLabel(t)}</span> : <span className="text-muted-foreground">—</span>),
            sortValue: typeLabel,
            csv: typeLabel,
          },
        ]
      : []),
    {
      id: "item",
      header: "Item",
      cell: (t) => {
        const { items, order, href } = t.bought;
        const rest = items.length - SHOWN;
        return (
          <div className="max-w-60 min-w-44 whitespace-normal">
            {items.length ? (
              <p className="font-medium" title={rest > 0 ? items.join("\n") : undefined}>
                <ItemNames names={items.slice(0, SHOWN)} />
                {rest > 0 && <span className="font-normal text-muted-foreground"> + {rest} more</span>}
              </p>
            ) : (
              <p className="text-muted-foreground">—</p>
            )}
            {order &&
              (href ? (
                <Link href={href} className="text-xs text-signal hover:underline">
                  {order}
                </Link>
              ) : (
                <p className="text-xs text-muted-foreground">{order}</p>
              ))}
          </div>
        );
      },
      sortValue: (t) => t.bought.items[0] ?? "",
      csv: (t) => t.bought.items.join("; "),
    },
    { id: "order", header: "Order", cell: (t) => t.bought.order ?? "", csv: (t) => t.bought.order ?? "", exportOnly: true },
    {
      id: "amount",
      header: "Amount",
      cell: (t) => <span className="font-medium tabular">{formatNaira(t.amount)}</span>,
      sortValue: (t) => t.amount,
      csv: (t) => t.amount,
      pdf: (t) => formatNaira(t.amount),
      className: "text-right",
      headClassName: "text-right",
    },
    {
      id: "paid",
      header: "Paid in",
      cell: (t) => (t.paid ? <span className="tabular">{paidIn(t)}</span> : <span className="text-muted-foreground">—</span>),
      sortValue: (t) => t.paid?.currency ?? "",
      csv: paidIn,
      className: "text-right",
      headClassName: "text-right",
    },
    {
      id: "status",
      header: "Status",
      cell: (t) => <StatusBadge {...TRANSACTION_STATUS[t.status]} />,
      sortValue: (t) => t.status,
      csv: (t) => TRANSACTION_STATUS[t.status].label,
    },
    {
      id: "reference",
      header: "Reference",
      cell: (t) => <span className="font-mono text-xs text-muted-foreground">{t.reference}</span>,
      csv: (t) => t.reference,
    },
  ];
  const filters: Filter<RevenuePayment>[] = [
    ...(merch
      ? [
          {
            id: "type",
            label: "Type",
            // An order with both counts under each.
            options: [
              { value: "merch", label: ORDER_ITEMS_TYPE.merch },
              { value: "comic", label: ORDER_ITEMS_TYPE.comic },
            ],
            predicate: (t: RevenuePayment, v: string) => t.bought.type === v || t.bought.type === "both",
          },
        ]
      : []),
    {
      id: "status",
      label: "Status",
      options: Object.entries(TRANSACTION_STATUS).map(([value, s]) => ({ value, label: s.label })),
      predicate: (t, v) => t.status === v,
    },
  ];
  return (
    <DataTable
      rows={payments}
      columns={columns}
      getRowId={(t) => t.id}
      searchText={(t) => `${t.party.name} ${t.party.email} ${t.reference} ${t.bought.items.join(" ")} ${t.bought.order ?? ""}`}
      searchPlaceholder="Search by player, item, order or reference…"
      filters={filters}
      exportName={sample ? undefined : `revenue-${store}-store`}
      exportTitle={`Revenue: ${store} store, through NOWPayments`}
      empty={{
        icon: merch ? Banknote : Gem,
        title: "No payments yet",
        description: `${merch ? "Merch store orders" : "Game store exclusives and bundles"} paid for through NOWPayments show up here.`,
      }}
    />
  );
}
