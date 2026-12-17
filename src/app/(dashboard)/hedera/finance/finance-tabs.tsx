import { RouteTabs } from "@/components/shared/route-tabs";

/** One tab per wallet; Overview is the section's own address. Payouts: the HBAR prizes, sent from here or paid by hand. */
const TABS = [
  { segment: null, label: "Overview", href: "/hedera/finance" },
  { segment: "treasury", label: "Treasury", href: "/hedera/finance/treasury" },
  { segment: "operator", label: "Operator", href: "/hedera/finance/operator" },
  { segment: "revenue", label: "Revenue", href: "/hedera/finance/revenue" },
  { segment: "payouts", label: "Payouts", href: "/hedera/finance/payouts" },
] as const;

/**
 * Finance's tabs. Each is its own address, so a tab can be linked to (the
 * bell's low-balance notice opens Operator) and the back button moves
 * between them.
 */
export function FinanceTabs() {
  return <RouteTabs label="Finance" tabs={TABS} />;
}
