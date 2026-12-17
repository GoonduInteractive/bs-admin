import { Banknote, Fuel, Gem, HandCoins } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { Panel } from "@/components/shared/panel";
import { StatCard } from "@/components/shared/stat-card";
import { getRevenueWallet, getTreasuryWallet } from "@/lib/api/finance";
import { getHederaSummary, getTreasuryAccount, hederaReady } from "@/lib/api/hedera";
import { formatCount, formatHbar, formatNairaCompact } from "@/lib/format";
import { requireHedera } from "@/lib/hedera/mode";
import { OperatorAlert } from "./operator-alert";
import { SampleBadge, SampleNote } from "./sample";
import { SettingsForm } from "./settings-form";

export const metadata: Metadata = { title: "Finance" };

/** Each wallet and its one job, in the doc's words. Testnet has its own accounts, and its Treasury wallet sends the prizes (the user, 2026-12-15). */
const WALLETS = [
  { name: "Treasury", holds: "NFTs only", purpose: "Holds all NFTs. No funds go into it: its account is exposed on the client side." },
  { name: "Operator", holds: "Operating funds, from Goondu", purpose: "Pays gas fees, minting and other on-chain costs. If it runs dry, minting and other transactions fail." },
  { name: "Revenue", holds: "Player payments", purpose: "Receives what players pay in both stores, through NOWPayments." },
  { name: "Payout", holds: "Prize funds", purpose: "Sends the HBAR prizes approved on Payouts. A prize can also be paid by hand." },
];

/** A wallet's card, which opens its tab. */
function WalletCard({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <Link href={href} className="rounded-xl transition-shadow hover:ring-2 hover:ring-foreground/15 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none">
      {children}
    </Link>
  );
}

/**
 * Finance's default tab: one card per wallet (the Treasury's NFTs, the
 * Operator's balance, what Revenue holds on NOWPayments) and one for the
 * HBAR prizes ready to approve on Payouts, the Operator's
 * low-balance alert, and the settings the API keeps for all of them. On
 * testnet, what the API doesn't send yet is a marked sample (`lib/api/finance.ts`).
 */
export default async function FinanceOverviewPage() {
  requireHedera();
  // The Hedera layout says why when the backend's Hedera service is off; nothing here to read.
  if (!(await hederaReady())) return null;
  const [treasury, { nfts }, revenue, summary] = await Promise.all([
    getTreasuryAccount(),
    getTreasuryWallet(),
    // Revenue reads the store's ledger as well as the Hedera service: if it fails, only its card says so.
    getRevenueWallet().catch(() => null),
    getHederaSummary().catch(() => null),
  ]);
  const ready = summary?.payoutsReady ?? null;
  const minted = nfts.rows.reduce((s, n) => s + n.minted, 0);
  const exclusives = nfts.rows.length;
  const families = new Set(nfts.rows.map((n) => n.family)).size;
  const low = treasury.balance < treasury.alertBelow;
  const stores = revenue ? [revenue.merch, revenue.gameStore] : [];
  const paidIn = stores.reduce((s, r) => s + r.totals.thisMonth, 0);
  const payments = stores.reduce((s, r) => s + r.totals.thisMonthCount, 0);
  const revenueSample = !!revenue?.balance?.sample || stores.some((r) => r.totalsSample);

  return (
    <>
      <OperatorAlert treasury={treasury} />
      {(nfts.sample || revenueSample) && (
        <SampleNote>
          Figures marked Sample are made up, to show what goes there: the API doesn&apos;t send them yet. Each tab says what&apos;s missing. Samples show on testnet
          only.
        </SampleNote>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <WalletCard href="/hedera/finance/treasury">
          <StatCard
            label={
              <>
                Treasury{nfts.sample && <SampleBadge className="ml-2" />}
              </>
            }
            icon={Gem}
            value={formatCount(minted)}
            footer={`NFTs minted, from ${formatCount(exclusives)} ${exclusives === 1 ? "exclusive" : "exclusives"} in ${formatCount(families)} ${families === 1 ? "family" : "families"}`}
          />
        </WalletCard>
        <WalletCard href="/hedera/finance/operator">
          <StatCard label="Operator" icon={Fuel} value={formatHbar(treasury.balance)} tone={low ? "danger" : "default"} footer={`Balance · warns below ${formatHbar(treasury.alertBelow)}`} />
        </WalletCard>
        <WalletCard href="/hedera/finance/revenue">
          <StatCard
            label={
              <>
                Revenue{revenueSample && <SampleBadge className="ml-2" />}
              </>
            }
            icon={Banknote}
            value={!revenue ? "—" : revenue.balance ? formatHbar(revenue.balance.value) : formatNairaCompact(paidIn)}
            footer={
              !revenue
                ? "Couldn't read the payments. Try again in a moment."
                : revenue.balance
                  ? `Held on NOWPayments · ${formatNairaCompact(paidIn)} from both stores this month`
                  : `Both stores, through NOWPayments this month · ${formatCount(payments)} ${payments === 1 ? "payment" : "payments"}`
            }
          />
        </WalletCard>
        <WalletCard href="/hedera/finance/payouts">
          <StatCard
            label="Payouts"
            icon={HandCoins}
            value={ready === null ? "—" : formatCount(ready)}
            tone={ready ? "warning" : "default"}
            footer={
              ready === null
                ? "Couldn't count the prizes. Try again in a moment."
                : `${ready === 1 ? "Prize" : "Prizes"} ready to approve · ${formatHbar(treasury.committed.awaitingApproval)} awaiting approval in all`
            }
          />
        </WalletCard>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="The wallets" description={
            treasury.network === "testnet"
              ? "As they are on mainnet. This is testnet, which has accounts of its own: prizes are sent from the Treasury's test wallet, in test HBAR."
              : "Separate wallets, one job each: exposed assets, operating spend and incoming revenue never share one."
          } className="lg:col-span-2 lg:self-start" bodyClassName="p-0 pb-2">
          <div className="overflow-x-auto px-5">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2.5 pr-3 text-left font-medium">Wallet</th>
                  <th className="px-3 py-2.5 text-left font-medium">Holds</th>
                  <th className="py-2.5 pl-3 text-left font-medium">Its job</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {WALLETS.map((w) => (
                  <tr key={w.name} className="align-top">
                    <td className="py-3 pr-3 font-medium whitespace-nowrap">
                      {w.name}
                    </td>
                    <td className="px-3 py-3 text-muted-foreground">{w.holds}</td>
                    <td className="py-3 pl-3">{w.purpose}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Panel>
        <SettingsForm
          settings={{
            alertBelow: treasury.alertBelow,
            identityThreshold: treasury.identityThreshold,
            hbarDiscountPct: treasury.hbarDiscountPct,
            hbarPriceNgn: treasury.hbarPriceNgn,
            hbarRateAutoSync: treasury.hbarRateAutoSync,
          }}
          rateUpdatedAt={treasury.hbarRateUpdatedAt}
        />
      </div>
    </>
  );
}
