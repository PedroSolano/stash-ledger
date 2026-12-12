/**
 * Buscas em memória nos dados de mods e bases (ndjson) do Awakened (PoE 1) e do Exiled Exchange 2
 * (PoE 2), no lugar dos índices fnv1a que os originais geram no build. O texto fica inteiro na
 * memória e cada busca relê só a sua linha: quem chama altera o resultado (junção de ids da trade).
 */
interface ItemRecord {
  namespace: string
  name: string
  refName: string
}
interface Matcher {
  string: string
  advanced?: string
}
interface StatRecord {
  ref: string
  matchers: Matcher[]
}

/** Registros cujas linhas contêm `includes` (e todos os `andIncludes`). */
export function linesIncluding<T>(ndjson: string) {
  // it's preferable that passed `searchString` has good entropy
  return function* (searchString: string, andIncludes: string[] = []): Generator<T> {
    let start = 0
    while (start !== ndjson.length) {
      const matchPos = ndjson.indexOf(searchString, start)
      if (matchPos === -1) break
      start = ndjson.lastIndexOf('\n', matchPos) + 1
      const end = ndjson.indexOf('\n', matchPos)
      const jsonLine = ndjson.slice(start, end === -1 ? undefined : end)
      if (andIncludes.every((str) => jsonLine.includes(str))) {
        yield JSON.parse(jsonLine) as T
      }
      if (end === -1) break
      start = end + 1
    }
  }
}

/** Passa por todas as linhas, com a posição de cada uma. */
function scanLines(ndjson: string, each: (record: unknown, start: number) => void): void {
  let start = 0
  while (start < ndjson.length) {
    let end = ndjson.indexOf('\n', start)
    if (end === -1) end = ndjson.length
    if (end > start) each(JSON.parse(ndjson.slice(start, end)), start)
    start = end + 1
  }
}

function lineAt<T>(ndjson: string, start: number): T {
  let end = ndjson.indexOf('\n', start)
  if (end === -1) end = ndjson.length
  return JSON.parse(ndjson.slice(start, end)) as T
}

export function itemLookups<T extends ItemRecord>(ndjson: string) {
  const byName = new Map<string, number[]>()
  const byRef = new Map<string, number[]>()
  const push = (m: Map<string, number[]>, k: string, v: number) => {
    const list = m.get(k)
    if (list) list.push(v)
    else m.set(k, [v])
  }
  scanLines(ndjson, (r, start) => {
    const rec = r as ItemRecord
    push(byName, `${rec.namespace}::${rec.name}`, start)
    push(byRef, `${rec.namespace}::${rec.refName}`, start)
  })
  const find = (m: Map<string, number[]>) => (ns: string, name: string) => m.get(`${ns}::${name}`)?.map((o) => lineAt<T>(ndjson, o))
  return { byName: find(byName), byRef: find(byRef) }
}

/**
 * Texto de mod sem as dicas entre parênteses do formato avançado, em minúsculas.
 * "Raised Spectres (Animated Weapons-Holy Armaments) is Doubled" e o "Raised Spectres(...) is Doubled"
 * que o jogo copia quando abrevia viram ambos "raised spectres is doubled". Só some parêntese com
 * letras ou "..."; faixas de roll ("(12-16)") ficam.
 */
export function hintless(s: string): string {
  return s
    .replace(/\s*\((?:\.\.\.|…|[^()]*[A-Za-z][^()]*)\)/g, '')
    .replace(/[ \t]+/g, ' ')
    .toLowerCase()
}

const AMBIGUOUS = -1

/** `S`: um mod; `G`: um registro do arquivo (um mod ou um grupo de mods com o mesmo texto). */
export function statLookups<S extends StatRecord, G extends S | { stats: S[] }>(ndjson: string) {
  const listOf = (sg: G): S[] => ('stats' in sg ? sg.stats : [sg as S])
  const textsOf = (m: Matcher) => (m.advanced ? [m.string, m.advanced] : [m.string])
  const refs = new Map<string, number>()
  const exact = new Map<string, number>()
  // Palavras-chave do jogo vêm com maiúscula no texto copiado ("deal damage 6% Faster") e minúscula
  // nos dados ("faster"); se a busca exata falhar, tenta sem diferenciar maiúsculas.
  const lower = new Map<string, number>()
  // Último recurso: sem as dicas entre parênteses (ver `hintless`). Textos que viram o mesmo em
  // registros diferentes ficam marcados como ambíguos e nunca casam por aqui.
  const loose = new Map<string, number>()
  scanLines(ndjson, (r, start) => {
    for (const s of listOf(r as G)) {
      if (!refs.has(s.ref)) refs.set(s.ref, start)
      for (const str of s.matchers.flatMap(textsOf)) {
        if (!exact.has(str)) exact.set(str, start)
        const l = str.toLowerCase()
        if (!lower.has(l)) lower.set(l, start)
        const h = hintless(str)
        const prev = loose.get(h)
        if (prev === undefined) loose.set(h, start)
        else if (prev !== start) loose.set(h, AMBIGUOUS)
      }
    }
  })

  /**
   * Registro recém-lido (cópia própria) achado por uma busca aproximada: os matchers equivalentes
   * passam a ter o texto exato do item, para o código adiante, que compara com igualdade exata,
   * reconhecê-lo.
   */
  function adoptText(start: number, matchStr: string, same: (s: string) => string): G {
    const sg = lineAt<G>(ndjson, start)
    const key = same(matchStr)
    for (const m of listOf(sg).flatMap((s) => s.matchers)) {
      if (same(m.string) === key) m.string = matchStr
      if (m.advanced && same(m.advanced) === key) m.advanced = matchStr
    }
    return sg
  }

  function byRef(ref: string): G | undefined {
    const start = refs.get(ref)
    return start === undefined ? undefined : lineAt<G>(ndjson, start)
  }

  function byMatchStr(matchStr: string): G | undefined {
    const e = exact.get(matchStr)
    if (e !== undefined) return lineAt<G>(ndjson, e)
    const l = lower.get(matchStr.toLowerCase())
    if (l !== undefined) return adoptText(l, matchStr, (s) => s.toLowerCase())
    const h = loose.get(hintless(matchStr))
    return h === undefined || h === AMBIGUOUS ? undefined : adoptText(h, matchStr, hintless)
  }

  /** Só quando o texto identifica um único mod do registro. */
  function oneByMatchStr(matchStr: string): { stat: S; matcher: S['matchers'][number] } | undefined {
    const sg = byMatchStr(matchStr)
    if (!sg) return undefined
    const is = (m: Matcher) => m.string === matchStr || m.advanced === matchStr
    const stats = 'stats' in sg ? sg.stats.filter((s) => s.matchers.some(is)) : listOf(sg)
    if (stats.length !== 1) return undefined
    return { stat: stats[0], matcher: stats[0].matchers.find(is)! }
  }

  const groups = linesIncluding<G>(ndjson)
  function* iterate(includes: string, andIncludes?: string[]): Generator<S> {
    for (const sg of groups(includes, andIncludes)) yield* listOf(sg)
  }

  return { byRef, byMatchStr, oneByMatchStr, iterate }
}
