/**
 * Busca na trade do PoE 2: a mesma cola de ./index.ts, com o parser, os filtros e a consulta do
 * Exiled Exchange 2 (MIT, código em ./ee2 com a licença) e os endpoints trade2.
 */
import { init, ITEMS_ITERATOR, TRADE_ITEM_BY_REF, TRADE_UNIQUES_BY_BASE, type BaseType, type DataFiles } from '@ee2/assets/data'
import { ItemCategory, ItemRarity, parseClipboard, type ParsedItem } from '@ee2/parser'
import { createPresets } from '@ee2/web/price-check/filters/create-presets'
import {
  INTERNAL_TRADE_IDS,
  ItemHasEmptyModifier,
  ItemIsElementalModifier,
  type FilterPreset,
  type ItemFilters as Ee2Filters,
  type StatFilter
} from '@ee2/web/price-check/filters/interfaces'
import { execBulkSearch, type BulkSearch } from '@ee2/web/price-check/trade/pathofexile-bulk'
import { apiToSatisfySearch, setTradeTransport } from '@ee2/web/price-check/trade/common'
import { createTradeRequest, requestResults, requestTradeResultList, type PricingResult } from '@ee2/web/price-check/trade/pathofexile-trade'
import { cleanKeywordMarkup } from './text'

export type { BaseType, ParsedItem, PricingResult, StatFilter }
export { ItemCategory, ItemRarity, setTradeTransport }

const TRADE_SITE = 'https://www.pathofexile.com'
/** A API de fetch aceita no máximo 10 ids por chamada. */
const FETCH_BATCH = 10

/** Como no PoE 1, a janela liga e desliga "compra imediata" e "offline"; o listingType sai daí. */
export type ItemFilters = Ee2Filters & { trade: { merchantOnly: boolean } }
export interface Preset extends FilterPreset {
  filters: ItemFilters
}

/** Carrega os dados de mods e bases (uma vez por janela). */
export function loadTradeData(data: DataFiles): void {
  init(data)
}

export interface PreparedCheck {
  item: ParsedItem
  presets: Preset[]
  active: string
}

export interface PrepareOptions {
  league: string
  searchStatRange?: number
  merchantOnly?: boolean
}

/** Nomes das propriedades do item (textos do Exiled Exchange 2), com '#' no lugar do valor. */
const PROPERTY_TEXT: Record<string, string> = {
  'item.armour': 'Armour: #',
  'item.evasion_rating': 'Evasion Rating: #',
  'item.energy_shield': 'Energy Shield: #',
  'item.runic_ward': 'Runic Ward: #',
  'item.block': 'Block Chance: #%',
  'item.total_dps': 'Total DPS: #',
  'item.physical_dps': 'Physical DPS: #',
  'item.elemental_dps': 'Elemental DPS: #',
  'item.crit': 'Critical Hit Chance: #%',
  'item.aps': 'Attacks per Second: #',
  'item.spirit': 'Spirit: #',
  'item.reload_time': 'Reload Time: #',
  'item.has_empty_modifier': '# Empty Modifier',
  'item.rarity_magic': 'Rarity: Magic',
  'item.map_revives': 'Revives Available: #',
  'item.map_pack_size': 'Monster Pack Size: +#%',
  'item.map_magic_monsters': 'Monster Effectiveness: +#%',
  'item.map_rare_monsters': 'Monster Rarity: +#%',
  'item.map_drop_chance': 'Waystone Drop Chance: +#%',
  'item.map_item_rarity': 'Item Rarity: +#%',
  'item.map_gold': 'Gold Found: +#%',
  'item.duplicates': 'Duplicates: #'
}

/**
 * Mods que o parser não reconheceu. Como o Exiled Exchange 2 (FiltersBlock.vue): nada para
 * sentinels e mapas únicos.
 */
