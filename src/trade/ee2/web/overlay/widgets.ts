// Exile's Companion: only the price check settings the ported code reads (see ../Config.ts).
export interface PriceCheckWidget {
  searchStatRange: number;
  savedAugments: Record<string, Array<string | null> | undefined>;
}
