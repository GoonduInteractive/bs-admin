import { PageHeader } from "@/components/shared/page-header";
import { requireHedera } from "@/lib/hedera/mode";
import { FinanceTabs } from "./finance-tabs";

/**
 * FINANCE, which was Treasury (Glory's "Goondu Wallet Structure & Finance
 * Section", 2026-12-05). Goondu runs separate wallets with one job each, and
 * each gets a tab, since they hold different things and need different
 * columns: Overview (the default), Treasury (NFTs only), Operator (funded by
 * Goondu; pays fees and minting) and Revenue (player payments, on
 * NOWPayments), and Payouts, the HBAR prizes to approve or pay by hand (moved
 * in from its own page, Glory, 2026-12-08).
 *
 * Nothing here reads data: the Hedera layout above may be standing in with
 * "isn't set up yet", and this renders beside it.
 */
export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  requireHedera();
  return (
    <>
      <PageHeader title="Finance" description="Goondu's wallets, one job each: the Treasury holds the NFTs, the Operator pays the network, Revenue takes player payments, and prizes are paid out from Payouts." />
      <FinanceTabs />
      {children}
    </>
  );
}
