"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { ImageDropzone } from "@/components/shared/image-dropzone";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel, FieldTitle } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { StatusBadge } from "@/components/shared/status-badge";
import { formatCount, formatDate, formatHbar } from "@/lib/format";
import { assetIdFor, estimateHbar, familyLabel, formatPrice, seasonSpan, seasonStatus } from "@/lib/hedera/catalogue";
import { toLagosInput } from "@/lib/lagos-time";
import { ASSET_RARITY, SEASON_STATUS } from "@/lib/labels";
import { storeItemSchema, type StoreItemInput } from "@/lib/schemas";
import { EXCLUSIVE_RARITIES, PRICE_CURRENCIES, type HbarRate, type HederaCollection, type HederaSeason, type SeasonRef, type StoreItem } from "@/types/hedera";
import { saveStoreItemAction } from "../actions";
import { SeasonSelect } from "./season-select";

const ACCESS = [
  { value: "sale", title: "Sold in the game store", body: "For HBAR on the website, priced in naira or dollars." },
  { value: "free", title: "Free on wallet link", body: "Every player who links a Hedera wallet can claim one." },
] as const;

const CURRENCY: Record<StoreItemInput["priceCurrency"], string> = { NGN: "Naira (₦)", USD: "US dollars ($)" };

/** A new one starts in the first family that's sold. */
function toInput(i: StoreItem | undefined, collections: HederaCollection[]): StoreItemInput {
  const first = collections.find((c) => c.purchasable) ?? collections[0];
  return {
    name: i?.name ?? "",
    // Empty: the ID follows from the name. Only a new item's is typed.
    assetId: "",
    description: i?.description ?? "",
    family: i?.family ?? first?.family ?? "",
    rarity: i?.rarity ?? "epic",
    image: i?.image ?? "",
    imageAlt: i?.imageAlt ?? "",
    access: i?.access ?? (first && !first.purchasable ? "earned" : "sale"),
    priceAmount: i?.price?.amount ?? 0,
    priceCurrency: i?.price?.currency ?? "NGN",
    limited: !!i?.supply,
    // Kept for switching Limited on again; ignored while it's off.
    editionSize: i?.supply?.total ?? 500,
    saleStartsAt: toLagosInput(i?.saleStartsAt ?? undefined),
    saleEndsAt: toLagosInput(i?.saleEndsAt ?? undefined),
    published: i?.published ?? false,
    seasonId: i?.season?.id ?? "",
  };
}

