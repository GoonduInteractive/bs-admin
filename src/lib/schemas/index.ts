import { z } from "zod";
import { SPLIT_TOLERANCE, splitTotal } from "@/lib/tournaments";
import { CUSTOM_COLOUR_ID, MAX_CUSTOM_COLOURS, STANDARD_COLOURS, STANDARD_COLOUR_IDS, colourNameTaken } from "@/lib/colours";
import { COVER_BAND } from "@/lib/labels";
import type { CoverBand } from "@/types";
import { ASSET_RARITIES, EXCLUSIVE_RARITIES, PRICE_CURRENCIES, TOURNAMENT_PRIZE_TYPES } from "@/types/hedera";

/**
 * Form and action schemas. The same schema validates in the browser (through
 * react-hook-form) and again in the server action, so a request that skips
 * the form is still checked.
 */

/* ---- Auth -------------------------------------------------------------- */

export const loginSchema = z.object({
  email: z.email("Enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),
});
export type LoginInput = z.infer<typeof loginSchema>;

export const verifySchema = z.object({
  code: z.string().regex(/^\d{6}$/, "Enter the 6-digit code"),
});
export type VerifyInput = z.infer<typeof verifySchema>;

/** Accepting an invite: the password they'll sign in with. 8+ characters, as sign-in asks. */
export const acceptInviteSchema = z
  .object({
    password: z.string().min(8, "Password must be at least 8 characters"),
    confirm: z.string(),
  })
  .refine((v) => v.password === v.confirm, { path: ["confirm"], message: "The passwords don't match" });
export type AcceptInviteInput = z.infer<typeof acceptInviteSchema>;

/* ---- Settings ---------------------------------------------------------- */

/** Owners aren't invited: someone is made one from the team list. */
export const inviteSchema = z.object({
  firstName: z.string().trim().min(1, "Enter their first name"),
  lastName: z.string().trim().min(1, "Enter their last name"),
  email: z.email("Enter a valid email"),
  role: z.enum(["admin", "support"]),
});
export type InviteInput = z.infer<typeof inviteSchema>;

export const storeSettingsSchema = z.object({
  lowStockAt: z.coerce.number<number>().int("Use a whole number").min(1, "At least 1"),
});
export type StoreSettingsInput = z.infer<typeof storeSettingsSchema>;

export const notificationSettingsSchema = z.object({
  orders: z.boolean(),
  stock: z.boolean(),
  registrations: z.boolean(),
  results: z.boolean(),
});

/* ---- Products ---------------------------------------------------------- */

const SIZES = ["XS", "S", "M", "L", "XL", "XXL"] as const;

type Need = (ok: boolean, path: (string | number)[], message: string) => void;

/**
 * How a chapter is sold: online (paid, or free by choice) and in print.
 * Prices are the typed text, not numbers: coercing would turn an emptied box
 * into ₦0, and ₦0 used to mean free. A blank price is an error on a format
 * that's on sale; free is its own switch.
 */
const comicFormatsSchema = z.object({
  online: z.object({ enabled: z.boolean(), free: z.boolean(), price: z.string().trim() }),
  physical: z.object({
    enabled: z.boolean(),
    price: z.string().trim(),
    stock: z.coerce.number<number>().int("Whole copies only").min(0, "Stock can't be negative"),
  }),
});

/** Only a format that's switched on needs a price; a switched-off one keeps whatever it had. */
function checkComicPrices({ online, physical }: z.infer<typeof comicFormatsSchema>, need: Need) {
  if (online.enabled && !online.free) {
    const path = ["formats", "online", "price"];
    need(online.price !== "", path, "Set a price, or turn on Free to read");
    if (online.price !== "") {
      need(/^\d+$/.test(online.price), path, "Whole naira only");
      need(Number(online.price) > 0, path, "₦0 isn't a price. To give it away, turn on Free to read");
    }
  }
  if (physical.enabled) {
    const path = ["formats", "physical", "price"];
    need(physical.price !== "", path, "Set the print price");
    if (physical.price !== "") {
      need(/^\d+$/.test(physical.price), path, "Whole naira only");
      need(Number(physical.price) >= 500, path, "Minimum print price is ₦500");
    }
  }
}

/** A colourway an admin adds to one product: their name, and the swatch they picked. */
export const customColourSchema = z.object({
  id: z.string().regex(CUSTOM_COLOUR_ID, "Invalid colour"),
  name: z.string().trim().min(1, "Name the colour").max(24, "Keep colour names under 24 characters"),
  hex: z.string().regex(/^#[0-9a-f]{6}$/i, "Pick a swatch colour"),
});
export type CustomColourInput = z.infer<typeof customColourSchema>;

/**
 * The add/edit product form. A product is APPAREL or COMICS - the backend's
 * two types - and each type fills its own fields, so the schema is one flat
 * form checked per type rather than two forms.
 */
export const productSchema = z
  .object({
    type: z.enum(["apparel", "comics"]),
    status: z.enum(["active", "draft", "archived"]),
    exclusive: z.boolean(),
    description: z.string().trim().max(600),

    // Apparel
    name: z.string().trim().max(60),
    price: z.coerce.number<number>().int("Whole naira only"),
    /** Selected colourway ids: standard ones, then this product's custom ones. */
    colours: z.array(z.string()),
    /** Colours added to this product. Each is always selected: removing one deletes it. */
    customColours: z.array(customColourSchema).max(MAX_CUSTOM_COLOURS, `Up to ${MAX_CUSTOM_COLOURS} added colours`),
    sizes: z.array(z.enum(SIZES)),
    /** Stock per colour and size, keyed `${colourId}:${size}`. */
    stock: z.record(z.string(), z.coerce.number<number>().int().min(0)),
    /** Whether any variant is priced apart from the product. Off, every variant sells at `price`. */
    customPrices: z.boolean(),
    /**
     * Price overrides, keyed like `stock`. Blank means the variant inherits
     * `price`: an override is stored only where an admin typed one.
     */
    prices: z.record(z.string(), z.string().trim()),
    image: z.string(),

    // Comics
    comicId: z.string(),
    formats: comicFormatsSchema,
  })
  .superRefine((v, ctx) => {
    const need = (ok: boolean, path: (string | number)[], message: string) => {
      if (!ok) ctx.addIssue({ code: "custom", path, message });
    };
    if (v.type === "apparel") {
      need(v.name.length >= 2, ["name"], "Give the product a name");
      need(v.description.length >= 10, ["description"], "Describe it in a sentence or two");
      need(v.price >= 500, ["price"], "Minimum price is ₦500");
      need(v.colours.length > 0, ["colours"], "Pick at least one colourway");
      const known = new Set([...STANDARD_COLOUR_IDS, ...v.customColours.map((c) => c.id)]);
      need(v.colours.every((id) => known.has(id)), ["colours"], "Pick colourways from the list");
      v.customColours.forEach((c, i) => {
        const before = [...STANDARD_COLOURS, ...v.customColours.slice(0, i)];
        need(!colourNameTaken(c.name, before), ["customColours", i, "name"], `There's already a colour called ${c.name}`);
      });
      need(v.sizes.length > 0, ["sizes"], "Pick at least one size");
      need(!!v.image, ["image"], "Add a product image");
      if (v.customPrices) {
        for (const c of v.colours) {
          for (const size of v.sizes) {
            const key = `${c}:${size}`;
            const raw = v.prices[key] ?? "";
            if (!raw) continue;
            const n = Number(raw);
            need(Number.isInteger(n), ["prices", key], "Whole naira only");
            need(n >= 500, ["prices", key], "Minimum price is ₦500");
          }
        }
      }
    } else {
      need(!!v.comicId, ["comicId"], "Pick the chapter this sells");
      need(
        v.status !== "active" || v.formats.online.enabled || v.formats.physical.enabled,
        ["formats"],
        "Sell it online, in print, or both before it goes live",
      );
      checkComicPrices(v.formats, need);
    }
  });
export type ProductInput = z.infer<typeof productSchema>;

/**
 * The price a chapter must have before it can be scheduled or published -
 * asked for in the chapter form's price prompt. The same fields and rules as
 * a comics product, and at least one way to buy it.
 */
export const chapterPricingSchema = z.object({ formats: comicFormatsSchema }).superRefine((v, ctx) => {
  const need: Need = (ok, path, message) => {
    if (!ok) ctx.addIssue({ code: "custom", path, message });
  };
  need(v.formats.online.enabled || v.formats.physical.enabled, ["formats"], "Sell it online, in print, or both");
  checkComicPrices(v.formats, need);
});
export type ChapterPricingInput = z.infer<typeof chapterPricingSchema>;

/* ---- Comics ------------------------------------------------------------ */

/** A volume: the collected edition its chapters compile into. */
export const volumeSchema = z.object({
  number: z.coerce.number<number>().int("Whole numbers only").min(1, "Volumes start at 1"),
  title: z.string().trim().min(2, "Give the volume a title").max(80),
  description: z.string().trim().max(800),
  /** Optional: blank, the first chapter's cover stands in. */
  cover: z.string(),
  /** The printed volume. On sale only once every chapter is published (checked on save). */
  /** Typed text, so a cleared box is an error rather than ₦0. */
});
export type VolumeInput = z.infer<typeof volumeSchema>;

/** A chapter: one comic book, in a volume. */
export const comicSchema = z
  .object({
    title: z.string().trim().min(2, "Give the chapter a title").max(80),
    volumeId: z.string().min(1, "Pick the volume this chapter belongs to"),
    chapter: z.coerce.number<number>().int("Whole numbers only").min(1, "Chapters start at 1"),
    description: z.string().trim().max(800),
    status: z.enum(["published", "scheduled", "draft"]),
    publishAt: z.string().optional(),
    cover: z.string().min(1, "Upload a cover"),
    coverStyle: z.enum(["torn", "full"]),
    coverTitle: z.string().trim().max(80),
    coverVolume: z.string().trim().max(20, "Keep the volume tag short, like VOL. 1"),
    coverBand: z.enum(Object.keys(COVER_BAND) as [CoverBand, ...CoverBand[]]),
    pages: z.array(z.object({ id: z.string(), src: z.string() })).min(1, "Upload at least one page"),
  })
  .refine((v) => v.status !== "scheduled" || !!v.publishAt, {
    path: ["publishAt"],
    message: "Pick a release date for a scheduled chapter",
  });
export type ComicInput = z.infer<typeof comicSchema>;

/* ---- Shipping ---------------------------------------------------------- */

// Every price is more than nothing: free shipping comes only from the promotion (2026-10-01).
const naira = z.coerce.number<number>().int("Whole naira only").min(1, "Enter a price. For free shipping, run a promotion");

/**
 * A state's shipping prices. Local government overrides are the typed text:
 * blank means "use the state's price", so it can't be coerced to 0.
 */
export const stateShippingSchema = z
  .object({
    homeDelivery: naira,
    pickup: naira,
    lgas: z.record(z.string(), z.object({ homeDelivery: z.string().trim(), pickup: z.string().trim() })),
  })
  .superRefine((v, ctx) => {
    for (const [id, o] of Object.entries(v.lgas)) {
      for (const side of ["homeDelivery", "pickup"] as const) {
        if (o[side] && !/^\d+$/.test(o[side])) ctx.addIssue({ code: "custom", path: ["lgas", id, side], message: "Whole naira only" });
        else if (o[side] && Number(o[side]) < 1)
          ctx.addIssue({ code: "custom", path: ["lgas", id, side], message: "Shipping can't be free: enter a price, or leave it blank" });
      }
    }
  });
export type StateShippingInput = z.infer<typeof stateShippingSchema>;

/**
 * The free shipping promotion. Dates are Lagos `datetime-local` text, blank
 * for none; the minimum is typed text so a blank isn't read as 0.
 */
export const freeShippingSchema = z
  .object({
    enabled: z.boolean(),
    minimumOrder: z.string().trim(),
    startsAt: z.string(),
    endsAt: z.string(),
  })
  .superRefine((v, ctx) => {
    if (!v.minimumOrder) ctx.addIssue({ code: "custom", path: ["minimumOrder"], message: "Enter a minimum order, or 0 for every order" });
    else if (!/^\d+$/.test(v.minimumOrder)) ctx.addIssue({ code: "custom", path: ["minimumOrder"], message: "Whole naira only" });
    if (v.startsAt && v.endsAt && v.endsAt <= v.startsAt)
      ctx.addIssue({ code: "custom", path: ["endsAt"], message: "The end has to come after the start" });
  });
export type FreeShippingInput = z.infer<typeof freeShippingSchema>;

/* ---- Regions ----------------------------------------------------------- */

/** A map coordinate as typed: empty, or decimal degrees within `limit`. */
const coordinate = (label: string, limit: number) =>
  z
    .string()
    .trim()
    .refine((v) => v === "" || (Number.isFinite(Number(v)) && Math.abs(Number(v)) <= limit), `${label} is a number from -${limit} to ${limit}`);

/**
 * Add or edit a region. Unique names are checked on save, against the list.
 * `lat` and `lng` are its pin on the website's active-player map, both or neither.
 */
export const regionSchema = z
  .object({
    name: z.string().trim().min(2, "Give the region a name").max(40, "Keep region names under 40 characters"),
    lat: coordinate("Latitude", 90),
    lng: coordinate("Longitude", 180),
  })
  .refine((r) => (r.lat === "") === (r.lng === ""), { message: "Give both latitude and longitude, or neither", path: ["lng"] });
export type RegionInput = z.infer<typeof regionSchema>;

/* ---- Tournaments ------------------------------------------------------- */

export const tournamentSchema = z
  .object({
    name: z.string().trim().min(3, "Give the tournament a name").max(60),
    description: z.string().trim().min(10, "Describe it for players").max(600),
    /** A region id from the Regions list, or "global". Checked against the list on save. */
    region: z.string().min(1, "Pick a region"),
    status: z.enum(["draft", "comingSoon", "registrationOpen"]),
    startsAt: z.string().optional(),
    endsAt: z.string().optional(),
    registrationClosesAt: z.string().optional(),
    prizePool: z.coerce.number<number>().int("Whole naira only").min(0, "Prize pool can't be negative"),
    /**
     * Each paid position's percentage of the pool, 1st place first. As many
     * positions as the admin wants; objects because the form edits them as a list.
     */
    prizeSplit: z
      .array(
        z.object({
          share: z.coerce
            .number<number>()
            .gt(0, "Every paid position needs a share")
            .max(100, "No position can take more than 100%")
            // The API takes two decimals (since 2026-10-27; it refused them before). Compared with
            // a hair of tolerance: 33.34 * 100 is 3334.0000000000005 in floating point, and an
            // exact test refused Split evenly's own 1st place.
            .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Two decimal places at most"),
        }),
      )
      .min(1, "Pay at least one position"),
    /** On, anyone can register; `slots` is ignored. */
    unlimitedSlots: z.boolean(),
    slots: z.coerce.number<number>().int("Whole players only"),
    /** Rewards on offer or not; the items are set up in the game backend. */
    inGameRewards: z.boolean(),
    /** Only players who own a Hedera exclusive can register. Offered only while the Hedera screens are on. */
    requiresExclusive: z.boolean(),
    featured: z.boolean(),
    /**
     * How it pays (the Hedera doc: cash, HBAR or both, per tournament).
     * Offered only while the Hedera screens are on; otherwise always cash.
     */
    prizeType: z.enum(TOURNAMENT_PRIZE_TYPES),
    /** The HBAR pool, divided by the same prize split as the cash (the team, 2026-11-23). */
    hbarPool: z.coerce
      .number<number>()
      .min(0, "The HBAR pool can't be negative")
      .max(10_000_000, "Over 10,000,000 HBAR? Check the amount")
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Two decimal places at most"),
  })
  .refine((v) => v.prizeType === "cash" || v.hbarPool > 0, { path: ["hbarPool"], message: "Set the HBAR pool" })
  .refine((v) => v.unlimitedSlots || v.slots >= 2, { path: ["slots"], message: "A tournament needs at least 2 slots" })
  .refine((v) => v.unlimitedSlots || v.slots <= 100_000, { path: ["slots"], message: "Over 100,000 slots? Make it unlimited" })
  // An even cap pairs everyone off. (Unlimited fields end even too: over 32 go through
  // Qualifiers to exactly 32, and any empty seat in a smaller bracket is a bye.)
  .refine((v) => v.unlimitedSlots || v.slots % 2 === 0, { path: ["slots"], message: "Use an even number so every player has an opponent" })
  // The split divides whichever pools the tournament pays, cash, HBAR or both, so it is always checked.
  .refine((v) => Math.abs(splitTotal(v.prizeSplit.map((p) => p.share)) - 100) <= SPLIT_TOLERANCE, {
    path: ["prizeSplit"],
    message: "The shares must add up to 100%",
  })
  .refine((v) => v.unlimitedSlots || v.prizeSplit.length <= v.slots, {
    path: ["prizeSplit"],
    message: "More paid positions than player slots",
  })
  .refine((v) => v.status !== "registrationOpen" || (!!v.startsAt && !!v.registrationClosesAt), {
    path: ["registrationClosesAt"],
    message: "Open registration needs a start date and a closing date",
  })
  .refine((v) => !v.startsAt || !v.endsAt || v.endsAt > v.startsAt, {
    path: ["endsAt"],
    message: "End date must be after the start date",
  })
  .refine((v) => !v.startsAt || !v.registrationClosesAt || v.registrationClosesAt <= v.startsAt, {
    path: ["registrationClosesAt"],
    message: "Registration must close before the tournament starts",
  });
export type TournamentInput = z.infer<typeof tournamentSchema>;

/* ---- Hedera (behind HEDERA_MODE) ---------------------------------------- */

/** HBAR an admin types: above zero, two decimals at most. */
const hbarAmount = (what: string) =>
  z.coerce
    .number<number>()
    .gt(0, `${what} must be more than 0 HBAR`)
    .max(100_000_000, `${what} is more HBAR than the Operator wallet could hold`)
    .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Two decimal places at most");

/**
 * An ID typed to match the game's: an item's asset ID, a season's ID. Letters,
 * numbers, dots, dashes and underscores, starting with a letter or number.
 */
const GAME_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;
const GAME_ID_MESSAGE = "Letters, numbers, dashes, dots and underscores only, as the game has it";

/**
 * A game store item, as the form edits it. The collection follows from the
 * family. Dates are Lagos-time `datetime-local` values; in a season they're
 * ignored, the season's dates rule.
 */
export const storeItemSchema = z
  .object({
    name: z.string().trim().min(3, "Give it a name").max(60),
    /** A new item's game item ID; "": `bs-<family>-<name>`. Fixed once added. */
    assetId: z
      .string()
      .trim()
      .max(64, "64 characters at most")
      .refine((v) => !v || GAME_ID.test(v), GAME_ID_MESSAGE),
    description: z.string().trim().min(10, "Describe it for players").max(300),
    family: z.string().min(1, "Pick the family it belongs to"),
    // An item from before 2026-12-15 may be Common or Rare: the API takes neither now, so saving it means picking again.
    rarity: z.enum(ASSET_RARITIES).refine((r) => EXCLUSIVE_RARITIES.includes(r), "Hedera exclusives are Epic, Legendary or Mythic: pick one"),
    image: z.string().min(1, "Add the picture players see"),
    imageAlt: z.string().trim().min(3, "Describe the picture for screen readers").max(120),
    /** `earned` follows from the family: its collection isn't sold. */
    access: z.enum(["sale", "free", "earned"]),
    priceAmount: z.coerce.number<number>(),
    priceCurrency: z.enum(PRICE_CURRENCIES),
    limited: z.boolean(),
    editionSize: z.coerce.number<number>().int("Whole items only"),
    saleStartsAt: z.string().optional(),
    saleEndsAt: z.string().optional(),
    published: z.boolean(),
    /** "": no season. */
    seasonId: z.string(),
  })
  .refine((v) => v.access !== "sale" || v.priceAmount > 0, { path: ["priceAmount"], message: "Set a price, or make it free on wallet link" })
  .refine((v) => v.access !== "sale" || v.priceAmount <= 10_000_000, { path: ["priceAmount"], message: "That price is too high to be right" })
  .refine((v) => v.access !== "sale" || Math.abs(v.priceAmount * 100 - Math.round(v.priceAmount * 100)) < 1e-6, {
    path: ["priceAmount"],
    message: "Two decimal places at most",
  })
  .refine((v) => !v.limited || v.editionSize >= 1, { path: ["editionSize"], message: "A limited edition needs at least 1" })
  .refine((v) => !v.limited || v.editionSize <= 1_000_000, { path: ["editionSize"], message: "Over 1,000,000? Make it unlimited" })
  .refine((v) => !!v.seasonId || !v.saleStartsAt || !v.saleEndsAt || v.saleEndsAt > v.saleStartsAt, {
    path: ["saleEndsAt"],
    message: "It must end after it starts",
  });
export type StoreItemInput = z.infer<typeof storeItemSchema>;

/**
 * A season, mirroring the game's: the same name and season ID, and its first
 * and last days (`<input type="date">`, Lagos).
 */
export const seasonSchema = z
  .object({
    name: z.string().trim().min(3, "Give the season a name, like Christmas 2026").max(40, "40 characters at most"),
    gameSeasonId: z.string().trim().min(2, "Type the game's ID for this season").max(40, "40 characters at most").regex(GAME_ID, GAME_ID_MESSAGE),
    startsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick its first day"),
    endsOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Pick its last day"),
  })
  .refine((v) => v.endsOn >= v.startsOn, { path: ["endsOn"], message: "It must end on or after its first day" });
export type SeasonInput = z.infer<typeof seasonSchema>;

export const bundleSchema = z
  .object({
    name: z.string().trim().min(3, "Give the bundle a name").max(60),
    description: z.string().trim().max(300),
    /** "": no season. */
    seasonId: z.string(),
    assetIds: z.array(z.string()).min(2, "Pick two items at least"),
    priceAmount: z.coerce.number<number>(),
    priceCurrency: z.enum(PRICE_CURRENCIES),
    /** "": the items' own pictures stand in. */
    image: z.string(),
    imageAlt: z.string().trim().min(3, "Describe the bundle's picture for screen readers").max(120),
    saleEndsAt: z.string().optional(),
    published: z.boolean(),
  })
  .refine((v) => v.priceAmount > 0, { path: ["priceAmount"], message: "Set the bundle's price" })
  .refine((v) => v.priceAmount <= 10_000_000, { path: ["priceAmount"], message: "That price is too high to be right" })
  .refine((v) => Math.abs(v.priceAmount * 100 - Math.round(v.priceAmount * 100)) < 1e-6, { path: ["priceAmount"], message: "Two decimal places at most" });
export type BundleInput = z.infer<typeof bundleSchema>;

export const holdPayoutSchema = z.object({
  reason: z.string().trim().min(5, "Say why, for whoever picks it up next").max(300),
});

export const rejectIdentitySchema = z.object({
  note: z.string().trim().min(10, "Tell the winner what to fix").max(300),
});

/**
 * Paid by hand from an admin's own wallet. A Hedera transaction ID is the
 * payer's account, then the second and nanosecond: `0.0.4521@1732371000.123456789`,
 * or HashScan's spelling with dashes, which is turned into the first.
 */
const HEDERA_TX = /^0\.0\.\d+[@-]\d{9,10}[.-]\d{1,9}$/;
const HEDERA_TX_MESSAGE = "Paste the transaction ID, like 0.0.4521@1732371000.123456789";
const hederaTxId = (v: string) => v.replace(/^(0\.0\.\d+)-(\d+)-(\d+)$/, "$1@$2.$3");

export const manualPayoutSchema = z.object({
  txId: z.string().trim().regex(HEDERA_TX, HEDERA_TX_MESSAGE).transform(hederaTxId),
  from: z.string().trim().regex(/^0\.0\.\d+$/, "The account you sent it from, like 0.0.4521"),
  note: z.string().trim().max(300).optional(),
});
export type ManualPayoutInput = z.input<typeof manualPayoutSchema>;

/**
 * A store order's refund, already sent from an admin's own wallet. The amount
 * stays text, as the API takes it. The transaction ID may be left out, but the
 * player then has nothing to look up; only HBAR's has a spelling to check.
 */
export const refundOrderSchema = z
  .object({
    amount: z
      .string()
      .trim()
      .regex(/^\d{1,12}(\.\d{1,8})?$/, "Type the amount as a number, like 1.5, with 8 decimal places at most")
      .refine((v) => Number(v) > 0, "The refund must be more than 0"),
    currency: z
      .string()
      .trim()
      .regex(/^[A-Za-z0-9]{2,12}$/, "The currency you sent, like HBAR")
      .transform((v) => v.toLowerCase()),
    txId: z.string().trim().max(200, "That's too long to be a transaction ID"),
    note: z.string().trim().min(3, "Say why it's refunded: the player reads this").max(300, "300 characters at most"),
  })
  .refine((v) => v.currency !== "hbar" || !v.txId || HEDERA_TX.test(v.txId), { path: ["txId"], message: HEDERA_TX_MESSAGE })
  .transform((v) => ({ ...v, txId: v.currency === "hbar" ? hederaTxId(v.txId) : v.txId }));
export type RefundOrderInput = z.input<typeof refundOrderSchema>;

export const treasurySettingsSchema = z
  .object({
    alertBelow: hbarAmount("The alert line"),
    identityThreshold: hbarAmount("The threshold"),
    hbarDiscountPct: z.coerce
      .number<number>()
      .min(0, "The discount can't be negative")
      .max(20, "Over 20% off? Check the rate")
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Two decimal places at most"),
    /** Naira per HBAR. Ignored by the API while the market sync is on, so only needed with it off. Null: none set yet. */
    hbarPriceNgn: z.coerce
      .number<number>()
      .min(0, "The rate can't be negative")
      .max(1_000_000, "That rate is too high to be right")
      .refine((n) => Math.abs(n * 100 - Math.round(n * 100)) < 1e-6, "Two decimal places at most")
      .nullable(),
    hbarRateAutoSync: z.boolean(),
  })
  .refine((v) => v.hbarRateAutoSync || (v.hbarPriceNgn ?? 0) > 0, {
    path: ["hbarPriceNgn"],
    message: "Set the rate, or turn on Follow the market",
  });
export type TreasurySettingsInput = z.infer<typeof treasurySettingsSchema>;

/**
 * An HTS collection: the family's ID and whether its exclusives are sold, its
 * token (made by the API when it's created, so empty then; typed in only to
 * register one made elsewhere), then what players read about it. Empty fields
 * are left to the API.
 */
export const collectionSchema = z.object({
  /** The API's own rule for it. */
  family: z.string().trim().regex(/^[a-z][a-z0-9-]{0,30}$/, "Lowercase letters, numbers and dashes, starting with a letter, 31 at most"),
  purchasable: z.boolean(),
  tokenId: z
    .string()
    .trim()
    .refine((v) => v === "" || /^0\.0\.\d+$/.test(v), "The token's ID on Hedera, like 0.0.5162283"),
  name: z.string().trim().min(2, "Give it a name, like Skins").max(60, "60 characters at most"),
  recognisedBy: z.string().trim().max(120, "120 characters at most"),
  metadataUri: z
    .string()
    .trim()
    .max(300)
    .refine((v) => v === "" || /^(https:|ipfs:)\/\/\S+$/.test(v), "A link starting https:// or ipfs://"),
});
export type CollectionInput = z.infer<typeof collectionSchema>;
