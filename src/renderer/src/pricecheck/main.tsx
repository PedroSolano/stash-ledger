import '@fontsource/cinzel/latin-700.css'
import '@fontsource/alegreya-sc/latin-500.css'
import '@fontsource/alegreya-sans/latin-400.css'
import '@fontsource/alegreya-sans/latin-500.css'
import '../game.css'
import './pricecheck.css'
import { invoke } from '@tauri-apps/api/core'
import { listen } from '@tauri-apps/api/event'
import { createRoot } from 'react-dom/client'
import type { Game, PriceCheckPayload } from '../../../shared/types'
import { engineLoader } from '../../../trade/engine'
import { PriceCheck } from './PriceCheck'

// Motor de busca de cada jogo, com seus dados de mods e bases, carregado no primeiro uso.
const loadEngine = engineLoader({
  data: async (path) => {
    const res = await fetch(`/trade-data/${path}`)
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`)
    return res.text()
  },
  // Rede da trade: pelo backend (limites de requisição e sem cookies).
  transport: (game) => ({
    search: (league, body) => invoke('trade_search', { game, league, body }),
    fetch: (ids, query) => invoke('trade_fetch', { game, ids, query }),
    exchange: (league, body) => invoke('trade_exchange', { game, league, body })
  })
})
// Adianta o do jogo aberto, para o primeiro Alt+D não esperar. Um erro aparece quando for usado.
void invoke<Game | null>('game_last_seen')
  .then((game) => loadEngine(game ?? 'poe1'))
  .catch(() => undefined)

let render: ((p: PriceCheckPayload) => void) | null = null
let queued: PriceCheckPayload | null = null

function App() {
  return (
    <PriceCheck
      loadEngine={loadEngine}
      register={(fn) => {
        render = fn
        if (queued) {
          fn(queued)
          queued = null
        }
      }}
    />
  )
}

createRoot(document.getElementById('root')!).render(<App />)

function show(p: PriceCheckPayload): void {
  if (render) render(p)
  else queued = p
}

void listen<PriceCheckPayload>('price', (e) => show(e.payload))
void invoke<PriceCheckPayload | null>('pricecheck_ready').then((p) => {
  if (p) show(p)
})
