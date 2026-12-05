"use client";

import { ExternalLink, Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Panel } from "@/components/shared/panel";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { formatCount } from "@/lib/format";
import { hashscanUrl } from "@/lib/hedera/links";
import { ASSET_COLLECTION } from "@/lib/labels";
import { collectionSchema, type CollectionInput } from "@/lib/schemas";
import { ASSET_FAMILIES, type AssetFamily, type CollectionSave, type HederaCollection, type HederaNetwork } from "@/types/hedera";
import { saveCollectionAction } from "../actions";

const GAME = "Beyond Service: Trial of the Gods";

type Errors = Partial<Record<keyof CollectionInput, string>>;

/**
 * Create a family's collection, or change what players read about it. Creating
 * is one step: the API makes the token on Hedera and registers it, so nobody
 * needs the SDK or a token ID (the backend dev, 2026-12-05). A token made
 * outside the admin can still be registered by its ID, behind "Use a token
 * that already exists"; the API checks it on Hedera before taking it.
 */
function CollectionDialog({
  family,
  existing,
  open,
  onOpenChange,
}: {
  family: AssetFamily;
  existing: HederaCollection | undefined;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const start = (): CollectionInput => ({
    family,
    tokenId: existing?.tokenId ?? "",
    name: existing?.name ?? ASSET_COLLECTION[family],
    recognisedBy: existing?.recognisedBy ?? GAME,
    metadataUri: existing?.metadataUri ?? "",
  });
  const [values, setValues] = useState<CollectionInput>(start);
  const [manual, setManual] = useState(false);
  const [errors, setErrors] = useState<Errors>({});
  const [failure, setFailure] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const how: CollectionSave = existing ? "update" : manual ? "register" : "create";
  const set = (key: keyof CollectionInput) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
    setFailure(null);
  };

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
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = collectionSchema.safeParse(values);
            if (!parsed.success) {
              setErrors(Object.fromEntries(parsed.error.issues.map((i) => [i.path[0], i.message])) as Errors);
              return;
            }
            run(async () => {
              const res = await saveCollectionAction(parsed.data, how);
              if ("error" in res) setFailure(res.error);
              else {
                toast.success(
                  how === "update"
                    ? `${parsed.data.name || ASSET_COLLECTION[family]} saved`
                    : `${ASSET_COLLECTION[family]} collection ${how === "create" ? "created" : "registered"}: ${res.tokenId}`,
                );
                onOpenChange(false);
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>
              {how === "update" ? "Edit" : how === "register" ? "Register" : "Create"} the {ASSET_COLLECTION[family]} collection
            </DialogTitle>
            <DialogDescription>
              {how === "update"
                ? "Its token is fixed. What you change here is what players read about it."
                : how === "register"
                  ? `For a ${family} token made outside the admin. The server checks it on Hedera before taking it, and it can't change afterwards.`
                  : `Makes the ${ASSET_COLLECTION[family]} token on Hedera and registers it, in one step. Every ${family} exclusive mints into it, and it can't change afterwards.`}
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
                {existing && <FieldDescription>Fixed: every {family} exclusive is minted into this token.</FieldDescription>}
                {errors.tokenId && <FieldError>{errors.tokenId}</FieldError>}
              </Field>
            )}
            <Field data-invalid={!!errors.name}>
              <FieldLabel htmlFor="collection-name">Name</FieldLabel>
              <Input id="collection-name" className="h-10" value={values.name} onChange={set("name")} aria-invalid={!!errors.name} />
              {errors.name && <FieldError>{errors.name}</FieldError>}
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
 * The HTS collections, one per family. The API refuses a new exclusive for a
 * family with none, so its row says so and offers to create it.
 */
export function CollectionsPanel({ collections, network }: { collections: HederaCollection[]; network: HederaNetwork }) {
  const [editing, setEditing] = useState<AssetFamily | null>(null);

  return (
    <Panel id="collections" title="Collections" description="One HTS token per family. Every exclusive of a family mints into its collection, and the token never changes." bodyClassName="p-0 pb-2">
      <ul className="divide-y px-5">
        {ASSET_FAMILIES.map((family) => {
          const c = collections.find((x) => x.family === family);
          return (
            <li key={family} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5">
              <div className="min-w-44 flex-1">
                <p className="flex items-center gap-2 font-medium">
                  {c?.name ?? ASSET_COLLECTION[family]}
                  {!c && <StatusBadge label="Not registered" tone="warning" />}
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  {c ? (c.recognisedBy ?? "Recognised by no game yet") : `Every ${family} exclusive mints here. Create it before adding one.`}
                </p>
              </div>
              {c && (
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
              )}
              <Button size="sm" variant={c ? "outline" : "default"} onClick={() => setEditing(family)}>
                {c ? "Edit" : "Create"}
              </Button>
              <CollectionDialog family={family} existing={c} open={editing === family} onOpenChange={(o) => setEditing(o ? family : null)} />
            </li>
          );
        })}
      </ul>
    </Panel>
  );
}
