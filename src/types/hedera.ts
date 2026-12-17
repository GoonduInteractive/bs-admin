/**
 * The admin's Hedera contracts, after Sophia's "Hedera on the Website (v2
 * Scope)" (2026-11-09), "Admin screens (internal)": the game store catalogue,
 * payout approvals, Hedera jobs and the treasury, plus the prize type on the
 * tournament form.
 *
 * Live (`HEDERA_MODE=live`), `lib/api/hedera-live.ts` maps the API's
 * `/v1/admin/hedera/*` replies (their DTOs are in the spec since the update
 * of 2026-12-04) onto these; in mock mode `lib/api/hedera-mock.ts` serves
 * them (`lib/hedera/mode.ts`).
 * The shapes follow the website's (`beyond-service-hedera`,
 * `src/types/hedera.ts`) wherever both sides see the same thing, so one
 * backend reply can serve both: a published `StoreItem` is the website's
 * `HederaAsset`, a `PrizePayout` is the website's `HederaPrize` seen from the
 * admin's side, and `TournamentPrizeType` is the same three words.
 *
 * Who owns what (the doc): the catalogue is the game backend's, the wallet
 * link the website backend's, mints, payments, payouts and the treasury the
 * Hedera service's. The admin only reads the last three and asks for actions.
 */

import type { OrderItemsType, Transaction } from "./index";

export type HederaNetwork = "testnet" | "mainnet";

/* ---- The game store catalogue ----------------------------------------- */

/**
 * A family, by its collection's ID ("skin", "trophy"). Open-ended since
 * 2026-12-15: an admin makes a collection and its family with it, so the list
 * is always `getCollections()`, never written out here.
 */
export type AssetFamily = string;

/** Hedera exclusives are Epic, Legendary or Mythic. Common and Rare are on ones made before 2026-12-15 only. */
export type AssetRarity = "common" | "rare" | "epic" | "legendary" | "mythic";
export const ASSET_RARITIES: readonly AssetRarity[] = ["common", "rare", "epic", "legendary", "mythic"];
/** The rarities the API still takes. */
export const EXCLUSIVE_RARITIES: readonly AssetRarity[] = ["epic", "legendary", "mythic"];

/** A price as the game store sets it: naira or US dollars. HBAR is only ever a quote of it. */
export type FiatPrice = { amount: number; currency: "NGN" | "USD" };
export const PRICE_CURRENCIES: readonly FiatPrice["currency"][] = ["NGN", "USD"];

/**
 * A season (the team, 2026-12-08): the website's MIRROR of a game season that
 * has Hedera exclusives, such as Christmas 2026. Seasons are made in the game
 * first; not every one has exclusives, so the admin adds here only those that
 * do, under the game's own name and season ID. The two aren't linked: the ID
 * is typed to match, and that's what ties them.
 *
 * An exclusive or a bundle in a season is on the store only between the
 * season's dates: nothing sells after it ends, limited or not. Players filter
 * the store and their own exclusives by it. Newest first wherever it's listed.
 */
export type HederaSeason = {
  /** The API's own ID. */
  id: string;
  /** As players see it, and as the game names it. */
  name: string;
  /** The game's ID for the season, typed to match it exactly ("XMAS26"). Fixed once the season is made: the API can't change it. */
  gameSeasonId: string;
  /** ISO instants: 00:00 on its first day and 23:59 on its last, Lagos time. */
  startsAt: string;
  endsAt: string;
  createdAt: string;
};

/** A season as an item or a bundle carries it: enough to say when it sells. */
export type SeasonRef = Pick<HederaSeason, "id" | "name" | "gameSeasonId" | "startsAt" | "endsAt">;

/**
 * What the admin sends to add a season or change one: its first and last days
 * in Lagos ("2026-12-01"), as the API takes them. A change keeps the season ID.
 */
export type SeasonDraft = Pick<HederaSeason, "name" | "gameSeasonId"> & { firstDay: string; lastDay: string };

