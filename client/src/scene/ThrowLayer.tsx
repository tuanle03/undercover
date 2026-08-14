import type { CSSProperties } from 'react'
import { THROW_EMOJI } from '../../../shared/types'
import type { ThrowFx } from '../game'
import { seatOf } from './seats'

export const THROW_FLIGHT_MS = 600
export const SPLAT_MS = 2000
export const THROW_COOLDOWN_MS = 3000

type Props = {
  throws: ThrowFx[]
  seatIndexOf: (playerId: string) => number
}

export default function ThrowLayer({ throws, seatIndexOf }: Props) {
  return (
    <div className="throw-layer">
      {throws.map((t) => {
        const from = seatOf(seatIndexOf(t.fromId))
        const to = seatOf(seatIndexOf(t.targetId))
        return (
          <span
            key={t.key}
            className="throw-fx"
            style={
              {
                '--fx': `${from.x}%`,
                '--fy': `${from.y - 8}%`,
                '--tx': `${to.x}%`,
                '--ty': `${to.y - 8}%`,
                animationDuration: `${THROW_FLIGHT_MS}ms`,
              } as CSSProperties
            }
          >
            <span className="throw-arc">{THROW_EMOJI[t.item]}</span>
          </span>
        )
      })}
    </div>
  )
}
