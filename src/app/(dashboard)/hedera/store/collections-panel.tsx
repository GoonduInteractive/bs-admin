"use client";

import { ExternalLink, Layers, Loader2, Plus } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/shared/panel";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldContent, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatCount } from "@/lib/format";
import { slugOf } from "@/lib/hedera/catalogue";
import { hashscanUrl } from "@/lib/hedera/links";
import { collectionSchema, type CollectionInput } from "@/lib/schemas";
import type { CollectionSave, HederaCollection, HederaNetwork } from "@/types/hedera";
import { saveCollectionAction } from "../actions";

const GAME = "Beyond Service: Trial of the Gods";

type Errors = Partial<Record<keyof CollectionInput, string>>;

/**
 * Make a new family with its collection, or change what players read about
 * one. Creating is one step: the API makes the token on Hedera and registers
 * it, so nobody needs the SDK or a token ID (the backend dev, 2026-12-05). A
 * token made outside the admin can still be registered by its ID, behind "Use
 * a token that already exists"; the API checks it on Hedera before taking it.
 *
 * The family's ID is the admin's to choose since 2026-12-15 (the list was
 * fixed before), and goes into every asset ID in it. Left empty, it's the
 * name's. A collection that isn't sold holds what players earn: trophies.
 */
function CollectionDialog({
  existing,
  taken,
  open,
  onOpenChange,
}: {
  /** None: a new one. */
  existing?: HederaCollection;
  /** The collections there already: a family has one. */
  taken: HederaCollection[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const start = (): CollectionInput => ({
    family: existing?.family ?? "",
    purchasable: existing?.purchasable ?? true,
    tokenId: existing?.tokenId ?? "",
    name: existing?.name ?? "",
    recognisedBy: existing?.recognisedBy ?? GAME,
    metadataUri: existing?.metadataUri ?? "",
  });
  const [values, setValues] = useState<CollectionInput>(start);
  const [manual, setManual] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const how: CollectionSave = existing ? "update" : manual ? "register" : "create";
  const family = values.family.trim() || slugOf(values.name);
  const change = (patch: Partial<CollectionInput>) => {
    setValues((v) => ({ ...v, ...patch }));
    setErrors((x) => ({ ...x, ...Object.fromEntries(Object.keys(patch).map((k) => [k, undefined])) }));
    setFailure(null);
  };
  const set = (key: "family" | "tokenId" | "name" | "recognisedBy" | "metadataUri") => (e: React.ChangeEvent<HTMLInputElement>) =>
    change({ [key]: e.target.value });

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) {
          setValues(start());
          setManual(false);
          setErrors({});
          setFailure(null);
        }
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = collectionSchema.safeParse({ ...values, family });
            if (!parsed.success) {
              const found = Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])) as Errors;
              // No name yet: its own message says enough, the ID follows from it.
              setErrors(found.name && !values.family.trim() ? { ...found, family: undefined } : found);
              return;
            }
            const same = !existing && taken.find((c) => c.family === parsed.data.family);
            if (same) {
              setErrors({ family: `${same.name} has this ID already: a family has one collection` });
              return;
            }
            run(async () => {
              const res = await saveCollectionAction(parsed.data, how);
              if ("error" in res) setFailure(res.error);
              else {
                toast.success(how === "update" ? `${parsed.data.name} saved` : `${parsed.data.name} collection ${how === "create" ? "created" : "registered"}: ${res.tokenId}`);
                onOpenChange(false);
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{existing ? `Edit the ${existing.name} collection` : how === "register" ? "Register a collection" : "New collection"}</DialogTitle>
            <DialogDescription>
              {how === "update"
                ? "Its family and token are fixed. The rest is what players read about it, and whether its exclusives are sold."
                : how === "register"
                  ? "For a token made outside the admin. The server checks it on Hedera before taking it, and it can't change afterwards."
                  : "Makes a new family and its token on Hedera, in one step. Every exclusive of the family mints into that token, and neither can change afterwards."}
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            {how !== "create" && (
              <Field data-invalid={!!errors.tokenId}>
                <FieldLabel htmlFor="collection-token">Token ID</FieldLabel>
                <Input
                  id="collection-token"
                  className="h-10 font-mono"
                  placeholder="0.0.5162283"
                  value={values.tokenId}
                  onChange={set("tokenId")}
                  disabled={!!existing}
                  autoFocus={manual}
                  aria-invalid={!!errors.tokenId}
                />
                {existing && <FieldDescription>Fixed: every exclusive of the family is minted into this token.</FieldDescription>}
                {errors.tokenId && <FieldError>{errors.tokenId}</FieldError>}
              </Field>
            )}
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="collection-name">Name</FieldLabel>
              <Input id="collection-name" className="h-10" placeholder="Trophies" value={values.name} onChange={set("name")} aria-invalid={!!errors.name} />
              {errors.name ? <FieldError>{errors.name}</FieldError> : <FieldDescription>What players filter the store and their exclusives by.</FieldDescription>}
            </Field>
            <Field data-invalid={!!errors.family}>
              <FieldLabel htmlFor="collection-family">Family ID</FieldLabel>
              <Input
                id="collection-family"
                className="h-10 font-mono"
                placeholder={slugOf(values.name) || "trophy"}
                value={values.family}
                onChange={set("family")}
                disabled={!!existing}
                autoCapitalize="none"
                spellCheck={false}
                aria-invalid={!!errors.family}
              />
              {errors.family ? (
                <FieldError>{errors.family}</FieldError>
              ) : (
                <FieldDescription>
                  {existing ? "Fixed." : "Short and singular: trophy, not trophies."} It starts every asset ID: <span className="font-mono">bs-{family || "trophy"}-…</span>
                </FieldDescription>
              )}
            </Field>
            <Field orientation="horizontal">
              <Switch id="collection-purchasable" checked={values.purchasable} onCheckedChange={(purchasable) => change({ purchasable })} />
              <FieldContent>
                <FieldLabel htmlFor="collection-purchasable" className="font-normal">
                  Sold in the game store
                </FieldLabel>
                <FieldDescription>
                  {values.purchasable
                    ? "Its exclusives have a price, or are free on wallet link. Turn off for ones players earn, like trophies."
                    : "Its exclusives are earned: the game awards them, and players claim them on the website. They can't have a price or be free to everyone."}
                </FieldDescription>
              </FieldContent>
            </Field>
            <Field data-invalid={!!errors.recognisedBy}>
              <FieldLabel htmlFor="collection-game">Recognised by</FieldLabel>
              <Input id="collection-game" className="h-10" value={values.recognisedBy} onChange={set("recognisedBy")} aria-invalid={!!errors.recognisedBy} />
              <FieldDescription>The game that reads these NFTs, as the website prints it.</FieldDescription>
              {errors.recognisedBy && <FieldError>{errors.recognisedBy}</FieldError>}
            </Field>
            <Field data-invalid={!!errors.metadataUri}>
              <FieldLabel htmlFor="collection-metadata">Metadata link (optional)</FieldLabel>
              <Input
                id="collection-metadata"
                className="h-10"
                placeholder="ipfs://…"
                value={values.metadataUri}
                onChange={set("metadataUri")}
                aria-invalid={!!errors.metadataUri}
              />
              {errors.metadataUri && <FieldError>{errors.metadataUri}</FieldError>}
            </Field>
          </FieldGroup>
          {!existing && (
            <button
              type="button"
              className="-mt-1 self-start text-xs text-muted-foreground underline underline-offset-2 hover:text-foreground"
              onClick={() => {
                setManual((m) => !m);
                setErrors({});
                setFailure(null);
              }}
            >
              {manual ? "Create the token here instead" : "Use a token that already exists"}
            </button>
          )}
          {failure && <p className="rounded-lg bg-flare-soft px-3 py-2 text-sm text-flare">{failure}</p>}
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {how === "update" ? "Save" : how === "register" ? "Register" : pending ? "Creating on Hedera…" : "Create collection"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/**
 * The HTS collections, one per family. A family starts with its collection,
 * so this is where an admin adds one: the API refuses an exclusive without it.
 */
export function CollectionsPanel({ collections, network }: { collections: HederaCollection[]; network: HederaNetwork }) {
  /** The family being edited, or the new one. */
  const [open, setOpen] = useState<{ family: string | null } | null>(null);

  return (
    <Panel
      id="collections"
      title="Collections"
      description="One HTS token per family. Every exclusive of a family mints into its collection, and the token never changes."
      action={
        <Button size="sm" onClick={() => setOpen({ family: null })}>
          <Plus />
          New collection
        </Button>
      }
      bodyClassName="p-0 pb-2"
    >
      {collections.length ? (
        <ul className="divide-y px-5">
          {collections.map((c) => (
            <li key={c.family} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5">
              <div className="min-w-44 flex-1">
                <p className="flex flex-wrap items-center gap-2 font-medium">
                  {c.name}
                  <span className="rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground">{c.family}</span>
                  {!c.purchasable && <StatusBadge label="Earned, not sold" tone="neutral" />}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">{c.recognisedBy ?? "Recognised by no game yet"}</p>
              </div>
              <div className="flex items-center gap-6 text-sm">
                <a href={hashscanUrl(network, "token", c.tokenId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono hover:underline">
                  {c.tokenId}
                  <ExternalLink className="size-3" />
                </a>
                {c.items !== null && (
                  <span className="text-muted-foreground tabular">
                    {formatCount(c.items)} {c.items === 1 ? "exclusive" : "exclusives"}
                  </span>
                )}
              </div>
              <Button size="sm" variant="outline" onClick={() => setOpen({ family: c.family })}>
                Edit
              </Button>
              <CollectionDialog existing={c} taken={collections} open={open?.family === c.family} onOpenChange={(o) => setOpen(o ? { family: c.family } : null)} />
            </li>
          ))}
        </ul>
      ) : (
        <div className="flex flex-col items-center gap-1 px-5 py-10 text-center">
          <Layers className="mb-1 size-5 text-muted-foreground" aria-hidden />
          <p className="font-medium">No collections yet</p>
          <p className="max-w-sm text-sm text-muted-foreground">Create one for each family, like Skins, before adding its exclusives.</p>
        </div>
      )}
      <CollectionDialog taken={collections} open={open !== null && open.family === null} onOpenChange={(o) => setOpen(o ? { family: null } : null)} />
    </Panel>
  );
}
