"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { ImageDropzone } from "@/components/shared/image-dropzone";
import { Panel } from "@/components/shared/panel";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { formatDate, formatHbar } from "@/lib/format";
import { bundleIdFor, bundleWorth, estimateHbar, formatPrice, seasonSpan, storeItemState } from "@/lib/hedera/catalogue";
import { toLagosInput } from "@/lib/lagos-time";
import { ASSET_RARITY, STORE_ITEM_STATE } from "@/lib/labels";
import { bundleSchema, type BundleInput } from "@/lib/schemas";
import { cn } from "@/lib/utils";
import { PRICE_CURRENCIES, type HbarRate, type HederaSeason, type SeasonRef, type StoreBundle, type StoreItem } from "@/types/hedera";
import { saveBundleAction } from "../actions";
import { ItemArt } from "./item-art";
import { SeasonSelect } from "./season-select";

const CURRENCY: Record<BundleInput["priceCurrency"], string> = { NGN: "Naira (₦)", USD: "US dollars ($)" };

function toInput(b?: StoreBundle): BundleInput {
  return {
    name: b?.name ?? "",
    description: b?.description ?? "",
    seasonId: b?.season?.id ?? "",
    assetIds: b?.assetIds ?? [],
    priceAmount: b?.price.amount ?? 0,
    priceCurrency: b?.price.currency ?? "NGN",
    image: b?.image ?? "",
    imageAlt: b?.imageAlt ?? "",
    saleEndsAt: toLagosInput(b?.saleEndsAt ?? undefined),
    published: b?.published ?? false,
  };
}

/**
 * A bundle (Glory, 2026-12-08): a name, the items in it, a price of its own.
 * Only items for sale can go in (a free one is already free). What's in it is
 * fixed once it has been on the store, since players bought it as it was. No
 * frame draws this: it is the item form's anatomy.
 */
