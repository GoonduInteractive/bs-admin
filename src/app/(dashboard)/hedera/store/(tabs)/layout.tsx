import { PageHeader } from "@/components/shared/page-header";
import { RouteTabs } from "@/components/shared/route-tabs";
import { requireHedera } from "@/lib/hedera/mode";

const TABS = [
  { segment: null, label: "Items", href: "/hedera/store" },
  { segment: "bundles", label: "Bundles", href: "/hedera/store/bundles" },
  { segment: "seasons", label: "Seasons", href: "/hedera/store/seasons" },
  { segment: "collections", label: "Collections", href: "/hedera/store/collections" },
] as const;

/**
 * The Game store, in tabs (the user, 2026-12-08: as one page it ran too long):
 * Items, the default, with the store's figures; Bundles; the Seasons players
 * filter by; and the Collections each family mints into. Each tab is its own
 * address. Adding or editing an item or a bundle is a page of its own, outside
 * this group, with a back link to its tab.
 *
 * Nothing here reads data: the Hedera layout above may be standing in with
 * "isn't set up yet", and this renders beside it.
 */
export default function GameStoreLayout({ children }: { children: React.ReactNode }) {
  requireHedera();
  return (
    <>
      <PageHeader
        title="Game store"
        description="Hedera exclusives for the game store. They're cosmetic: none gives an advantage in a match. Ownership is public on Hedera."
      />
      <RouteTabs label="Game store" tabs={TABS} />
      {children}
    </>
  );
}
