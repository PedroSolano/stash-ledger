// Exile's Companion: the few Exiled Exchange 2 settings the ported code reads, with fixed values.
import type { PriceCheckWidget } from "./overlay/widgets";

const CONFIG = { language: "en" as string };

const PRICE_CHECK: PriceCheckWidget = {
  searchStatRange: 10,
  savedAugments: {},
};

export function AppConfig(): typeof CONFIG;
export function AppConfig<T>(widget: "price-check"): T;
export function AppConfig(widget?: string): unknown {
  return widget ? PRICE_CHECK : CONFIG;
}
