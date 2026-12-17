import "server-only";
import { seed, txIdAt } from "@/lib/api/hedera-mock-data";
import type { OrderItemsType } from "@/types";
import type { HederaCollection, HederaNetwork, NftRow, RevenuePayment, TreasuryMovement } from "@/types/hedera";
import { nftRows } from "./finance";

/**
 * SAMPLE DATA FOR THE FINANCE TABS - NOT REAL. Two uses, both marked on
 * screen as samples (`finance/sample.tsx`), and both on testnet only: mainnet
 * never shows a made-up figure.
 *
 * 1. What the API has no field for yet: the Treasury wallet's own account
 *    and what the Revenue wallet holds. Each page says what the backend needs
 *    to send; delete the sample once `hedera-live.ts` maps the real field.
 * 2. A table the API serves but has nothing in yet (no NOWPayments payments,
 *    no top-ups): sample rows show what goes there, until the first real one.
 *
 * The exclusives, wallets and players are the mock's (`hedera-mock-data.ts`),
 * so the samples and the mock tell one story.
 */

/** Samples show on testnet only. */
export const showsSamples = (network: HederaNetwork): boolean => network === "testnet";

/** The real rows, or, on testnet while there are none, the samples. */
export function orSamples<T>(real: T[], network: HederaNetwork, samples: () => T[]): { rows: T[]; sample: boolean } {
  return real.length || !showsSamples(network) ? { rows: real, sample: false } : { rows: samples(), sample: true };
}

/** The Treasury wallet's own account. The API has one account, the Operator's. */
export const SAMPLE_TREASURY_ACCOUNT = "0.0.5104099";

/** What the Revenue wallet holds on NOWPayments, in HBAR. */
export const SAMPLE_REVENUE_BALANCE = 6_418.27;

/** Goondu's funding wallet, which tops the Operator up. */
const FUNDING_WALLET = "0.0.5100001";

const DAY = 86_400_000;
const HOUR = 3_600_000;

/** The mock's exclusives, minted into the real collections where they exist. */
export function sampleNfts(collections: HederaCollection[]): NftRow[] {
  const { items, jobs } = seed(Date.now());
  return nftRows(items, collections, jobs);
}

/** Top-ups from Goondu and the network's fees, rolled up per day, over five weeks. */
export function sampleOperatorMovements(operator: string): TreasuryMovement[] {
  const now = Date.now();
  let n = 0;
  const move = (kind: "topUp" | "fees", hbar: number, label: string, ago: number): TreasuryMovement => {
    const at = now - ago;
    return { id: `sample-op-${++n}`, kind, hbar, label, at: new Date(at).toISOString(), txId: kind === "fees" ? null : txIdAt(kind === "topUp" ? FUNDING_WALLET : operator, at, n) };
  };
  return [
    move("fees", -1.36, "Network fees: 41 mints, 6 transfers", 1 * DAY),
    move("topUp", 5_000, "Top-up from Goondu's funding wallet", 2 * DAY + 3 * HOUR),
    move("fees", -0.92, "Network fees: 27 mints, 3 transfers", 2 * DAY),
    move("fees", -0.47, "Network fees: 14 mints", 3 * DAY),
    move("fees", -5.56, "Network fees: Weapons token created", 6 * DAY),
    move("fees", -3.85, "Network fees: 118 mints, 9 transfers", 15 * DAY),
    move("topUp", 10_000, "Top-up from Goondu's funding wallet", 16 * DAY),
    move("fees", -2.71, "Network fees: 80 mints, 4 transfers", 24 * DAY),
    move("topUp", 15_000, "First top-up from Goondu's funding wallet", 35 * DAY),
  ];
}

/**
 * Makes one store's sample payments: the naira charged and the crypto sent
 * (at ₦260 per HBAR, ₦1,550 per USDT), typed as the live ledger types them.
 */
function samplePayer(type: "order" | "gameStore", firstReference: number, itemsType: (items: string[]) => OrderItemsType | null) {
  const now = Date.now();
  let n = 0;
  return (name: string, order: string, items: string[], amount: number, paid: RevenuePayment["paid"], status: RevenuePayment["status"], ago: number): RevenuePayment => ({
    id: `sample-${type}-${++n}`,
    reference: String(firstReference - n * 7_331),
    type,
    direction: "in",
    amount,
    status,
    method: "hbar",
    party: { name, email: `${name.toLowerCase().replace(" ", ".")}@example.com` },
    createdAt: new Date(now - ago).toISOString(),
    bought: { items, type: itemsType(items), order: `Order #${order}`, href: null },
    paid,
  });
}
const hbar = (amount: number) => ({ amount, currency: "HBAR" });
const usdt = (amount: number) => ({ amount, currency: "USDT" });

