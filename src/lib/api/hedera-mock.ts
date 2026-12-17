import "server-only";
import { assetIdFor, bundleIdFor, familyLabel, newestFirst, seasonStatus, slugOf } from "@/lib/hedera/catalogue";
import { approvalBlocker, jobActions, refundAmount } from "@/lib/hedera/payouts";
import type {
  CollectionDraft,
  HbarRate,
  HederaCollection,
  HederaJob,
  HederaSeason,
  JobAction,
  OrderRefundDraft,
  PrizePayout,
  SeasonDraft,
  SeasonRef,
  StoreBundle,
  StoreBundleDraft,
  StoreItem,
  StoreItemDraft,
  TreasuryMovement,
  TreasurySettings,
} from "@/types/hedera";
import { EXCLUSIVE_RARITIES } from "@/types/hedera";
import { fromLagosInput } from "@/lib/lagos-time";
import { GAME, MOCK_RATE, MOCK_TREASURY, seed, txIdAt, type MockState } from "./hedera-mock-data";

/**
 * A stand-in for the Hedera service and the website backend's Hedera admin
 * routes: one state in this server's memory, shared by every page and action.
 * It starts from `hedera-mock-data.ts` and RESETS WHEN THE SERVER RESTARTS.
 *
 * Time moves things on, the way the real service would: an approved payout is
 * "sending" for a few seconds, then sent, with a transaction ID and the HBAR
 * off the treasury; a retried or refunded job is "working", then resolved.
 * Each read settles whatever is due first.
 *
 * Rule breaks throw an `Error` whose message is the admin's to read, as the
 * API's refusals do (`failureMessage` passes it through).
 */

/** How long a payout takes to land, and a retry or refund to finish. */
const SEND_MS = 6_000;
const WORK_MS = 5_000;

/** About $0.02 per mint, in HBAR. A transfer costs a fraction of a cent and is left out. */
const MINT_FEE = 0.11;

// On globalThis so the pages, the actions and a dev server's reloads share one state.
const holder = globalThis as typeof globalThis & { __bsHederaMock?: MockState };

function db(): MockState {
  let s = (holder.__bsHederaMock ??= seed(Date.now()));
  // A state from before seasons had IDs and dates (a dev server's reload) starts again from the seed.
  if (!s.seasons || !s.bundles || s.seasons.some((x) => !x.gameSeasonId)) s = holder.__bsHederaMock = seed(Date.now());
  settle(s, Date.now());
  return s;
}

const iso = (ms: number) => new Date(ms).toISOString();
const clone = <T>(v: T): T => structuredClone(v);

function tx(s: MockState, payer: string, at: number) {
  return txIdAt(payer, at, ++s.seq);
}

function move(s: MockState, kind: TreasuryMovement["kind"], hbar: number, label: string, at: number, txId: string | null) {
  s.movements.push({ id: `mv-${++s.seq}`, kind, hbar: Math.round(hbar * 100_000_000) / 100_000_000, label, at: iso(at), txId });
}

function balanceOf(s: MockState) {
  return Math.round(s.movements.reduce((sum, m) => sum + m.hbar, 0) * 100) / 100;
}

/** Payouts on their way: approved, not yet on the network. */
function sendingTotal(s: MockState) {
  return s.payouts.filter((p) => p.status === "sending").reduce((sum, p) => sum + p.hbar, 0);
}

/* ---- Time ------------------------------------------------------------- */

function settle(s: MockState, now: number) {
  for (const p of s.payouts) {
    if (p.status !== "sending" || !p.approvedAt) continue;
    // A failed payout being retried lands when its job finishes, not from its first approval.
    if (s.jobs.some((j) => j.status === "working" && j.reference === p.id)) continue;
    const due = Date.parse(p.approvedAt) + SEND_MS;
    if (now < due) continue;
    landPayout(s, p, due);
  }
  for (const j of s.jobs) {
    if (j.status !== "working" || !j.working) continue;
    const due = Date.parse(j.working.since) + WORK_MS;
    if (now < due) continue;
    finishJob(s, j, due);
  }
}

function landPayout(s: MockState, p: PrizePayout, at: number) {
  if (p.status === "sent") return;
  p.status = "sent";
  p.txId = tx(s, MOCK_TREASURY, at);
  p.sentAt = iso(at);
  p.updatedAt = iso(at);
  delete p.failure;
  move(s, "payout", -p.hbar, `Prize: ${p.tournament.name}, ${place(p.place)} place, @${p.player.handle}`, at, p.txId);
}

