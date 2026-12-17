"use client";

import { CalendarRange, Plus } from "lucide-react";
import { useState } from "react";
import { EmptyState } from "@/components/shared/empty-state";
import { Panel } from "@/components/shared/panel";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { formatCount } from "@/lib/format";
import { seasonSpan, seasonStatus } from "@/lib/hedera/catalogue";
import { SEASON_STATUS } from "@/lib/labels";
import type { HederaSeason, StoreBundle, StoreItem } from "@/types/hedera";
import { SeasonDialog } from "./season-dialog";

/**
 * The seasons (the team, 2026-12-08): game seasons that have Hedera
 * exclusives, mirrored here by name and season ID, with their dates. One list,
 * newest first, that every item and bundle picks from. What's in a season is
 * on the store only while it runs. No delete: the API has no such route. Live,
 * until the API has seasons (`null`), it says so.
 */
export function SeasonsPanel({ seasons, items, bundles }: { seasons: HederaSeason[] | null; items: StoreItem[]; bundles: StoreBundle[] }) {
  const [editing, setEditing] = useState<HederaSeason | "new" | null>(null);
  const inSeason = <T extends { season: { id: string } | null }>(id: string, list: T[]) => list.filter((x) => x.season?.id === id);

  return (
    <Panel
      id="seasons"
      title="Seasons"
      description="Game seasons that have Hedera exclusives, under the game's own name and season ID. What's in a season is on the store only between its dates."
      action={
        seasons && (
          <Button size="sm" variant="outline" onClick={() => setEditing("new")}>
            <Plus />
            Add season
          </Button>
        )
      }
      bodyClassName="p-0 pb-2"
    >
      {seasons === null ? (
        <EmptyState
          icon={CalendarRange}
          title="Waiting on the API"
          description="Seasons aren't in this API yet. Once they are, add them here and put items and bundles in them."
        />
      ) : seasons.length === 0 ? (
        <EmptyState
          icon={CalendarRange}
          title="No seasons yet"
          description="When a game season has Hedera exclusives, add it here with the game's own name and season ID."
          action={
            <Button size="sm" onClick={() => setEditing("new")}>
              <Plus />
              Add season
            </Button>
          }
        />
      ) : (
        <ul className="divide-y px-5">
          {seasons.map((s) => {
            const nItems = inSeason(s.id, items).length;
            const nBundles = inSeason(s.id, bundles).length;
            return (
              <li key={s.id} className="flex flex-wrap items-center gap-x-6 gap-y-2 py-3.5">
                <div className="min-w-56 flex-1">
                  <p className="font-medium">
                    {s.name}
                    <span className="ml-2 rounded-sm bg-muted px-1.5 py-0.5 font-mono text-xs font-normal text-muted-foreground">{s.gameSeasonId}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">{seasonSpan(s)}</p>
                </div>
                <StatusBadge {...SEASON_STATUS[seasonStatus(s)]} />
                <span className="min-w-28 text-sm text-muted-foreground tabular">
                  {formatCount(nItems)} {nItems === 1 ? "item" : "items"}
                  {nBundles ? ` · ${formatCount(nBundles)} ${nBundles === 1 ? "bundle" : "bundles"}` : ""}
                </span>
                <Button size="sm" variant="outline" onClick={() => setEditing(s)}>
                  Edit
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <SeasonDialog
        key={editing === "new" ? "new" : (editing?.id ?? "none")}
        existing={editing === "new" ? null : editing}
        open={editing !== null}
        onOpenChange={(o) => !o && setEditing(null)}
      />
    </Panel>
  );
}