/** Game store orders paid through NOWPayments: the mock's exclusives and bundle, at their prices. Newest first. */
export function sampleGameStorePayments(): RevenuePayment[] {
  const pay = samplePayer("gameStore", 4_519_204_006, () => null);
  return [
    pay("Chidi Okafor", "HO-35", ["Twinfang"], 3_000, hbar(11.54), "pending", 45 * 60_000),
    pay("Bisola Ogunleye", "HO-34", ["Ogbun'abali"], 12_000, hbar(46.15), "successful", 4 * HOUR),
    pay("Kelechi Obi", "HO-33", ["Soma: Ember Robes"], 4_500, hbar(17.31), "successful", 1 * DAY),
    pay("Chiamaka Eze", "HO-31", ["Christmas Pack 2026"], 13_500, hbar(51.92), "successful", 2 * DAY),
    pay("Emeka Nwosu", "HO-30", ["The Beast"], 7_500, usdt(4.84), "failed", 3 * DAY),
    pay("Ifeanyi Okonkwo", "HO-27", ["Kaira: Nightveil"], 9_000, hbar(34.62), "successful", 6 * DAY),
    pay("Tunde Bakare", "HO-22", ["Soma: Harmattan Wrap"], 3_000, hbar(11.54), "successful", 13 * DAY),
    pay("Aisha Bello", "HO-18", ["Nze Ugwuoke: Harvest Garb"], 3_500, hbar(13.46), "successful", 20 * DAY),
  ];
}

/**
 * Merch store orders paid through NOWPayments over a month (the game store's
 * are above), and what each bought. Every state the ledger has, newest first.
 */
export function sampleMerchPayments(): RevenuePayment[] {
  // Merch at ₦19,500 (hoodie), ₦12,500 (tee), ₦6,000 (cap); a chapter ₦6,000 in print, ₦3,000 online.
  const HOODIE = "Beyond Service Hoodie";
  const TEE = "Soma Tee";
  const CAP = "Twinfang Cap";
  const PRINT = "Vol. 1, Ch. 1 (print)";
  // A chapter is named by its volume; anything else is merch.
  const itemsType = (items: string[]): OrderItemsType => {
    const comic = items.some((i) => i.startsWith("Vol. "));
    const merch = items.some((i) => !i.startsWith("Vol. "));
    return comic && merch ? "both" : comic ? "comic" : "merch";
  };
  const pay = samplePayer("order", 4_519_203_871, itemsType);
  return [
    pay("Emeka Nwosu", "BS-1052", [HOODIE, TEE], 32_000, usdt(20.65), "pending", 20 * 60_000),
    pay("Chiamaka Eze", "BS-1051", [HOODIE], 19_500, hbar(75), "successful", 2 * HOUR),
    pay("Tunde Bakare", "BS-1050", [PRINT], 6_000, hbar(23.08), "successful", 5 * HOUR),
    pay("Zainab Musa", "BS-1048", ["Vol. 1, Ch. 2 (online)"], 3_000, hbar(11.54), "successful", 1 * DAY),
    pay("Funmilayo Adeyemi", "BS-1044", [HOODIE], 19_500, hbar(75), "failed", 2 * DAY),
    pay("Kelechi Obi", "BS-1040", ["Vol. 1, Ch. 1 (online)"], 3_000, hbar(11.54), "successful", 3 * DAY),
    pay("Chidi Okafor", "BS-1037", [TEE, `${PRINT} ×2`], 24_500, hbar(94.23), "successful", 4 * DAY),
    pay("Bisola Ogunleye", "BS-1031", [HOODIE, TEE, PRINT, "Vol. 1, Ch. 2 (print)"], 44_000, usdt(28.39), "successful", 11 * DAY),
    pay("Ifeanyi Okonkwo", "BS-1025", [HOODIE], 19_500, hbar(75), "successful", 16 * DAY),
    pay("Aisha Bello", "BS-1019", [CAP], 6_000, hbar(23.08), "successful", 22 * DAY),
    pay("Kelechi Obi", "BS-1012", [HOODIE], 19_500, hbar(75), "reversed", 27 * DAY),
  ];
}