function finishJob(s: MockState, j: HederaJob, at: number) {
  const action = j.working!.action;
  let txId: string | null = null;
  if (action === "refund") {
    txId = tx(s, MOCK_TREASURY, at);
    move(s, "refund", -refundAmount(j), `Refund: ${j.reference}, ${j.item}`, at, txId);
  } else if (action === "recheck") {
    // The gateway's confirmation was missing; the Mirror Node has the payment, so the order goes on to its mint.
    txId = j.txId;
  } else if (j.kind === "payout") {
    const p = s.payouts.find((x) => x.id === j.reference);
    if (p) {
      landPayout(s, p, at);
      txId = p.txId;
    }
  } else {
    txId = tx(s, MOCK_TREASURY, at);
    move(s, "fees", -MINT_FEE, `Network fee: mint for ${j.reference}`, at, null);
  }
  j.status = "resolved";
  j.attempts += action === "retry" ? 1 : 0;
  j.resolution = { action, by: j.working!.by, at: iso(at), txId };
  j.updatedAt = iso(at);
  delete j.working;
}

const place = (n: number) => {
  const teen = n % 100 >= 11 && n % 100 <= 13;
  return `${n}${teen ? "th" : ({ 1: "st", 2: "nd", 3: "rd" } as Record<number, string>)[n % 10] ?? "th"}`;
};

/* ---- The catalogue ---------------------------------------------------- */

/** An item as the API sends it: its family under the collection's name now, and earned when the collection isn't sold. */
function asSent(s: MockState, item: StoreItem): StoreItem {
  const c = s.collections.find((x) => x.family === item.family);
  return { ...clone(item), ...(c && { familyName: c.name }), ...(c && !c.purchasable && { access: "earned" as const, price: null }) };
}

export async function items(): Promise<StoreItem[]> {
  const s = db();
  return s.items.map((i) => asSent(s, i));
}

export async function item(id: string): Promise<StoreItem | null> {
  const s = db();
  const found = s.items.find((i) => i.id === id);
  return found ? asSent(s, found) : null;
}

export async function saveItem(id: string | null, draft: StoreItemDraft): Promise<StoreItem> {
  const s = db();
  const now = Date.now();
  const existing = id ? s.items.find((i) => i.id === id) : undefined;
  if (id && !existing) throw new Error("That item is no longer in the catalogue.");
  // The API's own words (2026-12-15).
  if (!EXCLUSIVE_RARITIES.includes(draft.rarity)) throw new Error("Hedera assets are Epic, Legendary or Mythic.");

  const season = seasonFor(s, draft.seasonId, existing?.season ?? null);
  // In a season, the season's dates are the window.
  const window = season ? { saleStartsAt: null, saleEndsAt: null } : { saleStartsAt: draft.saleStartsAt, saleEndsAt: draft.saleEndsAt };

  if (existing) {
    // As the API: free or for sale is fixed at creation, the edition size and the season once it has been on the store.
    const sizeChanged = (existing.supply?.total ?? null) !== draft.editionSize;
    if (sizeChanged && existing.publishedAt) throw new Error("The edition size is fixed once the item has been on the store.");
    // As the API: fixed only once it has been on the store as part of a season.
    if ((existing.season?.id ?? null) !== (season?.id ?? null) && existing.publishedAt && existing.season) {
      throw new Error(`The season is fixed once the item has been on the store: players got it as part of ${existing.season.name}.`);
    }
    Object.assign(existing, {
      name: draft.name,
      description: draft.description,
      season,
      rarity: draft.rarity,
      image: draft.image,
      imageAlt: draft.imageAlt,
      price: existing.access === "sale" ? draft.price : null,
      supply: draft.editionSize === null ? null : { total: draft.editionSize, remaining: draft.editionSize - existing.sold },
      ...window,
      published: draft.published,
      publishedAt: existing.publishedAt ?? (draft.published ? iso(now) : null),
      updatedAt: iso(now),
    } satisfies Partial<StoreItem>);
    return clone(existing);
  }

  const collection = s.collections.find((c) => c.family === draft.family);
  if (!collection) throw new Error(`Register the ${draft.family} collection first: there's nothing to mint it into.`);
  if (!collection.purchasable && draft.access !== "earned") throw new Error(`Assets in the ${draft.family} collection are earned, not sold`);
  // The game's ID for it when the admin typed one, else one from the name.
  const newId = draft.assetId || assetIdFor(draft.family, draft.name);
  const taken = s.items.find((i) => i.id.toLowerCase() === newId.toLowerCase());
  if (taken) throw new Error(`${taken.name} already has the game item ID ${taken.id}. Check the ID the game uses for this one.`);
  const created: StoreItem = {
    id: newId,
    name: draft.name,
    description: draft.description,
    family: draft.family,
    familyName: collection.name,
    rarity: draft.rarity,
    image: draft.image,
    imageAlt: draft.imageAlt,
    games: [collection.recognisedBy ?? GAME],
    access: draft.access,
    price: draft.price,
    supply: draft.editionSize === null ? null : { total: draft.editionSize, remaining: draft.editionSize },
    tokenId: collection.tokenId,
    season,
    ...window,
    published: draft.published,
    publishedAt: draft.published ? iso(now) : null,
    sold: 0,
    createdAt: iso(now),
    updatedAt: iso(now),
  };
  s.items.push(created);
  return clone(created);
}