export function unknownMods(item: ParsedItem): Array<{ text: string; type: string }> {
  if (item.category === ItemCategory.Sentinel || (item.category === ItemCategory.Map && item.rarity === ItemRarity.Unique)) return []
  return item.unknownModifiers.map((m) => ({ text: m.text, type: String(m.type) }))
}

export function prepareCheck(text: string, opts: PrepareOptions): PreparedCheck | { error: string } {
  const parsed = parseClipboard(cleanKeywordMarkup(text))
  if (parsed.isErr()) return { error: parsed.error }
  // Como o Exiled Exchange 2: único não identificado com uma só opção na base já é ela.
  const only = uniqueCandidates(parsed.value)
  return prepareItem(only.length === 1 ? identifyAs(only[0], parsed.value) : parsed.value, opts)
}

export function prepareItem(item: ParsedItem, opts: PrepareOptions): PreparedCheck {
  const merchantOnly = opts.merchantOnly ?? true
  const { presets, active } = createPresets(item, {
    league: opts.league,
    listingType: 'securable',
    currency: null,
    collapseListings: 'api',
    activateStockFilter: false,
    useEn: true,
    searchStatRange: opts.searchStatRange ?? 10,
    defaultAllSelected: false
  })
  return {
    item,
    active,
    presets: presets.map((p) => ({
      ...p,
      filters: { ...p.filters, trade: { ...p.filters.trade, merchantOnly } },
      stats: p.stats.map((s) => ({ ...s, text: PROPERTY_TEXT[s.tradeId[0]] ?? s.text }))
    }))
  }
}

/**
 * Únicos possíveis para um único não identificado. Como o UnidentifiedResolver do Exiled Exchange 2,
 * mais os que só a lista do site da trade tem: sem eles, uma base com um único a menos nos dados
 * escolheria sozinha o único errado.
 */
export function uniqueCandidates(item: ParsedItem): BaseType[] {
  if (item.rarity !== ItemRarity.Unique || !item.isUnidentified || item.info.unique) return []
  const baseType = item.info.refName
  const possible: BaseType[] = []
  for (const match of ITEMS_ITERATOR(JSON.stringify(baseType))) {
    if (match.namespace === 'UNIQUE' && match.unique?.base === baseType && !possible.some((u) => u.refName === match.refName)) {
      possible.push(match)
    }
  }
  for (const name of TRADE_UNIQUES_BY_BASE(baseType)) {
    if (possible.some((u) => u.refName === name)) continue
    possible.push(...(TRADE_ITEM_BY_REF({ name, baseType, rarity: ItemRarity.Unique }) ?? []))
  }
  return possible
}

export function identifyAs(unique: BaseType, item: ParsedItem): ParsedItem {
  return { ...item, info: unique }
}

export function searchKind(item: ParsedItem, preset: { filters: ItemFilters; stats: StatFilter[] }): 'trade' | 'bulk' {
  return apiToSatisfySearch(item, preset.stats, preset.filters)
}

export interface StatOption {
  label: string
  on: boolean
  select(): void
}

