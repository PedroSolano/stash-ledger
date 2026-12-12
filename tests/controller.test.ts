import { describe, expect, it, vi } from 'vitest'
import { Controller, type NinjaStatus, type Platform } from '../src/core/controller'
import type { CompactPrices } from '../src/core/pricing/ninja'

const DIVINE_TEXT = ['Item Class: Stackable Currency', 'Rarity: Currency', 'Divine Orb', '--------', 'Stack Size: 2/20'].join('\n')

const prices = (div: number): CompactPrices => ({ exchange_Currency: { k: 'e', div, l: [['Divine Orb', div, '', 1e6]] } })

/** Plataforma falsa: cache local velho (2 dias) e uma rede que só responde quando o teste mandar. */
function fakePlatform(opts: { hasCache: boolean }) {
  let cats: CompactPrices | null = opts.hasCache ? prices(200) : null
  let updatedAt: number | null = opts.hasCache ? Date.now() - 2 * 86_400_000 : null
  let finishRefresh: () => void = () => undefined
  const refresh = vi.fn(
    () =>
      new Promise<NinjaStatus>((resolve) => {
        finishRefresh = () => {
          cats = prices(250)
          updatedAt = Date.now()
          resolve({ updatedAt, categories: 1, failed: [] })
        }
      })
  )
  const p = {
    appInfo: async () => ({ version: 'test', secureStorage: true }),
    storeGet: async <T,>(name: string) => (name === 'settings' ? ({ league: 'Covens' } as T) : null),
    storeSet: async () => undefined,
    configure: async () => undefined,
    configureHotkeys: async () => undefined,
    authStatus: async () => ({ loggedIn: false }),
    ninjaStatus: async () => ({ updatedAt, categories: cats ? 1 : 0, failed: [] }),
    ninjaRefresh: refresh,
    ninjaPrices: async () => cats,
    logError: async () => undefined
  } as unknown as Platform
  return { p, refresh, finish: () => finishRefresh() }
}

const tick = () => new Promise((r) => setTimeout(r, 0))

describe('price check sem esperar a rede', () => {
  it('responde na hora com o cache velho e troca o índice quando a atualização chega', async () => {
    const f = fakePlatform({ hasCache: true })
    const c = new Controller(f.p, { progress: () => undefined, snapshot: () => undefined })
    await c.init()
    const first = await c.priceCheck(DIVINE_TEXT)
    expect(first.unitChaos).toBe(200)
    // A atualização foi pedida em segundo plano, mas o atalho não esperou por ela.
    expect(f.refresh).toHaveBeenCalledTimes(1)
    f.finish()
    await tick()
    await tick()
    expect((await c.priceCheck(DIVINE_TEXT)).unitChaos).toBe(250)
    expect(f.refresh).toHaveBeenCalledTimes(1)
  })

  it('sem cache nenhum, espera a rede (não há o que mostrar)', async () => {
    const f = fakePlatform({ hasCache: false })
    const c = new Controller(f.p, { progress: () => undefined, snapshot: () => undefined })
    await c.init()
    const pending = c.priceCheck(DIVINE_TEXT)
    await tick()
    f.finish()
    expect((await pending).unitChaos).toBe(250)
  })

  it('aquece o índice ao abrir quando o price check está ligado', async () => {
    const f = fakePlatform({ hasCache: true })
    const c = new Controller(f.p, { progress: () => undefined, snapshot: () => undefined })
    await c.init()
    expect(c.warmPriceCheck()).toBe(true)
    await tick()
    await tick()
    expect(f.refresh).toHaveBeenCalledTimes(1)
  })
})

describe('PoE 1 e PoE 2', () => {
  function setup() {
    const f = fakePlatform({ hasCache: true })
    const ninjaPrices = vi.fn(async (_league: string, game?: string) => prices(game === 'poe2' ? 60 : 200))
    const ninjaLeagues = vi.fn(async (game?: string) => (game === 'poe2' ? ['Conquerors of Wraeclast', 'Standard'] : ['Covens', 'Standard']))
    const p = { ...f.p, ninjaLeagues, ninjaPrices } as unknown as Platform
    const updated = vi.fn()
    const c = new Controller(p, { progress: () => undefined, snapshot: () => undefined, prices: updated })
    return { c, f, ninjaLeagues, ninjaPrices, updated }
  }

  it('cada jogo tem a sua liga e a sua lista de ligas', async () => {
    const { c, ninjaLeagues } = setup()
    await c.init()
    expect(c.game()).toBe('poe1')
    const s = await c.selectGame('poe2')
    expect(s.settings.game).toBe('poe2')
    expect(await c.listLeagues()).toEqual(['Conquerors of Wraeclast', 'Standard'])
    expect(ninjaLeagues).toHaveBeenLastCalledWith('poe2')
    await c.selectLeague('Standard')
    expect(c.league()).toBe('Standard')
    // A liga do PoE 1 não mudou.
    expect(c.league('poe1')).toBe('Covens')
    await c.selectGame('poe1')
    expect(c.league()).toBe('Covens')
    expect(c.league('poe2')).toBe('Standard')
  })

  it('cada item recebe o preço do jogo de onde foi copiado', async () => {
    const { c, ninjaPrices } = setup()
    await c.init()
    // Sem liga do PoE 2 não há preço (e o do PoE 1 nunca é usado no lugar).
    const none = await c.priceCheck(DIVINE_TEXT, 'poe2')
    expect(none.unitChaos).toBeUndefined()
    expect(none.message).toMatch(/Path of Exile 2 league/)
    await c.selectGame('poe2')
    // A mesma liga nos dois jogos: os preços não se misturam.
    await c.selectLeague('Covens')
    expect(await c.priceCheck(DIVINE_TEXT, 'poe2')).toMatchObject({ unitChaos: 60, unit: 'ex' })
    const one = await c.priceCheck(DIVINE_TEXT, 'poe1')
    expect(one.unitChaos).toBe(200)
    expect(one.unit).toBeUndefined()
    expect(ninjaPrices).toHaveBeenCalledWith('Covens', 'poe2')
    expect(ninjaPrices).toHaveBeenCalledWith('Covens', 'poe1')
  })

  it('a lista de preços do PoE 2 avisa quando chegam preços novos', async () => {
    const { c, f, updated } = setup()
    await c.init()
    expect(await c.priceList()).toBeNull()
    await c.selectGame('poe2')
    await c.selectLeague('Standard')
    const list = await c.priceList()
    expect(list).toMatchObject({ league: 'Standard', divine: 60 })
    expect(list?.rows.map((r) => r.name)).toEqual(['Divine Orb'])
    expect(updated).not.toHaveBeenCalled()
    f.finish()
    await tick()
    await tick()
    expect(updated).toHaveBeenCalledWith('poe2')
  })

  it('rejeita jogo inválido', async () => {
    const { c } = setup()
    await c.init()
    await expect(c.selectGame('poe3' as never)).rejects.toThrow()
  })
})