/** Before its first day, between its dates, or after its last. */
export type SeasonStatus = "upcoming" | "running" | "ended";

/**
 * One Hedera exclusive in the game store's catalogue. Everything up to
 * `tokenId` is the website's `HederaAsset`, field for field; the rest is the
 * admin's. The website only ever sees an item that is published and inside
 * its sale window (the backend filters).
 */
export type StoreItem = {
  /** The asset ID. Stable across Goondu games, so it never changes once created. */
  id: string;
  name: string;
  description: string;
  family: AssetFamily;
  /** Its collection's name ("Skins"): what the screens call its family. */
  familyName: string;
  rarity: AssetRarity;
  /** The art, as uploaded. Empty when the mock has none to show. */
  image: string;
  imageAlt: string;
  /** The Goondu games that recognise it. */
  games: string[];
  /**
   * Sold in the game store, free to every player who links a wallet, or
   * earned in the game: a trophy, whose collection isn't sold. The game awards
   * it to a player, who then claims it on the website.
   */
  access: "sale" | "free" | "earned";
  /** Null unless it's for sale. */
  price: FiatPrice | null;
  /** A limited edition's size and what's left; null when unlimited. */
  supply: { total: number; remaining: number } | null;
  /** ISO instant the sale (or the claim, for a free one) ends; null when it doesn't. In a season: null, the season's end rules. */
  saleEndsAt: string | null;
  /** Its HTS collection: one per family. */
  tokenId: string;
  /** Its season; null when it's in none. */
  season: SeasonRef | null;

  /** ISO instant the sale opens; null when it opens on publishing. In a season: null, the season's start rules. Not on the website's type (the backend filters). */
  saleStartsAt: string | null;
  /** On the store, or not: a draft and an unpublished item are both off it. */
  published: boolean;
  /** Set the first time it's published. Null: a draft that has never been on the store. */
  publishedAt: string | null;
  /** Bought (for sale) or claimed (free or earned), all time. */
  sold: number;
  /** Live: the backend's HBAR estimate for the price, when it sends one. */
  hbarEstimate?: number | null;
  /** Live: where the backend says it stands, which `storeItemState` reads instead of working it out. */
  state?: StoreItemState;
  createdAt: string;
  updatedAt: string;
};

/** Where an item stands on the store right now, worked out from the item and the time. */
export type StoreItemState = "draft" | "scheduled" | "live" | "soldOut" | "ended" | "unpublished";

/** The catalogue's stat cards. */
export type StoreStats = {
  live: number;
  scheduled: number;
  drafts: number;
  soldOut: number;
  endingSoon: number;
  salesThisMonth: number;
};

/** What the admin sends to add an item or change one. The asset ID and collection come from the name and family. */
export type StoreItemDraft = Pick<
  StoreItem,
  "name" | "description" | "family" | "rarity" | "image" | "imageAlt" | "access" | "price" | "saleStartsAt" | "saleEndsAt" | "published"
> & {
  /**
   * A new item's asset ID: the ID the game knows the item by (the whiteboard's
   * "game item ID"), typed to match the game. Fixed once added, so ignored on a change.
   */
  assetId?: string;
  /** Null: unlimited. */
  editionSize: number | null;
  /** Null: in no season. In one, its sale window is the season's and the draft's own is ignored. */
  seasonId: string | null;
};

/**
 * A bundle (Glory, 2026-12-08): exclusives for sale, grouped under a name the
 * admin gives it and sold together at a price the admin sets. Its items are
 * still sold one by one too. A player buys it whole, so one who already holds
 * any of its items buys the others on their own instead.
 */
export type StoreBundle = {
  id: string;
  name: string;
  description: string;
  /** A cover of its own, on top of the website's card stack. Null: the first item's picture is on top. */
  image: string | null;
  imageAlt: string;
  season: SeasonRef | null;
  /** Its exclusives (for sale, two at least), in the order players see them. */
  assetIds: string[];
  price: FiatPrice;
  /** ISO instant its sale ends; null when it doesn't. In a season: null, the season's dates rule. */
  saleEndsAt: string | null;
  published: boolean;
  publishedAt: string | null;
  /** Bought, all time. */
  sold: number;
  createdAt: string;
  updatedAt: string;
};

