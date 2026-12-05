import "server-only";
import { cache } from "react";
import { storeItemState } from "@/lib/hedera/catalogue";
import { HEDERA_LIVE } from "@/lib/hedera/mode";
import { readyToApprove } from "@/lib/hedera/payouts";
import type {
  CollectionDraft,
  HbarRate,
  HederaCollection,
  HederaJob,
  HederaSummary,
  JobAction,
  PrizePayout,
  StoreItem,
  StoreItemDraft,
  StoreStats,
  TournamentHederaPrize,
  Treasury,
  TreasuryMonth,
  TreasuryMovement,
  TreasurySettings,
} from "@/types/hedera";
import { ApiError } from "./client";
import * as live from "./hedera-live";
import * as mock from "./hedera-mock";

/**
 * The admin's Hedera data: the game store catalogue and its collections,
 * payout approvals, Hedera jobs and the treasury. Live (`HEDERA_MODE=live`)
 * every function calls the API's `/v1/admin/hedera/*` through
 * `hedera-live.ts`; in mock mode the in-memory mock (`hedera-mock.ts`).
 * Screens only ever import this file.
 *
 * Two things have no route live, so stay mock-only (`lib/hedera/mode.ts`):
 * recording a payout paid by hand, and a tournament's HBAR prize.
 */

/** One read each per request: several pages and the layout ask for the same things. */
const liveItems = cache(live.items);
const liveTreasury = cache(live.treasury);

/**
 * Whether the Hedera pages can read anything. Live, false while the backend's
 * Hedera service isn't configured: the section's layout says so, and each
 * page, which Next renders beside it, stops before asking for its data, so
 * the API sees one refused call (the layout's check, shared through the
 * request's cache) instead of one per read.
 */
export async function hederaReady(): Promise<boolean> {
  return HEDERA_LIVE ? (await live.unconfigured()) === null : true;
}

/* ---- The game store catalogue ----------------------------------------- */

/** GET /v1/admin/hedera/store - every item, published or not. */
export const getStoreItems = (): Promise<StoreItem[]> => (HEDERA_LIVE ? liveItems() : mock.items());

/** GET /v1/admin/hedera/store/{asset_id} */
export const getStoreItem = (assetId: string): Promise<StoreItem | null> => (HEDERA_LIVE ? live.item(assetId) : mock.item(assetId));

/** POST /v1/admin/hedera/store (new: the asset ID follows the name) or PATCH /v1/admin/hedera/store/{asset_id}. */
export const saveStoreItem = (assetId: string | null, draft: StoreItemDraft): Promise<StoreItem> =>
  HEDERA_LIVE ? live.saveItem(assetId, draft) : mock.saveItem(assetId, draft);

/** POST /v1/admin/hedera/store/{asset_id}/publish | /unpublish */
export const setStoreItemPublished = (assetId: string, published: boolean): Promise<StoreItem> =>
  HEDERA_LIVE ? live.setPublished(assetId, published) : mock.setPublished(assetId, published);

/**
 * Naira and dollars per HBAR, for the catalogue's estimates: the treasury's
 * naira rate (`GET /v1/admin/hedera/settings`, `hbar_price_ngn`). Null when
 * there's none to use (the screens then show no estimate).
 */
export async function getHbarRate(): Promise<HbarRate | null> {
  return HEDERA_LIVE ? live.rate(await liveItems()) : mock.rate();
}

/** The catalogue's stat cards: GET /v1/admin/hedera/store/stats live; counted from the items in the mock. */
export async function getStoreStats(): Promise<StoreStats> {
  if (HEDERA_LIVE) return live.storeStats();
  const now = Date.now();
  const [items, { movements }] = await Promise.all([mock.items(), mock.treasury()]);
  const states = items.map((i) => storeItemState(i, now));
  const soon = now + 7 * 86_400_000;
  const month = lagosMonth(new Date(now).toISOString());
  const sales = movements.filter((m) => m.kind === "sale" && lagosMonth(m.at) === month);
  return {
    live: states.filter((s) => s === "live").length,
    scheduled: states.filter((s) => s === "scheduled").length,
    drafts: states.filter((s) => s === "draft" || s === "unpublished").length,
    soldOut: states.filter((s) => s === "soldOut").length,
    endingSoon: items.filter((i, k) => states[k] === "live" && i.saleEndsAt && Date.parse(i.saleEndsAt) <= soon).length,
    salesThisMonth: sales.length,
    hbarThisMonth: round(sales.reduce((s, m) => s + m.hbar, 0)),
  };
}

