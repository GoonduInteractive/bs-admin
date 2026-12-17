import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { getOperatorWallet } from "@/lib/api/finance";
import { hederaReady } from "@/lib/api/hedera";
import { formatHbar } from "@/lib/format";
import { prizeWalletName } from "@/lib/hedera/finance";
import { hashscanUrl } from "@/lib/hedera/links";
import { requireHedera } from "@/lib/hedera/mode";
import { MovementsTable } from "../movements-table";
import { OperatorAlert } from "../operator-alert";
import { SampleBadge, SampleNote } from "../sample";

export const metadata: Metadata = { title: "Operator · Finance" };

/**
 * The Operator wallet (the doc): Goondu funds it, and every on-chain cost
 * comes out of it, gas and minting included. Its balance, the top-ups and the
 * fees, from the API's `operator` block (the one account, on the older
 * single-account API, which then sends the prizes too). Game store sales go
 * through NOWPayments, to Revenue. On testnet with no top-ups or fees yet,
 * sample ones show what goes here (`lib/api/finance.ts`).
 */
export default async function FinanceOperatorPage() {
  requireHedera();
  if (!(await hederaReady())) return null;
  const { treasury, movements, toppedUp, toppedUpSample, fees } = await getOperatorWallet();
  const low = treasury.balance < treasury.alertBelow;

  return (
    <>
      <OperatorAlert treasury={treasury} />

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard
          label="Balance"
          value={formatHbar(treasury.balance)}
          tone={low ? "danger" : "default"}
          footer={
            <>
              Warns below {formatHbar(treasury.alertBelow)} ·{" "}
              <Link href="/hedera/finance" className="font-medium text-signal hover:underline">
                change it
              </Link>
            </>
          }
        />
        <StatCard
          label={
            <>
              Topped up this month{toppedUpSample && <SampleBadge className="ml-2" />}
            </>
          }
          value={formatHbar(toppedUp)}
          footer="From Goondu's funding wallet"
        />
        <StatCard
          label={
            <>
              Fees this month{movements.sample && <SampleBadge className="ml-2" />}
            </>
          }
          value={formatHbar(fees)}
          footer="Gas and minting, rolled up per day"
        />
      </div>

      <Panel
        title="Account"
        action={<StatusBadge label={treasury.network === "mainnet" ? "Mainnet" : "Testnet"} tone={treasury.network === "mainnet" ? "success" : "info"} />}
      >
        <dl className="grid gap-5 text-sm sm:grid-cols-2 xl:grid-cols-4">
          <div>
            <dt className="text-xs text-muted-foreground">Operator account</dt>
            <dd className="mt-0.5">
              <a href={hashscanUrl(treasury.network, "account", treasury.accountId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono hover:underline">
                {treasury.accountId}
                <ExternalLink className="size-3" />
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Keys</dt>
            <dd className="mt-0.5">In KMS, held by the Hedera service. Nobody signs from this admin.</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Topping up</dt>
            <dd className="mt-0.5">From Goondu&apos;s funding wallet, by whoever holds it. Each one shows below as a top-up.</dd>
          </div>
          <div>
            <dt className="text-xs text-muted-foreground">Sales and prizes</dt>
            <dd className="mt-0.5">
              Game store sales go to{" "}
              <Link href="/hedera/finance/revenue" className="font-medium text-signal hover:underline">
                Revenue
              </Link>
              . HBAR prizes are sent from {treasury.prizes.wallet === "Operator" ? "this account" : `the ${prizeWalletName(treasury)}`} or paid by hand, on{" "}
              <Link href="/hedera/finance/payouts" className="font-medium text-signal hover:underline">
                Payouts
              </Link>
              .
            </dd>
          </div>
        </dl>
      </Panel>

      <SectionHeader title="Top-ups and fees" />
      {movements.sample && (
        <SampleNote>
          This account has no top-ups or fees yet, so these rows are samples, to show what goes here. They go when the first real one comes in.
        </SampleNote>
      )}
      <MovementsTable
        rows={movements.rows}
        sample={movements.sample}
        network={treasury.network}
        kinds={["topUp", "fees"]}
        exportName="operator-top-ups-and-fees"
        exportTitle="Operator wallet: top-ups and fees"
        empty={{ title: "Nothing yet", description: "Top-ups from Goondu and the network's fees show up here." }}
      />
    </>
  );
}