/** Where a bundle stands. `itemOff`: published, but one of its items isn't on the store, so the website can't sell it. `scheduled`: its season hasn't started. */
export type BundleState = "draft" | "scheduled" | "live" | "itemOff" | "soldOut" | "ended" | "unpublished";

export type StoreBundleDraft = Pick<StoreBundle, "name" | "description" | "image" | "imageAlt" | "assetIds" | "price" | "saleEndsAt" | "published"> & {
  seasonId: string | null;
};

/**
 * The rate behind the catalogue's HBAR estimates: naira or dollars per HBAR.
 * Live, the naira rate is the treasury setting every quote uses; the API keeps
 * no dollar rate, so `USD` is null unless a dollar-priced item's estimate
 * gives it away.
 */
export type HbarRate = { NGN: number; USD: number | null; at: string };

/**
 * An HTS collection: one per family, every exclusive of that family mints into
 * it. Registered once with the token Goondu created; the token never changes.
 */
export type HederaCollection = {
  family: AssetFamily;
  name: string;
  /** False: its exclusives are earned in the game (trophies), never sold or given out free. */
  purchasable: boolean;
  tokenId: string;
  /** The game that recognises it, as the website prints it. */
  recognisedBy: string | null;
  metadataUri: string | null;
  /** Exclusives in it; null when the API doesn't say. */
  items: number | null;
  createdAt: string;
};

/**
 * What the admin sends to create a collection, register one made elsewhere,
 * or change one (the family and token are then fixed). `tokenId` is only
 * read when registering: creating, the chain gives the token its ID.
 */
export type CollectionDraft = { family: AssetFamily; purchasable: boolean; tokenId: string; name: string; recognisedBy: string; metadataUri: string };

/**
 * How the Collections dialog saves: `create` makes the token on Hedera and
 * registers it in one step (the default); `register` takes a token made
 * outside the admin, which the API checks on Hedera first; `update` changes
 * what players read about one already there.
 */
export type CollectionSave = "create" | "register" | "update";

/* ---- Prize payouts ------------------------------------------------------ */

/**
 * How a tournament pays, set per tournament by an admin. The API's
 * `prize_paid_in` says `cash`, `hbar` or `cash_hbar`; `both` is the last.
 */
export type TournamentPrizeType = "cash" | "hbar" | "both";
export const TOURNAMENT_PRIZE_TYPES: readonly TournamentPrizeType[] = ["cash", "hbar", "both"];

/**
 * A tournament's HBAR prize. The admin sets a pool, and the tournament's prize
 * split (the same shares as the cash pool) divides it, tiered by place (the
 * team, 2026-11-23). `hbar` is that division, 1st place first, as the API
 * works it out to the tinybar (`payout_hbar`); the form previews it to the
 * hundredth. Empty for cash only. The pool is declared in HBAR, never
 * converted from naira.
 */
export type TournamentHederaPrize = { type: TournamentPrizeType; hbarPool: number; hbar: number[] };

/** The player's verified wallet, as the website backend stores it (the website's `WalletLink`). */
export type LinkedWallet = {
  /** Hedera account ID, `0.0.x`. Public on the network. */
  accountId: string;
  /** Not on the live payout: the API gives the account only. */
  door?: "existing" | "embedded";
  /** HashPack, or the embedded wallet's sign-in: Google or email. */
  provider?: string;
  linkedAt?: string;
};

/**
 * Where the winner's identity check stands, as stored. Whether one is needed
 * at all is worked out from the amount and the treasury's threshold
 * (`identityStatus` in `lib/hedera/payouts.ts`), so moving the threshold
 * moves every payout not yet sent.
 */
