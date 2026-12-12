// Adapted from Awakened PoE Trade (MIT, see ../../LICENSE): renderer/src/assets/data/index.ts.
// Same exported API; instead of the fnv1a binary indexes generated at build time, the lookups are
// built in memory from the ndjson when the data is loaded (see src/trade/lookups.ts).
import type { BaseType, DropEntry, Stat, StatOrGroup, StatMatcher, TranslationDict } from './interfaces'
import CLIENT_STRINGS_EN from './client_strings.en.js'
import { itemLookups, linesIncluding, statLookups } from '../../../lookups'

export * from './interfaces'

export let ITEM_DROP: DropEntry[] = []
export let CLIENT_STRINGS: TranslationDict = CLIENT_STRINGS_EN as unknown as TranslationDict
export let CLIENT_STRINGS_REF: TranslationDict = CLIENT_STRINGS_EN as unknown as TranslationDict
export let APP_PATRONS: Array<{ from: string; months: number; style: number }> = []

export let ITEM_BY_TRANSLATED: (ns: BaseType['namespace'], name: string) => BaseType[] | undefined = () => undefined
export let ITEM_BY_REF: (ns: BaseType['namespace'], name: string) => BaseType[] | undefined = () => undefined
export let ITEMS_ITERATOR: (includes: string, andIncludes?: string[]) => Generator<BaseType> = function* () {}

export let ALTQ_GEM_NAMES: () => Generator<string> = function* () {}
export let REPLICA_UNIQUE_NAMES: () => Generator<string> = function* () {}

export let STAT_BY_MATCH_STR: (name: string) => { matcher: StatMatcher; stat: Stat } | undefined = () => undefined
export let STAT_BY_MATCH_STR_V2: (name: string) => StatOrGroup | undefined = () => undefined
export let STAT_BY_REF_V2: (name: string) => StatOrGroup | undefined = () => undefined
export let STATS_ITERATOR: (includes: string, andIncludes?: string[]) => Generator<Stat> = function* () {}

function itemNamesFromLines(items: Generator<BaseType>) {
  let cached: string[] | null = null
  return function* (): Generator<string> {
    if (!cached) cached = [...items].map((i) => i.name)
    yield* cached
  }
}

export function loadItems(ndjson: string): void {
  const items = itemLookups<BaseType>(ndjson)
  ITEM_BY_TRANSLATED = items.byName
  ITEM_BY_REF = items.byRef
  ITEMS_ITERATOR = linesIncluding<BaseType>(ndjson)
  ALTQ_GEM_NAMES = itemNamesFromLines(ITEMS_ITERATOR('altQuality":["Anomalous'))
  REPLICA_UNIQUE_NAMES = itemNamesFromLines(ITEMS_ITERATOR('refName":"Replica'))
}

export function loadStats(ndjson: string): void {
  const stats = statLookups<Stat, StatOrGroup>(ndjson)
  STAT_BY_REF_V2 = stats.byRef
  STAT_BY_MATCH_STR_V2 = stats.byMatchStr
  STAT_BY_MATCH_STR = stats.oneByMatchStr
  STATS_ITERATOR = stats.iterate
}

export function pseudoStatByRef(ref: string): Stat | undefined {
  const statOrGroup = STAT_BY_REF_V2(ref)
  if (statOrGroup != null && 'stats' in statOrGroup) {
    return statOrGroup.stats.find((s) => s.ref === ref && 'pseudo' in s.trade.ids)
  }
  return statOrGroup
}

/** Marks a stat text used in code (upstream validates them at startup). */
export function stat(text: string): string {
  return text
}

/** Loads the English data (the only language the app supports). */
export function init(data: { stats: string; items: string }): void {
  CLIENT_STRINGS = CLIENT_STRINGS_EN as unknown as TranslationDict
  CLIENT_STRINGS_REF = CLIENT_STRINGS
  ITEM_DROP = []
  APP_PATRONS = []
  loadItems(data.items)
  loadStats(data.stats)
}