export function StoreItemForm({
  item,
  rate,
  collections,
  seasons,
}: {
  item?: StoreItem;
  rate: HbarRate | null;
  collections: HederaCollection[];
  /** Null: the API has no seasons yet. */
  seasons: HederaSeason[] | null;
}) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const form = useForm<StoreItemInput>({ resolver: zodResolver(storeItemSchema), defaultValues: toInput(item, collections) });
  const { errors } = form.formState;
  const [name, assetIdTyped, family, access, priceAmount, priceCurrency, limited, published, seasonId] = useWatch({
    control: form.control,
    name: ["name", "assetId", "family", "access", "priceAmount", "priceCurrency", "limited", "published", "seasonId"],
  });
  const earned = access === "earned";
  const amount = Number(priceAmount) || 0;
  const fromName = name.trim() && family ? assetIdFor(family, name) : `bs-${family || "…"}-…`;
  const assetId = item?.id ?? (assetIdTyped.trim() || fromName);
  // Seasons made from this form's list, on hand before the page's own list catches up.
  const [made, setMade] = useState<HederaSeason[]>([]);
  const season: SeasonRef | null = seasonId ? ([...made, ...(seasons ?? [])].find((s) => s.id === seasonId) ?? (item?.season?.id === seasonId ? item.season : null)) : null;
  const seasonEnd = season ? formatDate(season.endsAt) : null;
  const sold = item?.sold ?? 0;
  const estimate = amount > 0 && rate ? estimateHbar({ amount, currency: priceCurrency }, rate) : null;
  const collection = collections.find((c) => c.family === family);
  const nameOf = (f: string) => collections.find((c) => c.family === f)?.name ?? (item?.family === f ? item.familyName : f && familyLabel(f));
  // Its own family stays on show even with its collection gone from the list.
  const families = [...collections.map((c) => c.family), ...(item && !collections.some((c) => c.family === item.family) ? [item.family] : [])];
  // The API fixes these: free or for sale at creation, the edition size once it has been on the store.
  const accessLocked = !!item;
  const supplyLocked = !!item?.publishedAt;
  // As the API rules (2026-12-11): fixed once it has been on the store AS PART OF a season. One that
  // sold in no season can still join one.
  const seasonLocked = !!item?.publishedAt && !!item?.season;

  const onSubmit = form.handleSubmit((values) =>
    start(async () => {
      // The API refuses a new exclusive for a family with no collection; say why here, before the round trip.
      if (!item && !collections.some((c) => c.family === values.family)) {
        toast.error("Create its family's collection first, in the Game store's Collections tab.");
        return;
      }
      const res = await saveStoreItemAction(item?.id ?? null, values);
      if (res?.error) toast.error(res.error);
    }),
  );

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 lg:grid-cols-3">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <Panel title="Details">
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input id="name" className="h-10" placeholder="Kaira: Nightveil" aria-invalid={!!errors.name} {...form.register("name")} />
              <FieldDescription>As players see it in the store and in the game&apos;s inventory.</FieldDescription>
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.assetId}>
              <FieldLabel htmlFor="assetId">Game item ID</FieldLabel>
              {item ? (
                <p className="flex h-10 items-center rounded-lg border bg-muted px-3 font-mono text-sm text-muted-foreground">{item.id}</p>
              ) : (
                <Input id="assetId" className="h-10 font-mono" placeholder={fromName} aria-invalid={!!errors.assetId} {...form.register("assetId")} />
              )}
              <FieldDescription>
                {item
                  ? "Fixed: the game and the NFT know it by this."
                  : "The ID the game knows this item by, exactly as the game has it, so the game unlocks the right thing. Empty: the one shown, from the name. It can't change once added."}
              </FieldDescription>
              <FieldError errors={[errors.assetId]} />
            </Field>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="description">Description</FieldLabel>
              <Textarea id="description" rows={3} aria-invalid={!!errors.description} {...form.register("description")} />
              <FieldDescription>One or two lines. Say what it is, never what it might be worth.</FieldDescription>
              <FieldError errors={[errors.description]} />
            </Field>
            <div className="grid gap-4 sm:grid-cols-2">
              <Field data-invalid={!!errors.family}>
                <FieldLabel htmlFor="family">Family</FieldLabel>
                <Controller
                  control={form.control}
                  name="family"
                  render={({ field }) => (
                    <Select
                      value={field.value}
                      onValueChange={(v) => {
                        field.onChange(v);
                        // Whether it's earned is its family's: a collection that isn't sold has no price and no free claim.
                        const sold = collections.find((c) => c.family === v)?.purchasable ?? true;
                        if (!sold) form.setValue("access", "earned", { shouldValidate: form.formState.isSubmitted });
                        else if (form.getValues("access") === "earned") form.setValue("access", "sale", { shouldValidate: form.formState.isSubmitted });
                      }}
                      disabled={!!item || !families.length}
                    >
                      <SelectTrigger id="family" className="w-full data-[size=default]:h-10" aria-invalid={!!errors.family}>
                        <SelectValue>{(v: StoreItemInput["family"]) => nameOf(v) || "No collections yet"}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {families.map((f) => (
                          <SelectItem key={f} value={f}>
                            {nameOf(f)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldDescription>
                  {item
                    ? "Fixed: it was minted into this family's collection."
                    : family
                      ? `Mints into the ${nameOf(family)} collection. Can't change later.`
                      : "Create a collection first, in the Game store's Collections tab."}
                </FieldDescription>
                <FieldError errors={[errors.family]} />
              </Field>
              <Field data-invalid={!!errors.rarity}>
                <FieldLabel htmlFor="rarity">Rarity</FieldLabel>
                <Controller
                  control={form.control}
                  name="rarity"
                  render={({ field }) => (
                    <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
                      <SelectTrigger id="rarity" className="w-full data-[size=default]:h-10" aria-invalid={!!errors.rarity}>
                        <SelectValue>{(v: StoreItemInput["rarity"]) => ASSET_RARITY[v].label}</SelectValue>
                      </SelectTrigger>
                      <SelectContent>
                        {EXCLUSIVE_RARITIES.map((r) => (
                          <SelectItem key={r} value={r}>
                            {ASSET_RARITY[r].label}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  )}
                />
                <FieldError errors={[errors.rarity]} />
              </Field>
            </div>
          </FieldGroup>
        </Panel>

        <Panel
          title="Season"
          description={earned ? "Is it for a game season? Players filter their exclusives by it." : "Is it part of a game season? Then it's on the store only while the season runs."}
        >
          <Field>
            <FieldLabel htmlFor="seasonId">Season</FieldLabel>
            <Controller
              control={form.control}
              name="seasonId"
              render={({ field }) => (
                <SeasonSelect
                  id="seasonId"
                  value={field.value}
                  onChange={field.onChange}
                  onMade={(s) => setMade((m) => [s, ...m])}
                  seasons={seasons}
                  current={item?.season ?? null}
                  disabled={seasonLocked}
                />
              )}
            />
            {season ? (
              <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-sm">
                <span className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs text-muted-foreground">{season.gameSeasonId}</span>
                <span>{seasonSpan(season)}</span>
                <StatusBadge {...SEASON_STATUS[seasonStatus(season)]} />
              </p>
            ) : null}
            <FieldDescription>
              {seasons === null
                ? "Seasons are waiting on the API: nothing to pick from yet."
                : seasonLocked
                  ? `Fixed: it has been on the store as part of ${item?.season?.name}.`
                  : season
                    ? earned
                      ? "It shows this season's name to the players who earned it."
                      : "Players filter the store and their exclusives by it. Its sale opens on the season's first day and closes when the season ends."
                    : `No season${earned ? "" : ": it sells inside its own sale window"}. Pick New season at the bottom of the list to add one.`}
            </FieldDescription>
          </Field>
        </Panel>

        <Panel title={earned ? "Supply" : "Price and supply"}>
          <FieldGroup>
            {earned ? (
              <p className="rounded-lg border bg-paper px-3 py-2.5 text-sm text-muted-foreground">
                <span className="font-medium text-foreground">Earned in the game.</span> {nameOf(family)} aren&apos;t sold: the game awards one to a player, who then
                claims it on the website. It has no price, and never shows on the store.
              </p>
            ) : (
              <Controller
                control={form.control}
                name="access"
                render={({ field }) => (
                  <RadioGroup value={field.value} onValueChange={field.onChange} disabled={accessLocked} className="grid gap-2 sm:grid-cols-2">
                    {ACCESS.map((a) => (
                      <FieldLabel key={a.value} htmlFor={`access-${a.value}`} className="rounded-lg border has-data-checked:border-primary has-data-checked:bg-paper">
                        <Field orientation="horizontal" className="p-3">
                          <RadioGroupItem value={a.value} id={`access-${a.value}`} />
                          <FieldContent>
                            <FieldTitle>{a.title}</FieldTitle>
                            <FieldDescription>{a.body}</FieldDescription>
                          </FieldContent>
                        </Field>
                      </FieldLabel>
                    ))}
                  </RadioGroup>
                )}
              />
            )}
            {accessLocked && !earned && <FieldDescription className="-mt-2">Fixed when the item was added. For the other kind, add a new item.</FieldDescription>}
            {access === "sale" && (
              <div className="grid gap-4 sm:grid-cols-2">
                <Field data-invalid={!!errors.priceAmount}>
                  <FieldLabel htmlFor="priceAmount">Price</FieldLabel>
                  <Input
                    id="priceAmount"
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="any"
                    className="h-10 tabular"
                    aria-invalid={!!errors.priceAmount}
                    {...form.register("priceAmount")}
                  />
                  <FieldDescription>
                    {estimate !== null
                      ? `${formatPrice({ amount, currency: priceCurrency })} is about ${formatHbar(estimate)} at today's rate. Players pay through NOWPayments, which asks for the exact amount.`
                      : "Players pay in HBAR through NOWPayments, which asks for the exact amount."}
                  </FieldDescription>
                  <FieldError errors={[errors.priceAmount]} />
                </Field>
                <Field>
                  <FieldLabel htmlFor="priceCurrency">Currency</FieldLabel>
                  <Controller
                    control={form.control}
                    name="priceCurrency"
                    render={({ field }) => (
                      <Select value={field.value} onValueChange={(v) => field.onChange(v)}>
                        <SelectTrigger id="priceCurrency" className="w-full data-[size=default]:h-10">
                          <SelectValue>{(v: StoreItemInput["priceCurrency"]) => CURRENCY[v]}</SelectValue>
                        </SelectTrigger>
                        <SelectContent>
                          {PRICE_CURRENCIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {CURRENCY[c]}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                </Field>
              </div>
            )}
            <Field data-invalid={!!errors.editionSize && limited}>
              <div className="flex items-center justify-between gap-3">
                <FieldLabel htmlFor="editionSize">Supply</FieldLabel>
                <span className="flex items-center gap-2">
                  <Controller
                    control={form.control}
                    name="limited"
                    render={({ field }) => <Switch id="limited" size="sm" checked={field.value} onCheckedChange={field.onChange} disabled={supplyLocked} />}
                  />
                  <FieldLabel htmlFor="limited" className="text-xs font-normal text-muted-foreground">
                    Limited edition
                  </FieldLabel>
                </span>
              </div>
              {limited ? (
                <Input
                  id="editionSize"
                  type="number"
                  inputMode="numeric"
                  min={Math.max(1, sold)}
                  step={1}
                  readOnly={supplyLocked}
                  className="h-10 tabular read-only:bg-muted read-only:text-muted-foreground"
                  aria-invalid={!!errors.editionSize}
                  {...form.register("editionSize")}
                />
              ) : (
                <p className="flex h-10 items-center rounded-lg border border-dashed px-3 text-sm text-muted-foreground">
                  {earned ? "Unlimited: everyone awarded it can claim one." : season ? "Unlimited until the season ends." : "Unlimited: it never sells out."}
                </p>
              )}
              <FieldDescription>
                {supplyLocked
                  ? `Fixed: ${earned ? "it has been published" : "it has been on the store, and players bought on that number"}.${sold ? ` ${formatCount(sold)} have gone to players.` : ""}`
                  : earned
                    ? limited
                      ? "How many will ever exist. It's fixed once published."
                      : "Turn Limited edition on to set a fixed number."
                  : limited
                    ? season
                      ? `How many will ever exist: first come, first served, until they run out or the season ends on ${seasonEnd}. Fixed once it has been on the store.`
                      : "How many will ever exist. It's fixed once the item has been on the store: players buy on that number."
                    : season
                      ? `Unlimited while the season runs; none are left after it ends on ${seasonEnd}. Turn Limited edition on to cap it.`
                      : "Turn Limited edition on to set a fixed number."}
              </FieldDescription>
              {limited && <FieldError errors={[errors.editionSize]} />}
            </Field>
          </FieldGroup>
        </Panel>

        {earned ? null : season ? (
          <Panel title={access === "free" ? "Claim window" : "Sale window"} description="The season's dates rule it, Lagos time (WAT).">
            <dl className="grid gap-4 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-xs text-muted-foreground">Opens</dt>
                <dd className="mt-1">{formatDate(season.startsAt)}, 00:00 · the season&apos;s first day, once published</dd>
              </div>
              <div>
                <dt className="text-xs text-muted-foreground">Closes</dt>
                <dd className="mt-1">{formatDate(season.endsAt)}, 23:59 · when {season.name} ends</dd>
              </div>
            </dl>
            <p className="mt-3 text-xs text-muted-foreground">To move them, change the season&apos;s dates in the Game store&apos;s Seasons tab: everything in it follows.</p>
          </Panel>
        ) : (
        <Panel title={access === "free" ? "Claim window" : "Sale window"} description="Lagos time (WAT). Leave both empty to keep it on the store for as long as it's published.">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.saleStartsAt}>
              <FieldLabel htmlFor="saleStartsAt">Opens</FieldLabel>
              <Input id="saleStartsAt" type="datetime-local" className="h-10" {...form.register("saleStartsAt")} />
              <FieldDescription>Empty: as soon as it&apos;s published.</FieldDescription>
            </Field>
            <Field data-invalid={!!errors.saleEndsAt}>
              <FieldLabel htmlFor="saleEndsAt">Closes</FieldLabel>
              <Input id="saleEndsAt" type="datetime-local" className="h-10" aria-invalid={!!errors.saleEndsAt} {...form.register("saleEndsAt")} />
              <FieldDescription>The store counts down to it, as a limited-time sale.</FieldDescription>
              <FieldError errors={[errors.saleEndsAt]} />
            </Field>
          </div>
        </Panel>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Picture">
          <Controller
            control={form.control}
            name="image"
            render={({ field }) => (
              <ImageDropzone value={field.value} onChange={field.onChange} invalid={!!errors.image} aspect="aspect-[4/5]" fit="object-cover" />
            )}
          />
          <FieldError className="mt-2" errors={[errors.image]} />
          <Field data-invalid={!!errors.imageAlt} className="mt-4">
            <FieldLabel htmlFor="imageAlt">Picture description</FieldLabel>
            <Input id="imageAlt" className="h-10" placeholder="Kaira in the Nightveil skin" aria-invalid={!!errors.imageAlt} {...form.register("imageAlt")} />
            <FieldError errors={[errors.imageAlt]} />
          </Field>
        </Panel>

        <Panel title="On chain">
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Asset ID (the game item ID)</dt>
              <dd className="mt-0.5 font-mono break-all">{assetId}</dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Collection</dt>
              <dd className="mt-0.5">
                {nameOf(family) || "None yet"}
                {collection ? (
                  <span className="ml-1.5 font-mono text-muted-foreground">{collection.tokenId}</span>
                ) : (
                  <span className="mt-0.5 block text-xs text-amber-ink">
                    Not created yet. Create it in the Game store&apos;s{" "}
                    <Link href="/hedera/store/collections" className="underline underline-offset-2">
                      Collections tab
                    </Link>
                    : the store won&apos;t take this item until it exists.
                  </span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-xs text-muted-foreground">Recognised by</dt>
              <dd className="mt-0.5">{item?.games.length ? item.games.join(", ") : (collection?.recognisedBy ?? "No game yet")}</dd>
            </div>
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            The asset ID stays the same for good, so a future Goondu game can recognise the same NFT. Who owns each one is public on Hedera.
          </p>
        </Panel>

        <Panel title="Visibility">
          <Field orientation="horizontal">
            <Controller control={form.control} name="published" render={({ field }) => <Switch id="published" checked={field.value} onCheckedChange={field.onChange} />} />
            <FieldContent>
              <FieldLabel htmlFor="published" className="font-normal">
                Published
              </FieldLabel>
              <FieldDescription>
                {published
                  ? earned
                    ? "Players the game awarded it to can claim it. Unpublishing stops that; players who have it keep it."
                    : "On the store inside its window. Unpublishing takes it off; players who have it keep it."
                  : item?.publishedAt
                    ? `${earned ? "Can't be claimed" : "Off the store"}. Players who have it keep it.`
                    : "A draft: only admins see it."}
              </FieldDescription>
            </FieldContent>
          </Field>
        </Panel>

        <div className="flex flex-col gap-2">
          <Button type="submit" size="xl" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            {item ? "Save item" : "Add item"}
          </Button>
          <Button type="button" variant="outline" size="xl" className="bg-card" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}