export type IdentitySubmission = {
  state: "none" | "submitted" | "verified" | "rejected";
  /** What the player sent, the ID number in full: auditors check it against the ID's pictures (the user, 2026-12-08; the API since 2026-12-11). */
  details?: {
    fullName: string;
    dateOfBirth: string;
    idType: "nin" | "passport" | "drivers" | "voters";
    idNumber: string;
    /**
     * Pictures of the ID (required since 2026-12-08). Live: short-lived signed
     * links to private storage. Absent on a check sent before they were required.
     */
    pictures?: { front: string; back?: string };
  };
  submittedAt?: string;
  reviewedBy?: string;
  reviewedAt?: string;
  /** Why it was rejected, as the player is told. */
  note?: string;
};

/** What the admin sees of the identity check: the stored state, read against the threshold. */
export type IdentityStatus = "notNeeded" | "waiting" | "toReview" | "verified" | "rejected";

/**
 * A payout's own status. The website shows a player fewer words: `verify`
 * while their identity check is needed and not verified, `pending` for
 * awaiting approval, held and sending, then `sent` or `failed`.
 */
export type PayoutStatus = "awaitingApproval" | "held" | "sending" | "sent" | "failed" | "rejected";

export type PrizePayout = {
  id: string;
  /** The payout's reference, "PO-0007" (live). */
  ref?: string;
  /** From the game backend's results feed. */
  tournament: { id: string; name: string };
  place: number;
  hbar: number;
  player: { id: string; name: string; handle: string };
  /** Null: the winner hasn't linked a wallet yet, so there is nowhere to pay. */
  wallet: LinkedWallet | null;
  identity: IdentitySubmission;
  /**
   * Live: the identity check's status as the backend works it out (it applies
   * the threshold itself). The admin's `identityStatus` reads it when present.
   */
  reportedIdentity?: IdentityStatus;
  status: PayoutStatus;
  /** When the results were confirmed and the payout was created. */
  createdAt: string;
  updatedAt: string;
  /** Live, the API says when, not who or why. */
  hold?: { reason?: string; by?: string; at: string };
  approvedBy?: string;
  approvedAt?: string;
  /** The transfer, once it's on the network. */
  txId: string | null;
  sentAt?: string;
  /** The last error, when it failed; the admin's reason, when it was rejected. */
  failure?: string;
  /**
   * Paid by hand, when the automated payout couldn't (the team, 2026-11-23):
   * an admin sent the HBAR from their own wallet and recorded the transfer.
   * The treasury didn't pay it, so its balance doesn't move.
   */
  manual?: { by: string; at: string; from: string; note?: string };
};

/* ---- Hedera jobs -------------------------------------------------------- */

export type JobKind = "mint" | "payment" | "payout";

/**
 * What went wrong. A mint that failed after every retry; a payment the
 * gateway never confirmed, one that came in short, or one that came in after
 * its quote expired; a payout the network refused.
 */
export type JobProblem = "mintFailed" | "paymentUnconfirmed" | "underpaid" | "paidAfterExpiry" | "payoutFailed";

/**
 * What an admin can ask for. Which ones a job offers depends on its problem
 * (`jobActions`). `accept`: take a short or late payment as paid (live only).
 */
export type JobAction = "retry" | "recheck" | "refund" | "accept";

export type JobStatus = "open" | "working" | "resolved";

