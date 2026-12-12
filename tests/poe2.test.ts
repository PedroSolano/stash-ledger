import { describe, expect, it } from 'vitest'
import { checkPrice } from '../src/core/pricecheck'
import type { CompactPrices } from '../src/core/pricing/ninja'
import { PriceIndex } from '../src/core/pricing/priceIndex'
import { POE2_PRICING, priceRows } from '../src/core/pricing/priceItem2'
import { price } from '../src/renderer/src/lib/format'

// Cache compacto do PoE 2 como o backend grava (compact2 em ninja.rs): valores em exalted.
const unique = (name: string, base: string, value: number, listings: number) =>
  [name, base, '', 0, 0, 0, 0, 0, -1, value, listings, 0, '/gen/image/x.png'] as const
const tablet = (name: string, rarity: string, value: number) => [name, name, rarity, 0, 0, 0, 0, 0, -1, value, 100, 0, ''] as const

const prices = {
  exchange_Currency: {
    k: 'e',
    div: 60,
    l: [
      ['Divine Orb', 60, 'https://assets.poe.ninja/d.webp', 60000],
      ['Exalted Orb', 1, '', 60000],
      ['Chaos Orb', 4, '', 60000],
      // 1/6 de unidade negociada: quase ninguém trocou.
      ['Mirror of Kalandra', 6000, '', 1000]
    ]
  },
  exchange_UncutGems: { k: 'e', l: [['Uncut Skill Gem (Level 19)', 12, '', 900], ['Uncut Skill Gem (Level 18)', 2, '', 900]] },
  exchange_LineageSupportGems: { k: 'e', l: [["Ahn's Citadel", 90, '', 900]] },
  item_UniqueArmours: {
    k: 'i',
    l: [
      unique('Atziri\'s Acuity', 'Stocky Mitts', 30, 12),
      unique('Atziri\'s Acuity', 'Vaal Mitts', 400, 80),
      unique('The Eternal Spark', 'Crystal Focus', 5, 200),
      unique('Rare Focus', 'Crystal Focus', 120, 3)
    ]
  },
  item_PrecursorTablets: { k: 'i', l: [tablet('Breach Tablet', 'Normal', 4), tablet('Breach Tablet', 'Magic', 5), tablet('Breach Tablet', 'Rare', 36)] }
} as unknown as CompactPrices

const idx = PriceIndex.fromCompact(prices)
const check = (...lines: string[]) => checkPrice(lines.join('\n'), idx, POE2_PRICING, { league: 'Conquerors of Wraeclast', updatedAt: 1 }, 'poe2')
const SEP = '--------'

describe('preços do PoE 2', () => {
  it('moedas em exalted, com a pilha inteira', () => {
    const r = check('Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', SEP, 'Stack Size: 3/20')
    expect(r).toMatchObject({ ok: true, unit: 'ex', unitChaos: 60, totalChaos: 180, divineChaos: 60, confidence: 'high' })
    expect(r.icon).toBe('https://assets.poe.ninja/d.webp')
  })

  it('gemas não lapidadas: cada nível tem o seu preço', () => {
    const r = check('Item Class: Uncut Skill Gems', 'Rarity: Currency', 'Uncut Skill Gem (Level 19)', SEP, 'Creates a Skill Gem or Level an existing gem to level 19')
    expect(r.unitChaos).toBe(12)
  })

  it('gema de linhagem (raridade Gem) sai pelo câmbio', () => {
    expect(check('Item Class: Support Gems', 'Rarity: Gem', "Ahn's Citadel", SEP, 'Support').unitChaos).toBe(90)
  })

  it('menos de uma unidade negociada é baixa confiança', () => {
    expect(check('Item Class: Stackable Currency', 'Rarity: Currency', 'Mirror of Kalandra').confidence).toBe('low')
  })

  it('o mesmo único em duas bases: vale o preço da base do item', () => {
    const of = (base: string) => check('Item Class: Gloves', 'Rarity: Unique', "Atziri's Acuity", base, SEP, 'Requires: Level 26, 43 (augmented) Int', SEP, 'Item Level: 81')
    expect(of('Vaal Mitts')).toMatchObject({ unitChaos: 400, approximate: false })
    expect(of('Stocky Mitts').unitChaos).toBe(30)
    // Base que o poe.ninja não lista: a mais barata, marcada como aproximada.
    expect(of('Other Mitts')).toMatchObject({ unitChaos: 30, approximate: true })
  })

  it('único não identificado lista os possíveis, mesmo com qualidade no nome', () => {
    const r = check('Item Class: Foci', 'Rarity: Unique', 'Superior Crystal Focus', SEP, 'Item Level: 81', SEP, 'Unidentified')
    expect(r.candidates?.map((c) => c.name)).toEqual(['Rare Focus', 'The Eternal Spark'])
    expect(r.candidates?.[1].icon).toBe('https://web.poecdn.com/gen/image/x.png')
    expect(r).toMatchObject({ unitChaos: 5, approximate: true })
  })

  it('tablets: preço pela base e pela raridade', () => {
    expect(check('Item Class: Tablet', 'Rarity: Rare', 'Planar Challenge', 'Breach Precursor Tablet', SEP, 'Item Level: 84').unitChaos).toBe(36)
    expect(check('Item Class: Tablet', 'Rarity: Magic', 'Brimming Breach Tablet of the Hunt', SEP, 'Item Level: 80').unitChaos).toBe(5)
    expect(check('Item Class: Tablet', 'Rarity: Normal', 'Breach Tablet', SEP, 'Item Level: 80').unitChaos).toBe(4)
  })

  it('raros não têm preço no poe.ninja', () => {
    const r = check('Item Class: Wands', 'Rarity: Rare', 'Doom Song', 'Volatile Wand', SEP, 'Requires: 113 Intelligence', SEP, 'Item Level: 69')
    expect(r.unitChaos).toBeUndefined()
    expect(r.message).toMatch(/no price/)
  })

  it('a lista de preços traz tudo, do mais caro ao mais barato, com chaves únicas', () => {
    const rows = priceRows(idx)
    expect(rows).toHaveLength(14)
    expect(rows[0]).toMatchObject({ name: 'Mirror of Kalandra', confidence: 'low' })
    expect(rows.map((r) => r.value)).toEqual([...rows.map((r) => r.value)].sort((a, b) => b - a))
    expect(new Set(rows.map((r) => r.key)).size).toBe(rows.length)
  })

  it('formata em ex e div', () => {
    expect(price(12, 60, 'ex')).toBe('12 ex')
    expect(price(90, 60, 'ex')).toBe('1.5 div')
    expect(price(0.002, 60, 'ex')).toBe('<0.01 ex')
    expect(price(12, 150)).toBe('12 c')
  })
})
