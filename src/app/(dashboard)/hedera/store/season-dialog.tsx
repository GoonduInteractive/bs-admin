"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { toLagosDate } from "@/lib/lagos-time";
import { seasonSchema, type SeasonInput } from "@/lib/schemas";
import type { HederaSeason } from "@/types/hedera";
import { saveSeasonAction } from "../actions";

type Errors = Partial<Record<keyof SeasonInput, string>>;

const blank = (s: HederaSeason | null): SeasonInput => ({
  name: s?.name ?? "",
  gameSeasonId: s?.gameSeasonId ?? "",
  startsOn: toLagosDate(s?.startsAt),
  endsOn: toLagosDate(s?.endsAt),
});

/**
 * Add a season, or change one: the website's mirror of a game season that has
 * Hedera exclusives (the team, 2026-12-08). The admin types the game's own
 * name and season ID, so the two match without one being read from the other,
 * and its first and last days: its items are on the store only between them.
 * The Seasons tab opens it, and so does the item and bundle forms' season
 * list, so a season can be made without leaving a half-filled form.
 */
export function SeasonDialog({
  existing,
  open,
  onOpenChange,
  onSaved,
}: {
  existing: HederaSeason | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSaved?: (season: HederaSeason) => void;
}) {
  const [values, setValues] = useState<SeasonInput>(() => blank(existing));
  const [errors, setErrors] = useState<Errors>({});
  // The API's refusal (a name or season ID another season has), shown in the dialog rather than behind it.
  const [refused, setRefused] = useState<string | null>(null);
  const [pending, run] = useTransition();
  const set = (key: keyof SeasonInput) => (e: React.ChangeEvent<HTMLInputElement>) => {
    setValues((v) => ({ ...v, [key]: e.target.value }));
    setErrors((x) => ({ ...x, [key]: undefined }));
    setRefused(null);
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) {
          setValues(blank(existing));
          setErrors({});
          setRefused(null);
        }
      }}
    >
      <DialogContent>
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            // Opened from an item's or a bundle's form: React carries a submit up through the portal, and it isn't theirs.
            e.stopPropagation();
            const parsed = seasonSchema.safeParse(values);
            if (!parsed.success) {
              const next: Errors = {};
              for (const issue of parsed.error.issues) next[issue.path[0] as keyof SeasonInput] ??= issue.message;
              setErrors(next);
              return;
            }
            run(async () => {
              const res = await saveSeasonAction(existing?.id ?? null, parsed.data);
              if ("error" in res) {
                setRefused(res.error);
                return;
              }
              toast.success(existing ? `${res.season.name} saved` : `${res.season.name} added`);
              onSaved?.(res.season);
              onOpenChange(false);
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>{existing ? `Edit ${existing.name}` : "Add a season"}</DialogTitle>
            <DialogDescription>
              {existing
                ? "Everything in it follows its name and dates, on the store too."
                : "Mirror a game season that has Hedera exclusives: the same name and season ID the game gives it. Its items are on the store only between its dates."}
            </DialogDescription>
          </DialogHeader>

          <Field data-invalid={!!errors.name}>
            <FieldLabel htmlFor="season-name">Name</FieldLabel>
            <Input id="season-name" className="h-10" placeholder="Christmas 2026" value={values.name} aria-invalid={!!errors.name} onChange={set("name")} />
            {errors.name ? <FieldError>{errors.name}</FieldError> : <FieldDescription>As the game names it. Players filter by it.</FieldDescription>}
          </Field>

          <Field data-invalid={!!errors.gameSeasonId}>
            <FieldLabel htmlFor="season-game-id">Season ID</FieldLabel>
            <Input
              id="season-game-id"
              className="h-10 font-mono read-only:bg-muted read-only:text-muted-foreground"
              placeholder="XMAS26"
              value={values.gameSeasonId}
              readOnly={!!existing}
              aria-invalid={!!errors.gameSeasonId}
              onChange={set("gameSeasonId")}
            />
            {errors.gameSeasonId ? (
              <FieldError>{errors.gameSeasonId}</FieldError>
            ) : (
              <FieldDescription>
                {existing
                  ? "Fixed once the season is made."
                  : "The game's ID for this season, exactly as the game has it. It's what ties the two together, and it can't be changed later."}
              </FieldDescription>
            )}
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field data-invalid={!!errors.startsOn}>
              <FieldLabel htmlFor="season-starts">First day</FieldLabel>
              <Input id="season-starts" type="date" className="h-10" value={values.startsOn} aria-invalid={!!errors.startsOn} onChange={set("startsOn")} />
              {errors.startsOn && <FieldError>{errors.startsOn}</FieldError>}
            </Field>
            <Field data-invalid={!!errors.endsOn}>
              <FieldLabel htmlFor="season-ends">Last day</FieldLabel>
              <Input id="season-ends" type="date" className="h-10" value={values.endsOn} aria-invalid={!!errors.endsOn} onChange={set("endsOn")} />
              {errors.endsOn && <FieldError>{errors.endsOn}</FieldError>}
            </Field>
          </div>
          <FieldDescription className="-mt-2">
            Lagos time, from 00:00 on the first day to 23:59 on the last. When it ends, nothing in it sells any more, limited or not.
          </FieldDescription>

          {refused && <FieldError>{refused}</FieldError>}

          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              {existing ? "Save season" : "Add season"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