export type HederaJob = {
  id: string;
  kind: JobKind;
  problem: JobProblem;
  status: JobStatus;
  /** A mint for a free claim, or for a purchase (where a refund is the way out). */
  via?: "claim" | "purchase";
  /** What it's for, as printed: an exclusive, an order, a prize. */
  item: string;
  /** The claim, order or payout it belongs to. */
  reference: string;
  /** The write's idempotency key: a retry with it never mints or pays twice. */
  idempotencyKey: string;
  player: { name: string; handle: string };
  /** The wallet it pays or mints to. */
  wallet: string;
  /** What should have arrived or gone out, in HBAR; null for a free mint. */
  hbar: number | null;
  /** What did arrive, for a payment. */
  paidHbar?: number;
  /** The transaction that is on the network, if any (the payment, for a payment problem). */
  txId: string | null;
  attempts: number;
  lastError: string;
  createdAt: string;
  updatedAt: string;
  /** While an admin's action runs. */
  working?: { action: JobAction; by: string; since: string };
  /** Live: what the API offers for this job, which `jobActions` reads instead of working it out. */
  actions?: JobAction[];
  /**
   * The game store order behind it, paid through NOWPayments, and what the
   * player paid: a refund is recorded against the order's ID. Live, the job
   * doesn't say; it's found on the ledger by the order's number.
   */
  order?: { id: string; paid?: { amount: number; currency: string } };
  /**
   * How it was closed. `paidManually`: a failed payout an admin paid by hand
   * from Payouts. `refundedManually`: the order was refunded instead.
   */
  resolution?: { action: JobAction | "paidManually" | "refundedManually"; by: string; at: string; txId: string | null };
};

/** A store order's refund to put on record: an admin has already sent it from their own wallet. */
export type OrderRefundDraft = {
  /** A decimal, as typed ("1.5"). */
  amount: string;
  /** Lower case, as the API has it ("hbar"). */
  currency: string;
  /** "" when there's none to give. */
  txId: string;
  /** The player reads it on their receipt. */
  note: string;
};

/* ---- The treasury ------------------------------------------------------- */

/** One of Goondu's wallets on Hedera (Revenue's is NOWPayments'). */
export type WalletName = "Treasury" | "Operator" | "Payout";

/*
 * NAMES. The API's "treasury" (`/v1/admin/hedera/treasury`, its movements and
 * settings) is the one HBAR account the Hedera service signs with. In the
 * admin's Finance section (Glory's "Goondu Wallet Structure & Finance
 * Section", 2026-12-05) that account is the OPERATOR wallet: Goondu funds it,
 * it pays the network's fees and minting, and its balance carries the alert.
 * "Treasury" there is the NFT-only wallet. The types below keep the API's
 * name; what an admin reads says Operator.
 *
 * Production's API still runs that one account for everything. The dev API
 * (2026-12-15) names the accounts apart, says which one prizes are sent from,
 * and takes the game store's payments through NOWPayments, as the merch
 * store's, into Revenue.
 *
 * PRIZES are sent from here or paid by hand, on both networks (the user,
 * 2026-12-15). Testnet's accounts aren't mainnet's: there the Treasury's test
 * wallet sends them; on mainnet the Payout wallet does, never the Treasury.
 */

export type TreasuryMovementKind = "sale" | "payout" | "refund" | "fees" | "topUp";

/** One movement on the treasury account. `hbar` is signed: in is positive, out negative. */
export type TreasuryMovement = {
  id: string;
  kind: TreasuryMovementKind;
  hbar: number;
  label: string;
  /** The order or payout it belongs to, "HO-20944" (live). */
  ref?: string;
  at: string;
  txId: string | null;
  /** Settled by hand, outside the chain: no transaction on the network. */
  paidByHand?: boolean;
};

/** One month's money out, and in, in HBAR. `month` is "2026-11", Lagos time. */
export type TreasuryMonth = { month: string; payouts: number; refunds: number; fees: number; spent: number; received: number };

export type Treasury = {
  network: HederaNetwork;
  /** Goondu's treasury account, `0.0.x`. Public on the network. */
  accountId: string;
  balance: number;
  /** A warning when the balance drops below this. */
  alertBelow: number;
  /** Prizes above this need the winner's identity check. */
  identityThreshold: number;
  /**
   * Percent off a merch order paid in HBAR rather than by card or bank (the
   * team, 2026-11-23: ₦20,000 by card, ₦19,500 in HBAR). The website reads it.
   */
  hbarDiscountPct: number;
  /** Naira per HBAR: the rate behind every quote and estimate. Null until one is set or synced. */
  hbarPriceNgn: number | null;
  /** On: the backend follows the market, every 5 minutes. Off: `hbarPriceNgn` holds until an admin changes it. */
  hbarRateAutoSync: boolean;
  /** When the rate last changed, by hand or by the sync. */
  hbarRateUpdatedAt: string | null;
  /** Payouts approved but not yet on the network, plus those waiting for approval. */
  committed: { sending: number; awaitingApproval: number };
  updatedAt: string;
  /** The Treasury wallet's own account, when the API names it apart from the Operator's. */
  treasuryAccountId: string | null;
  /** The Treasury account's HBAR, when the API names it apart. Null on the older single-account API, where `balance` is the one account. */
  treasuryBalance: number | null;
  /** The account prizes are sent from and whose it is, as the API says (`prizes_sent_from_account_id`): the one account, on the older API. */
  prizes: { wallet: WalletName; accountId: string };
  /** HBAR put into the Operator this month, as the API counts it. Null: worked out from the movements. */
  toppedUpThisMonth: number | null;
};