/* ---- Collections -------------------------------------------------------- */

/** GET /v1/admin/hedera/collections - the HTS collection each family mints into. */
export const getCollections = (): Promise<HederaCollection[]> => (HEDERA_LIVE ? live.collections() : mock.collections());

/** POST /v1/admin/hedera/collections/create - the API makes the family's token on Hedera and registers it. */
export const createCollection = (draft: CollectionDraft): Promise<HederaCollection> =>
  HEDERA_LIVE ? live.createCollection(draft) : mock.createCollection(draft);

/** POST /v1/admin/hedera/collections - a token made outside the admin, checked on Hedera, fixed from then on. */
export const registerCollection = (draft: CollectionDraft): Promise<HederaCollection> =>
  HEDERA_LIVE ? live.registerCollection(draft) : mock.registerCollection(draft);

/** PATCH /v1/admin/hedera/collections/{family} - its name, who recognises it, its metadata. */
export const updateCollection = (draft: CollectionDraft): Promise<HederaCollection> =>
  HEDERA_LIVE ? live.updateCollection(draft) : mock.updateCollection(draft);

/* ---- Prize payouts ------------------------------------------------------ */

/** GET /v1/admin/hedera/payouts - every HBAR prize, from the confirmed results. */
export const getPayouts = (): Promise<PrizePayout[]> => (HEDERA_LIVE ? live.payouts() : mock.payouts());

/** POST /v1/admin/hedera/payouts/{id}/identity/verify | /identity/reject { reason } */
export const reviewPayoutIdentity = (id: string, verdict: "verified" | "rejected", by: string, note?: string): Promise<PrizePayout> =>
  HEDERA_LIVE ? live.reviewIdentity(id, verdict, note) : mock.reviewIdentity(id, verdict, by, note);

/** PATCH /v1/admin/hedera/payouts/{id}/approve - the Hedera service sends the HBAR from the treasury to the linked wallet. */
export const approvePayout = (id: string, by: string): Promise<PrizePayout> => (HEDERA_LIVE ? live.approve(id) : mock.approve(id, by));

/** PATCH /v1/admin/hedera/payouts/{id}/reject { reason } - turned down: nothing will be sent. Live only. */
export const rejectPayout = (id: string, reason: string): Promise<PrizePayout> => {
  if (!HEDERA_LIVE) throw new ApiError(400, "Rejecting a payout isn't in the mock.");
  return live.reject(id, reason);
};

/** POST /v1/admin/hedera/payouts/{id}/hold { reason } */
export const holdPayout = (id: string, reason: string, by: string): Promise<PrizePayout> =>
  HEDERA_LIVE ? live.hold(id, reason) : mock.hold(id, reason, by);

/**
 * The fallback when the automated payout can't go: the admin paid it from
 * their own wallet. MOCK ONLY: the API has no route to record it, so live a
 * failed payout is retried instead (`retryPayout`).
 */
export const payPayoutManually = (id: string, transfer: { txId: string; from: string; note?: string }, by: string): Promise<PrizePayout> => {
  if (HEDERA_LIVE) throw new ApiError(400, "Recording a payout paid by hand isn't in the API yet.");
  return mock.payManually(id, transfer, by);
};

/** POST /v1/admin/hedera/payouts/{id}/release */
export const releasePayout = (id: string): Promise<PrizePayout> => (HEDERA_LIVE ? live.release(id) : mock.release(id));

/** POST /v1/admin/hedera/payouts/{id}/retry - a failed payout, sent again. Live only (the mock retries from Hedera jobs). */
export const retryPayout = (id: string): Promise<PrizePayout> => {
  if (!HEDERA_LIVE) throw new ApiError(400, "Retry it from Hedera jobs.");
  return live.retry(id);
};

/* ---- Hedera jobs -------------------------------------------------------- */

/** GET /v1/admin/hedera/jobs - failed mints, stuck payments and failed payouts, open and resolved. */
export const getJobs = (): Promise<HederaJob[]> => (HEDERA_LIVE ? live.jobs() : mock.jobs());

/**
 * POST /v1/admin/hedera/jobs/payments/{id}/check-again | /accept | /refund,
 * /jobs/mints/{id}/retry, /jobs/payouts/{id}/retry.
 */
export const actOnJob = (id: string, action: JobAction, by: string): Promise<HederaJob> => (HEDERA_LIVE ? live.act(id, action) : mock.act(id, action, by));

/* ---- The treasury ------------------------------------------------------- */

