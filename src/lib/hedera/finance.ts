import { lineName, orderItemsType } from "@/lib/order-items";
import type { Order, Transaction } from "@/types";
import type { HederaCollection, HederaJob, NftRow, RevenuePayment, RevenueTotals, StoreItem, Treasury, TreasuryMovement, TreasuryMovementKind } from "@/types/hedera";

/**
 * The Finance section's sums (Glory's "Goondu Wallet Structure & Finance
 * Section", 2026-12-05): each wallet's figures, worked out from what the API
 * serves today. Pure, so the pages and any test can share them.
 */

/** "2026-12" for an instant, in Lagos (UTC+1, no daylight saving). */
export function lagosMonth(at: string | number): string {
  const ms = typeof at === "number" ? at : Date.parse(at);
  return new Date(ms + 3_600_000).toISOString().slice(0, 7);
}

/** This month, in Lagos: what "this month" means on every Finance card. */
export const thisLagosMonth = (): string => lagosMonth(new Date().toISOString());

const round = (n: number) => Math.round(n * 100) / 100;

/* ---- Treasury: the NFTs ------------------------------------------------- */

/**
 * A mint job's label names the exclusive (live it is the API's `for_label`,
 * which may add "Purchase" or "Claim" around the name), so a job belongs to
 * an item when the label holds the item's name.
 */
const jobIsFor = (job: HederaJob, item: StoreItem) => job.item.toLowerCase().includes(item.name.toLowerCase());

/**
 * Every exclusive with its family's token and how many have minted. An
 * exclusive mints when a player buys or claims it, so "minted" is what was
 * sold or claimed, less the mints still failing in Hedera jobs. Newest first.
 */
export function nftRows(items: StoreItem[], collections: HederaCollection[], jobs: HederaJob[]): NftRow[] {
  const tokens = new Map(collections.map((c) => [c.family, c.tokenId]));
  const failing = jobs.filter((j) => j.kind === "mint" && j.status !== "resolved");
  return [...items]
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
    .map((item) => {
      const tokenId = tokens.get(item.family) || item.tokenId || "";
      const failed = failing.filter((j) => jobIsFor(j, item)).length;
      const minted = Math.max(0, item.sold - failed);
      return {
        id: item.id,
        name: item.name,
        family: item.family,
        familyName: item.familyName,
        rarity: item.rarity,
        image: item.image,
        imageAlt: item.imageAlt,
        access: item.access,
        tokenId,
        minted,
        edition: item.supply?.total ?? null,
        failed,
        status: !tokenId ? "noCollection" : failed > 0 ? "failed" : minted > 0 ? "minted" : "notMinted",
      };
    });
}

/* ---- The wallet prizes are sent from ------------------------------------ */

/** What the screens call it: "the testnet wallet", "the Payout wallet" (never mainnet's Treasury, even where the API names it: `cantSendPrizes`). */
export const prizeWalletName = (t: Pick<Treasury, "network" | "prizes">): string =>
  t.network === "testnet" ? "testnet wallet" : `${t.prizes.wallet === "Treasury" ? "Payout" : t.prizes.wallet} wallet`;

/**
 * What it has left for prizes, less the ones already on their way. Null for
 * the Payout wallet: the API doesn't send that one's balance.
 */
export function prizeFunds(t: Pick<Treasury, "network" | "prizes" | "balance" | "treasuryBalance" | "committed">): number | null {
  if (cantSendPrizes(t)) return null;
  const held = t.prizes.wallet === "Treasury" ? t.treasuryBalance : t.prizes.wallet === "Operator" ? t.balance : null;
  return held === null ? null : round(held - t.committed.sending);
}

/** Why a prize can't be sent from here, or null: mainnet's Treasury holds NFTs only, so no real prize leaves it. It can still be paid by hand. */
export const cantSendPrizes = (t: Pick<Treasury, "network" | "prizes">): string | null =>
  t.network === "mainnet" && t.prizes.wallet === "Treasury"
    ? `The backend would send this from the Treasury (${t.prizes.accountId}), which holds NFTs only. Pay it by hand until it's set to the Payout wallet.`
    : null;

/* ---- Operator: top-ups and fees ----------------------------------------- */

/** HBAR one kind of movement moved in one Lagos month, as a positive sum: top-ups in, fees out. */
export function movedIn(movements: TreasuryMovement[], kind: TreasuryMovementKind, month: string): number {
  return round(Math.abs(movements.filter((m) => m.kind === kind && lagosMonth(m.at) === month).reduce((s, m) => s + m.hbar, 0)));
}

/* ---- Revenue: NOWPayments ------------------------------------------------ */

/**
 * The player payments that came through NOWPayments, newest first. The API's
 * ledger names the provider (`nowpayments`), which the admin reads as the
 * HBAR method (`lib/api/orders.ts`, `API_PROVIDER`); money in only.
 */
const throughNowPayments = (transactions: Transaction[]) =>
  transactions.filter((t) => t.method === "hbar" && t.direction === "in").sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/**
 * The merch store's: each names what it bought from its order (`orders`, by
 * ID): the items by name and whether they're merch or comics.
 */
export function merchPayments(transactions: Transaction[], orders: Pick<Order, "id" | "reference" | "lines">[]): RevenuePayment[] {
  const byId = new Map(orders.map((o) => [o.id, o]));
  return throughNowPayments(transactions)
    .filter((t) => t.type !== "gameStore")
    .map((t) => {
      const order = t.relatedId ? byId.get(t.relatedId) : undefined;
      const bought: RevenuePayment["bought"] = order
        ? { items: order.lines.map(lineName), type: orderItemsType(order.lines), order: `Order #${order.reference}`, href: `/orders/${order.id}` }
        : { items: [], type: t.type === "merch" || t.type === "comic" ? t.type : null, order: null, href: null };
      return { ...t, bought, paid: t.paidIn ?? null };
    });
}

/** The game store's: exclusives and bundles, as the ledger names them. */
export function gameStorePayments(transactions: Transaction[]): RevenuePayment[] {
  return throughNowPayments(transactions)
    .filter((t) => t.type === "gameStore")
    .map((t) => {
      const { item, reference } = t.hederaOrder ?? { item: null, reference: null };
      return { ...t, bought: { items: item ? [item] : [], type: null, order: reference && `Order #${reference}`, href: null }, paid: t.paidIn ?? null };
    });
}

/** What the Revenue figures need, worked out from the ledger when the API sends no totals: this Lagos month, what's still pending, and all time. */
export function revenueSummary(payments: Pick<Transaction, "status" | "createdAt" | "amount">[], month: string): RevenueTotals {
  const paid = payments.filter((t) => t.status === "successful");
  const thisMonth = paid.filter((t) => lagosMonth(t.createdAt) === month);
  const pending = payments.filter((t) => t.status === "pending");
  return {
    thisMonth: thisMonth.reduce((s, t) => s + t.amount, 0),
    thisMonthCount: thisMonth.length,
    pending: pending.reduce((s, t) => s + t.amount, 0),
    pendingCount: pending.length,
    allTime: paid.reduce((s, t) => s + t.amount, 0),
  };
}