/** Escolhas dentro de um filtro: tipo do mod vazio (prefixo/sufixo) e elemento do DPS elemental. */
export function statOptions(s: StatFilter): StatOption[] {
  if (s.tradeId[0] === 'item.has_empty_modifier' && s.option && s.additionalInfo?.emptyModifierInfo) {
    const info = s.additionalInfo.emptyModifierInfo
    const choices: Array<[ItemHasEmptyModifier, string]> = [
      [ItemHasEmptyModifier.Any, 'Any'],
      [ItemHasEmptyModifier.Prefix, 'Prefix'],
      [ItemHasEmptyModifier.Suffix, 'Suffix']
    ]
    return choices
      .filter(([v]) => info[v])
      .map(([v, label]) => ({
        label,
        on: s.option!.value === v,
        select: () => {
          s.option!.value = v
          s.disabled = false
          s.roll = { value: info[v], min: info[v], max: undefined, default: { min: info[v], max: info[v] }, dp: false, isNegated: false }
        }
      }))
  }
  if (s.tradeId[0] === 'item.elemental_dps' && s.option && s.additionalInfo?.elementalInfo) {
    const info = s.additionalInfo.elementalInfo
    const choices: Array<[ItemIsElementalModifier, string]> = [
      [ItemIsElementalModifier.Any, 'Any'],
      [ItemIsElementalModifier.Fire, 'Fire'],
      [ItemIsElementalModifier.Cold, 'Cold'],
      [ItemIsElementalModifier.Lightning, 'Lightning']
    ]
    // Os ids de cada elemento ficam em sequência a partir do 12º (ver interfaces.ts do original).
    const idOf = (v: ItemIsElementalModifier) => INTERNAL_TRADE_IDS[12 + v]
    return choices
      .filter(([v]) => idOf(v) in info)
      .map(([v, label]) => ({
        label,
        on: s.option!.value === v,
        select: () => {
          s.option!.value = v
          s.disabled = false
          s.roll = info[idOf(v)]
        }
      }))
  }
  return []
}

export interface TradeSearch {
  kind: 'trade'
  queryId: string
  total: number
  inexact?: boolean
  ids: string[]
  listings: PricingResult[]
  url: string
}

export async function searchTrade(filters: ItemFilters, stats: StatFilter[], item: ParsedItem): Promise<TradeSearch> {
  const { offline, merchantOnly, league } = filters.trade
  const query: Ee2Filters = { ...filters, trade: { ...filters.trade, listingType: offline ? 'any' : merchantOnly ? 'securable' : 'available' } }
  const res = await requestTradeResultList(createTradeRequest(query, stats, item), league)
  const listings = res.result.length ? await requestResults(res.id, res.result.slice(0, FETCH_BATCH), { accountName: '' }) : []
  return {
    kind: 'trade',
    queryId: res.id,
    total: res.total,
    inexact: res.inexact,
    ids: res.result,
    listings,
    url: `${TRADE_SITE}/trade2/search/poe2/${encodeURIComponent(league)}/${res.id}`
  }
}

export async function moreListings(search: TradeSearch): Promise<PricingResult[]> {
  const next = search.ids.slice(search.listings.length, search.listings.length + FETCH_BATCH)
  if (!next.length) return []
  return requestResults(search.queryId, next, { accountName: '' })
}

export interface BulkResult {
  kind: 'bulk'
  results: BulkSearch[]
  url: string
}

export async function searchBulk(item: ParsedItem, filters: ItemFilters): Promise<BulkResult> {
  // Como o Exiled Exchange 2: paga-se em divine, exalted ou chaos (menos com a própria moeda).
  const HAVE: Array<[string, string]> = [
    ['divine', 'Divine Orb'],
    ['exalted', 'Exalted Orb'],
    ['chaos', 'Chaos Orb']
  ]
  const have = HAVE.filter(([, name]) => name !== item.info.refName).map(([tag]) => tag)
  const query: Ee2Filters = { ...filters, trade: { ...filters.trade, listingType: filters.trade.offline ? 'any' : 'online' } }
  const first = await execBulkSearch(item, query, have, { accountName: '' })
  const res: BulkSearch[] = []
  for (let i = 0; i < have.length; i++) {
    // null = "carregado sob demanda": uma busca só com essa moeda.
    const r = first[i] ?? (await execBulkSearch(item, query, [have[i]], { accountName: '' }))[0]
    if (r) res.push(r)
  }
  // O link abre a busca com todas as moedas.
  const queryId = first.find((r) => r)?.queryId
  return {
    kind: 'bulk',
    results: res.filter((r) => r.listed.length),
    url: queryId ? `${TRADE_SITE}/trade2/exchange/poe2/${encodeURIComponent(filters.trade.league)}/${queryId}` : ''
  }
}
