"use client";

import { Loader2 } from "lucide-react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { hbarText } from "@/lib/hedera/payouts";
import { refundOrderSchema, type RefundOrderInput } from "@/lib/schemas";
import type { HederaJob } from "@/types/hedera";
import { refundOrderAction } from "../actions";

const NOTE_HINT = "Why the order couldn't be delivered, like: the mint failed after 5 tries";

/**
 * A purchase that was paid for and can't mint (the backend, 2026-12-17). The
 * refund is the admin's own transfer, made outside this admin; this puts it on
 * the order, which closes it, emails the player and shows on their receipt.
 * Sending it from here isn't built.
 */
export function RefundDialog({ job, open, onOpenChange }: { job: HederaJob & { order: NonNullable<HederaJob["order"]> }; open: boolean; onOpenChange: (open: boolean) => void }) {
  const paid = job.order.paid;
  const start = (): RefundOrderInput => ({ amount: paid ? hbarText(paid.amount) : "", currency: paid?.currency ?? "HBAR", txId: "", note: "" });
  const [values, setValues] = useState(start);
  const [error, setError] = useState<{ field: keyof RefundOrderInput | null; message: string } | null>(null);
  const [pending, run] = useTransition();
  const set = (field: keyof RefundOrderInput) => (e: { target: { value: string } }) => {
    setValues((v) => ({ ...v, [field]: e.target.value }));
    setError(null);
  };
  const of = (field: keyof RefundOrderInput) => (error?.field === field ? error.message : null);
  const inPaidCurrency = !!paid && values.currency.trim().toUpperCase() === paid.currency;
  const over = inPaidCurrency && Number(values.amount) > paid.amount;

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        if (o) {
          setValues(start());
          setError(null);
        }
      }}
    >
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto">
        <form
          noValidate
          className="flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            const parsed = refundOrderSchema.safeParse(values);
            if (!parsed.success) {
              const issue = parsed.error.issues[0];
              setError({ field: (issue.path[0] as keyof RefundOrderInput) ?? null, message: issue.message });
              return;
            }
            run(async () => {
              const res = await refundOrderAction(job.order.id, values);
              if ("error" in res) setError({ field: null, message: res.error });
              else {
                toast.success(`Refund recorded for ${job.reference}`);
                onOpenChange(false);
              }
            });
          }}
        >
          <DialogHeader>
            <DialogTitle>Record a refund for {job.reference}</DialogTitle>
            <DialogDescription>
              Nothing is sent from here. First send the money from your own wallet to{" "}
              {job.wallet ? `${job.wallet}, @${job.player.handle}'s linked wallet` : `@${job.player.handle} (ask them which wallet to use)`}, then record it. The order is
              closed as refunded and the player gets an email. Don&apos;t retry its mint afterwards.
            </DialogDescription>
          </DialogHeader>
          <FieldGroup>
            <div className="grid grid-cols-[1fr_7rem] items-start gap-3">
              <Field data-invalid={!!of("amount")}>
                <FieldLabel htmlFor="refund-amount">Amount sent</FieldLabel>
                <Input id="refund-amount" inputMode="decimal" autoFocus className="h-10 tabular" value={values.amount} aria-invalid={!!of("amount")} onChange={set("amount")} />
              </Field>
              <Field data-invalid={!!of("currency")}>
                <FieldLabel htmlFor="refund-currency">Currency</FieldLabel>
                <Input id="refund-currency" className="h-10 uppercase" value={values.currency} aria-invalid={!!of("currency")} onChange={set("currency")} />
              </Field>
              <div className="col-span-2 flex flex-col gap-1.5">
                {paid && (
                  <FieldDescription className={over ? "text-flare" : undefined}>
                    {over ? `More than the ${hbarText(paid.amount)} ${paid.currency} they paid. Check the amount.` : `They paid ${hbarText(paid.amount)} ${paid.currency}.`}
                  </FieldDescription>
                )}
                <FieldError>{of("amount") ?? of("currency")}</FieldError>
              </div>
            </div>
            <Field data-invalid={!!of("txId")}>
              <FieldLabel htmlFor="refund-tx">Transaction ID</FieldLabel>
              <Input id="refund-tx" className="h-10 font-mono" placeholder="0.0.4521@1732371000.123456789" value={values.txId} aria-invalid={!!of("txId")} onChange={set("txId")} />
              <FieldDescription>From your wallet or HashScan. Without it, the player can&apos;t look the transfer up.</FieldDescription>
              <FieldError>{of("txId")}</FieldError>
            </Field>
            <Field data-invalid={!!of("note")}>
              <FieldLabel htmlFor="refund-note">Reason</FieldLabel>
              <Textarea id="refund-note" rows={2} maxLength={300} placeholder={NOTE_HINT} value={values.note} aria-invalid={!!of("note")} onChange={set("note")} />
              <FieldDescription>The player reads this on their receipt.</FieldDescription>
              <FieldError>{of("note")}</FieldError>
            </Field>
            {error && error.field === null && <FieldError>{error.message}</FieldError>}
          </FieldGroup>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancel
            </Button>
            <Button type="submit" disabled={pending}>
              {pending && <Loader2 className="animate-spin" />}
              Record refund
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