export function BundleForm({
  bundle,
  items,
  seasons,
  rate,
}: {
  bundle?: StoreBundle;
  /** The whole catalogue: the ones for sale are offered. */
  items: StoreItem[];
  seasons: HederaSeason[] | null;
  rate: HbarRate | null;
}) {
  const router = useRouter();
  const [saving, start] = useTransition();
  const form = useForm<BundleInput>({ resolver: zodResolver(bundleSchema), defaultValues: toInput(bundle) });
  const { errors } = form.formState;
  const [name, assetIds, priceAmount, priceCurrency, published, seasonId] = useWatch({
    control: form.control,
    name: ["name", "assetIds", "priceAmount", "priceCurrency", "published", "seasonId"],
  });
  // Seasons made from this form's list, on hand before the page's own list catches up.
  const [made, setMade] = useState<HederaSeason[]>([]);
  const season: SeasonRef | null = seasonId ? ([...made, ...(seasons ?? [])].find((s) => s.id === seasonId) ?? (bundle?.season?.id === seasonId ? bundle.season : null)) : null;
  const forSale = items.filter((i) => i.access === "sale");
  const chosen = assetIds.flatMap((id) => items.find((i) => i.id === id) ?? []);
  const worth = chosen.length ? bundleWorth(priceCurrency, chosen) : null;
  const amount = Number(priceAmount) || 0;
  const estimate = amount > 0 && rate ? estimateHbar({ amount, currency: priceCurrency }, rate) : null;
  const locked = !!bundle?.publishedAt;
  // As the API rules (2026-12-11): the season is fixed once it has been on the store in one.
  const seasonLocked = locked && !!bundle?.season;
  const offLive = chosen.filter((i) => storeItemState(i) !== "live");

  const onSubmit = form.handleSubmit((values) =>
    start(async () => {
      const res = await saveBundleAction(bundle?.id ?? null, values);
      if (res?.error) toast.error(res.error);
    }),
  );

  const worthNote = () => {
    if (!chosen.length) return "Pick the items first: what they cost one by one shows here.";
    if (!worth) return "Its items are priced in more than one currency, so they can't be added up against it.";
    const saving = worth.amount - amount;
    if (amount <= 0) return `One by one they come to ${formatPrice(worth)}.`;
    if (saving <= 0) return `One by one they come to ${formatPrice(worth)}: at this price the bundle saves players nothing.`;
    return `One by one they come to ${formatPrice(worth)}: the bundle saves players ${formatPrice({ amount: saving, currency: worth.currency })} (${Math.round((saving / worth.amount) * 100)}%).`;
  };

  return (
    <form onSubmit={onSubmit} noValidate className="grid gap-4 lg:grid-cols-3">
      <div className="flex flex-col gap-4 lg:col-span-2">
        <Panel title="Details">
          <FieldGroup>
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="name">Name</FieldLabel>
              <Input id="name" className="h-10" placeholder="Christmas Pack 2026" aria-invalid={!!errors.name} {...form.register("name")} />
              <FieldDescription>As players see it in the store.</FieldDescription>
              <FieldError errors={[errors.name]} />
            </Field>
            <Field data-invalid={!!errors.description}>
              <FieldLabel htmlFor="description">Description</FieldLabel>
              <Textarea id="description" rows={2} aria-invalid={!!errors.description} {...form.register("description")} />
              <FieldDescription>Optional. One line on what&apos;s in it.</FieldDescription>
              <FieldError errors={[errors.description]} />
            </Field>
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
                    current={bundle?.season ?? null}
                    // Players bought it as part of its season: fixed once it has been on the store in one.
                    disabled={seasonLocked}
                  />
                )}
              />
              <FieldDescription>
                {seasons === null
                  ? "Seasons are waiting on the API: nothing to pick from yet."
                  : seasonLocked
                    ? `Fixed: it has been on the store as part of ${bundle?.season?.name}.`
                    : season
                      ? `${season.gameSeasonId} · ${seasonSpan(season)}. On the store only while the season runs; players filtering by it find the bundle.`
                      : "No season: it sells inside its own sale window."}
              </FieldDescription>
            </Field>
          </FieldGroup>
        </Panel>

        <Panel
          title="Items in it"
          description={
            locked
              ? "Fixed: it has been on the store, and players bought it with these items. For other items, make a new bundle."
              : "Two at least, from the items for sale. Each is still sold on its own too."
          }
          bodyClassName="p-0 pb-2"
        >
          <Controller
            control={form.control}
            name="assetIds"
            render={({ field }) => (
              <ul className="divide-y px-5">
                {forSale.map((i) => {
                  const checked = field.value.includes(i.id);
                  const state = storeItemState(i);
                  return (
                    <li key={i.id}>
                      <label className={cn("flex items-center gap-3 py-3", locked ? "cursor-default" : "cursor-pointer")}>
                        <Checkbox
                          checked={checked}
                          disabled={locked}
                          aria-label={i.name}
                          onCheckedChange={(on) => field.onChange(on ? [...field.value, i.id] : field.value.filter((x) => x !== i.id))}
                        />
                        <ItemArt src={i.image} alt="" />
                        <span className="min-w-0 flex-1">
                          <span className="block font-medium">{i.name}</span>
                          <span className="block text-xs text-muted-foreground">
                            {i.familyName} · {ASSET_RARITY[i.rarity].label}
                            {i.season ? ` · ${i.season.name}` : ""}
                          </span>
                        </span>
                        <span className="hidden text-sm tabular sm:block">{i.price ? formatPrice(i.price) : ""}</span>
                        <StatusBadge {...STORE_ITEM_STATE[state]} />
                      </label>
                    </li>
                  );
                })}
              </ul>
            )}
          />
          <FieldError className="px-5 pt-1 pb-2" errors={[errors.assetIds]} />
          {offLive.length > 0 && (
            <p className="mx-5 mt-1 mb-2 rounded-lg bg-amber-soft px-3 py-2 text-xs text-amber-ink">
              {offLive.map((i) => i.name).join(", ")} {offLive.length === 1 ? "isn't" : "aren't"} on the store right now. The bundle can only be sold
              while every item in it is.
            </p>
          )}
        </Panel>

        <Panel title="Price">
          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.priceAmount}>
              <FieldLabel htmlFor="priceAmount">Bundle price</FieldLabel>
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
                  ? `About ${formatHbar(estimate)} at today's rate. Players pay through NOWPayments, which asks for the exact amount.`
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
                      <SelectValue>{(v: BundleInput["priceCurrency"]) => CURRENCY[v]}</SelectValue>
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
          <p className="mt-4 text-sm text-muted-foreground">{worthNote()}</p>
        </Panel>

        {season ? (
          <Panel title="Sale window" description="The season's dates rule it, Lagos time (WAT).">
            <p className="text-sm">
              {formatDate(season.startsAt)}, 00:00 to {formatDate(season.endsAt)}, 23:59: on the store while {season.name} runs, once published.
            </p>
            <p className="mt-3 text-xs text-muted-foreground">To move them, change the season&apos;s dates in the Game store&apos;s Seasons tab.</p>
          </Panel>
        ) : (
          <Panel title="Sale window" description="Lagos time (WAT). Empty: on the store for as long as it's published.">
            <Field data-invalid={!!errors.saleEndsAt} className="sm:max-w-[calc(50%-0.5rem)]">
              <FieldLabel htmlFor="saleEndsAt">Closes</FieldLabel>
              <Input id="saleEndsAt" type="datetime-local" className="h-10" {...form.register("saleEndsAt")} />
              <FieldDescription>The store shows it on sale until then, like a limited-time item.</FieldDescription>
            </Field>
          </Panel>
        )}
      </div>

      <div className="flex flex-col gap-4">
        <Panel title="Picture" description="Optional. The store shows a bundle as a stack of cards: this picture on top, its items behind. Without one, the first item is on top.">
          <Controller
            control={form.control}
            name="image"
            render={({ field }) => <ImageDropzone value={field.value} onChange={field.onChange} aspect="aspect-[4/5]" fit="object-cover" />}
          />
          <Field data-invalid={!!errors.imageAlt} className="mt-4">
            <FieldLabel htmlFor="imageAlt">Picture description</FieldLabel>
            <Input id="imageAlt" className="h-10" placeholder="Soma, Kaira and Omalicha in their Christmas exclusives" aria-invalid={!!errors.imageAlt} {...form.register("imageAlt")} />
            <FieldDescription>Read out for the picture, or for the items&apos; pictures when there&apos;s none.</FieldDescription>
            <FieldError errors={[errors.imageAlt]} />
          </Field>
        </Panel>

        <Panel title="On the store">
          <dl className="grid gap-3 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Bundle ID</dt>
              <dd className="mt-0.5 font-mono break-all">{bundle?.id ?? (name.trim() ? bundleIdFor(name) : "bundle-…")}</dd>
            </div>
            {bundle && (
              <div>
                <dt className="text-xs text-muted-foreground">Bought</dt>
                <dd className="mt-0.5 tabular">{bundle.sold}</dd>
              </div>
            )}
          </dl>
          <p className="mt-4 text-xs leading-relaxed text-muted-foreground">
            A player who already owns any of its items can&apos;t buy it: they buy the others on their own.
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
                  ? "On the store while every item in it is. Unpublishing takes it off; players who bought it keep its items."
                  : bundle?.publishedAt
                    ? "Off the store. Players who bought it keep its items."
                    : "A draft: only admins see it."}
              </FieldDescription>
            </FieldContent>
          </Field>
        </Panel>

        <div className="flex flex-col gap-2">
          <Button type="submit" size="xl" disabled={saving}>
            {saving && <Loader2 className="animate-spin" />}
            {bundle ? "Save bundle" : "Add bundle"}
          </Button>
          <Button type="button" variant="outline" size="xl" className="bg-card" onClick={() => router.back()}>
            Cancel
          </Button>
        </div>
      </div>
    </form>
  );
}
