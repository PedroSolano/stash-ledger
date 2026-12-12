// Só desenvolvimento: simula o backend Rust para a janela principal rodar no navegador com uma
// sessão e um snapshot de exemplo (http://127.0.0.1:5173/dev/app.html).
export {}

const now = Date.now()
const TABS = [
  { id: 'aaaaaaaaaa01', name: 'Currency', chaos: 21000, itemCount: 40, type: 'CurrencyStash' },
  { id: 'aaaaaaaaaa02', name: 'Dump', chaos: 9800, itemCount: 112, type: 'QuadStash' },
  { id: 'aaaaaaaaaa03', name: 'Uniques', chaos: 0, itemCount: 0, type: 'UniqueStash' },
  { id: 'aaaaaaaaaa04', name: 'Fragments', chaos: 3400, itemCount: 30, type: 'FragmentStash' }
]
const item = (name: string, typeLine: string, frameType: number, quantity: number, unitChaos: number, tab: string, extra = {}) => ({
  key: `${frameType}|${name}|${typeLine}`,
  name,
  typeLine,
  icon: '',
  frameType,
  quantity,
  unitChaos,
  totalChaos: unitChaos * quantity,
  counted: true,
  confidence: 'high',
  tabs: [tab],
  ...extra
})
const latest = {
  id: 's1',
  takenAt: now - 4 * 60_000,
  league: 'Keepers',
  totalChaos: 34200,
  divineChaos: 150,
  itemCount: 182,
  pricedCount: 160,
  tabs: TABS,
  pricesUpdatedAt: now - 12 * 60_000,
  items: [
    item('', 'Divine Orb', 5, 98, 150, 'Currency', { category: 'Currency' }),
    item('Headhunter', 'Leather Belt', 3, 1, 9000, 'Dump', { category: 'UniqueAccessory' }),
    item('', "The Maven's Writ", 0, 12, 67, 'Fragments', { category: 'Fragment' }),
    item('', 'Chaos Orb', 5, 1800, 1, 'Currency', { category: 'Currency' }),
    item('', 'Empower Support', 4, 1, 765, 'Dump', { category: 'SkillGem', detail: '4c' }),
    item('', 'The Nurse', 6, 2, 200, 'Dump', { category: 'DivinationCard' }),
    item('The Covenant', 'Spidersilk Robe', 3, 1, 990, 'Dump', { category: 'UniqueArmour', detail: '6L' }),
    item('', 'Stygian Vise', 2, 1, 333, 'Dump', { category: 'BaseType', detail: 'ilvl 86' })
  ]
}
const history = Array.from({ length: 40 }, (_, i) => ({
  id: `h${i}`,
  takenAt: now - (39 - i) * 36 * 60_000,
  league: 'Keepers',
  totalChaos: 26000 + i * 210 + Math.sin(i / 3) * 900,
  divineChaos: 150,
  itemCount: 170,
  pricedCount: 150,
  tabs: TABS
}))

// Preços do PoE 2 no formato compacto do backend (valores em exalted).
const u = (name: string, base: string, value: number, listings: number) => [name, base, '', 0, 0, 0, 0, 0, -1, value, listings, 0, '']
const POE2_PRICES = {
  exchange_Currency: {
    k: 'e',
    div: 63.67,
    l: [
      ['Mirror of Kalandra', 6431, '', 1071],
      ["Hinekora's Lock", 3721, '', 90000],
      ['Divine Orb', 63.67, '', 900000],
      ['Chaos Orb', 3.94, '', 500000],
      ['Exalted Orb', 1, '', 900000],
      ['Orb of Augmentation', 0.02362, '', 4000],
      ['Scroll of Wisdom', 0.0012, '', 900]
    ]
  },
  exchange_UncutGems: { k: 'e', l: [['Uncut Skill Gem (Level 19)', 14.2, '', 9000]] },
  exchange_LineageSupportGems: { k: 'e', l: [["Ahn's Citadel", 95, '', 900]] },
  item_UniqueArmours: { k: 'i', l: [u("Atziri's Acuity", 'Vaal Mitts', 410, 80), u("Atziri's Acuity", 'Stocky Mitts', 30, 4)] },
  item_PrecursorTablets: { k: 'i', l: [['Breach Tablet', 'Breach Tablet', 'Rare', 0, 0, 0, 0, 0, -1, 38, 58, 0, '']] }
}

const settings = {
  league: 'Keepers',
  selectedTabs: { 'session:Keepers': TABS.map((t) => t.id) },
  autoSnapshotMinutes: 5
}

;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: 'main' }, currentWebview: { windowLabel: 'main', label: 'main' } },
  transformCallback: () => 1,
  invoke: async (cmd: string, args: Record<string, unknown>) => {
    switch (cmd) {
      case 'app_info':
        return { version: '0.6.2-dev', secureStorage: true }
      case 'auth_status':
        return { loggedIn: true, method: 'session', username: 'Exile#1234' }
      case 'ninja_leagues':
        return args.game === 'poe2' ? ['Conquerors of Wraeclast', 'Standard'] : ['Keepers', 'Standard']
      // ?game=poe2 simula o PoE 2 aberto quando o app abriu.
      case 'game_last_seen':
        return new URLSearchParams(location.search).get('game')
      case 'ninja_status':
      case 'ninja_refresh':
        return { updatedAt: now - 12 * 60_000, categories: args.game === 'poe2' ? 5 : 0, failed: [] }
      case 'ninja_prices':
        return args.game === 'poe2' ? POE2_PRICES : null
      case 'store_get':
        if (args.name === 'settings') return settings
        if (String(args.name).endsWith('-latest')) return latest
        if (String(args.name).endsWith('-history')) return history
        return null
      case 'plugin:event|listen':
        return 1
      case 'main_visibility':
        return { visible: true, overlay: false }
      default:
        return null
    }
  }
}
