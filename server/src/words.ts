import pairs from './word-pairs.json'

export const PAIR_COUNT = pairs.length

export function pickPair(used: Set<number>): { pair: [string, string]; idx: number } {
  if (used.size >= pairs.length) used.clear()
  let idx: number
  do {
    idx = Math.floor(Math.random() * pairs.length)
  } while (used.has(idx))
  used.add(idx)
  return { pair: pairs[idx] as [string, string], idx }
}