export async function setPublished(id: string, published: boolean): Promise<StoreItem> {
  const s = db();
  const it = s.items.find((i) => i.id === id);
  if (!it) throw new Error("That item is no longer in the catalogue.");
  if (published && !it.image) throw new Error(`${it.name} has no picture. Add one before it goes on the store.`);
  it.published = published;
  if (published && !it.publishedAt) it.publishedAt = new Date().toISOString();
  it.updatedAt = new Date().toISOString();
  return clone(it);
}

/* ---- Seasons ---------------------------------------------------------- */

const refOf = (x: HederaSeason): SeasonRef => ({ id: x.id, name: x.name, gameSeasonId: x.gameSeasonId, startsAt: x.startsAt, endsAt: x.endsAt });

/**
 * The season an item or bundle is being put in, as the API should check it:
 * on the list, and not over (nothing in it could sell). One it's already in
 * stays allowed, so an item in a season that has since ended still saves.
 */
function seasonFor(s: MockState, seasonId: string | null, current: SeasonRef | null): SeasonRef | null {
  if (!seasonId) return null;
  const found = s.seasons.find((x) => x.id === seasonId);
  if (!found) throw new Error("That season is no longer on the list. Pick another.");
  if (current?.id !== found.id && seasonStatus(found) === "ended") throw new Error(`${found.name} has ended: nothing in it can sell. Pick another season.`);
  return refOf(found);
}

export async function seasons(): Promise<HederaSeason[]> {
  return clone(newestFirst(db().seasons));
}

/**
 * Adds a season, or changes one: everything in it follows its name and
 * dates. As the API should: two seasons can't share a name or a season ID,
 * whatever the capitals; the season ID is fixed once anything in the season
 * has been on the store (the game and players' items know it by it).
 */
export async function saveSeason(id: string | null, draft: SeasonDraft): Promise<HederaSeason> {
  const s = db();
  const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
  const named = s.seasons.find((x) => x.id !== id && same(x.name, draft.name));
  if (named) throw new Error(`There's already a season called ${named.name}. Use that one.`);
  const coded = s.seasons.find((x) => x.id !== id && same(x.gameSeasonId, draft.gameSeasonId));
  if (coded) throw new Error(`${coded.name} already has the season ID ${coded.gameSeasonId}. Check the game's ID for this season.`);
  // Lagos days, as the API takes them: 00:00 on the first, 23:59 on the last.
  const dates = { startsAt: fromLagosInput(`${draft.firstDay}T00:00`), endsAt: fromLagosInput(`${draft.lastDay}T23:59`) };
  if (Date.parse(dates.endsAt) <= Date.parse(dates.startsAt)) throw new Error("A season must end after it starts.");
  if (id) {
    const found = s.seasons.find((x) => x.id === id);
    if (!found) throw new Error("That season is no longer on the list.");
    // As the API: a change is its name and days. The season ID stays what it was made with.
    Object.assign(found, { name: draft.name, ...dates });
    for (const tagged of [...s.items, ...s.bundles]) if (tagged.season?.id === id) tagged.season = refOf(found);
    return clone(found);
  }
  const newId = slugOf(draft.name);
  if (!newId || s.seasons.some((x) => x.id === newId)) throw new Error("Give it a name that's different from the others.");
  const created: HederaSeason = { id: newId, name: draft.name, gameSeasonId: draft.gameSeasonId, ...dates, createdAt: new Date().toISOString() };
  s.seasons.push(created);
  return clone(created);
}

