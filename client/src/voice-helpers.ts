/// <reference types="vite/client" />

/** The smaller playerId always creates the offer, so both sides never call each other at once. */
export const shouldOffer = (selfId: string, peerId: string): boolean => selfId < peerId

export function diffPeers(prev: string[], next: string[]): { add: string[]; remove: string[] } {
  const before = new Set(prev)
  const after = new Set(next)
  return {
    add: next.filter((id) => !before.has(id)),
    remove: prev.filter((id) => !after.has(id)),
  }
}

const turnUrl = import.meta.env.VITE_TURN_URL as string | undefined

export const ICE_SERVERS: RTCIceServer[] = [
  { urls: 'stun:stun.l.google.com:19302' },
  ...(turnUrl
    ? [
        {
          urls: turnUrl,
          username: import.meta.env.VITE_TURN_USER as string | undefined,
          credential: import.meta.env.VITE_TURN_PASS as string | undefined,
        },
      ]
    : []),
]
