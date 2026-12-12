// Adapted from Exiled Exchange 2 (MIT, see ../../../LICENSE): renderer/src/web/price-check/trade/common.ts.
// Requests go through Exile's Companion's backend (see ./common.ts), without the upstream cache,
// client-side rate limiter and price normalization.
import type { ItemFilters, StatFilter } from "../filters/interfaces";
import { ParsedItem, ItemCategory } from "@ee2/parser";
import type { TradeTransport } from "@/web/price-check/trade/common";

export { propSet, relativeDate } from "@/web/price-check/trade/common";
export type {
  Account,
  TradeResponse,
  TradeTransport,
} from "@/web/price-check/trade/common";

let transport: TradeTransport | null = null;

export function setTradeTransport(t: TradeTransport): void {
  transport = t;
}

export function tradeTransport(): TradeTransport {
  if (!transport) throw new Error("Trade transport not configured");
  return transport;
}

export function apiToSatisfySearch(
  item: ParsedItem,
  stats: StatFilter[],
  filters: ItemFilters,
): "trade" | "bulk" {
  if (stats.some((s) => !s.disabled)) {
    return "trade";
  }

  if (filters.stackSize) {
    if (
      item.category === ItemCategory.DivinationCard ||
      item.category === ItemCategory.Map
    ) {
      return filters.stackSize.disabled ? "trade" : "bulk";
    }
  }

  return tradeTag(item) != null ? "bulk" : "trade";
}

export function tradeTag(item: ParsedItem): string | undefined {
  return item.info.tradeTag;
}
