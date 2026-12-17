"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { cn } from "@/lib/utils";

/** One tab: the layout segment it is (null for the section's own address), its label and where it goes. */
export type RouteTab = { segment: string | null; label: string; href: string };

/**
 * A section's tabs, each its own address (Finance, the Game store), so a tab
 * can be linked to and the back button moves between them. Rendered by the
 * section's layout: the segment under that layout is the open tab.
 */
export function RouteTabs({ label, tabs }: { label: string; tabs: readonly RouteTab[] }) {
  const current = useSelectedLayoutSegment();
  return (
    <nav aria-label={label} className="-mt-2 flex gap-1 overflow-x-auto border-b">
      {tabs.map((tab) => {
        const active = tab.segment === current;
        return (
          <Link
            key={tab.href}
            href={tab.href}
            aria-current={active ? "page" : undefined}
            className={cn(
              "relative shrink-0 rounded-t-md px-3 pt-1.5 pb-2.5 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none",
              "after:absolute after:inset-x-0 after:-bottom-px after:h-0.5 after:bg-foreground after:opacity-0 after:transition-opacity",
              active && "text-foreground after:opacity-100",
            )}
          >
            {tab.label}
          </Link>
        );
      })}
    </nav>
  );
}