/* ---- Bundles ---------------------------------------------------------- */

export async function bundles(): Promise<StoreBundle[]> {
  return clone(db().bundles);
}

export async function bundle(id: string): Promise<StoreBundle | null> {
  const found = db().bundles.find((b) => b.id === id);
  return found ? clone(found) : null;
}

/** As the API should: two items at least, each for sale (not free on wallet link or earned), each once. */
function checkBundleItems(s: MockState, assetIds: string[]) {
  if (new Set(assetIds).size < 2) throw new Error("A bundle needs two items at least.");
  for (const id of assetIds) {
    const it = s.items.find((i) => i.id === id);
    if (!it) throw new Error(`${id} is no longer in the catalogue.`);
    if (asSent(s, it).access !== "sale") throw new Error(`${it.name} isn't for sale, so it can't be sold in a bundle.`);
  }
}

export async function saveBundle(id: string | null, draft: StoreBundleDraft): Promise<StoreBundle> {
  const s = db();
  const now = new Date().toISOString();
  checkBundleItems(s, draft.assetIds);
  const existing = id ? s.bundles.find((b) => b.id === id) : undefined;
  if (id && !existing) throw new Error("That bundle is no longer in the store.");
  const season = seasonFor(s, draft.seasonId, existing?.season ?? null);
  const fields = {
    name: draft.name,
    description: draft.description,
    image: draft.image,
    imageAlt: draft.imageAlt,
    season,
    assetIds: [...new Set(draft.assetIds)],
    price: draft.price,
    // In a season, the season's dates are its window.
    saleEndsAt: season ? null : draft.saleEndsAt,
    published: draft.published,
  };
  if (existing) {
    if ((existing.season?.id ?? null) !== (season?.id ?? null) && existing.publishedAt && existing.season) {
      throw new Error(`The season is fixed once the bundle has been on the store: players bought it as part of ${existing.season.name}.`);
    }
    // Players bought it as it was: what's in it is fixed once it has been on the store.
    const changed = existing.assetIds.join() !== fields.assetIds.join();
    if (changed && existing.publishedAt) throw new Error("What's in a bundle is fixed once it has been on the store. Make a new bundle instead.");
    Object.assign(existing, fields, { publishedAt: existing.publishedAt ?? (draft.published ? now : null), updatedAt: now });
    return clone(existing);
  }
  const newId = bundleIdFor(draft.name);
  if (s.bundles.some((b) => b.id === newId)) throw new Error(`There's already a bundle called ${draft.name}. Give this one another name.`);
  const created: StoreBundle = { id: newId, ...fields, publishedAt: draft.published ? now : null, sold: 0, createdAt: now, updatedAt: now };
  s.bundles.push(created);
  return clone(created);
}

export async function setBundlePublished(id: string, published: boolean): Promise<StoreBundle> {
  const s = db();
  const found = s.bundles.find((b) => b.id === id);
  if (!found) throw new Error("That bundle is no longer in the store.");
  found.published = published;
  if (published && !found.publishedAt) found.publishedAt = new Date().toISOString();
  found.updatedAt = new Date().toISOString();
  return clone(found);
}

/* ---- Payouts ---------------------------------------------------------- */

export async function payouts(): Promise<PrizePayout[]> {
  return clone(db().payouts);
}

function findPayout(s: MockState, id: string) {
  const p = s.payouts.find((x) => x.id === id);
  if (!p) throw new Error("That payout is no longer listed.");
  return p;
}

export async function reviewIdentity(id: string, verdict: "verified" | "rejected", by: string, note?: string): Promise<PrizePayout> {
  const s = db();
  const p = findPayout(s, id);
  if (p.identity.state !== "submitted") throw new Error("There's no identity check waiting for review on this payout.");
  const now = new Date().toISOString();
  p.identity = { ...p.identity, state: verdict, reviewedBy: by, reviewedAt: now, ...(verdict === "rejected" ? { note } : { note: undefined }) };
  p.updatedAt = now;
  return clone(p);
}

