import "server-only";
import { cache } from "react";
import { z } from "zod";
import { assetIdFor, familyLabel } from "@/lib/hedera/catalogue";
import { fromLagosInput } from "@/lib/lagos-time";
import type {
  CollectionDraft,
  HbarRate,
  HederaCollection,
  HederaJob,
  HederaSeason,
  SeasonDraft,
  SeasonRef,
  HederaSummary,
  IdentityStatus,
  IdentitySubmission,
  JobAction,
  JobKind,
  JobProblem,
  JobStatus,
  OrderRefundDraft,
  PayoutStatus,
  PrizePayout,
  StoreBundle,
  StoreBundleDraft,
  StoreItem,
  StoreItemDraft,
  StoreItemState,
  StoreStats,
  RevenueStats,
  RevenueTotals,
  Treasury,
  TreasuryMonth,
  TreasuryMovement,
  TreasuryMovementKind,
  TreasurySettings,
} from "@/types/hedera";
import { ASSET_RARITIES } from "@/types/hedera";
import { ApiError, apiFetch } from "./client";

/**
 * THE ADMIN'S HEDERA SCREENS, LIVE: `/v1/admin/hedera/*`. Only
 * `lib/api/hedera.ts` imports this, and only when `HEDERA_MODE=live`.
 *
 * Every reply is checked against its DTO in the API spec (the backend added
 * the admin DTOs on 2026-12-04, after the routes) and mapped onto the
 * contracts in `types/hedera.ts`, so the screens never see the API's names.
 * A reply that doesn't match fails naming the field (`BS_API_DEBUG=1` logs
 * every reply).
 *
 * Amounts: HBAR comes as decimal strings ("28.85"), tinybar as integer
 * strings (100,000,000 to the HBAR), fiat in minor units (kobo, cents).
 */

/* ---- Shared shapes ------------------------------------------------------ */

/** A decimal the API sends as a string ("28.85"), or sometimes a number. */
const decimal = z.union([z.string(), z.number()]).transform((v, ctx) => {
  const n = Number(v);
  if (!Number.isFinite(n)) {
    ctx.addIssue({ code: "custom", message: `not a number: ${v}` });
    return z.NEVER;
  }
  return n;
});

const text = z.string().nullish();

/**
 * The backend keeps a placeholder collection of its own (seen live,
 * 2026-12-04: id "bootstrap", family "other", token 0.0.0). No token, so it's
 * read as no collection. A real one with a bad field still fails, so that gets
 * reported.
 */
const placeholder = z.object({ token_id: z.literal("0.0.0") }).transform(() => null);

/** A token ID, or "" for none: the placeholder collection's 0.0.0 is no token. */
const realToken = (id: string | null | undefined) => (id && id !== "0.0.0" ? id : "");

/** The website-side player on a payout or a job. */
const playerRef = z.object({ name: text, username: text, email: text });

/** A list reply that pages with `take` and `skip`: `{ items, total }`. */
const page = <T extends z.ZodType>(item: T) => z.object({ items: z.array(item), total: z.number() });

const TAKE = 50;

/** Every page of a `take`/`skip` list, up to `cap` rows. */
async function allPages<T extends z.ZodType>(path: string, item: T, query: Record<string, string> = {}, cap = 1000): Promise<z.output<T>[]> {
  const all: z.output<T>[] = [];
  for (let skip = 0; skip < cap; skip += TAKE) {
    const p = await apiFetch(path, page(item), { query: { ...query, take: TAKE, skip } });
    all.push(...p.items);
    if (p.items.length < TAKE || all.length >= p.total) break;
  }
  return all;
}

const enc = encodeURIComponent;
const toMinor = (amount: number) => Math.round(amount * 100);

/** "2026-12" for an instant, in Lagos (UTC+1, no daylight saving). */
const lagosMonth = (at: number) => new Date(at + 3_600_000).toISOString().slice(0, 7);

/* ---- The game store catalogue ----------------------------------------- */

/** CollectionRefDto. `purchasable` (2026-12-15): false for a family that's earned, not sold. */
const collectionRef = z.object({ name: text, token_id: text, recognised_by: text, purchasable: z.boolean().nullish() });

/** SeasonRefDto: a season as an item or a bundle carries it. `season_id` is the game's own ID for it. */
const seasonRefDto = z.object({ id: z.string(), name: z.string(), season_id: z.string(), starts_at: z.string(), ends_at: z.string() });
const toSeasonRef = (s: z.output<typeof seasonRefDto>): SeasonRef => ({
  id: s.id,
  name: s.name,
  gameSeasonId: s.season_id,
  startsAt: s.starts_at,
  endsAt: s.ends_at,
});

/** AdminAssetDto */
const adminAsset = z.object({
  id: z.string(),
  asset_id: z.string(),
  name: z.string(),
  description: text,
  rarity: z.enum(ASSET_RARITIES).nullish(),
  image_url: text,
  alt_text: text,
  family: z.string(),
  collection: collectionRef.nullish(),
  free_on_link: z.boolean(),
  price_minor: z.number().nullish(),
  currency: text,
  supply_limit: z.number().nullish(),
  supply_sold: z.number().nullish(),
  supply_remaining: z.number().nullish(),
  sale_opens_at: text,
  sale_closes_at: text,
  published: z.boolean(),
  status: z.enum(["draft", "scheduled", "on_store", "sold_out", "ended", "unpublished"]),
  sold_out: z.boolean().nullish(),
  hbar_estimate: decimal.nullish(),
  token_id: text,
  /** Its season. Set with `season_id` on create and update (2026-12-11). */
  season: seasonRefDto.nullish().catch(null),
  created_at: z.string(),
  updated_at: z.string(),
});
type AdminAsset = z.output<typeof adminAsset>;

const STORE_STATE: Record<AdminAsset["status"], StoreItemState> = {
  draft: "draft",
  scheduled: "scheduled",
  on_store: "live",
  sold_out: "soldOut",
  ended: "ended",
  unpublished: "unpublished",
};

