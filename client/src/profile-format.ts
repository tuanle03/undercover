export const winRate = (played: number, won: number): number =>
  played === 0 ? 0 : Math.round((won / played) * 100)

export const formatMatchDate = (ts: number, lang: 'vi' | 'en'): string =>
  new Date(ts).toLocaleString(lang === 'vi' ? 'vi-VN' : 'en-GB', {
    day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
  })
