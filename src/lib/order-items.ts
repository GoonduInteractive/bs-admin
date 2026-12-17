import { TRANSACTION_TYPE } from "@/lib/labels";
import type { Order, OrderItemsType, OrderLine, TransactionType } from "@/types";

/**
 * What a merch store order bought, named for the money tables (Glory,
 * 2026-12-08: an order shows the item bought, not a generic "Order #…").
 */

export const ORDER_ITEMS_TYPE: Record<OrderItemsType, string> = { merch: "Merch", comic: "Comic", both: "Merch and comic" };

/** From the order's lines; null when it has none. */
export function orderItemsType(lines: readonly Pick<OrderLine, "kind">[]): OrderItemsType | null {
  const comic = lines.some((l) => l.kind === "comic");
  const merch = lines.some((l) => l.kind === "product");
  return comic && merch ? "both" : comic ? "comic" : merch ? "merch" : null;
}

/**
 * A ledger entry's type by what it bought. The API types every store order
 * `order` ("Store order"); with the order's items it's a "Merch sale", a
 * "Comic sale" or both. Anything else, or an order not found, as typed.
 */
export function transactionTypeLabel(type: TransactionType, items: OrderItemsType | null | undefined): string {
  if (type !== "order" || !items) return TRANSACTION_TYPE[type];
  return items === "both" ? "Merch and comic sale" : TRANSACTION_TYPE[items];
}

/** "Beyond Service Hoodie", "Soma Tee ×2". */
export const lineName = (l: Pick<OrderLine, "name" | "quantity">) => (l.quantity > 1 ? `${l.name} ×${l.quantity}` : l.name);

/**
 * The order's items by name, the first `max` of them and "+ N more" after:
 * "Beyond Service Hoodie, Soma Tee + 1 more". Without `max`, every one. Null
 * when the order has no lines.
 */
export function orderItemsLabel(order: Pick<Order, "lines">, max?: number): string | null {
  if (!order.lines.length) return null;
  const shown = max ? order.lines.slice(0, max) : order.lines;
  const rest = order.lines.length - shown.length;
  return `${shown.map(lineName).join(", ")}${rest > 0 ? ` + ${rest} more` : ""}`;
}
