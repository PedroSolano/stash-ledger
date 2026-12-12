import { comboLabel } from '../../../shared/hotkeys'
import type { AppState } from '../../../shared/types'

interface Props {
  state: AppState
  leagues: string[]
  onLeague(league: string): void
  onSettings(): void
}

/**
 * Tela do Path of Exile 2. A stash do PoE 2 ainda não tem API (a da GGG é só do PoE 1), então
 * aqui ficam a liga e o que já funciona; preços e price check do PoE 2 chegam nas próximas versões.
 */
export function Poe2Home({ state, leagues, onLeague, onSettings }: Props) {
  const s = state.settings
  const league = s.league2
  const keys = s.hotkeysEnabled
  return (
    <div className="app">
      <div className="topbar">
        <select className="select" aria-label="Path of Exile 2 league" value={league ?? ''} onChange={(e) => onLeague(e.target.value)}>
          {!leagues.length && league && <option value={league}>{league}</option>}
          {!leagues.length && !league && <option value="">Loading leagues…</option>}
          {leagues.map((l) => (
            <option key={l} value={l}>
              {l}
            </option>
          ))}
        </select>
        <span className="spacer" />
        <span className="pill">Path of Exile 2</span>
        <button className="btn ghost" onClick={onSettings} aria-label="Settings">
          ⚙ Settings
        </button>
      </div>
      <div className="content">
        <div className="poe2-home">
          <div className="frame card">
            <div className="card-head">
              <h2>Path of Exile 2</h2>
              <span className="sub">detected automatically when the game opens</span>
            </div>
            <ul>
              <li className="ok">
                Overlay{keys && s.overlayKey ? ` (${comboLabel(s.overlayKey)})` : ''} and chat hotkeys work in PoE 2.
              </li>
              <li className="soon">Prices from poe.ninja: next update.</li>
              <li className="soon">
                Price check{keys && s.priceCheckKey ? ` (${comboLabel(s.priceCheckKey)})` : ''} and trade search: coming soon.
              </li>
              <li>
                Stash value, drop siren and history are Path of Exile 1 only for now: GGG's stash API doesn't cover PoE 2
                yet. Switch to <strong>PoE 1</strong> at the top to see them.
              </li>
            </ul>
          </div>
        </div>
        <div className="disclaimer">This product isn't affiliated with or endorsed by Grinding Gear Games in any way. Prices: poe.ninja.</div>
      </div>
    </div>
  )
}