/**
 * GET /v1/admin/hedera/treasury and /settings: the account, its balance,
 * what's committed and the settings. What most pages need (the network, the
 * threshold), without the movements.
 */
export async function getTreasuryAccount(): Promise<Treasury> {
  if (HEDERA_LIVE) return (await liveTreasury()).treasury;
  return (await getTreasury()).treasury;
}

/** The treasury page: the account, every movement (`/treasury/movements`), and the months out and in. */
export async function getTreasury(): Promise<{ treasury: Treasury; movements: TreasuryMovement[]; months: TreasuryMonth[]; thisMonth: TreasuryMonth | null }> {
  if (HEDERA_LIVE) {
    const [{ treasury, months, thisMonth }, movements] = await Promise.all([liveTreasury(), live.movements()]);
    return { treasury, movements: [...movements].sort((a, b) => b.at.localeCompare(a.at)), months, thisMonth };
  }
  const { movements: all, ...treasury } = await mock.treasury();
  const months = monthsOf(all);
  const current = lagosMonth(new Date().toISOString());
  return {
    treasury,
    movements: [...all].sort((a, b) => b.at.localeCompare(a.at)),
    months,
    thisMonth: months.find((m) => m.month === current) ?? null,
  };
}

/** PATCH /v1/admin/hedera/settings - the warning line, the identity threshold, the HBAR discount and the naira rate. */
export const saveTreasurySettings = (settings: TreasurySettings): Promise<void> => (HEDERA_LIVE ? live.saveSettings(settings) : mock.saveSettings(settings));

/* ---- Tournament prizes -------------------------------------------------- */

/**
 * What the tournament form's Hedera fields need: the tournament's prize (it
 * comes with the tournament, `prize_paid_in` and `hbar_pool`; cash for a new
 * one or one the API says nothing about), the identity threshold and the
 * treasury's free balance.
 */
export async function getTournamentHederaFields(prize: TournamentHederaPrize | undefined) {
  // The tournament form mustn't fail with the Hedera service: without the treasury, the API's own
  // identity gate (1,000 HBAR, per its `identity_review_expected`) and no balance warning.
  const treasury = await getTreasuryAccount().catch(() => null);
  return {
    prize: prize ?? { type: "cash" as const, hbarPool: 0, hbar: [] },
    identityThreshold: treasury?.identityThreshold ?? 1_000,
    treasuryFree: treasury ? Math.round((treasury.balance - treasury.committed.sending) * 100) / 100 : null,
  };
}

/* ---- The layout's badges and notices ------------------------------------ */

/**
 * Live, the stats routes count it (three small reads), or null while the
 * backend's Hedera service isn't configured; in the mock, the payouts and jobs
 * themselves.
 */
export async function getHederaSummary(): Promise<HederaSummary | null> {
  if (HEDERA_LIVE) return live.summary();
  const [payouts, jobs, treasury] = await Promise.all([getPayouts(), getJobs(), getTreasuryAccount()]);
  return {
    payoutsReady: payouts.filter((p) => readyToApprove(p, treasury.identityThreshold)).length,
    jobsOpen: jobs.filter((j) => j.status === "open").length,
    balance: treasury.balance,
    alertBelow: treasury.alertBelow,
  };
}

/* ---- Helpers ------------------------------------------------------------ */

const round = (n: number) => Math.round(n * 100) / 100;

/** "2026-11" for an instant, in Lagos (UTC+1, no daylight saving). */
function lagosMonth(at: string): string {
  return new Date(Date.parse(at) + 3_600_000).toISOString().slice(0, 7);
}

/** Money out and in by month, newest first. A top-up is neither spend nor store income. */
function monthsOf(movements: TreasuryMovement[]): TreasuryMonth[] {
  const by = new Map<string, TreasuryMonth>();
  for (const m of movements) {
    const key = lagosMonth(m.at);
    const row = by.get(key) ?? { month: key, payouts: 0, refunds: 0, fees: 0, spent: 0, received: 0 };
    if (m.kind === "payout") row.payouts -= m.hbar;
    if (m.kind === "refund") row.refunds -= m.hbar;
    if (m.kind === "fees") row.fees -= m.hbar;
    if (m.kind === "sale") row.received += m.hbar;
    by.set(key, row);
  }
  return [...by.values()]
    .map((r) => ({ ...r, payouts: round(r.payouts), refunds: round(r.refunds), fees: round(r.fees), received: round(r.received), spent: round(r.payouts + r.refunds + r.fees) }))
    .sort((a, b) => b.month.localeCompare(a.month));
}