export async function approve(id: string, by: string): Promise<PrizePayout> {
  const s = db();
  const p = findPayout(s, id);
  if (p.status !== "awaitingApproval") throw new Error("This payout isn't waiting for approval.");
  const blocker = approvalBlocker(p, s.treasury.identityThreshold);
  if (blocker) throw new Error(blocker);
  const free = balanceOf(s) - sendingTotal(s);
  if (free < p.hbar) {
    throw new Error(`The treasury has ${free.toLocaleString("en-NG", { maximumFractionDigits: 2 })} HBAR free, not enough for ${p.hbar.toLocaleString("en-NG")} HBAR. Top it up first.`);
  }
  const now = new Date().toISOString();
  Object.assign(p, { status: "sending", approvedBy: by, approvedAt: now, updatedAt: now } satisfies Partial<PrizePayout>);
  return clone(p);
}

export async function hold(id: string, reason: string, by: string): Promise<PrizePayout> {
  const s = db();
  const p = findPayout(s, id);
  if (p.status !== "awaitingApproval") throw new Error("Only a payout waiting for approval can be put on hold.");
  const now = new Date().toISOString();
  Object.assign(p, { status: "held", hold: { reason, by, at: now }, updatedAt: now } satisfies Partial<PrizePayout>);
  return clone(p);
}

/**
 * The fallback when the automated payout can't go (the team, 2026-11-23): an
 * admin sent the HBAR from their own wallet, and records the transfer here.
 * Only for a payout that failed, or one cleared to approve, and only to the
 * winner's verified wallet. The treasury didn't pay, so no movement is added;
 * a failed payout's open job closes with it.
 */
export async function payManually(id: string, transfer: { txId: string; from: string; note?: string }, by: string): Promise<PrizePayout> {
  const s = db();
  const p = findPayout(s, id);
  if (p.status !== "failed" && p.status !== "awaitingApproval") throw new Error("Only a failed payout, or one waiting for approval, can be marked as paid by hand.");
  const blocker = approvalBlocker(p, s.treasury.identityThreshold);
  if (blocker) throw new Error(blocker);
  if (s.payouts.some((x) => x.txId === transfer.txId) || s.movements.some((m) => m.txId === transfer.txId)) {
    throw new Error("That transaction is already on record for another payment.");
  }
  const now = new Date().toISOString();
  Object.assign(p, {
    status: "sent",
    txId: transfer.txId,
    sentAt: now,
    updatedAt: now,
    approvedBy: p.approvedBy ?? by,
    approvedAt: p.approvedAt ?? now,
    manual: { by, at: now, from: transfer.from, ...(transfer.note ? { note: transfer.note } : {}) },
  } satisfies Partial<PrizePayout>);
  delete p.failure;
  for (const j of s.jobs) {
    if (j.kind !== "payout" || j.reference !== p.id || j.status === "resolved") continue;
    Object.assign(j, { status: "resolved", resolution: { action: "paidManually", by, at: now, txId: transfer.txId }, updatedAt: now } satisfies Partial<HederaJob>);
    delete j.working;
  }
  return clone(p);
}

export async function release(id: string): Promise<PrizePayout> {
  const s = db();
  const p = findPayout(s, id);
  if (p.status !== "held") throw new Error("This payout isn't on hold.");
  p.status = "awaitingApproval";
  delete p.hold;
  p.updatedAt = new Date().toISOString();
  return clone(p);
}

/* ---- Jobs ------------------------------------------------------------- */

export async function jobs(): Promise<HederaJob[]> {
  return clone(db().jobs);
}

export async function act(id: string, action: JobAction, by: string): Promise<HederaJob> {
  const s = db();
  const j = s.jobs.find((x) => x.id === id);
  if (!j) throw new Error("That job is no longer listed.");
  if (j.status === "working") throw new Error("Someone is already on it. Give it a few seconds.");
  if (j.status === "resolved") throw new Error("This one's already resolved.");
  if (!jobActions(j).includes(action)) throw new Error("That isn't something this job can do.");
  if (action === "refund" && balanceOf(s) - sendingTotal(s) < refundAmount(j)) throw new Error("The treasury doesn't have enough free HBAR for this refund. Top it up first.");
  if (j.kind === "payout") {
    const p = s.payouts.find((x) => x.id === j.reference);
    if (p) {
      p.status = "sending";
      p.updatedAt = new Date().toISOString();
    }
  }
  j.status = "working";
  j.working = { action, by, since: new Date().toISOString() };
  j.updatedAt = j.working.since;
  return clone(j);
}

