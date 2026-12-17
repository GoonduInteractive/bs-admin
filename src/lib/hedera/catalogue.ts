import { formatDate } from "@/lib/format";
import type { AssetFamily, BundleState, FiatPrice, HbarRate, HederaSeason, SeasonRef, SeasonStatus, StoreBundle, StoreItem, StoreItemState } from "@/types/hedera";

/**
 * The game store catalogue's rules, pure so the table, the form and the
 * actions read them the same way.
 */

/**
 * Where an item stands on the store at `now`. A sold-out item stays sold out
 * whatever its window says. Live, the backend works it out and says so.
 */
export function storeItemState(
  item: Pick<StoreItem, "published" | "publishedAt" | "saleStartsAt" | "saleEndsAt" | "supply" | "state" | "season">,
  now = Date.now(),
): StoreItemState {
  if (item.state) return item.state;
  if (!item.published) return item.publishedAt ? "unpublished" : "draft";
  if (item.supply && item.supply.remaining <= 0) return "soldOut";
  const { opens, closes } = saleWindow(item);
  if (closes && Date.parse(closes) <= now) return "ended";
  if (opens && Date.parse(opens) > now) return "scheduled";
  return "live";
}

/** Where a season stands at `now`: its items sell only while it runs. */
export function seasonStatus(season: Pick<SeasonRef, "startsAt" | "endsAt">, now = Date.now()): SeasonStatus {
  if (Date.parse(season.startsAt) > now) return "upcoming";
  return Date.parse(season.endsAt) <= now ? "ended" : "running";
}

/** "Dec 1, 2026 – Jan 15, 2027", in Lagos days. */
export const seasonSpan = (season: Pick<SeasonRef, "startsAt" | "endsAt">) => `${formatDate(season.startsAt)} – ${formatDate(season.endsAt)}`;

/**
 * When something is on sale: its season's dates when it's in one (the team,
 * 2026-12-08: nothing sells after the season ends, limited or not), else its
 * own window. A null end: opens on publishing, or never closes.
 */
export function saleWindow(x: { season: Pick<SeasonRef, "startsAt" | "endsAt"> | null; saleStartsAt?: string | null; saleEndsAt: string | null }) {
  return x.season ? { opens: x.season.startsAt, closes: x.season.endsAt } : { opens: x.saleStartsAt ?? null, closes: x.saleEndsAt };
}

/**
 * What a store price comes to in HBAR at the rate, to two places; null with no
 * rate for its currency. NOWPayments' page asks for the exact HBAR.
 */
export function estimateHbar(price: FiatPrice, rate: Pick<HbarRate, "NGN" | "USD">): number | null {
  const per = rate[price.currency];
  return per ? Math.round((price.amount / per) * 100) / 100 : null;
}

/** An item's HBAR estimate: the backend's own when it sends one (live), else worked out at the rate; null with neither. */
export function itemHbar(item: Pick<StoreItem, "price" | "hbarEstimate">, rate: HbarRate | null): number | null {
  if (!item.price) return null;
  if (item.hbarEstimate !== undefined && item.hbarEstimate !== null) return item.hbarEstimate;
  return rate ? estimateHbar(item.price, rate) : null;
}

/** ₦4,500 or $25. */
export function formatPrice(price: FiatPrice): string {
  return new Intl.NumberFormat("en-NG", { style: "currency", currency: price.currency, maximumFractionDigits: 2, minimumFractionDigits: 0 }).format(
    price.amount,
  );
}

/**
 * The asset ID a new item gets: `bs-<family>-<name>`, the website's own
 * pattern ("bs-skin-soma-ember"). It never changes afterwards, since other
 * Goondu games recognise the NFT by it.
 */
export function assetIdFor(family: AssetFamily, name: string): string {
  return `bs-${family}-${slugOf(name)}`;
}

/** A family whose collection doesn't name it, from its ID: "trophy-card" → "Trophy card". */
export const familyLabel = (family: AssetFamily) => (family.charAt(0).toUpperCase() + family.slice(1)).replaceAll("-", " ");

/** "Christmas Pack 2026" → "christmas-pack-2026". */
export function slugOf(name: string): string {
  return name
    .toLowerCase()
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/['’]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/(^-|-$)/g, "");
}

/** A new bundle's ID, from its name, as an item's comes from its own. */
export const bundleIdFor = (name: string) => `bundle-${slugOf(name)}`;

/** Seasons, newest first. */
export const newestFirst = (seasons: readonly HederaSeason[]) => [...seasons].sort((a, b) => b.createdAt.localeCompare(a.createdAt));

/** A bundle's items, in its order; one no longer in the catalogue is left out. */
export function bundleItems(bundle: Pick<StoreBundle, "assetIds">, items: readonly StoreItem[]): StoreItem[] {
  return bundle.assetIds.flatMap((id) => items.find((i) => i.id === id) ?? []);
}

/** What the bundle's items cost one by one, in its currency. Null when one is priced in another, or isn't priced. */
export function bundleWorth(currency: FiatPrice["currency"], items: readonly StoreItem[]): FiatPrice | null {
  let amount = 0;
  for (const item of items) {
    if (!item.price || item.price.currency !== currency) return null;
    amount += item.price.amount;
  }
  return { amount, currency };
}

/**
 * Where a bundle stands. Published, it can only be sold while every item in
 * it is on the store: one sold out makes it sold out, one off the store for
 * any other reason (a draft, scheduled, ended, unpublished) holds it back.
 */
export function bundleState(bundle: StoreBundle, items: readonly StoreItem[], now = Date.now()): BundleState {
  if (!bundle.published) return bundle.publishedAt ? "unpublished" : "draft";
  const { opens, closes } = saleWindow(bundle);
  if (closes && Date.parse(closes) <= now) return "ended";
  if (opens && Date.parse(opens) > now) return "scheduled";
  const inside = bundleItems(bundle, items);
  const states = inside.map((i) => storeItemState(i, now));
  if (states.includes("soldOut")) return "soldOut";
  if (inside.length < bundle.assetIds.length || states.some((s) => s !== "live")) return "itemOff";
  return "live";
}

/** "132 of 500 left", "Sold out", "Unlimited". */
export function supplyLabel(item: Pick<StoreItem, "supply">): string {
  if (!item.supply) return "Unlimited";
  if (item.supply.remaining <= 0) return "Sold out";
  return `${item.supply.remaining.toLocaleString("en-NG")} of ${item.supply.total.toLocaleString("en-NG")} left`;
}
