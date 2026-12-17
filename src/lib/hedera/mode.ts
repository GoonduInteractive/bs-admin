import "server-only";
import { notFound } from "next/navigation";

/**
 * Whether the admin's Hedera screens run, and on what.
 *
 * - `live`: the real `/v1/admin/hedera/*` endpoints (in the API spec since
 *   2026-12-04), through `lib/api/hedera-live.ts`. `HEDERA_MODE=live`.
 * - `mock`: the in-memory mock (`lib/api/hedera-mock.ts`). `HEDERA_MODE=mock`,
 *   or the older `HEDERA_MOCK=1`.
 * - `off`: neither set (production, and any branch this merges into). No
 *   Hedera group in the sidebar, every `/hedera` address is the dashboard's
 *   404, the layout raises no Hedera notices and the tournament form has no
 *   prize-type fields.
 *
 * Read on the server only; client components get what they need as props.
 */
export type HederaMode = "live" | "mock" | "off";

function mode(): HederaMode {
  const asked = process.env.HEDERA_MODE;
  if (asked === "live" || asked === "mock") return asked;
  return process.env.HEDERA_MOCK === "1" ? "mock" : "off";
}

export const HEDERA_MODE: HederaMode = mode();

export const HEDERA_ON = HEDERA_MODE !== "off";

export const HEDERA_LIVE = HEDERA_MODE === "live";

/**
 * A tournament's HBAR prize (type, pool, per place) on the tournament form,
 * whenever the Hedera screens run. It's saved with the tournament itself
 * (`prize_paid_in`, `hbar_pool`, since 2026-12-05), so in the mock too it
 * goes to the real tournament API. Off, the form is cash only, as before.
 */
export const HEDERA_TOURNAMENT_PRIZES = HEDERA_ON;

/**
 * Recording a payout an admin paid by hand from their own wallet: the mock,
 * and live since the API has the route (`/payouts/{id}/paid-by-hand`, dev
 * API 2026-12-10). Where it hasn't (production until it's deployed), sending
 * says so in the dialog.
 */
export const HEDERA_MANUAL_PAYOUTS = HEDERA_MODE === "mock" || HEDERA_MODE === "live";

/**
 * The first line of every Hedera page. The section's layout 404s too, but a
 * layout and its page render side by side, so without this an off page would
 * still read its data (and stream it) behind the 404.
 */
export function requireHedera(): void {
  if (!HEDERA_ON) notFound();
}
