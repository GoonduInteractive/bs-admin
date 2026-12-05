"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { getCurrentAdmin } from "@/lib/api/auth";
import { failureMessage } from "@/lib/api/client";
import {
  actOnJob,
  approvePayout,
  createCollection,
  holdPayout,
  payPayoutManually,
  registerCollection,
  rejectPayout,
  releasePayout,
  retryPayout,
  reviewPayoutIdentity,
  saveStoreItem,
  saveTreasurySettings,
  setStoreItemPublished,
  updateCollection,
} from "@/lib/api/hedera";
import { HEDERA_ON } from "@/lib/hedera/mode";
import { fromLagosInput } from "@/lib/lagos-time";
import {
  collectionSchema,
  holdPayoutSchema,
  manualPayoutSchema,
  rejectIdentitySchema,
  storeItemSchema,
  treasurySettingsSchema,
  type CollectionInput,
  type ManualPayoutInput,
  type StoreItemInput,
  type TreasurySettingsInput,
} from "@/lib/schemas";
import type { CollectionSave } from "@/types/hedera";

/**
 * The Hedera screens' writes. Each checks the section is on and an admin is
 * signed in, validates again on the server, and names the admin on the
 * record: every payout needs an approver on file (the doc: "a record for tax").
 */

type Result = { ok: true } | { error: string };

async function who(): Promise<string> {
  if (!HEDERA_ON) throw new Error("The Hedera screens are off.");
  const admin = await getCurrentAdmin();
  if (!admin) redirect("/login");
  return admin.name;
}

/** Every Hedera page reads the same state, and the layout's badges and notices too. */
function refresh() {
  revalidatePath("/hedera", "layout");
  revalidatePath("/", "layout");
}

async function run(fallback: string, fn: (by: string) => Promise<unknown>): Promise<Result> {
  try {
    await fn(await who());
  } catch (e) {
    return { error: failureMessage(e, fallback) };
  }
  refresh();
  return { ok: true };
}

const id = z.string().min(1).max(120);

/* ---- The game store catalogue ----------------------------------------- */

export async function saveStoreItemAction(assetId: string | null, input: StoreItemInput): Promise<{ error: string } | undefined> {
  const parsed = storeItemSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the form" };
  const v = parsed.data;
  let saved: string;
  try {
    await who();
    const item = await saveStoreItem(assetId, {
      name: v.name,
      description: v.description,
      family: v.family,
      rarity: v.rarity,
      image: v.image,
      imageAlt: v.imageAlt,
      access: v.access,
      price: v.access === "sale" ? { amount: v.priceAmount, currency: v.priceCurrency } : null,
      editionSize: v.limited ? v.editionSize : null,
      saleStartsAt: v.saleStartsAt ? fromLagosInput(v.saleStartsAt) : null,
      saleEndsAt: v.saleEndsAt ? fromLagosInput(v.saleEndsAt) : null,
      published: v.published,
    });
    saved = item.id;
  } catch (e) {
    return { error: failureMessage(e, "Couldn't save the item") };
  }
  refresh();
  redirect(`/hedera/store?saved=${encodeURIComponent(saved)}`);
}

export async function setStoreItemPublishedAction(assetId: string, published: boolean): Promise<Result> {
  if (!id.safeParse(assetId).success) return { error: "Unknown item" };
  return run(published ? "Couldn't publish it" : "Couldn't unpublish it", () => setStoreItemPublished(assetId, published));
}

/**
 * Creates a family's collection on Hedera (the default), registers a token
 * made elsewhere, or changes what players read about one. The token is fixed
 * from the first two on. Answers the token's ID, for the confirmation.
 */
export async function saveCollectionAction(input: CollectionInput, how: CollectionSave): Promise<{ ok: true; tokenId: string } | { error: string }> {
  const parsed = collectionSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the collection" };
  if (how === "register" && !parsed.data.tokenId) return { error: "Enter the token's ID on Hedera, like 0.0.5162283" };
  const save = { create: createCollection, register: registerCollection, update: updateCollection }[how];
  if (!save) return { error: "Unknown change" };
  let tokenId = "";
  const res = await run(
    { create: "Couldn't create the collection", register: "Couldn't register the collection", update: "Couldn't save the collection" }[how],
    async () => {
      tokenId = (await save(parsed.data)).tokenId;
    },
  );
  return "error" in res ? res : { ok: true, tokenId };
}

/* ---- Payouts ---------------------------------------------------------- */

export async function verifyIdentityAction(payoutId: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  return run("Couldn't verify the identity check", (by) => reviewPayoutIdentity(payoutId, "verified", by));
}

export async function rejectIdentityAction(payoutId: string, note: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  const parsed = rejectIdentitySchema.safeParse({ note });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Say what to fix" };
  return run("Couldn't reject the identity check", (by) => reviewPayoutIdentity(payoutId, "rejected", by, parsed.data.note));
}

export async function approvePayoutAction(payoutId: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  return run("Couldn't approve the payout", (by) => approvePayout(payoutId, by));
}

export async function holdPayoutAction(payoutId: string, reason: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  const parsed = holdPayoutSchema.safeParse({ reason });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Say why" };
  return run("Couldn't put the payout on hold", (by) => holdPayout(payoutId, parsed.data.reason, by));
}

export async function payPayoutManuallyAction(payoutId: string, input: ManualPayoutInput): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  const parsed = manualPayoutSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the transfer" };
  return run("Couldn't record the payout", (by) => payPayoutManually(payoutId, parsed.data, by));
}

export async function releasePayoutAction(payoutId: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  return run("Couldn't release the hold", () => releasePayout(payoutId));
}

/** Turned down for good: nothing will be sent. The reason goes on the record (live only). */
export async function rejectPayoutAction(payoutId: string, reason: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  const parsed = holdPayoutSchema.safeParse({ reason });
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Say why" };
  return run("Couldn't reject the payout", () => rejectPayout(payoutId, parsed.data.reason));
}

/** A failed payout, sent again (live only; the mock retries from Hedera jobs). */
export async function retryPayoutAction(payoutId: string): Promise<Result> {
  if (!id.safeParse(payoutId).success) return { error: "Unknown payout" };
  return run("Couldn't retry the payout", () => retryPayout(payoutId));
}

/* ---- Jobs ------------------------------------------------------------- */

const jobActionName = z.enum(["retry", "recheck", "refund", "accept"]);

export async function actOnJobAction(jobId: string, action: z.infer<typeof jobActionName>): Promise<Result> {
  if (!id.safeParse(jobId).success || !jobActionName.safeParse(action).success) return { error: "Unknown job or action" };
  return run("Couldn't start it", (by) => actOnJob(jobId, action, by));
}

/* ---- The treasury ----------------------------------------------------- */

export async function saveTreasurySettingsAction(input: TreasurySettingsInput): Promise<Result> {
  const parsed = treasurySettingsSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the amounts" };
  return run("Couldn't save the settings", () => saveTreasurySettings(parsed.data));
}
