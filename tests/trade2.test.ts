import { readFileSync } from 'node:fs'
import { beforeAll, describe, expect, it } from 'vitest'
import {
  ItemRarity,
  loadTradeData,
  moreListings,
  prepareCheck,
  prepareItem,
  identifyAs,
  searchBulk,
  searchKind,
  searchTrade,
  setTradeTransport,
  statOptions,
  uniqueCandidates,
  unknownMods,
  type PreparedCheck
} from '../src/trade/poe2'
import { missingStats, STAT_BY_MATCH_STR_V2, TRADE_STAT_BY_MATCH_STR, type StatOrGroup } from '../src/trade/ee2/assets/data'

// Usa os dados reais do Exiled Exchange 2, como a janela do price check.
const dir = new URL('../src/renderer/public/trade-data/poe2/', import.meta.url)
const read = (name: string) => readFileSync(new URL(name, dir), 'utf8')
const stats = read('stats.ndjson')
const trade = read('trade.json')
beforeAll(() => loadTradeData({ stats, items: read('items.ndjson'), trade }))

const LEAGUE = 'Conquerors of Wraeclast'
const t = (...lines: string[]) => lines.join('\n')

const BOW = t(
  'Item Class: Bows',
  'Rarity: Rare',
  'Oblivion Strike',
  'Rider Bow',
  '--------',
  'Physical Damage: 40-75',
  'Lightning Damage: 5-167 (lightning)',
  'Critical Hit Chance: 5.00%',
  'Attacks per Second: 1.20',
  '--------',
  'Requirements:',
  'Level: 51',
  'Dex: 119',
  '--------',
  'Item Level: 80',
  '--------',
  '{ Prefix Modifier "Electrocuting" (Tier: 1) — Damage, Elemental, Lightning, Attack }',
  'Adds 5(1-13) to 167(153-233) Lightning Damage',
  '{ Suffix Modifier "of Light" (Tier: 2) }',
  '15% increased Light Radius'
)

function prep(text: string): PreparedCheck {
  const r = prepareCheck(text, { league: LEAGUE })
  if ('error' in r) throw new Error(r.error)
  return r
}
const activeOf = (p: PreparedCheck) => p.presets.find((x) => x.id === p.active)!

const hex = (n: number) => n.toString(16).padStart(64, '0')
const listing = (id: string) => ({
  id,
  item: { ilvl: 80, identified: true, typeLine: 'Rider Bow', sockets: [] },
  listing: {
    indexed: new Date().toISOString(),
    price: { amount: 2, currency: 'divine', type: '~price' },
    account: { name: 'a', lastCharacterName: 'b' }
  }
})

describe('dados do PoE 2', () => {
  it('todo texto de mod acha um registro', () => {
    const missing: string[] = []
    let checked = 0
    for (const line of stats.split('\n').filter(Boolean)) {
      const sg = JSON.parse(line) as StatOrGroup
      for (const s of 'stats' in sg ? sg.stats : [sg]) {
        for (const m of s.matchers) {
          for (const str of m.advanced ? [m.string, m.advanced] : [m.string]) {
            checked++
            if (!STAT_BY_MATCH_STR_V2(str)) missing.push(str)
          }
        }
      }
    }
    expect(missing).toEqual([])
    expect(checked).toBeGreaterThan(3000)
  })

  it('os mods que só a lista do site tem também são reconhecidos', () => {
    const texts = Object.keys((JSON.parse(trade) as { stats: object }).stats)
    expect(texts.length).toBeGreaterThan(3000)
    expect(texts.filter((x) => !TRADE_STAT_BY_MATCH_STR(x))).toEqual([])
  })

  it('os mods citados no código dos filtros existem nos dados', () => {
    expect(missingStats()).toEqual([])
  })
})

