import { ExternalLink } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { SectionHeader } from "@/components/shared/page-header";
import { Panel } from "@/components/shared/panel";
import { StatCard } from "@/components/shared/stat-card";
import { StatusBadge } from "@/components/shared/status-badge";
import { getTreasuryWallet } from "@/lib/api/finance";
import { hederaReady } from "@/lib/api/hedera";
import { formatCount, formatHbar } from "@/lib/format";
import { hashscanUrl } from "@/lib/hedera/links";
import { requireHedera } from "@/lib/hedera/mode";
import { SampleBadge, SampleNote } from "../sample";
import { NftTable } from "./nft-table";

export const metadata: Metadata = { title: "Treasury · Finance" };

/**
 * The Treasury wallet: NFTs only on mainnet (the doc). Testnet has accounts
 * of its own, where this one sends the prizes too, so its test HBAR shows
 * (the API names the accounts apart since 2026-12-11). Players pay through
 * NOWPayments, to Revenue. Every exclusive with its family's token, which items they are, and how many have
 * minted: the API has no NFT or serial list of its own, so this is worked out
 * from the catalogue, the collections and the open mint jobs
 * (`lib/hedera/finance.ts`). On the older single-account API its account is
 * a sample on testnet (`lib/api/finance.ts`).
 */
export default async function FinanceTreasuryPage() {
  requireHedera();
  if (!(await hederaReady())) return null;
  const { network, accountId, collections, nfts, hbar, sendsPrizes } = await getTreasuryWallet();
  const rows = nfts.rows;
  const minted = rows.reduce((s, n) => s + n.minted, 0);
  const failing = rows.reduce((s, n) => s + n.failed, 0);
  // Families with an exclusive and no token for it to mint into.
  const missing = [...new Set(rows.filter((n) => !n.tokenId).map((n) => n.familyName))];

  return (
    <>
      {nfts.sample && (
        <SampleNote>
          The game store has no exclusives yet, so the ones below and their figures are samples, to show what goes here. They go when the first real one is
          created.
        </SampleNote>
      )}

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatCard label="NFTs minted" value={formatCount(minted)} footer="Bought or claimed, all time" />
        <StatCard label="Exclusives" value={formatCount(rows.length)} footer={`${formatCount(rows.filter((n) => n.minted > 0).length)} with at least one minted`} />
        <StatCard
          label="Collections"
          value={formatCount(collections.length)}
          tone={missing.length || !collections.length ? "warning" : "default"}
          footer={missing.length ? `No token yet for ${missing.join(", ")}` : collections.length ? "One HTS token per family" : "An exclusive needs one to mint into"}
        />
        <StatCard
          label="Failed mints"
          value={formatCount(failing)}
          tone={failing ? "danger" : "default"}
          footer={
            failing ? (
              <Link href="/hedera/jobs" className="font-medium text-signal hover:underline">
                Retry them in Hedera jobs
              </Link>
            ) : (
              "Nothing waiting to mint again"
            )
          }
        />
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Panel title="Account" action={<StatusBadge label={network === "mainnet" ? "Mainnet" : "Testnet"} tone={network === "mainnet" ? "success" : "info"} />}>
          <dl className="grid gap-5 text-sm">
            <div>
              <dt className="text-xs text-muted-foreground">Treasury account</dt>
              <dd className="mt-0.5">
                {accountId ? (
                  <span className="inline-flex items-center gap-2 font-mono">
                    {accountId.value} {accountId.sample && <SampleBadge />}
                  </span>
                ) : (
                  <span className="text-muted-foreground">None yet</span>
                )}
              </dd>
              {!accountId?.value || accountId.sample ? (
                <dd className="mt-1 text-xs text-muted-foreground">
                  Not in this API yet: it runs one account, the Operator&apos;s. The dev API names the Treasury&apos;s own; production will once it&apos;s deployed.
                </dd>
              ) : null}
            </div>
            {hbar !== null ? (
              <div>
                <dt className="text-xs text-muted-foreground">Balance</dt>
                <dd className="mt-0.5 font-medium">{formatHbar(hbar)}</dd>
              </div>
            ) : null}
            <div>
              <dt className="text-xs text-muted-foreground">Holds</dt>
              <dd className="mt-0.5">
                {sendsPrizes
                  ? "On testnet, the NFTs and the test HBAR that prizes are sent from. On mainnet it holds NFTs only, and the Payout wallet sends the prizes."
                  : "NFTs only. Its account is public on the client side, so no funds go into it."}
              </dd>
            </div>
          </dl>
        </Panel>

        <Panel title="Tokens" description="Every exclusive of a family mints into that family's token." className="lg:col-span-2 lg:self-start" bodyClassName="p-0 pb-2">
          <div className="overflow-x-auto px-5">
            <table className="w-full text-sm">
              <thead className="text-muted-foreground">
                <tr className="border-b">
                  <th className="py-2.5 pr-3 text-left font-medium">Collection</th>
                  <th className="px-3 py-2.5 text-left font-medium">Token ID</th>
                  <th className="px-3 py-2.5 text-right font-medium">Exclusives</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Minted</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!collections.length && (
                  <tr>
                    <td colSpan={4} className="py-6 text-center text-muted-foreground">
                      No collections yet.{" "}
                      <Link href="/hedera/store/collections" className="font-medium text-signal hover:underline">
                        Create one on Game store
                      </Link>
                    </td>
                  </tr>
                )}
                {collections.map((c) => {
                  const inIt = rows.filter((n) => n.family === c.family);
                  return (
                    <tr key={c.family}>
                      <td className="py-2.5 pr-3 font-medium">
                        <span className="flex flex-wrap items-center gap-2">
                          {c.name}
                          {!c.purchasable && <StatusBadge label="Earned, not sold" tone="neutral" />}
                        </span>
                      </td>
                      <td className="px-3 py-2.5">
                        <a href={hashscanUrl(network, "token", c.tokenId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs text-signal hover:underline">
                          {c.tokenId}
                          <ExternalLink className="size-3" />
                        </a>
                      </td>
                      <td className="px-3 py-2.5 text-right tabular">{formatCount(inIt.length)}</td>
                      <td className="py-2.5 pl-3 text-right font-medium tabular">{formatCount(inIt.reduce((s, n) => s + n.minted, 0))}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </Panel>
      </div>

      <div className="flex flex-col gap-1">
        <SectionHeader title="NFTs" />
        <p className="text-sm text-muted-foreground">
          Minted is worked out: bought or claimed, less the mints still failing. The API doesn&apos;t send a mint count or the NFTs&apos; serial numbers yet.
        </p>
      </div>
      <NftTable rows={rows} network={network} sample={nfts.sample} />
    </>
  );
}