/** One store's payments through NOWPayments, in naira. */
export type RevenueTotals = { thisMonth: number; thisMonthCount: number; allTime: number; pending: number; pendingCount: number };

/** What the Revenue wallet holds on NOWPayments, and both stores' payments through it (RevenueDto). */
export type RevenueStats = {
  /** HBAR held on NOWPayments, and how much of it is still pending. Null when NOWPayments didn't answer. */
  balance: { hbar: number; pending: number } | null;
  /** NOWPayments' own words when its balance couldn't be read. */
  balanceError: string | null;
  /** Null: the API didn't send that store's totals. */
  merch: RevenueTotals | null;
  gameStore: RevenueTotals | null;
};

export type TreasurySettings = Pick<Treasury, "alertBelow" | "identityThreshold" | "hbarDiscountPct" | "hbarPriceNgn" | "hbarRateAutoSync">;

/* ---- Finance: the Treasury wallet's NFTs ------------------------------- */

/**
 * Where an exclusive's NFTs stand. `noCollection`: its family has no HTS
 * token yet, so nothing can mint. `failed`: a mint for it is open in Hedera
 * jobs. `minted`: at least one has minted. `notMinted`: nobody has bought or
 * claimed it yet (an exclusive mints when a player buys or claims it).
 */
export type MintStatus = "noCollection" | "failed" | "minted" | "notMinted";

/**
 * One exclusive on the Treasury tab: its token and how many have minted.
 * Worked out from the catalogue, the collections and the open mint jobs
 * (`lib/hedera/finance.ts`); the API has no NFT or serial list of its own.
 */
export type NftRow = Pick<StoreItem, "id" | "name" | "family" | "familyName" | "rarity" | "image" | "imageAlt" | "access"> & {
  /** The family's HTS token; empty while the family has no collection. */
  tokenId: string;
  /** Bought or claimed, less the mints still failing. */
  minted: number;
  /** A limited edition's size; null when unlimited. */
  edition: number | null;
  /** Mints for it open in Hedera jobs. */
  failed: number;
  status: MintStatus;
};

/* ---- Finance: the Revenue wallet's payments ---------------------------- */

/**
 * One player payment through NOWPayments, on the Revenue tab: the ledger's
 * row (`/v1/admin/transactions`, provider `nowpayments`, in naira as
 * charged), what it paid for, and what the player sent in crypto, where the
 * API says (the dev one, since 2026-12-10).
 */
export type RevenuePayment = Transaction & {
  /**
   * What it paid for (Glory, 2026-12-08: the item, not a generic order
   * label): the order's items by name, merch or comic, and the order's number
   * and page. `items` is empty when the ledger names no order the admin can
   * find; `type` then comes from the ledger's own type, if it says. A game
   * store order is named by the ledger itself, and has no page or type.
   */
  bought: { items: string[]; type: OrderItemsType | null; order: string | null; href: string | null };
  paid: { amount: number; currency: string } | null;
};

/** What the layout needs for its badges and notices. */
export type HederaSummary = {
  /** Payouts an admin can approve now: identity cleared and a wallet to pay. */
  payoutsReady: number;
  jobsOpen: number;
  balance: number;
  alertBelow: number;
};
