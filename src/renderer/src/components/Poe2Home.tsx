import { useEffect, useMemo, useState } from 'react'
import { comboLabel } from '../../../shared/hotkeys'
import type { AppState, PriceList } from '../../../shared/types'
import { ago, categoryLabel, num, price, rarityClass } from '../lib/format'

interface Props {
  state: AppState
  leagues: string[]
  /** Andamento do download de preços (null: nada em andamento). */
  status: string | null
  onLeague(league: string): void
  onSettings(): void
  onError(e: unknown): void
}

const PAGE = 100

/**
 * Tela do Path of Exile 2: a lista de preços do poe.ninja (em exalted/divine). A stash do PoE 2 ainda
 * não tem API (a da GGG é só do PoE 1), então não há patrimônio, histórico nem sirene aqui.
 */
export function Poe2Home({ state, leagues, status, onLeague, onSettings, onError }: Props) {
  const s = state.settings
  const league = s.league2
  const [list, setList] = useState<PriceList | null>(null)
  const [failed, setFailed] = useState(false)
  const [query, setQuery] = useState('')
  const [category, setCategory] = useState('')
  const [limit, setLimit] = useState(PAGE)

  useEffect(() => {
    let alive = true
    const load = (): void => {
      setFailed(false)
      window.api
        .getPriceList()
        .then((l) => alive && setList(l))
        .catch((e) => {
          if (!alive) return
          setFailed(true)
          onError(e)
        })
    }
    setList(null)
    load()
    const off = window.api.onPrices((game) => game === 'poe2' && load())
    return () => {
      alive = false
      off()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [league])

  const categories = useMemo(
    () => [...new Set(list?.rows.map((r) => r.category))].sort((a, b) => categoryLabel(a).localeCompare(categoryLabel(b), 'en')),
    [list]
  )
  const rows = useMemo(() => {
    const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
    return (list?.rows ?? []).filter((r) => {
      if (category && r.category !== category) return false
      const text = `${r.name} ${r.detail ?? ''}`.toLowerCase()
      return words.every((w) => text.includes(w))
    })
  }, [list, query, category])

  const checkKey = s.hotkeysEnabled && s.priceCheckKey ? comboLabel(s.priceCheckKey) : ''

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
        {!!list?.divine && (
          <span className="pill" title="poe.ninja exchange rates">
            1 div = {num(list.divine, 1)} ex{list.chaos > 0 ? ` = ${num(list.divine / list.chaos, 1)} chaos` : ''}
          </span>
        )}
        <span className="spacer" />
        <button className="btn ghost" onClick={onSettings} aria-label="Settings">
          ⚙ Settings
        </button>
      </div>
      <div className="statusbar" aria-live="polite">
        {status ? <span className="progress">{status}</span> : <span>{list ? `Prices updated ${ago(list.updatedAt)}` : ' '}</span>}
      </div>
      <div className="content">
        <div className="poe2-home">
          <p className="poe2-note">
            {checkKey && (
              <>
                <kbd>{checkKey}</kbd> over an item in game shows its poe.ninja price; trade search comes in the next update.{' '}
              </>
            )}
            Stash value, drop siren and history are PoE 1 only: GGG's stash API doesn't cover PoE 2 yet.
          </p>
          <div className="frame card">
            <div className="card-head">
              <h2>Prices</h2>
              {list && (
                <span className="sub">
                  {num(rows.length)} of {num(list.rows.length)} items
                </span>
              )}
            </div>
            <div className="toolbar">
              <input
                className="input"
                type="search"
                placeholder="Search item or base…"
                aria-label="Search prices"
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value)
                  setLimit(PAGE)
                }}
              />
              <select
                className="select"
                aria-label="Category"
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value)
                  setLimit(PAGE)
                }}
              >
                <option value="">All categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {categoryLabel(c)}
                  </option>
                ))}
              </select>
            </div>
            {list && rows.length > 0 && (
              <div className="table-scroll">
                <table className="table">
                  <thead>
                    <tr>
                      <th>Item</th>
                      <th>Category</th>
                      <th className="num">Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {rows.slice(0, limit).map((r) => (
                      <tr key={r.key}>
                        <td>
                          <div className="item-cell">
                            {r.icon ? (
                              <img className="item-icon" src={r.icon} alt="" loading="lazy" referrerPolicy="no-referrer" />
                            ) : (
                              <span className="item-icon placeholder" aria-hidden="true" />
                            )}
                            <div style={{ minWidth: 0 }}>
                              <div className={`item-name ${rarityClass(r.frameType)}`}>
                                {r.name}
                                {r.confidence === 'low' && (
                                  <span className="badge low" title="Few listings or trades on poe.ninja">
                                    low confidence
                                  </span>
                                )}
                              </div>
                              {r.detail && <div className="item-detail">{r.detail}</div>}
                            </div>
                          </div>
                        </td>
                        <td className="sub">{categoryLabel(r.category)}</td>
                        <td className="num">{price(r.value, list.divine, 'ex')}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
                {rows.length > limit && (
                  <div style={{ textAlign: 'center', margin: '12px 0' }}>
                    <button className="btn" onClick={() => setLimit((l) => l + PAGE)}>
                      Show more ({num(rows.length - limit)} left)
                    </button>
                  </div>
                )}
              </div>
            )}
            {list && !rows.length && <div className="empty">No items match this search.</div>}
            {!list && <div className="empty">{failed ? 'Could not load prices. The app will try again later.' : 'Loading prices…'}</div>}
          </div>
        </div>
        <div className="disclaimer">This product isn't affiliated with or endorsed by Grinding Gear Games in any way. Prices: poe.ninja.</div>
      </div>
    </div>
  )
}
