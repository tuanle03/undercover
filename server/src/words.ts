import viPairs from './word-pairs.json'
import enPairs from './word-pairs-en.json'
import type { WordPack } from '../../shared/types'

const PACKS: Record<WordPack, string[][]> = { vi: viPairs, en: enPairs }

export const PAIR_COUNT = viPairs.length
export const pairCount = (pack: WordPack): number => PACKS[pack].length

/**
 * Pick an unused pair from the given pack. `used` keys are "<pack>:<idx>" so
 * switching packs between games never collides; a pack resets once exhausted.
 */
export function pickPair(
  used: Set<string>,
  pack: WordPack = 'vi',
): { pair: [string, string]; idx: number } {
  const pairs = PACKS[pack]
  if ([...used].filter((k) => k.startsWith(`${pack}:`)).length >= pairs.length) {
    for (const k of [...used]) if (k.startsWith(`${pack}:`)) used.delete(k)
  }
  let idx: number
  do {
    idx = Math.floor(Math.random() * pairs.length)
  } while (used.has(`${pack}:${idx}`))
  used.add(`${pack}:${idx}`)
  return { pair: pairs[idx] as [string, string], idx }
}
