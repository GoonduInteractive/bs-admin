"use client";

import { Plus } from "lucide-react";
import { useState } from "react";
import { Select, SelectContent, SelectItem, SelectSeparator, SelectTrigger, SelectValue } from "@/components/ui/select";
import { seasonSpan, seasonStatus } from "@/lib/hedera/catalogue";
import type { HederaSeason, SeasonRef } from "@/types/hedera";
import { SeasonDialog } from "./season-dialog";

/** The select's own values for "no season" and "make one": an empty string isn't one. */
const NONE = "none";
const NEW = "new-season";

/**
 * A season from the admin's list, or none; newest first, as the list is, each
 * with its season ID and dates. An ended season can't be picked (nothing in it
 * could sell), except the one the item is already in. NEW SEASON, at the
 * bottom, makes one without leaving the form (the team, 2026-12-08, left it to
 * us: a list that starts empty needs a way to add to it right there) and picks
 * it. `current` keeps the item's own season on show even if it has dropped off
 * the list. Disabled while the API has no seasons (`null`).
 */
export function SeasonSelect({
  id,
  value,
  onChange,
  onMade,
  seasons,
  current,
  disabled = false,
}: {
  id: string;
  /** "": none. */
  value: string;
  onChange: (value: string) => void;
  /** A season made from the list, for a form that shows its dates before the page's list has it. */
  onMade?: (season: HederaSeason) => void;
  seasons: HederaSeason[] | null;
  current: SeasonRef | null;
  /** Fixed: the item has been on the store. */
  disabled?: boolean;
}) {
  const [adding, setAdding] = useState(false);
  // Made here: on show at once, before the page's own list catches up.
  const [made, setMade] = useState<HederaSeason[]>([]);
  const options: SeasonRef[] = [...made.filter((m) => !seasons?.some((s) => s.id === m.id)), ...(seasons ?? [])];
  if (current && !options.some((s) => s.id === current.id)) options.push(current);
  const name = (v: string) => options.find((s) => s.id === v)?.name ?? "No season";

  return (
    <>
      <Select
        value={value || NONE}
        onValueChange={(v) => {
          if (v === NEW) return setAdding(true);
          onChange(v === NONE || v === null ? "" : String(v));
        }}
        disabled={seasons === null || disabled}
      >
        <SelectTrigger id={id} className="w-full data-[size=default]:h-10">
          <SelectValue>{(v: string) => name(v)}</SelectValue>
        </SelectTrigger>
        <SelectContent>
          <SelectItem value={NONE}>No season</SelectItem>
          {options.map((s) => {
            const ended = seasonStatus(s) === "ended";
            return (
              <SelectItem key={s.id} value={s.id} disabled={ended && s.id !== current?.id}>
                {s.name}
                <span className="text-xs text-muted-foreground">
                  {s.gameSeasonId} · {seasonSpan(s)}
                  {ended ? " · ended" : ""}
                </span>
              </SelectItem>
            );
          })}
          <SelectSeparator />
          <SelectItem value={NEW}>
            <Plus />
            New season
          </SelectItem>
        </SelectContent>
      </Select>
      <SeasonDialog
        existing={null}
        open={adding}
        onOpenChange={setAdding}
        onSaved={(s) => {
          setMade((m) => [s, ...m]);
          onMade?.(s);
          onChange(s.id);
        }}
      />
    </>
  );
}
