import "server-only";
import type { RevenuePayment, RevenueTotals, Treasury } from "@/types/hedera";
import { gameStorePayments, merchPayments, movedIn, nftRows, revenueSummary, thisLagosMonth } from "@/lib/hedera/finance";
import {
  orSamples,
  sampleGameStorePayments,
  sampleMerchPayments,
  sampleNfts,
  sampleOperatorMovements,
  SAMPLE_REVENUE_BALANCE,
  SAMPLE_TREASURY_ACCOUNT,
  showsSamples,
} from "@/lib/hedera/finance-samples";
import { getCollections, getJobs, getRevenue, getStoreItems, getTreasury, getTreasuryAccount } from "./hedera";
import { getOrders, getTransactions } from "./orders";

/**
 * The Finance section's reads, one per wallet (Glory's "Goondu Wallet
 * Structure & Finance Section", 2026-12-05), from what the API serves today.
 * Where it has no field yet, or a table has nothing in it yet, testnet gets
 * the samples (`lib/hedera/finance-samples.ts`) and says so: each `sample`
 * flag below turns on its marker. Mainnet gets null and the real empty table.
 */

/** A figure the API may not send: the real one when it does, else the sample on testnet and null on mainnet. */
export type Gap<T> = { value: T; sample: boolean } | null;

const gap = <T>(real: T | null | undefined, network: Treasury["network"], sample: T): Gap<T> =>
  real !== null && real !== undefined ? { value: real, sample: false } : showsSamples(network) ? { value: sample, sample: true } : null;

/**
 * The Treasury wallet: every exclusive and its NFTs, worked out from the
 * catalogue, the collections and the open mint jobs. Its own account and
 * HBAR come with the treasury's stats where the API names three (dev,
 * 2026-12-10). `sendsPrizes`: testnet's test wallet does; mainnet's holds NFTs only.
 */
export async function getTreasuryWallet() {
  const [items, collections, jobs, operator] = await Promise.all([getStoreItems(), getCollections(), getJobs(), getTreasuryAccount()]);
  const nfts = orSamples(nftRows(items, collections, jobs), operator.network, () => sampleNfts(collections));
  const accountId = gap(operator.treasuryAccountId, operator.network, SAMPLE_TREASURY_ACCOUNT);
  const sendsPrizes = operator.network === "testnet" && operator.prizes.wallet === "Treasury";
  return { network: operator.network, accountId, collections, nfts, hbar: operator.treasuryBalance, sendsPrizes };
}

/** The Operator wallet: its account and balance, its top-ups from Goondu and the network's fees. */
export async function getOperatorWallet() {
  const { treasury, movements } = await getTreasury();
  const mine = orSamples(
    movements.filter((m) => m.kind === "topUp" || m.kind === "fees"),
    treasury.network,
    () => sampleOperatorMovements(treasury.accountId),
  );
  const month = thisLagosMonth();
  return {
    treasury,
    movements: mine,
    // The API's own count when it sends one, else the top-ups in the ledger.
    toppedUp: treasury.toppedUpThisMonth ?? movedIn(mine.rows, "topUp", month),
    toppedUpSample: treasury.toppedUpThisMonth === null && mine.sample,
    fees: movedIn(mine.rows, "fees", month),
  };
}

/** One store's payments through NOWPayments and their totals. `sample`: the rows are samples; `totalsSample`: the totals too, worked out from them. */
export type StoreRevenue = { payments: RevenuePayment[]; sample: boolean; totals: RevenueTotals; totalsSample: boolean };

/** The API's own totals when it sends them, else worked out from the ledger's rows. */
function storeRevenue(real: RevenuePayment[], totals: RevenueTotals | null | undefined, network: Treasury["network"], samples: () => RevenuePayment[]): StoreRevenue {
  const { rows, sample } = orSamples(real, network, samples);
  return { payments: rows, sample, totals: totals ?? revenueSummary(rows, thisLagosMonth()), totalsSample: sample && !totals };
}

/**
 * The Revenue wallet: what players pay through NOWPayments, in both stores,
 * from the one ledger (`/v1/admin/transactions`; the game store's payments
 * are in it since 2026-12-15). What the wallet holds on NOWPayments, and each
 * store's totals, come from `/v1/admin/hedera/revenue` where the API has it.
 */
export async function getRevenueWallet() {
  const [transactions, orders, treasury, stats] = await Promise.all([getTransactions(), getOrders(), getTreasuryAccount(), getRevenue().catch(() => null)]);
  // NOWPayments answered: its figure, even an error (no sample over a real outage).
  const balance: Gap<number> = stats ? (stats.balance ? { value: stats.balance.hbar, sample: false } : null) : gap(null, treasury.network, SAMPLE_REVENUE_BALANCE);
  return {
    balance,
    pendingOnNowPayments: stats?.balance?.pending ?? null,
    balanceError: stats?.balanceError ?? null,
    merch: storeRevenue(merchPayments(transactions, orders), stats?.merch, treasury.network, sampleMerchPayments),
    gameStore: storeRevenue(gameStorePayments(transactions), stats?.gameStore, treasury.network, sampleGameStorePayments),
  };
}
