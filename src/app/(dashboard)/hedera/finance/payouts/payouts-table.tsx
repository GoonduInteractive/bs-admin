"use client";

import { ExternalLink, HandCoins, Loader2, ShieldCheck, Wallet } from "lucide-react";
import Link from "next/link";
import { useState, useTransition, type ReactNode } from "react";
import { toast } from "sonner";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { DataTable, type Column, type Filter } from "@/components/shared/data-table";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetFooter, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { formatDate, formatDateTime, formatHbar } from "@/lib/format";
import { hashscanUrl } from "@/lib/hedera/links";
import { ID_TYPE, IDENTITY_STATUS, PAYOUT_STATUS } from "@/lib/labels";
import { ordinal } from "@/lib/tournaments";
import type { HederaNetwork, IdentityStatus, PrizePayout } from "@/types/hedera";
import {
  approvePayoutAction,
  holdPayoutAction,
  rejectIdentityAction,
  rejectPayoutAction,
  releasePayoutAction,
  retryPayoutAction,
  verifyIdentityAction,
} from "../../actions";
import { ReasonDialog } from "../../reason-dialog";
import { IdPictures } from "./id-pictures";
import { ManualPayoutDialog } from "./manual-payout-dialog";

export type PayoutRow = PrizePayout & { identityStatus: IdentityStatus; blocker: string | null };

/**
 * What this build can do beyond approve, hold and release. Live: reject a
 * payout for good, and retry a failed one here (the API's routes). Both:
 * record one paid by hand (live through `/paid-by-hand` since 2026-12-10).
 */
export type PayoutAbilities = { rejectAndRetry: boolean; payByHand: boolean };

/** The wallet prizes are sent from: what it has left for them (null when the API doesn't say), and why nothing can be sent from it, if so. */
export type PrizeSource = { name: string; accountId: string; free: number | null; cantSend: string | null };

/** "HashPack" or "Embedded wallet, Google sign-in"; null when the API doesn't say (live). */
const walletKind = (w: NonNullable<PrizePayout["wallet"]>) =>
  !w.door || !w.provider ? null : w.door === "existing" ? w.provider : `Embedded wallet, ${w.provider} sign-in`;

/** "Lagos Weekly Clash, 1st place", or the tournament alone when the place isn't known. */
const prizeFor = (p: Pick<PrizePayout, "tournament" | "place">) => (p.place > 0 ? `${p.tournament.name}, ${ordinal(p.place)} place` : p.tournament.name);

/* ---- The sheet ---------------------------------------------------------- */

function Fact({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="mt-0.5 text-sm">{children}</dd>
    </div>
  );
}

