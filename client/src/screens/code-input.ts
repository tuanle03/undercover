/** Accepts a raw paste — a bare code, or a /r/CODE URL — and returns at most
    four upper-case letters. Anything else is dropped rather than guessed at. */
export function normalizeCode(raw: string): string {
  const fromUrl = raw.match(/\/r\/([A-Za-z]{4})/)
  const source = fromUrl ? fromUrl[1] : raw
  return source.toUpperCase().replace(/[^A-Z]/g, '').slice(0, 4)
}
