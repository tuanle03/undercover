import { en } from './i18n/en'
import { vi } from './i18n/vi'

export const winRate = (played: number, won: number): number =>
  played === 0 ? 0 : Math.round((won / played) * 100)

export const formatMatchDate = (ts: number, lang: 'vi' | 'en'): string =>
  new Date(ts).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  })

const startOfDay = (ts: number): number => {
  const d = new Date(ts)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

/** "Hôm nay / Hôm qua / 2 thg 9". Compares calendar days, not elapsed hours —
    23:30 yesterday to 00:30 today is one hour apart and still two days apart.
    `now` is an argument so callers (and the test) can pin it. */
export const relativeDay = (ts: number, now: number, lang: 'vi' | 'en'): string => {
  // Rounded because a DST boundary makes the gap between two midnights 23h or 25h.
  const days = Math.round((startOfDay(now) - startOfDay(ts)) / 86_400_000)
  const dict = lang === 'vi' ? vi : en
  if (days === 0) return dict.today
  if (days === 1) return dict.yesterday
  const then = new Date(ts)
  // Without the year, last December's match is indistinguishable from this one's
  // on the screen whose whole job is the player's record.
  return then.toLocaleDateString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: 'numeric', month: 'short',
    ...(then.getFullYear() === new Date(now).getFullYear() ? {} : { year: 'numeric' }),
  })
}
