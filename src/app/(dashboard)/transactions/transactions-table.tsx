"use client";

import { ArrowDownLeft, ArrowLeftRight, ArrowUpRight, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { ItemNames } from "@/components/shared/item-names";
import { StatusBadge } from "@/components/shared/status-badge";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDate, formatDateTime, formatNaira } from "@/lib/format";
import { PAYMENT_METHOD, TRANSACTION_STATUS, TRANSACTION_TYPE } from "@/lib/labels";
import { transactionTypeLabel } from "@/lib/order-items";
import { cn } from "@/lib/utils";
import type { OrderItemsType, Transaction } from "@/types";

/**
 * What a transaction was for, by its `relatedId`: a tournament by name, or a
 * store order by the items bought (Glory, 2026-12-08: the item's name, not a
 * generic "Store order"), with its number under them and whether they were
 * merch, comics or both.
 */
type Related = { label: string; href: string | null; names?: string[]; order?: string; items?: OrderItemsType | null };
export type RelatedLinks = Record<string, Related & { href: string }>;

/** A game store order isn't in the admin: the ledger itself names the item, and there's no page to open. */
function relatedTo(t: Transaction, related: RelatedLinks): Related | undefined {
  if (t.hederaOrder) {
    const { item, reference } = t.hederaOrder;
    return { label: item ?? "Hedera exclusive", href: null, ...(reference && { order: `Order #${reference}` }) };
  }
  return t.relatedId ? related[t.relatedId] : undefined;
}

const typeOf = (t: Transaction, related: RelatedLinks) => transactionTypeLabel(t.type, relatedTo(t, related)?.items);

function Amount({ t, className }: { t: Transaction; className?: string }) {
  return (
    <span className={cn("font-medium tabular", t.direction === "out" && "text-flare", className)}>
      {t.direction === "out" ? "−" : "+"}
      {formatNaira(t.amount)}
    </span>
  );
}

function columnsFor(related: RelatedLinks): Column<Transaction>[] {
  const linkOf = (t: Transaction) => relatedTo(t, related);
  return [
    {
      id: "reference",
      header: "Reference",
      cell: (t) => (
        <span className="flex items-center gap-2.5">
          <span
            className={cn(
              "grid size-8 shrink-0 place-items-center rounded-full",
              t.direction === "in" ? "bg-moss-soft text-moss" : "bg-flare-soft text-flare",
            )}
            aria-label={t.direction === "in" ? "Money in" : "Money out"}
          >
            {t.direction === "in" ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}
          </span>
          <span className="font-medium">{t.reference}</span>
        </span>
      ),
      sortValue: (t) => t.reference,
      csv: (t) => t.reference,
    },
    {
      id: "type",
      header: "Type",
      cell: (t) => <span className="whitespace-nowrap">{typeOf(t, related)}</span>,
      sortValue: (t) => typeOf(t, related),
      csv: (t) => typeOf(t, related),
    },
    {
      id: "for",
      header: "For",
      cell: (t) => {
        const link = linkOf(t);
        if (!link) return <span className="text-muted-foreground">—</span>;
        return (
          <div className="max-w-60 min-w-44 whitespace-normal">
            <p className="line-clamp-2" title={link.label}>
              {link.names ? <ItemNames names={link.names} /> : link.label}
            </p>
            {link.order && <p className="text-xs text-muted-foreground">{link.order}</p>}
          </div>
        );
      },
      sortValue: (t) => linkOf(t)?.label ?? "",
      csv: (t) => linkOf(t)?.label ?? "",
    },
    { id: "order", header: "Order", cell: (t) => linkOf(t)?.order ?? "", csv: (t) => linkOf(t)?.order ?? "", exportOnly: true },
    {
      id: "party",
      header: "Customer / payee",
      cell: (t) => (
        <div>
          <p>{t.party.name}</p>
          <p className="text-xs text-muted-foreground">{t.party.email}</p>
        </div>
      ),
      sortValue: (t) => t.party.name,
      csv: (t) => t.party.name,
    },
    {
      id: "method",
      header: "Method",
      cell: (t) => <span className="text-muted-foreground">{PAYMENT_METHOD[t.method]}</span>,
      csv: (t) => PAYMENT_METHOD[t.method],
    },
    {
      id: "amount",
      header: "Amount",
      cell: (t) => <Amount t={t} />,
      sortValue: (t) => (t.direction === "out" ? -t.amount : t.amount),
      csv: (t) => (t.direction === "out" ? -t.amount : t.amount),
      pdf: (t) => `${t.direction === "out" ? "-" : "+"}${formatNaira(t.amount)}`,
    },
    {
      id: "status",
      header: "Status",
      cell: (t) => <StatusBadge {...TRANSACTION_STATUS[t.status]} />,
      sortValue: (t) => t.status,
      csv: (t) => TRANSACTION_STATUS[t.status].label,
    },
    {
      id: "date",
      header: "Date",
      cell: (t) => <span className="whitespace-nowrap">{formatDate(t.createdAt)}</span>,
      sortValue: (t) => t.createdAt,
      csv: (t) => t.createdAt,
    },
  ];
}