function toStoreItem(a: AdminAsset): StoreItem {
  const access: StoreItem["access"] = a.collection?.purchasable === false ? "earned" : a.free_on_link ? "free" : "sale";
  const sold = a.supply_sold ?? 0;
  const limit = a.supply_limit ?? null;
  return {
    id: a.asset_id,
    name: a.name,
    description: a.description ?? "",
    family: a.family,
    familyName: a.collection?.name || familyLabel(a.family),
    // Optional on the API; the form always sends one.
    rarity: a.rarity ?? "common",
    image: a.image_url ?? "",
    imageAlt: a.alt_text || a.name,
    games: a.collection?.recognised_by ? [a.collection.recognised_by] : [],
    access,
    price: access !== "sale" || a.price_minor === null || a.price_minor === undefined ? null : { amount: a.price_minor / 100, currency: a.currency === "USD" ? "USD" : "NGN" },
    supply: limit === null ? null : { total: limit, remaining: a.sold_out ? 0 : (a.supply_remaining ?? Math.max(0, limit - sold)) },
    saleEndsAt: a.sale_closes_at ?? null,
    tokenId: realToken(a.collection?.token_id) || realToken(a.token_id),
    season: a.season ? toSeasonRef(a.season) : null,
    saleStartsAt: a.sale_opens_at ?? null,
    published: a.published,
    // The API gives no publish date; the screens only ask whether it has ever been on the store.
    publishedAt: a.status === "draft" ? null : a.updated_at,
    sold,
    hbarEstimate: a.hbar_estimate ?? null,
    state: STORE_STATE[a.status],
    createdAt: a.created_at,
    updatedAt: a.updated_at,
  };
}

export async function items(): Promise<StoreItem[]> {
  return (await allPages("/v1/admin/hedera/store", adminAsset, { status: "all", access: "all" })).map(toStoreItem);
}