/** As the API: only a paid order that didn't mint, and only once. An admin's own wallet paid it, so the treasury doesn't move. */
export async function refundOrder(orderId: string, refund: OrderRefundDraft, by: string): Promise<void> {
  const s = db();
  const j = s.jobs.find((x) => x.kind === "mint" && x.order?.id === orderId);
  if (!j) throw new Error("No order has that ID.");
  if (j.resolution?.action === "refundedManually") throw new Error("This order has already been refunded.");
  if (j.status === "working") throw new Error("Its mint is being retried. Give it a few seconds.");
  if (j.status === "resolved") throw new Error("This order's exclusive was minted, so it can't be refunded.");
  const now = new Date().toISOString();
  Object.assign(j, { status: "resolved", resolution: { action: "refundedManually", by, at: now, txId: refund.txId || null }, updatedAt: now } satisfies Partial<HederaJob>);
}

/* ---- Collections ------------------------------------------------------- */

export async function collections(): Promise<HederaCollection[]> {
  const s = db();
  return s.collections.map((c) => ({ ...clone(c), items: s.items.filter((i) => i.family === c.family).length }));
}

export async function registerCollection(d: CollectionDraft): Promise<HederaCollection> {
  const s = db();
  if (s.collections.some((c) => c.family === d.family)) throw new Error("That family already has a collection. Its token can't change.");
  const made: HederaCollection = {
    family: d.family,
    name: d.name.trim() || familyLabel(d.family),
    purchasable: d.purchasable,
    tokenId: d.tokenId,
    recognisedBy: d.recognisedBy.trim() || null,
    metadataUri: d.metadataUri.trim() || null,
    items: 0,
    createdAt: new Date().toISOString(),
  };
  s.collections.push(made);
  return clone(made);
}

/** As the API's one-step create: a token ID made up here, and the family's own collection back if it has one. */
export async function createCollection(d: CollectionDraft): Promise<HederaCollection> {
  const had = db().collections.find((c) => c.family === d.family);
  if (had) return clone(had);
  return registerCollection({ ...d, tokenId: `0.0.${11_700_000 + Math.floor(Math.random() * 99_999)}` });
}

export async function updateCollection(d: CollectionDraft): Promise<HederaCollection> {
  const c = db().collections.find((x) => x.family === d.family);
  if (!c) throw new Error("That collection isn't registered.");
  c.purchasable = d.purchasable;
  if (d.name.trim()) c.name = d.name.trim();
  if (d.recognisedBy.trim()) c.recognisedBy = d.recognisedBy.trim();
  if (d.metadataUri.trim()) c.metadataUri = d.metadataUri.trim();
  return clone(c);
}

/* ---- The treasury ----------------------------------------------------- */

/** Naira per HBAR from the treasury's setting; dollars at the mock's fixed rate. */
export async function rate(): Promise<HbarRate> {
  const t = db().treasury;
  return { NGN: t.hbarPriceNgn ?? 0, USD: MOCK_RATE.USD, at: t.hbarRateUpdatedAt ?? t.updatedAt };
}

export async function treasury() {
  const s = db();
  const awaiting = s.payouts.filter((p) => p.status === "awaitingApproval").reduce((sum, p) => sum + p.hbar, 0);
  return {
    ...clone(s.treasury),
    treasuryAccountId: null,
    treasuryBalance: null,
    prizes: { wallet: "Operator" as const, accountId: s.treasury.accountId },
    toppedUpThisMonth: null,
    balance: balanceOf(s),
    committed: { sending: sendingTotal(s), awaitingApproval: awaiting },
    movements: clone(s.movements),
  };
}

export async function saveSettings(settings: TreasurySettings): Promise<void> {
  const t = db().treasury;
  const now = new Date().toISOString();
  // With the sync on, the market sets the rate: the typed one is ignored, as the API does.
  const { hbarPriceNgn, ...rest } = settings;
  const price = settings.hbarRateAutoSync ? t.hbarPriceNgn : hbarPriceNgn;
  const rateMoved = price !== t.hbarPriceNgn || settings.hbarRateAutoSync !== t.hbarRateAutoSync;
  Object.assign(t, rest, { hbarPriceNgn: price, updatedAt: now }, rateMoved && { hbarRateUpdatedAt: now });
}
