export type Tier = 'bronze' | 'silver' | 'gold'

/** Spec §5.6: bronze < 200 ≤ silver < 500 ≤ gold. Client-only, never persisted. */
export function tierFor(coins: number): Tier {
  if (coins >= 500) return 'gold'
  if (coins >= 200) return 'silver'
  return 'bronze'
}
