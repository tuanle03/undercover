/** Accepts a raw paste — a bare code, or a /r/CODE URL — and returns at most
    four upper-case letters. Anything else is dropped rather than guessed at. */
export function normalizeCode(raw: string): string {
  const fromUrl = raw.match(/\/r\/([A-Za-z]{4})/)
  const source = fromUrl ? fromUrl[1] : raw
  return source.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
}

/** The four boxes as fixed slots — `['A','','C','']` — so editing one never
    shifts the others. `''` is an empty slot. */
export const toSlots = (code: string): string[] => [0, 1, 2, 3].map((i) => code[i] ?? '')

/** One box's input event. Clearing a box empties that slot; a letter fills it;
    anything else (a digit, an IME fragment) leaves the slot as it was. */
export function setSlot(slots: string[], i: number, raw: string): string[] {
  const ch = raw.toUpperCase().replace(/[^A-Z]/g, '').slice(-1)
  if (raw !== '' && ch === '') return slots
  const next = slots.slice()
  next[i] = ch
  return next
}
