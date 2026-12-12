/**
 * O motor de busca de cada jogo com a mesma cara, para a janela do price check: ./index.ts (PoE 1,
 * Awakened) e ./poe2.ts (PoE 2, Exiled Exchange 2). Cada um só é carregado quando seu jogo aparece.
 */
import type { Game } from '../shared/types'
import type * as Poe1 from './index'
import type * as Poe2 from './poe2'
import type { TradeTransport } from './index'

type Poe2Filters = Poe2.ItemFilters

/** Filtros que a janela mostra: os do PoE 1 mais os que só existem no PoE 2. */
export type ItemFilters = Poe1.ItemFilters &
  Pick<
    Poe2Filters,
    'augmentSockets' | 'socketNumber' | 'requires' | 'unidentifiedTier' | 'sanctified' | 'awardedAscendancyPoints' | 'ultimatumHint' | 'discriminator'
  >
export type StatFilter = Poe1.StatFilter
export type FilterOrGroup = Poe1.FilterOrGroup
export type ParsedItem = Poe1.ParsedItem
export type BaseType = Poe1.BaseType
export type BulkResult = Poe1.BulkResult
export type StatOption = Poe2.StatOption
export type TradeSearch = Omit<Poe1.TradeSearch, 'listings'> & { listings: Array<Poe1.PricingResult & { gemSockets?: number }> }

export interface PreparedCheck {
  item: ParsedItem
  presets: Array<{ id: string; filters: ItemFilters; stats: FilterOrGroup[] }>
  active: string
}

export interface TradeEngine {
  prepareCheck(text: string, opts: { league: string }): PreparedCheck | { error: string }
  prepareItem(item: ParsedItem, opts: { league: string }): PreparedCheck
  uniqueCandidates(item: ParsedItem): BaseType[]
  identifyAs(unique: BaseType, item: ParsedItem): ParsedItem
  unknownMods(item: ParsedItem): Array<{ text: string; type: string }>
  statOptions(s: StatFilter): StatOption[]
  searchKind(item: ParsedItem, preset: { filters: ItemFilters; stats: FilterOrGroup[] }): 'trade' | 'bulk'
  searchTrade(filters: ItemFilters, stats: FilterOrGroup[], item: ParsedItem): Promise<TradeSearch>
  moreListings(search: TradeSearch): Promise<TradeSearch['listings']>
  searchBulk(item: ParsedItem, filters: ItemFilters): Promise<BulkResult>
}

export interface EngineHost {
  /** Lê um arquivo de dados (caminho dentro de trade-data/). */
  data(path: string): Promise<string>
  transport(game: Game): TradeTransport
}

async function load(game: Game, host: EngineHost): Promise<TradeEngine> {
  if (game === 'poe2') {
    const [engine, stats, items, trade] = await Promise.all([
      import('./poe2'),
      host.data('poe2/stats.ndjson'),
      host.data('poe2/items.ndjson'),
      host.data('poe2/trade.json')
    ])
    engine.setTradeTransport(host.transport(game))
    engine.loadTradeData({ stats, items, trade })
    // Os tipos dos dois originais têm enums próprios; a janela só devolve ao motor o que recebeu dele.
    return engine as unknown as TradeEngine
  }
  const [engine, stats, items] = await Promise.all([import('./index'), host.data('stats.ndjson'), host.data('items.ndjson')])
  engine.setTradeTransport(host.transport(game))
  engine.loadTradeData({ stats, items })
  return { ...engine, statOptions: () => [] } as unknown as TradeEngine
}

/** Carrega cada motor uma vez; se falhar (arquivo não lido), tenta de novo no próximo uso. */
export function engineLoader(host: EngineHost): (game: Game) => Promise<TradeEngine> {
  const engines = new Map<Game, Promise<TradeEngine>>()
  return (game) => {
    let e = engines.get(game)
    if (!e) {
      e = load(game, host)
      e.catch(() => engines.delete(game))
      engines.set(game, e)
    }
    return e
  }
}
