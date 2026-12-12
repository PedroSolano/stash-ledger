import type { PoeItem, PriceRow } from '../../shared/types'
import { magicBaseCandidates } from './clipboard'
import { norm, type PriceEntry, type PriceIndex } from './priceIndex'
import { confidenceOf, type PriceMatch, type PricingOptions } from './priceItem'

// Precificação do Path of Exile 2. O índice é o mesmo do PoE 1 (PriceIndex), mas os valores estão em
// exalted (o backend converte: ver compact2 em src-tauri/src/ninja.rs) e as regras são mais simples:
// câmbio pelo nome, únicos por nome e base, tablets por base e raridade.

/**
 * O volume do PoE 2 vem em múltiplos de 1/6 de unidade, ou seja, é uma média (a documentação do
 * poe.ninja não diz o período). Menos de 1 = meia dúzia de negócios ou menos em toda a amostra.
 */
export const POE2_PRICING: PricingOptions = { priceBaseTypes: false, lowConfidenceListings: 10, minTradedPerDay: 1 }

const RARITY = ['Normal', 'Magic', 'Rare']

/** "Superior Runic Fork" → "Runic Fork" (qualidade no nome de itens sem nome próprio). */
export function plainBase(s: string): string {
  return s.replace(/^(Superior|Exceptional)\s+/i, '').trim()
}

function match(e: PriceEntry, opts: PricingOptions, approximate = false, detail?: string): PriceMatch {
  return { chaos: e.chaos, category: e.category, confidence: confidenceOf(e, opts), approximate, detail, icon: e.icon }
}

const cheapest = (list: PriceEntry[]): PriceEntry => list.reduce((a, b) => (b.chaos < a.chaos ? b : a))

function priceUnique(item: PoeItem, idx: PriceIndex, opts: PricingOptions): PriceMatch | null {
  const base = norm(plainBase(item.baseType))
  if (!item.identified || !item.name) {
    const list = idx.uniqueByBase.get(base)
    return list?.length ? match(cheapest(list), opts, true, 'unidentified') : null
  }
  const list = idx.unique.get(norm(item.name))
  if (!list?.length) return null
  // O mesmo único existe em mais de uma base, com preços bem diferentes.
  const same = list.filter((e) => norm(e.baseType) === base)
  if (same.length) return match(same.reduce((a, b) => (b.listings > a.listings ? b : a)), opts)
  const e = cheapest(list)
  return match(e, opts, true, e.baseType ? `price of the ${e.baseType} version` : undefined)
}

function priceTablet(item: PoeItem, idx: PriceIndex, opts: PricingOptions): PriceMatch | null {
  const rarity = RARITY[item.frameType ?? 0]
  // Tablets mágicos trazem afixos no nome: a base está no meio.
  for (const raw of item.frameType === 1 ? magicBaseCandidates(item.typeLine) : [item.baseType]) {
    const list = idx.misc.get(norm(plainBase(raw).replace(/\bPrecursor Tablet$/i, 'Tablet')))
    if (!list?.length) continue
    const exact = list.filter((e) => e.variant === rarity)
    return exact.length ? match(exact[0], opts, false, rarity) : match(cheapest(list), opts, true, cheapest(list).variant)
  }
  return null
}

export function priceItem2(item: PoeItem, idx: PriceIndex, opts: PricingOptions = POE2_PRICING): PriceMatch | null {
  if (item.frameType === 3) return priceUnique(item, idx, opts)
  // Moedas, runas, omens, gemas de linhagem, gemas não lapidadas ("Uncut Skill Gem (Level 19)")…
  const ex = idx.exchange.get(norm(item.typeLine)) ?? idx.exchange.get(norm(plainBase(item.typeLine)))
  if (ex) return match(ex, opts)
  if ((item.frameType ?? 0) <= 2 && /\bTablet\b/i.test(item.typeLine)) return priceTablet(item, idx, opts)
  return null
}

/** Todos os preços do índice, do mais caro ao mais barato, para a lista de preços do PoE 2. */
export function priceRows(idx: PriceIndex, opts: PricingOptions = POE2_PRICING): PriceRow[] {
  const rows: PriceRow[] = []
  const add = (e: PriceEntry, frameType: number): void => {
    const base = e.baseType && e.baseType !== e.name ? e.baseType : undefined
    rows.push({
      key: [e.category, e.name, e.baseType ?? '', e.variant ?? ''].join('|'),
      name: e.name,
      detail: [base, e.variant, e.corrupted ? 'corrupted' : ''].filter(Boolean).join(' · ') || undefined,
      category: e.category,
      value: e.chaos,
      confidence: confidenceOf(e, opts),
      frameType,
      icon: e.icon
    })
  }
  for (const e of idx.exchange.values()) add(e, e.category === 'LineageSupportGems' ? 4 : 5)
  for (const list of idx.unique.values()) for (const e of list) add(e, 3)
  for (const list of idx.misc.values()) for (const e of list) add(e, Math.max(0, RARITY.indexOf(e.variant ?? '')))
  return rows.sort((a, b) => b.value - a.value)
}