describe('busca na trade do PoE 2 (código do Exiled Exchange 2)', () => {
  it('arma rara: DPS como propriedade, com a escolha do elemento', () => {
    const p = prep(BOW)
    expect(p.item.rarity).toBe(ItemRarity.Rare)
    expect(unknownMods(p.item)).toEqual([])
    const preset = activeOf(p)
    expect(searchKind(p.item, preset)).toBe('trade')
    const edps = preset.stats.find((s) => s.tradeId[0] === 'item.elemental_dps')!
    expect(edps.text).toBe('Elemental DPS: #')
    expect(statOptions(edps).map((o) => o.label)).toEqual(['Any', 'Lightning'])
    statOptions(edps)[1].select()
    expect(statOptions(edps).map((o) => o.on)).toEqual([false, true])
    expect(edps.disabled).toBe(false)
  })

  it('compra imediata por padrão; "offline" inclui todos; a página seguinte usa a mesma busca', async () => {
    const bodies: Array<{ query: { status: { option: string }; filters: object } }> = []
    const fetched: string[][] = []
    setTradeTransport({
      search: async (league, body) => {
        expect(league).toBe(LEAGUE)
        bodies.push(body as (typeof bodies)[number])
        return { id: 'Q1', total: 12, result: Array.from({ length: 12 }, (_, i) => hex(i)) }
      },
      fetch: async (ids) => {
        fetched.push(ids)
        return { result: ids.map(listing) }
      },
      exchange: async () => ({ error: { code: 0, message: 'unexpected' } })
    })
    const p = prep(BOW)
    const { filters, stats: s } = activeOf(p)
    const found = await searchTrade(filters, s, p.item)
    expect(found.url).toBe('https://www.pathofexile.com/trade2/search/poe2/Conquerors%20of%20Wraeclast/Q1')
    expect(found.listings[0]).toMatchObject({ priceAmount: 2, priceCurrency: 'divine', itemLevel: '80', accountStatus: 'offline' })
    expect(await moreListings(found)).toHaveLength(2)
    expect(fetched.map((f) => f.length)).toEqual([10, 2])

    filters.trade.merchantOnly = false
    await searchTrade(filters, s, p.item)
    filters.trade.offline = true
    await searchTrade(filters, s, p.item)
    expect(bodies.map((b) => b.query.status.option)).toEqual(['securable', 'available', 'any'])
    expect(bodies[0].query.filters).toMatchObject({ type_filters: { filters: { category: { option: 'weapon.bow' } } } })
  })

  it('currency: troca em massa paga em divine, exalted e chaos, menos com ela mesma', async () => {
    const asked: Array<{ query: { have: string[]; want: string[]; status: { option: string } } }> = []
    setTradeTransport({
      search: async () => ({ error: { code: 0, message: 'unexpected' } }),
      fetch: async () => ({ error: { code: 0, message: 'unexpected' } }),
      exchange: async (_league, body) => {
        asked.push(body as (typeof asked)[number])
        const offer = (i: number, currency: string, amount: number) => ({
          id: hex(i),
          listing: {
            indexed: new Date().toISOString(),
            offers: [{ exchange: { currency, amount }, item: { amount: 1, stock: 5 } }],
            account: { name: 'a', lastCharacterName: 'b', online: {} }
          }
        })
        return { id: 'X1', total: 2, result: { a: offer(1, 'exalted', 64), b: offer(2, 'exalted', 63) } }
      }
    })
    const p = prep(t('Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', '--------', 'Stack Size: 3/10'))
    const preset = activeOf(p)
    expect(searchKind(p.item, preset)).toBe('bulk')
    const r = await searchBulk(p.item, preset.filters)
    expect(asked[0].query).toMatchObject({ have: ['exalted', 'chaos'], want: ['divine'], status: { option: 'online' } })
    // Moeda sem nenhuma oferta não vira uma tabela vazia.
    expect(r.results.map((x) => [x.haveTag, x.listed.map((l) => l.exchangeAmount)])).toEqual([['exalted', [63, 64]]])
    expect(r.url).toBe('https://www.pathofexile.com/trade2/exchange/poe2/Conquerors%20of%20Wraeclast/X1')
  })

  it('único não identificado: lista os únicos da base e pesquisa o escolhido', () => {
    const unid = (cls: string, base: string) => prep(t(`Item Class: ${cls}`, 'Rarity: Unique', base, '--------', 'Item Level: 81', '--------', 'Unidentified'))
    const p = unid('Amulets', 'Stellar Amulet')
    const names = uniqueCandidates(p.item).map((u) => u.name)
    // Fellflight só existe na lista do site: os dados do Exiled Exchange 2 ainda não o têm.
    expect(names).toContain('Fellflight')
    expect(names.length).toBeGreaterThan(1)
    const chosen = prepareItem(identifyAs(uniqueCandidates(p.item).find((u) => u.name === 'Fellflight')!, p.item), { league: LEAGUE })
    expect(uniqueCandidates(chosen.item)).toEqual([])
    expect(activeOf(chosen).filters.searchExact).toMatchObject({ name: 'Fellflight' })
    // Base com um único só: já é ele.
    const only = unid('Foci', 'Crystal Focus')
    expect(uniqueCandidates(only.item)).toEqual([])
    expect(only.item.info.name).toBe('The Eternal Spark')
  })

  it('tablet mágico é reconhecido pela base', () => {
    const p = prep(t('Item Class: Tablet', 'Rarity: Magic', 'Breeding Breach Tablet', '--------', 'Item Level: 79', '--------', '10 uses remaining'))
    expect(p.item.info.refName).toBe('Breach Tablet')
  })

  it('texto que não é de item vira erro, não exceção', () => {
    expect(prepareCheck('hello', { league: LEAGUE })).toHaveProperty('error')
  })
})