/** "Store order" only while an order isn't found; "Merch and comic sale" when one is both. */
const TYPE_ORDER = [...Object.values(TRANSACTION_TYPE), "Merch and comic sale"];

function filtersFor(transactions: Transaction[], related: RelatedLinks): Filter<Transaction>[] {
  const types = new Set(transactions.map((t) => typeOf(t, related)));
  return [
    {
      id: "type",
      label: "Type",
      options: TYPE_ORDER.filter((label) => types.has(label)).map((label) => ({ value: label, label })),
      predicate: (t, v) => typeOf(t, related) === v,
    },
    {
      id: "status",
      label: "Status",
      options: Object.entries(TRANSACTION_STATUS).map(([value, s]) => ({ value, label: s.label })),
      predicate: (t, v) => t.status === v,
    },
    {
      id: "method",
      label: "Method",
      options: Object.entries(PAYMENT_METHOD).map(([value, label]) => ({ value, label })),
      predicate: (t, v) => t.method === v,
    },
    {
      id: "direction",
      label: "Direction",
      options: [
        { value: "in", label: "Money in" },
        { value: "out", label: "Money out" },
      ],
      predicate: (t, v) => t.direction === v,
    },
  ];
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-4 py-2.5 text-sm">
      <dt className="text-muted-foreground">{label}</dt>
      <dd className="text-right">{children}</dd>
    </div>
  );
}

function TransactionSheet({
  txn,
  related,
  onClose,
}: {
  txn: Transaction | null;
  related: RelatedLinks;
  onClose: () => void;
}) {
  const link = txn ? relatedTo(txn, related) : undefined;

  return (
    <Sheet open={!!txn} onOpenChange={(open) => !open && onClose()}>
      <SheetContent className="w-full sm:max-w-md">
        {txn && (
          <>
            <SheetHeader className="border-b p-6">
              <SheetDescription>{typeOf(txn, related)}</SheetDescription>
              <SheetTitle className="text-3xl font-semibold">
                <Amount t={txn} className="text-foreground" />
              </SheetTitle>
              <div className="pt-1">
                <StatusBadge {...TRANSACTION_STATUS[txn.status]} />
              </div>
            </SheetHeader>

            <dl className="divide-y px-6">
              <Row label="Reference">{txn.reference}</Row>
              <Row label="Date">{formatDateTime(txn.createdAt)}</Row>
              <Row label="Method">{PAYMENT_METHOD[txn.method]}</Row>
              <Row label={txn.direction === "in" ? "Paid by" : "Paid to"}>
                {txn.party.name}
                <span className="block text-xs text-muted-foreground">{txn.party.email}</span>
              </Row>
              <Row label="Processor fee">{txn.fee ? formatNaira(txn.fee) : "—"}</Row>
              <Row label="Net">
                <span className="font-medium tabular">{formatNaira(txn.amount - (txn.fee ?? 0))}</span>
              </Row>
              {link && (
                <Row label="For">
                  {link.href ? (
                    <Link href={link.href} className="inline-flex items-center gap-1 text-signal hover:underline">
                      {link.label}
                      <ExternalLink className="size-3.5 shrink-0" />
                    </Link>
                  ) : (
                    link.label
                  )}
                  {link.order && <span className="block text-xs text-muted-foreground">{link.order}</span>}
                </Row>
              )}
            </dl>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}

export function TransactionsTable({ transactions, related }: { transactions: Transaction[]; related: RelatedLinks }) {
  const [openId, setOpenId] = useState<string | null>(null);
  // Look the row up fresh so the sheet reflects a status change after revalidation.
  const open = transactions.find((t) => t.id === openId) ?? null;
  const columns = useMemo(() => columnsFor(related), [related]);
  const filters = useMemo(() => filtersFor(transactions, related), [transactions, related]);

  return (
    <>
      <DataTable
        rows={transactions}
        columns={columns}
        getRowId={(t) => t.id}
        onRowClick={(t) => setOpenId(t.id)}
        searchText={(t) => {
          const link = relatedTo(t, related);
          return `${t.reference} ${t.party.name} ${t.party.email} ${link?.label ?? ""} ${link?.order ?? ""}`;
        }}
        searchPlaceholder="Search reference, name, email or item…"
        filters={filters}
        exportName="transactions"
        exportTitle="Transactions"
        empty={{ icon: ArrowLeftRight, title: "No transactions", description: "Payments, refunds and payouts will appear here." }}
      />
      <TransactionSheet txn={open} related={related} onClose={() => setOpenId(null)} />
    </>
  );
}