export async function item(assetId: string): Promise<StoreItem | null> {
  try {
    return toStoreItem(await apiFetch(`/v1/admin/hedera/store/${enc(assetId)}`, adminAsset));
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * CreateStoreAssetDto. The asset ID is the one the form showed
 * (`bs-<family>-<name>`), so what the admin saw is what's stored; the family
 * and whether it's free are fixed from here on. A trophy goes with neither a
 * price nor a word on being free: the API refuses both.
 */
function createBody(d: StoreItemDraft) {
  return {
    family: d.family,
    name: d.name,
    // The game's ID for it when the admin typed one (the API takes it), else the name's.
    asset_id: d.assetId || assetIdFor(d.family, d.name),
    description: d.description,
    rarity: d.rarity,
    image_url: d.image,
    alt_text: d.imageAlt,
    ...(d.access !== "earned" && { free_on_link: d.access === "free" }),
    ...(d.access === "sale" && d.price && { price_minor: toMinor(d.price.amount), currency: d.price.currency }),
    ...(d.editionSize !== null && { supply_limit: d.editionSize }),
    // In a season, the season's dates are its window: none of its own.
    ...(!d.seasonId && d.saleStartsAt && { sale_opens_at: d.saleStartsAt }),
    ...(!d.seasonId && d.saleEndsAt && { sale_closes_at: d.saleEndsAt }),
    // Only when there's one: a seasonal item's own sale window is ignored by the API anyway.
    ...(d.seasonId && { season_id: d.seasonId }),
    published: d.published,
  };
}

/**
 * UpdateStoreAssetDto: no family and no free-or-sold (fixed at creation), and
 * the edition size only when it changed (the API locks it once the item has
 * been on the store). A null window end clears it.
 */
function updateBody(before: StoreItem, d: StoreItemDraft) {
  const supplyChanged = (before.supply?.total ?? null) !== d.editionSize;
  return {
    name: d.name,
    description: d.description,
    rarity: d.rarity,
    image_url: d.image,
    alt_text: d.imageAlt,
    ...(before.access === "sale" && d.price && { price_minor: toMinor(d.price.amount), currency: d.price.currency }),
    ...(supplyChanged && { supply_limit: d.editionSize }),
    // In a season, its own window is cleared: the season's dates rule. A trophy has none: it's never on sale.
    ...(before.access !== "earned" && { sale_opens_at: d.seasonId ? null : d.saleStartsAt, sale_closes_at: d.seasonId ? null : d.saleEndsAt }),
    // Only when it changed; an empty string takes it out of its season (UpdateStoreAssetDto).
    ...(d.seasonId !== (before.season?.id ?? null) && { season_id: d.seasonId ?? "" }),
  };
}

/** A new item (published straight away if the form says so) or a change, then on or off the store as the form says. */
export async function saveItem(assetId: string | null, draft: StoreItemDraft): Promise<StoreItem> {
  if (!assetId) return toStoreItem(await apiFetch("/v1/admin/hedera/store", adminAsset, { method: "POST", body: createBody(draft) }));
  const before = await item(assetId);
  if (!before) throw new ApiError(404, `Store item ${assetId} isn't there any more`);
  const saved = toStoreItem(await apiFetch(`/v1/admin/hedera/store/${enc(assetId)}`, adminAsset, { method: "PATCH", body: updateBody(before, draft) }));
  return saved.published === draft.published ? saved : setPublished(assetId, draft.published);
}

export async function setPublished(assetId: string, published: boolean): Promise<StoreItem> {
  const path = `/v1/admin/hedera/store/${enc(assetId)}/${published ? "publish" : "unpublish"}`;
  return toStoreItem(await apiFetch(path, adminAsset, { method: "POST" }));
}

/* ---- Seasons and bundles --------------------------------------------- */

/*
 * Seasons and bundles follow the dev API (2026-12-10). Production has neither
 * yet, so those routes answer 404 and the reads say so with null: the screens
 * show they're waiting on the API.
 */

/** Null when the API has no such route yet. */
async function whenThere<T>(read: () => Promise<T>): Promise<T | null> {
  try {
    return await read();
  } catch (e) {
    if (e instanceof ApiError && e.status === 404) return null;
    throw e;
  }
}

/**
 * AdminSeasonDto. Its days are Lagos days; `starts_at`/`ends_at` are 00:00 on
 * the first and 23:59 on the last, worked out here if the API leaves them off.
 * Its status and counts aren't read: the screens work them out from the dates
 * and the items, the same live and in the mock.
 */
const seasonDto = z.object({
  id: z.string(),
  name: z.string(),
  season_id: z.string(),
  first_day: z.string(),
  last_day: z.string(),
  starts_at: z.string().nullish(),
  ends_at: z.string().nullish(),
  created_at: z.string(),
});
const toSeason = (s: z.output<typeof seasonDto>): HederaSeason => ({
  id: s.id,
  name: s.name,
  gameSeasonId: s.season_id,
  startsAt: s.starts_at || fromLagosInput(`${s.first_day}T00:00`),
  endsAt: s.ends_at || fromLagosInput(`${s.last_day}T23:59`),
  createdAt: s.created_at,
});

/** GET /v1/admin/hedera/seasons (AdminSeasonListDto). Null: not in this API yet. */
export async function seasons(): Promise<HederaSeason[] | null> {
  return whenThere(async () => (await apiFetch("/v1/admin/hedera/seasons", z.object({ items: z.array(seasonDto) }))).items.map(toSeason));
}

/** POST /v1/admin/hedera/seasons (CreateSeasonDto), or PATCH .../{id} (UpdateSeasonDto: no season ID, it never changes). */
export async function saveSeason(id: string | null, d: SeasonDraft): Promise<HederaSeason> {
  const days = { name: d.name, first_day: d.firstDay, last_day: d.lastDay };
  if (id) return toSeason(await apiFetch(`/v1/admin/hedera/seasons/${enc(id)}`, seasonDto, { method: "PATCH", body: days }));
  return toSeason(await apiFetch("/v1/admin/hedera/seasons", seasonDto, { method: "POST", body: { ...days, season_id: d.gameSeasonId } }));
}

/**
 * AdminBundleDto, by its slug. The API keeps no publish date: a bundle that
 * is or was on the store (on it, sold out, ended, taken off) counts as
 * published, which is what fixes its season. Its savings and status are the
 * API's too, but the screens work theirs out from the items, the same live
 * and in the mock.
 */
const adminBundle = z.object({
  slug: z.string(),
  name: z.string(),
  description: text,
  image_url: text,
  alt_text: text,
  season: seasonRefDto.nullish().catch(null),
  items: z.array(z.object({ asset_id: z.string() })),
  price_minor: z.number(),
  currency: text,
  sale_closes_at: text,
  published: z.boolean(),
  status: z.string(),
  sold: z.number().nullish(),
  created_at: z.string(),
});

const BEEN_ON_THE_STORE = new Set(["on_store", "sold_out", "ended", "unpublished"]);

function toBundle(b: z.output<typeof adminBundle>): StoreBundle {
  return {
    id: b.slug,
    name: b.name,
    description: b.description ?? "",
    image: b.image_url || null,
    imageAlt: b.alt_text || b.name,
    season: b.season ? toSeasonRef(b.season) : null,
    assetIds: b.items.map((i) => i.asset_id),
    price: { amount: b.price_minor / 100, currency: b.currency === "USD" ? "USD" : "NGN" },
    // In a season its own close is the season's end: the season rules, so none of its own.
    saleEndsAt: b.season ? null : (b.sale_closes_at ?? null),
    published: b.published,
    publishedAt: BEEN_ON_THE_STORE.has(b.status) ? b.created_at : null,
    sold: b.sold ?? 0,
    createdAt: b.created_at,
    updatedAt: b.created_at,
  };
}

/** GET /v1/admin/hedera/bundles (AdminBundleListDto), every state. Null: not in this API yet. */
export async function bundles(): Promise<StoreBundle[] | null> {
  return whenThere(async () => (await allPages("/v1/admin/hedera/bundles", adminBundle, { status: "all" })).map(toBundle));
}

/** GET /v1/admin/hedera/bundles/{slug} */
export async function bundle(slug: string): Promise<StoreBundle | null> {
  return whenThere(async () => toBundle(await apiFetch(`/v1/admin/hedera/bundles/${enc(slug)}`, adminBundle)));
}

/**
 * POST /v1/admin/hedera/bundles (CreateBundleDto), or PATCH .../{slug}
 * (UpdateBundleDto); then on or off the store as the form says. Neither
 * documents its reply, so the bundle is read back. Its own sale close goes
 * only when it has one and isn't in a season; the season only when it changed.
 */
export async function saveBundle(slug: string | null, d: StoreBundleDraft): Promise<StoreBundle> {
  const before = slug ? await bundle(slug) : null;
  if (slug && !before) throw new ApiError(404, "That bundle is no longer on the list.");
  const seasonChanged = (before?.season?.id ?? null) !== d.seasonId;
  const body = {
    name: d.name,
    description: d.description,
    ...(d.image && { image_url: d.image }),
    alt_text: d.imageAlt,
    asset_ids: d.assetIds,
    price_minor: toMinor(d.price.amount),
    currency: d.price.currency,
    ...(!d.seasonId && d.saleEndsAt && { sale_closes_at: d.saleEndsAt }),
    ...(slug ? seasonChanged && { season_id: d.seasonId } : d.seasonId && { season_id: d.seasonId }),
    ...(!slug && { published: d.published }),
  };
  if (!slug) {
    const reply = adminBundle.safeParse(await apiFetch("/v1/admin/hedera/bundles", z.unknown(), { method: "POST", body }));
    if (reply.success) return toBundle(reply.data);
    // No bundle in the reply: the newest of that name is the one just made.
    const made = (await bundles())?.filter((b) => b.name === d.name).sort((a, b) => b.createdAt.localeCompare(a.createdAt))[0];
    if (!made) throw new ApiError(502, "The bundle was sent, but it isn't on the list. Refresh before trying again.");
    return made;
  }
  await apiFetch(`/v1/admin/hedera/bundles/${enc(slug)}`, z.unknown(), { method: "PATCH", body });
  return before?.published === d.published ? ((await bundle(slug)) ?? before) : setBundlePublished(slug, d.published);
}

/** POST /v1/admin/hedera/bundles/{slug}/publish | /unpublish */
export async function setBundlePublished(slug: string, published: boolean): Promise<StoreBundle> {
  return toBundle(await apiFetch(`/v1/admin/hedera/bundles/${enc(slug)}/${published ? "publish" : "unpublish"}`, adminBundle, { method: "POST" }));
}

/** StoreStatsDto: the catalogue's cards, counted by the backend. Its `hbar_into_treasury` isn't read: payments go to NOWPayments (2026-12-15). */
const storeStatsDto = z.object({
  on_the_store: z.number(),
  scheduled: z.number(),
  sold_out: z.number(),
  sold_this_month: z.object({ count: z.number().nullish() }).nullish(),
  ending_in_7_days: z.number(),
  off_the_store: z.number(),
});

export async function storeStats(): Promise<StoreStats> {
  const s = await apiFetch("/v1/admin/hedera/store/stats", storeStatsDto);
  return {
    live: s.on_the_store,
    scheduled: s.scheduled,
    soldOut: s.sold_out,
    endingSoon: s.ending_in_7_days,
    drafts: s.off_the_store,
    salesThisMonth: s.sold_this_month?.count ?? 0,
  };
}

/**
 * The rate behind the estimates: the treasury's naira rate (the one every
 * quote uses). The API keeps no dollar rate, so it's read off a dollar-priced
 * item's estimate when there is one, and null otherwise.
 */
export async function rate(list: StoreItem[]): Promise<HbarRate | null> {
  const s = await settings();
  const usd = list.find((i) => i.price?.currency === "USD" && i.hbarEstimate);
  const NGN = s.hbar_price_ngn !== null && s.hbar_price_ngn > 0 ? s.hbar_price_ngn : null;
  const USD = usd?.price && usd.hbarEstimate ? usd.price.amount / usd.hbarEstimate : null;
  if (NGN === null && USD === null) return null;
  return { NGN: NGN ?? 0, USD, at: s.hbar_rate_updated_at ?? s.updated_at };
}

/* ---- Collections -------------------------------------------------------- */

/** AdminCollectionDto */
const adminCollection = z.object({
  id: z.string(),
  family: z.string(),
  // Not in production's API yet, where every family is sold.
  purchasable: z.boolean().nullish(),
  name: z.string(),
  token_id: z.string(),
  recognised_by: text,
  metadata_uri: text,
  assets_count: z.number().nullish(),
  created_at: z.string(),
  // Only on the create route's reply: the transaction that made the token.
  create_tx_id: z.string().nullish(),
});

function toCollection(c: z.output<typeof adminCollection>): HederaCollection {
  return {
    family: c.family,
    name: c.name,
    purchasable: c.purchasable ?? true,
    tokenId: c.token_id,
    recognisedBy: c.recognised_by || null,
    metadataUri: c.metadata_uri || null,
    items: c.assets_count ?? null,
    createdAt: c.created_at,
  };
}

export async function collections(): Promise<HederaCollection[]> {
  const list = await apiFetch("/v1/admin/hedera/collections", z.array(z.union([placeholder, adminCollection])));
  return list.filter((c) => c !== null).map(toCollection);
}

/** Only what was filled in: an empty field is left to the API's default (the name: the family's). */
const filled = (fields: Record<string, string>) => Object.fromEntries(Object.entries(fields).filter(([, v]) => v.trim() !== ""));

/**
 * CreateCollectionDto: the API creates the family's HTS token on Hedera (NFT,
 * no supply cap, the operator as treasury and supply key) and registers it in
 * one step. Safe to repeat: a family that has one gets the same one back.
 */
export async function createCollection(d: CollectionDraft): Promise<HederaCollection> {
  const body = { family: d.family, purchasable: d.purchasable, ...filled({ name: d.name, recognised_by: d.recognisedBy, metadata_uri: d.metadataUri }) };
  return toCollection(await apiFetch("/v1/admin/hedera/collections/create", adminCollection, { method: "POST", body }));
}

/** RegisterCollectionDto: a token made outside the admin, which the API checks on Hedera first. Fixed from here on. */
export async function registerCollection(d: CollectionDraft): Promise<HederaCollection> {
  const body = { family: d.family, token_id: d.tokenId, purchasable: d.purchasable, ...filled({ name: d.name, recognised_by: d.recognisedBy, metadata_uri: d.metadataUri }) };
  return toCollection(await apiFetch("/v1/admin/hedera/collections", adminCollection, { method: "POST", body }));
}

/** UpdateCollectionDto: the name, whether it's sold, who recognises it, the metadata. */
export async function updateCollection(d: CollectionDraft): Promise<HederaCollection> {
  const body = { purchasable: d.purchasable, ...filled({ name: d.name, recognised_by: d.recognisedBy, metadata_uri: d.metadataUri }) };
  return toCollection(await apiFetch(`/v1/admin/hedera/collections/${enc(d.family)}`, adminCollection, { method: "PATCH", body }));
}

/* ---- Prize payouts ------------------------------------------------------ */

const IDENTITY_STATUSES = ["not_needed", "waiting_for_player", "to_review", "verified", "rejected"] as const;

/** AdminPayoutDto */
const adminPayout = z.object({
  id: z.string(),
  payout_ref: text,
  tournament_id: text,
  prize_label: text,
  player_tag: z.string(),
  hbar_amount: decimal,
  destination_account_id: text,
  wallet_linked: z.boolean(),
  wallet_account_id: text,
  status: z.enum(["requested", "approved", "sent", "failed", "rejected", "on_hold"]),
  identity_status: z.enum(IDENTITY_STATUSES),
  approved_by: text,
  approved_at: text,
  held_at: text,
  tx_id: text,
  sent_at: text,
  last_error: text,
  resolved_at: text,
  created_at: z.string(),
  player: playerRef.nullish(),
  // Settled by hand (2026-12-11): the transfer the admin made, as they recorded it.
  paid_by_hand: z.boolean().nullish(),
  paid_tx_id: text,
  paid_from_account: text,
});
type AdminPayout = z.output<typeof adminPayout>;

/**
 * IdentityRecordDto: what the winner sent. The ID number comes in full (again since 2026-12-11), so auditors can check it against the pictures.
 * `id_image_front_url` / `id_image_back_url` (2026-12-10): short-lived signed
 * links to private storage, never the public file storage. Until they arrive the sheet says no pictures were sent.
 */
const identityRecord = z.object({
  full_name: z.string(),
  date_of_birth: z.string(),
  id_type: z.string(),
  id_document: z.string(),
  id_image_front_url: text,
  id_image_back_url: text,
  status: z.string(),
  reviewed_by: text,
  reviewed_at: text,
  created_at: text,
});
type IdentityRecord = z.output<typeof identityRecord>;

/** AdminPayoutDetailDto */
const adminPayoutDetail = adminPayout.extend({ identity_record: identityRecord.nullish() });

const PAYOUT_STATUS: Record<AdminPayout["status"], PayoutStatus> = {
  requested: "awaitingApproval",
  approved: "sending",
  sent: "sent",
  failed: "failed",
  rejected: "rejected",
  on_hold: "held",
};

const IDENTITY: Record<AdminPayout["identity_status"], IdentityStatus> = {
  not_needed: "notNeeded",
  waiting_for_player: "waiting",
  to_review: "toReview",
  verified: "verified",
  rejected: "rejected",
};

/** Identity statuses that mean the winner sent something, so the detail has a record to read. */
const SENT_IDENTITY = new Set<AdminPayout["identity_status"]>(["to_review", "verified", "rejected"]);

const ID_TYPES: Record<string, NonNullable<IdentitySubmission["details"]>["idType"]> = {
  nin: "nin",
  international_passport: "passport",
  drivers_licence: "drivers",
  voters_card: "voters",
};

function toIdentity(r: IdentityRecord | null | undefined, reported: IdentityStatus): IdentitySubmission {
  const state: IdentitySubmission["state"] =
    reported === "toReview" ? "submitted" : reported === "verified" ? "verified" : reported === "rejected" ? "rejected" : "none";
  if (!r) return { state };
  return {
    state,
    details: {
      fullName: r.full_name,
      dateOfBirth: r.date_of_birth.slice(0, 10),
      idType: ID_TYPES[r.id_type] ?? "nin",
      idNumber: r.id_document,
      ...(r.id_image_front_url && { pictures: { front: r.id_image_front_url, ...(r.id_image_back_url && { back: r.id_image_back_url }) } }),
    },
    submittedAt: r.created_at ?? undefined,
    reviewedBy: r.reviewed_by ?? undefined,
    reviewedAt: r.reviewed_at ?? undefined,
  };
}

/** "Lagos Weekly Clash · 1st place" → the tournament and the place: the payout carries only the label. */
function fromLabel(label: string | null | undefined): { tournament: string; place: number } {
  const [tournament = "", place = ""] = (label ?? "").split(" · ");
  return { tournament, place: Number(/\d+/.exec(place)?.[0] ?? 0) };
}

function toPayout(p: AdminPayout, record: IdentityRecord | null | undefined): PrizePayout {
  const status = PAYOUT_STATUS[p.status];
  const reported = IDENTITY[p.identity_status];
  const label = fromLabel(p.prize_label);
  // The verified wallet while one is linked; once sent, where it went.
  const account = p.wallet_linked ? (p.wallet_account_id ?? p.destination_account_id) : status === "sent" ? p.destination_account_id : null;
  return {
    id: p.id,
    ref: p.payout_ref ?? undefined,
    // The tournament filter groups by id: one without falls back to its name.
    tournament: { id: p.tournament_id || label.tournament, name: label.tournament || (p.prize_label ?? "") },
    place: label.place,
    hbar: p.hbar_amount,
    player: { id: p.player_tag, name: p.player?.name || p.player?.username || p.player_tag, handle: p.player?.username || p.player_tag },
    wallet: account ? { accountId: account } : null,
    identity: toIdentity(record, reported),
    reportedIdentity: reported,
    status,
    createdAt: p.created_at,
    updatedAt: p.resolved_at ?? p.sent_at ?? p.held_at ?? p.approved_at ?? p.created_at,
    hold: status === "held" ? { at: p.held_at ?? p.created_at } : undefined,
    approvedBy: p.approved_by ?? undefined,
    approvedAt: p.approved_at ?? undefined,
    txId: p.paid_tx_id ?? p.tx_id ?? null,
    sentAt: p.sent_at ?? undefined,
    failure: p.last_error ?? undefined,
    // The API keeps who sent it and the transfer, not who recorded it or the note: the approver stands in.
    ...(p.paid_by_hand && {
      manual: { by: p.approved_by ?? "Admin", at: p.resolved_at ?? p.sent_at ?? p.created_at, from: p.paid_from_account ?? "" },
    }),
  };
}

const payoutDetail = (id: string) => apiFetch(`/v1/admin/hedera/payouts/${enc(id)}`, adminPayoutDetail);

/**
 * Every payout. The list carries no identity record, so a payout whose winner
 * sent one is read whole (a failed read shows the payout without it).
 */
export async function payouts(): Promise<PrizePayout[]> {
  const list = await apiFetch("/v1/admin/hedera/payouts", z.array(adminPayout));
  return Promise.all(
    list.map(async (p) => {
      if (!SENT_IDENTITY.has(p.identity_status)) return toPayout(p, null);
      const record = await payoutDetail(p.id).then((d) => d.identity_record, () => null);
      return toPayout(p, record);
    }),
  );
}

export async function payout(id: string): Promise<PrizePayout> {
  const d = await payoutDetail(id);
  return toPayout(d, d.identity_record);
}

/** An action on a payout (each answers with the payout, without its identity record), then the payout read whole. */
async function onPayout(id: string, action: string, method: "POST" | "PATCH", body?: { reason: string }): Promise<PrizePayout> {
  await apiFetch(`/v1/admin/hedera/payouts/${enc(id)}/${action}`, adminPayout, { method, body });
  return payout(id);
}

/** PayoutReasonDto `{ reason }`: what the player is told. */
export const reviewIdentity = (id: string, verdict: "verified" | "rejected", note?: string) =>
  verdict === "verified" ? onPayout(id, "identity/verify", "POST") : onPayout(id, "identity/reject", "POST", { reason: note ?? "" });

export const approve = (id: string) => onPayout(id, "approve", "PATCH");
export const reject = (id: string, reason: string) => onPayout(id, "reject", "PATCH", { reason });
export const hold = (id: string, reason: string) => onPayout(id, "hold", "POST", { reason });
export const release = (id: string) => onPayout(id, "release", "POST");
export const retry = (id: string) => onPayout(id, "retry", "POST");

/** PayoutStatsDto, for the layout's badge. */
const payoutStatsDto = z.object({ ready_to_approve: z.object({ count: z.number() }) });

/* ---- Hedera jobs -------------------------------------------------------- */

/** JobRowDto */
const jobRow = z.object({
  id: z.string(),
  kind: z.enum(["mint", "payment", "payout"]),
  problem: z.enum(["mint_failed", "payment_not_confirmed", "underpaid", "paid_after_expiry", "payout_failed"]),
  problem_label: text,
  for_label: text,
  ref: text,
  // Not sent yet (asked of the backend, 2026-12-17): without it the order is looked up on the ledger.
  order_id: text,
  player_tag: z.string(),
  hbar_amount: decimal.nullish(),
  tries: z.number().nullish(),
  status: z.enum(["needs_action", "waiting", "resolved"]),
  updated_at: z.string(),
  actions: z.array(z.string()).nullish(),
  player: playerRef.nullish(),
});
type JobRow = z.output<typeof jobRow>;

const JOB_PROBLEM: Record<JobRow["problem"], JobProblem> = {
  mint_failed: "mintFailed",
  payment_not_confirmed: "paymentUnconfirmed",
  underpaid: "underpaid",
  paid_after_expiry: "paidAfterExpiry",
  payout_failed: "payoutFailed",
};

const JOB_STATUS: Record<JobRow["status"], JobStatus> = { needs_action: "open", waiting: "working", resolved: "resolved" };

/** The API's action names ("valid right now", per job) as the admin's. */
const JOB_ACTION: Record<string, JobAction> = { retry: "retry", refund: "refund", accept: "accept", check_again: "recheck", "check-again": "recheck", recheck: "recheck" };

/**
 * The route for each action, by kind: a payment is checked again, accepted as
 * paid, or refunded; a mint and a payout are retried. An action the API
 * offers with no route here (a refund on a mint) isn't shown: that one is
 * recorded on its order instead (`refundOrder`). The payment refund is for
 * payments from before NOWPayments only, so `lib/api/hedera.ts` takes it off
 * a job whose order NOWPayments took.
 */
const JOB_ROUTES: Record<JobKind, Partial<Record<JobAction, string>>> = {
  payment: { recheck: "check-again", accept: "accept", refund: "refund" },
  mint: { retry: "retry" },
  payout: { retry: "retry" },
};

function toJob(j: JobRow): HederaJob {
  const kind: JobKind = j.kind;
  const forLabel = j.for_label ?? "";
  const actions = (j.actions ?? []).map((a) => JOB_ACTION[a]).filter((a): a is JobAction => !!a && !!JOB_ROUTES[kind][a]);
  return {
    // The kind travels in the ID, so an action knows its route without reading the list again.
    id: `${kind}:${j.id}`,
    kind,
    problem: JOB_PROBLEM[j.problem],
    status: JOB_STATUS[j.status],
    via: /purchase/i.test(forLabel) ? "purchase" : /claim/i.test(forLabel) ? "claim" : undefined,
    item: forLabel || j.problem_label || "",
    reference: j.ref ?? j.id,
    idempotencyKey: "",
    player: { name: j.player?.name || j.player?.username || j.player_tag, handle: j.player?.username || j.player_tag },
    wallet: "",
    hbar: j.hbar_amount ?? null,
    txId: null,
    attempts: j.tries ?? 0,
    lastError: "",
    createdAt: j.updated_at,
    updatedAt: j.updated_at,
    actions: [...new Set(actions)],
    ...(j.order_id && { order: { id: j.order_id } }),
  };
}

export async function jobs(): Promise<HederaJob[]> {
  const list = await apiFetch("/v1/admin/hedera/jobs", page(jobRow), { query: { kind: "all", status: "all", take: 200 } });
  return list.items.map(toJob);
}

/** JobActionResultDto */
const jobResult = z.object({ ok: z.boolean() });

export async function act(id: string, action: JobAction): Promise<HederaJob> {
  const cut = id.indexOf(":");
  const kind = id.slice(0, cut) as JobKind;
  const rawId = cut > 0 ? id.slice(cut + 1) : "";
  const route = JOB_ROUTES[kind]?.[action];
  if (!route || !rawId) throw new ApiError(400, `A ${kind || "job"} can't be asked to ${action}.`);
  const plural = kind === "payment" ? "payments" : kind === "mint" ? "mints" : "payouts";
  const { ok } = await apiFetch(`/v1/admin/hedera/jobs/${plural}/${enc(rawId)}/${route}`, jobResult, { method: "POST" });
  if (!ok) throw new ApiError(409, "The Hedera service didn't take the action. Read the job again and retry.");
  const after = (await jobs()).find((j) => j.id === id);
  if (!after) throw new ApiError(502, `Unexpected reply: job ${id} isn't listed after the action`, "UNEXPECTED_REPLY");
  return after;
}

/** AdminRefundResultDto (2026-12-17) */
const refundResult = z.object({ order_id: z.string(), status: z.string() });

/**
 * RefundStoreOrderDto: puts a refund an admin has sent on the order, for the
 * player's receipt, activity and an email. It sends no money. The API refuses
 * an order not paid yet or already minted (400), and a second refund (409).
 */
export async function refundOrder(orderId: string, r: OrderRefundDraft): Promise<void> {
  await apiFetch(`/v1/admin/hedera/orders/${enc(orderId)}/refund`, refundResult, {
    method: "POST",
    body: { amount: r.amount, currency: r.currency, ...(r.txId && { tx_id: r.txId }), note: r.note, method: "manual" },
  });
}

/** JobsStatsDto, for the layout's badge: what needs an admin. */
const jobsStatsDto = z.object({ failed_mints: z.number(), stuck_payments: z.number(), failed_payouts: z.number() });

/* ---- The treasury ------------------------------------------------------- */

/** TreasuryMonthDto */
const treasuryMonth = z.object({
  month: z.string(),
  prizes_hbar: decimal,
  refunds_hbar: decimal,
  fees_hbar: decimal,
  spent_hbar: decimal,
  paid_in_hbar: decimal,
});

/**
 * TreasuryStatsDto. Since 2026-12-10 (dev API) it names three accounts and
 * gives the Operator its own block: the Operator page reads that block, and
 * the top-level balance only when the API has no block (production, still on
 * one account, which the admin has always shown as the Operator).
 */
const treasuryStats = z.object({
  account: z.object({ treasury_account_id: z.string(), operator_account_id: text, payout_account_id: text, network: text }),
  /** Whose `balance_hbar` it is: always the treasury (2026-12-11). */
  balance_account_id: text,
  /** Which account the API sends prizes from (2026-12-15). In the backend's note, not the spec yet, which says the treasury. */
  prizes_sent_from_account_id: text,
  operator: z
    .object({ balance_hbar: decimal, warn_below_hbar: decimal.nullish(), topped_up_this_month_hbar: decimal.nullish() })
    .nullish()
    .catch(null),
  balance_hbar: decimal,
  warn_below_hbar: decimal.nullish(),
  spent_this_month: z
    .object({ prizes_hbar: decimal.nullish(), refunds_hbar: decimal.nullish(), fees_hbar: decimal.nullish(), total_hbar: decimal.nullish() })
    .nullish(),
  paid_in_this_month_hbar: decimal.nullish(),
  going_out: z.object({ sending_hbar: decimal.nullish(), awaiting_approval_hbar: decimal.nullish() }).nullish(),
  by_month: z.array(treasuryMonth).nullish(),
});

/** TreasurySettingsDto */
const settingsDto = z.object({
  warn_below_hbar: decimal,
  identity_check_above_hbar: decimal,
  hbar_checkout_discount_pct: decimal,
  // Required in the spec, but null until a rate has been set or synced (seen live, 2026-12-04).
  hbar_price_ngn: decimal.nullable(),
  hbar_rate_auto_sync: z.boolean(),
  hbar_rate_updated_at: text,
  updated_at: z.string(),
});

/** One read of the settings per request: the treasury, the rate and the layout's check all want them. */
const settings = cache(() => apiFetch("/v1/admin/hedera/settings", settingsDto));

const hbar = (n: number | null | undefined) => Math.round(Math.abs(n ?? 0) * 100) / 100;

/** The treasury account, its balance, what's going out, and the settings beside it; with the months, out and in. */
export async function treasury(): Promise<{ treasury: Treasury; months: TreasuryMonth[]; thisMonth: TreasuryMonth }> {
  const [t, s] = await Promise.all([apiFetch("/v1/admin/hedera/treasury", treasuryStats), settings()]);
  const spent = t.spent_this_month;
  // Three accounts named apart, or (production still) one for everything, shown as the Operator.
  const operator = t.operator ? t.account.operator_account_id || null : null;
  const own = operator ? (t.balance_account_id ?? t.account.treasury_account_id) : null;
  const payer = (operator && t.prizes_sent_from_account_id) || own || t.account.treasury_account_id;
  return {
    treasury: {
      network: t.account.network?.toLowerCase() === "mainnet" ? "mainnet" : "testnet",
      accountId: operator ?? t.account.treasury_account_id,
      balance: t.operator?.balance_hbar ?? t.balance_hbar,
      alertBelow: t.operator?.warn_below_hbar ?? t.warn_below_hbar ?? s.warn_below_hbar,
      treasuryAccountId: own,
      treasuryBalance: operator ? t.balance_hbar : null,
      prizes: { wallet: payer === own ? "Treasury" : !operator || payer === operator ? "Operator" : "Payout", accountId: payer },
      toppedUpThisMonth: t.operator?.topped_up_this_month_hbar ?? null,
      identityThreshold: s.identity_check_above_hbar,
      hbarDiscountPct: s.hbar_checkout_discount_pct,
      hbarPriceNgn: s.hbar_price_ngn,
      hbarRateAutoSync: s.hbar_rate_auto_sync,
      hbarRateUpdatedAt: s.hbar_rate_updated_at ?? null,
      committed: { sending: t.going_out?.sending_hbar ?? 0, awaitingApproval: t.going_out?.awaiting_approval_hbar ?? 0 },
      updatedAt: s.updated_at,
    },
    months: (t.by_month ?? [])
      .map((m) => ({ month: m.month, payouts: hbar(m.prizes_hbar), refunds: hbar(m.refunds_hbar), fees: hbar(m.fees_hbar), spent: hbar(m.spent_hbar), received: hbar(m.paid_in_hbar) }))
      .sort((a, b) => b.month.localeCompare(a.month)),
    thisMonth: {
      month: lagosMonth(Date.now()),
      payouts: hbar(spent?.prizes_hbar),
      refunds: hbar(spent?.refunds_hbar),
      fees: hbar(spent?.fees_hbar),
      spent: hbar(spent?.total_hbar),
      received: hbar(t.paid_in_this_month_hbar),
    },
  };
}

/** TreasuryMovementDto */
const movement = z.object({
  id: z.string(),
  kind: z.enum(["store_sale", "prize_payout", "refund", "network_fee", "top_up"]),
  amount_hbar: decimal,
  label: z.string(),
  ref: text,
  tx_id: text,
  paid_by_hand: z.boolean().nullish(),
  rolled_up: z.boolean().nullish(),
  created_at: z.string(),
});

const MOVEMENT_KIND: Record<z.output<typeof movement>["kind"], TreasuryMovementKind> = {
  store_sale: "sale",
  prize_payout: "payout",
  refund: "refund",
  network_fee: "fees",
  top_up: "topUp",
};

/** The latest movements, newest first (the months come from the treasury's own totals, so the table needn't hold them all). */
export async function movements(): Promise<TreasuryMovement[]> {
  const rows = await allPages("/v1/admin/hedera/treasury/movements", movement, {}, 500);
  return rows.map((m) => ({
    id: m.id,
    kind: MOVEMENT_KIND[m.kind],
    // Signed by the API: fees and payouts negative.
    hbar: m.amount_hbar,
    label: m.label,
    ref: m.ref ?? undefined,
    at: m.created_at,
    txId: m.paid_by_hand ? null : (m.tx_id ?? null),
    ...(m.paid_by_hand && { paidByHand: true }),
  }));
}

/** One store's payments through NOWPayments, in the order currency's minor units. */
const rollup = z
  .object({
    paid_this_month_minor: decimal.nullish(),
    paid_all_time_minor: decimal.nullish(),
    payment_count_this_month: z.number().nullish(),
    pending_count: z.number().nullish(),
    pending_minor: decimal.nullish(),
  })
  .nullish()
  .catch(null);

const toTotals = (r: z.output<typeof rollup>): RevenueTotals | null =>
  r
    ? {
        thisMonth: (r.paid_this_month_minor ?? 0) / 100,
        thisMonthCount: r.payment_count_this_month ?? 0,
        allTime: (r.paid_all_time_minor ?? 0) / 100,
        pending: (r.pending_minor ?? 0) / 100,
        pendingCount: r.pending_count ?? 0,
      }
    : null;

/**
 * RevenueDto (dev API, 2026-12-10). Its blocks are typed `object` in the
 * spec, so they're read by the example's names; NOWPayments being down comes
 * as an `error` in place of the balances, not a failed request. `game_store`
 * (2026-12-15) is in the backend's note, not the spec yet: the same shape as
 * `merch`.
 */
const revenueDto = z.object({
  nowpayments: z
    .object({
      error: text,
      balances: z.record(z.string(), z.object({ amount: decimal.nullish(), pending: decimal.nullish() })).nullish(),
    })
    .nullish()
    .catch(null),
  merch: rollup,
  game_store: rollup,
});

/** GET /v1/admin/hedera/revenue. Null: not in this API (production, until it's deployed). */
export async function revenue(): Promise<RevenueStats | null> {
  return whenThere(async () => {
    const r = await apiFetch("/v1/admin/hedera/revenue", revenueDto);
    const hbarHeld = r.nowpayments?.balances?.hbar ?? r.nowpayments?.balances?.HBAR;
    return {
      balance: hbarHeld && !r.nowpayments?.error ? { hbar: hbarHeld.amount ?? 0, pending: hbarHeld.pending ?? 0 } : null,
      balanceError: r.nowpayments?.error ?? (r.nowpayments ? null : "NOWPayments didn't answer"),
      merch: toTotals(r.merch),
      gameStore: toTotals(r.game_store),
    };
  });
}

/**
 * POST /v1/admin/hedera/payouts/{id}/paid-by-hand (PayoutPaidByHandDto,
 * 2026-12-11): the transfer the admin made from their own wallet (the team's
 * flow, 2026-11-23), so Goondu can pay them back, and an optional note.
 */
export async function paidByHand(id: string, transfer: { txId: string; from: string; note?: string }): Promise<void> {
  const body = { tx_id: transfer.txId, sent_from: transfer.from, ...(transfer.note && { note: transfer.note }) };
  await apiFetch(`/v1/admin/hedera/payouts/${enc(id)}/paid-by-hand`, z.unknown(), { method: "POST", body });
}

/**
 * UpdateTreasurySettingsDto. The HBAR lines go as decimal strings, as the
 * API keeps them; the naira rate only while it's set by hand (with the sync
 * on, the market sets it).
 */
export async function saveSettings(v: TreasurySettings): Promise<void> {
  await apiFetch("/v1/admin/hedera/settings", settingsDto, {
    method: "PATCH",
    body: {
      warn_below_hbar: String(v.alertBelow),
      identity_check_above_hbar: String(v.identityThreshold),
      hbar_checkout_discount_pct: v.hbarDiscountPct,
      hbar_rate_auto_sync: v.hbarRateAutoSync,
      ...(!v.hbarRateAutoSync && { hbar_price_ngn: v.hbarPriceNgn }),
    },
  });
}

/* ---- The layout's badges ------------------------------------------------ */

/**
 * Three small reads: the payouts' and jobs' stats, and the Operator's
 * balance and warning line (its own block, where the API has one). Null while the backend's Hedera service isn't configured: every
 * page's layout asks, and the Hedera pages already say so themselves.
 */
export async function summary(): Promise<HederaSummary | null> {
  if (await unconfigured()) return null;
  const [p, j, t] = await Promise.all([
    apiFetch("/v1/admin/hedera/payouts/stats", payoutStatsDto),
    apiFetch("/v1/admin/hedera/jobs/stats", jobsStatsDto),
    apiFetch("/v1/admin/hedera/treasury", treasuryStats),
  ]);
  return {
    payoutsReady: p.ready_to_approve.count,
    jobsOpen: j.failed_mints + j.stuck_payments + j.failed_payouts,
    balance: t.operator?.balance_hbar ?? t.balance_hbar,
    alertBelow: t.operator?.warn_below_hbar ?? t.warn_below_hbar ?? 0,
  };
}

/* ---- Whether the service is there --------------------------------------- */

/**
 * The backend answers every admin Hedera route with 400 "Hedera service is
 * not configured" until its Hedera settings are in place (seen 2026-12-04).
 * That's a state of the backend, not a failure to retry, so the section says
 * it plainly (`hedera/layout.tsx`) instead of the generic error. Null when the
 * service answers; any other failure is left to the page.
 */
export async function unconfigured(): Promise<string | null> {
  try {
    await settings();
    return null;
  } catch (e) {
    if (e instanceof ApiError && e.status === 400 && /not configured/i.test(e.message)) return e.message;
    return null;
  }
}
