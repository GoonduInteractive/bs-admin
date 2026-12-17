"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { Loader2 } from "lucide-react";
import { useTransition } from "react";
import { Controller, useForm, useWatch } from "react-hook-form";
import { toast } from "sonner";
import { Panel } from "@/components/shared/panel";
import { Button } from "@/components/ui/button";
import { Field, FieldDescription, FieldError, FieldGroup, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { formatDateTime } from "@/lib/format";
import { treasurySettingsSchema, type TreasurySettingsInput } from "@/lib/schemas";
import type { TreasurySettings } from "@/types/hedera";
import { saveTreasurySettingsAction } from "../actions";

/**
 * What an admin sets for Finance: when the Operator wallet warns, which prizes
 * need an identity check, the HBAR checkout discount, and the naira rate
 * behind every quote (by hand, or following the market). One API record
 * (`/v1/admin/hedera/settings`), so one form, on the Overview tab.
 */
export function SettingsForm({ settings, rateUpdatedAt }: { settings: TreasurySettings; rateUpdatedAt: string | null }) {
  const [saving, start] = useTransition();
  const form = useForm<TreasurySettingsInput>({ resolver: zodResolver(treasurySettingsSchema), defaultValues: settings });
  const { errors, isDirty } = form.formState;
  const autoSync = useWatch({ control: form.control, name: "hbarRateAutoSync" });
  const changed = rateUpdatedAt ? ` Last changed ${formatDateTime(rateUpdatedAt)}.` : "";
  // No rate yet: naira prices can't be turned into HBAR until there is one.
  const unset = settings.hbarPriceNgn === null ? " No rate is set yet, so naira prices can't be quoted in HBAR." : "";

  const onSubmit = form.handleSubmit((values) =>
    start(async () => {
      const res = await saveTreasurySettingsAction(values);
      if ("error" in res) toast.error(res.error);
      else {
        toast.success("Finance settings saved");
        form.reset(values);
      }
    }),
  );

  return (
    <Panel title="Settings">
      <form onSubmit={onSubmit} noValidate>
        <FieldGroup>
          <Field data-invalid={!!errors.alertBelow}>
            <FieldLabel htmlFor="alertBelow">Operator wallet: warn below (HBAR)</FieldLabel>
            <Input id="alertBelow" type="number" inputMode="decimal" min={0} step="any" className="h-10 tabular" aria-invalid={!!errors.alertBelow} {...form.register("alertBelow")} />
            <FieldDescription>
              When the Operator wallet drops under this, every admin sees a warning in the bell. Minting and other transactions fail once it runs out.
            </FieldDescription>
            <FieldError errors={[errors.alertBelow]} />
          </Field>
          <Field data-invalid={!!errors.identityThreshold}>
            <FieldLabel htmlFor="identityThreshold">Identity check above (HBAR)</FieldLabel>
            <Input
              id="identityThreshold"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              className="h-10 tabular"
              aria-invalid={!!errors.identityThreshold}
              {...form.register("identityThreshold")}
            />
            <FieldDescription>
              A prize over this waits for the winner&apos;s name, date of birth and ID. Changing it applies to every prize not yet sent. A check already verified stays
              verified.
            </FieldDescription>
            <FieldError errors={[errors.identityThreshold]} />
          </Field>
          <Field data-invalid={!!errors.hbarDiscountPct}>
            <FieldLabel htmlFor="hbarDiscountPct">HBAR checkout discount (%)</FieldLabel>
            <Input
              id="hbarDiscountPct"
              type="number"
              inputMode="decimal"
              min={0}
              max={20}
              step="any"
              className="h-10 tabular"
              aria-invalid={!!errors.hbarDiscountPct}
              {...form.register("hbarDiscountPct")}
            />
            <FieldDescription>
              Off a merch order paid in HBAR rather than by card or bank, to get players using it. At 2.5%, a ₦20,000 order is ₦19,500 in HBAR. 0 turns it off.
            </FieldDescription>
            <FieldError errors={[errors.hbarDiscountPct]} />
          </Field>
          <Field data-invalid={!!errors.hbarPriceNgn}>
            <div className="flex items-center justify-between gap-3">
              <FieldLabel htmlFor="hbarPriceNgn">HBAR rate (₦ per HBAR)</FieldLabel>
              <span className="flex items-center gap-2">
                <Controller
                  control={form.control}
                  name="hbarRateAutoSync"
                  render={({ field }) => <Switch id="hbarRateAutoSync" size="sm" checked={field.value} onCheckedChange={field.onChange} />}
                />
                <FieldLabel htmlFor="hbarRateAutoSync" className="text-xs font-normal text-muted-foreground">
                  Follow the market
                </FieldLabel>
              </span>
            </div>
            <Input
              id="hbarPriceNgn"
              type="number"
              inputMode="decimal"
              min={0}
              step="any"
              readOnly={autoSync}
              className="h-10 tabular read-only:bg-muted read-only:text-muted-foreground"
              aria-invalid={!!errors.hbarPriceNgn}
              {...form.register("hbarPriceNgn")}
            />
            <FieldDescription>
              {autoSync
                ? `The market rate, refreshed every 5 minutes. Every HBAR quote and estimate uses it.${changed}${unset}`
                : `Every HBAR quote and estimate uses this from the moment you save, until you change it.${changed}${unset}`}
            </FieldDescription>
            <FieldError errors={[errors.hbarPriceNgn]} />
          </Field>
          <Button type="submit" disabled={saving || !isDirty} className="self-start">
            {saving && <Loader2 className="animate-spin" />}
            Save settings
          </Button>
        </FieldGroup>
      </form>
    </Panel>
  );
}