function TxLink({ network, txId }: { network: HederaNetwork; txId: string }) {
  return (
    <a href={hashscanUrl(network, "transaction", txId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono text-xs break-all text-signal hover:underline">
      {txId}
      <ExternalLink className="size-3 shrink-0" />
    </a>
  );
}

function PayoutDetail({ p, network, from, can }: { p: PayoutRow; network: HederaNetwork; from: PrizeSource; can: PayoutAbilities }) {
  const [pending, start] = useTransition();
  const [approving, setApproving] = useState(false);
  const [holding, setHolding] = useState(false);
  const [rejecting, setRejecting] = useState(false);
  const [payingByHand, setPayingByHand] = useState(false);
  const [rejectingPayout, setRejectingPayout] = useState(false);
  const who = `@${p.player.handle}`;
  const run = (fn: () => Promise<{ ok: true } | { error: string }>, done: string) =>
    start(async () => {
      const res = await fn();
      if ("error" in res) toast.error(res.error);
      else toast.success(done);
    });
  // Nothing to send it with: it can still be paid by hand.
  const unsendable =
    p.blocker || (p.status !== "awaitingApproval" && p.status !== "failed")
      ? null
      : (from.cantSend ?? (from.free !== null && from.free < p.hbar ? `The ${from.name} has ${formatHbar(from.free)} free: not enough. Top it up, or pay it by hand.` : null));
  // The other way to pay one: only to the verified wallet, once identity is cleared.
  const canPayByHand = can.payByHand && (p.status === "failed" || p.status === "awaitingApproval") && !p.blocker;
  const canRetry = can.rejectAndRetry && p.status === "failed";

  return (
    <>
      <SheetHeader className="border-b p-6">
        <div className="flex flex-wrap items-center gap-2">
          <StatusBadge {...PAYOUT_STATUS[p.status]} />
          <StatusBadge {...IDENTITY_STATUS[p.identityStatus]} label={`Identity: ${IDENTITY_STATUS[p.identityStatus].label}`} />
        </div>
        <SheetTitle className="mt-2 text-lg">
          {formatHbar(p.hbar)} to {p.player.name}
        </SheetTitle>
        <SheetDescription>
          {who} · {prizeFor(p)}
          {p.ref && <span className="font-mono"> · {p.ref}</span>}
        </SheetDescription>
      </SheetHeader>

      <div className="flex flex-1 flex-col gap-6 overflow-y-auto p-6">
        <section>
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <Wallet className="size-4 text-muted-foreground" />
            Wallet
          </h3>
          {p.wallet ? (
            <dl className="mt-3 grid grid-cols-2 gap-3">
              <Fact label="Account">
                <a href={hashscanUrl(network, "account", p.wallet.accountId)} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 font-mono hover:underline">
                  {p.wallet.accountId}
                  <ExternalLink className="size-3" />
                </a>
              </Fact>
              {walletKind(p.wallet) && <Fact label="Kind">{walletKind(p.wallet)}</Fact>}
              {p.wallet.linkedAt && <Fact label="Linked">{formatDate(p.wallet.linkedAt)}</Fact>}
              <Fact label="Verified">Signed challenge, confirmed by the player</Fact>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              No wallet linked yet. The website asks the winner to link one; the payout waits, and only ever goes to that verified wallet.
            </p>
          )}
        </section>

        <section>
          <h3 className="flex items-center gap-2 text-sm font-medium">
            <ShieldCheck className="size-4 text-muted-foreground" />
            Identity check
          </h3>
          {p.identity.details ? (
            <>
              <dl className="mt-3 grid grid-cols-2 gap-3">
                <Fact label="Full name">{p.identity.details.fullName}</Fact>
                <Fact label="Date of birth">{formatDate(`${p.identity.details.dateOfBirth}T12:00:00.000Z`)}</Fact>
                <Fact label="ID">{ID_TYPE[p.identity.details.idType]}</Fact>
                {/* In full, so it can be checked against the pictures and audited (the user, 2026-12-08). */}
                <Fact label="ID number">
                  <span className="font-mono break-all select-all">{p.identity.details.idNumber}</span>
                </Fact>
                {p.identity.submittedAt && <Fact label="Sent">{formatDateTime(p.identity.submittedAt)}</Fact>}
                {p.identity.reviewedAt && (
                  <Fact label={p.identity.state === "rejected" ? "Rejected" : "Verified"}>
                    {p.identity.reviewedBy}, {formatDateTime(p.identity.reviewedAt)}
                  </Fact>
                )}
              </dl>
              {p.identity.details.pictures ? (
                <IdPictures pictures={p.identity.details.pictures} passport={p.identity.details.idType === "passport"} who={who} />
              ) : (
                <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm">
                  No pictures of the ID: this check was sent before they were required.
                  {p.identityStatus === "toReview" && " Reject it to ask the winner to send it again with them."}
                </p>
              )}
            </>
          ) : (
            <p className="mt-2 text-sm text-muted-foreground">
              {p.identityStatus === "notNeeded" ? "Not needed: the prize is under the threshold set on Finance." : "The winner hasn't sent it yet. The website asks them to."}
            </p>
          )}
          {p.identity.state === "rejected" && p.identity.note && (
            <p className="mt-3 rounded-lg bg-flare-soft px-3 py-2 text-sm text-flare">&ldquo;{p.identity.note}&rdquo;</p>
          )}
          {p.identityStatus === "toReview" && (
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" disabled={pending} onClick={() => run(() => verifyIdentityAction(p.id), `${who}'s identity check is verified`)}>
                Verify
              </Button>
              <Button size="sm" variant="outline" disabled={pending} onClick={() => setRejecting(true)}>
                Reject
              </Button>
            </div>
          )}
          <p className="mt-3 text-xs text-muted-foreground">Admins see this; nothing personal goes on chain.</p>
        </section>

        <section>
          <h3 className="text-sm font-medium">Record</h3>
          <dl className="mt-3 grid grid-cols-2 gap-3">
            <Fact label="Results confirmed">{formatDateTime(p.createdAt)}</Fact>
            {p.hold && (
              <Fact label="Held">
                {p.hold.by ? `${p.hold.by}, ` : ""}
                {formatDateTime(p.hold.at)}
              </Fact>
            )}
            {p.approvedAt && (
              <Fact label="Approved">
                {p.approvedBy}, {formatDateTime(p.approvedAt)}
              </Fact>
            )}
            {p.sentAt && <Fact label="Sent">{formatDateTime(p.sentAt)}</Fact>}
            {p.manual && (
              <Fact label="Paid by hand">
                {p.manual.by}, from <span className="font-mono">{p.manual.from}</span>
              </Fact>
            )}
          </dl>
          {p.manual?.note && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm">&ldquo;{p.manual.note}&rdquo;</p>}
          {p.hold?.reason && <p className="mt-3 rounded-lg bg-paper px-3 py-2 text-sm">&ldquo;{p.hold.reason}&rdquo;</p>}
          {p.txId && (
            <div className="mt-3">
              <p className="text-xs text-muted-foreground">Transaction, public on Hedera</p>
              <TxLink network={network} txId={p.txId} />
            </div>
          )}
          {p.status === "failed" && (
            <p className="mt-3 rounded-lg bg-flare-soft px-3 py-2 text-sm text-flare">
              {p.failure ?? "The network refused it."}{" "}
              {can.rejectAndRetry ? (
                <>
                  Retry it below or from{" "}
                  <Link href="/hedera/jobs" className="font-medium underline">
                    Hedera jobs
                  </Link>
                  , or pay it by hand.
                </>
              ) : (
                <>
                  <Link href="/hedera/jobs" className="font-medium underline">
                    Retry it from Hedera jobs
                  </Link>
                  , or pay it by hand below.
                </>
              )}
            </p>
          )}
        </section>
      </div>

      {(p.status === "awaitingApproval" || p.status === "held" || canPayByHand || canRetry) && (
        <SheetFooter className="border-t p-6">
          {(p.blocker || unsendable) && <p className="text-sm text-muted-foreground">{p.blocker ?? unsendable}</p>}
          <div className="flex flex-wrap gap-2">
            {p.status === "awaitingApproval" && (
              <Button disabled={pending || !!p.blocker || !!unsendable} onClick={() => setApproving(true)}>
                {pending && <Loader2 className="animate-spin" />}
                Approve and send
              </Button>
            )}
            {canRetry && (
              <Button disabled={pending || !!unsendable} onClick={() => run(() => retryPayoutAction(p.id), `Sending ${formatHbar(p.hbar)} to ${who} again`)}>
                {pending && <Loader2 className="animate-spin" />}
                Retry payout
              </Button>
            )}
            {canPayByHand && (
              <Button variant="outline" disabled={pending} onClick={() => setPayingByHand(true)}>
                <HandCoins />
                Paid by hand
              </Button>
            )}
            {p.status === "awaitingApproval" && (
              <>
                <Button variant="outline" disabled={pending} onClick={() => setHolding(true)}>
                  Hold
                </Button>
                {can.rejectAndRetry && (
                  <Button variant="ghost" disabled={pending} onClick={() => setRejectingPayout(true)}>
                    Reject
                  </Button>
                )}
              </>
            )}
            {p.status === "held" && (
              <Button variant="outline" disabled={pending} onClick={() => run(() => releasePayoutAction(p.id), `${who}'s payout is waiting for approval again`)}>
                Release the hold
              </Button>
            )}
          </div>
        </SheetFooter>
      )}

      <ConfirmDialog
        open={approving}
        onOpenChange={setApproving}
        title={`Send ${formatHbar(p.hbar)} to ${who}?`}
        description={
          <>
            From the {from.name} ({from.accountId}) to {p.wallet?.accountId}, {p.player.name}&apos;s verified wallet, for {prizeFor(p)}. HBAR sent on
            Hedera can&apos;t be pulled back, and the transfer is public.
          </>
        }
        confirmLabel="Approve and send"
        onConfirm={() => run(() => approvePayoutAction(p.id), `Sending ${formatHbar(p.hbar)} to ${who}`)}
      />
      <ReasonDialog
        open={holding}
        onOpenChange={setHolding}
        title={`Hold ${who}'s payout?`}
        description="It stays unpaid until someone releases it. The reason goes on the record."
        label="Why"
        placeholder="The opponent reported a disconnect in the final"
        confirmLabel="Hold payout"
        onSubmit={async (reason) => {
          const res = await holdPayoutAction(p.id, reason);
          if ("error" in res) return res.error;
          toast.success(`${who}'s payout is on hold`);
        }}
      />
      {canPayByHand && <ManualPayoutDialog payout={p} open={payingByHand} onOpenChange={setPayingByHand} />}
      {can.rejectAndRetry && (
        <ReasonDialog
          open={rejectingPayout}
          onOpenChange={setRejectingPayout}
          title={`Reject ${who}'s payout?`}
          description="Nothing will be sent for this prize. The reason goes on the record."
          label="Why"
          placeholder="The result was overturned after a dispute"
          confirmLabel="Reject payout"
          onSubmit={async (reason) => {
            const res = await rejectPayoutAction(p.id, reason);
            if ("error" in res) return res.error;
            toast.success(`${who}'s payout is rejected`);
          }}
        />
      )}
      <ReasonDialog
        open={rejecting}
        onOpenChange={setRejecting}
        title={`Reject ${who}'s identity check?`}
        description="The payout keeps waiting. The winner gets an email and a notification on the website asking them to send it again, with your note."
        label="What should they fix?"
        placeholder="The name on the ID doesn't match the account"
        confirmLabel="Reject"
        destructive
        onSubmit={async (note) => {
          const res = await rejectIdentityAction(p.id, note);
          if ("error" in res) return res.error;
          toast.success(`${who} is asked to send the identity check again`);
        }}
      />
    </>
  );
}

/* ---- The table ---------------------------------------------------------- */

export function PayoutsTable({
  rows,
  network,
  from,
  can,
}: {
  rows: PayoutRow[];
  network: HederaNetwork;
  from: PrizeSource;
  can: PayoutAbilities;
}) {
  const [openId, setOpenId] = useState<string | null>(null);
  const open = rows.find((r) => r.id === openId) ?? null;

  const columns: Column<PayoutRow>[] = [
    {
      id: "player",
      header: "Winner",
      cell: (r) => (
        <span>
          <span className="block font-medium">{r.player.name}</span>
          <span className="block text-xs text-muted-foreground">@{r.player.handle}</span>
        </span>
      ),
      sortValue: (r) => r.player.name,
      csv: (r) => `${r.player.name} (@${r.player.handle})`,
    },
    {
      id: "prize",
      header: "Prize",
      cell: (r) => (
        <span>
          <span className="block">{r.tournament.name}</span>
          {r.place > 0 && <span className="block text-xs text-muted-foreground">{ordinal(r.place)} place</span>}
        </span>
      ),
      sortValue: (r) => `${r.tournament.name} ${String(r.place).padStart(3, "0")}`,
      csv: (r) => prizeFor(r),
    },
    {
      id: "hbar",
      header: "Amount",
      cell: (r) => <span className="font-medium tabular">{formatHbar(r.hbar)}</span>,
      sortValue: (r) => r.hbar,
      csv: (r) => r.hbar,
      pdf: (r) => formatHbar(r.hbar),
      className: "text-right",
      headClassName: "text-right",
    },
    {
      id: "identity",
      header: "Identity check",
      cell: (r) => <StatusBadge {...IDENTITY_STATUS[r.identityStatus]} />,
      sortValue: (r) => r.identityStatus,
      csv: (r) => IDENTITY_STATUS[r.identityStatus].label,
    },
    {
      id: "wallet",
      header: "Wallet",
      cell: (r) => (r.wallet ? <span className="font-mono text-xs">{r.wallet.accountId}</span> : <span className="text-muted-foreground">Not linked</span>),
      csv: (r) => r.wallet?.accountId ?? "",
    },
    {
      id: "status",
      header: "Status",
      cell: (r) => (
        <span className="flex flex-col items-start gap-0.5">
          <StatusBadge {...PAYOUT_STATUS[r.status]} />
          {r.manual && <span className="text-xs text-muted-foreground">Paid by hand</span>}
        </span>
      ),
      sortValue: (r) => r.status,
      csv: (r) => `${PAYOUT_STATUS[r.status].label}${r.manual ? " (by hand)" : ""}`,
    },
    // The tax record (the doc: every payout needs approval and a record): who approved it, and the transfer.
    { id: "approvedBy", header: "Approved by", cell: () => null, csv: (r) => r.approvedBy ?? "", exportOnly: true },
    { id: "approvedAt", header: "Approved at", cell: () => null, csv: (r) => r.approvedAt ?? "", exportOnly: true },
    { id: "tx", header: "Transaction", cell: () => null, csv: (r) => r.txId ?? "", exportOnly: true },
    { id: "manualFrom", header: "Paid by hand from", cell: () => null, csv: (r) => r.manual?.from ?? "", exportOnly: true },
    {
      id: "updated",
      header: "Updated",
      cell: (r) => <span className="text-muted-foreground">{formatDate(r.updatedAt)}</span>,
      sortValue: (r) => r.updatedAt,
      csv: (r) => r.updatedAt,
    },
  ];

  // One tournament's prizes at a time (the team, 2026-11-23); newest tournament first.
  const tournaments = [
    ...new Map([...rows].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).map((r) => [r.tournament.id, r.tournament.name] as const)).entries(),
  ];

  const filters: Filter<PayoutRow>[] = [
    {
      id: "tournament",
      label: "Tournament",
      options: tournaments.map(([value, label]) => ({ value, label })),
      predicate: (r, v) => r.tournament.id === v,
    },
    {
      id: "status",
      label: "Status",
      options: Object.entries(PAYOUT_STATUS).map(([value, s]) => ({ value, label: s.label })),
      predicate: (r, v) => r.status === v,
    },
    {
      id: "identity",
      label: "Identity check",
      options: Object.entries(IDENTITY_STATUS).map(([value, s]) => ({ value, label: s.label })),
      predicate: (r, v) => r.identityStatus === v,
    },
    {
      id: "ready",
      label: "Ready",
      options: [{ value: "ready", label: "Ready to approve" }],
      predicate: (r) => r.status === "awaitingApproval" && !r.blocker,
    },
    {
      id: "manual",
      label: "Paid by hand",
      options: [{ value: "manual", label: "Paid by hand" }],
      predicate: (r) => !!r.manual,
    },
  ];

  return (
    <>
      <DataTable
        rows={rows}
        columns={columns}
        getRowId={(r) => r.id}
        onRowClick={(r) => setOpenId(r.id)}
        searchText={(r) => `${r.player.name} ${r.player.handle} ${r.tournament.name} ${r.ref ?? ""} ${r.wallet?.accountId ?? ""}`}
        searchPlaceholder="Search by winner, tournament or wallet…"
        filters={filters}
        exportName="hbar-payouts"
        exportTitle="HBAR prize payouts"
        empty={{ icon: HandCoins, title: "No HBAR prizes yet", description: "Payouts appear here when a tournament that pays in HBAR confirms its results." }}
      />
      <Sheet open={!!open} onOpenChange={(o) => !o && setOpenId(null)}>
        <SheetContent className="flex w-full flex-col gap-0 sm:max-w-md">{open && <PayoutDetail key={open.id} p={open} network={network} from={from} can={can} />}</SheetContent>
      </Sheet>
    </>
  );
}
