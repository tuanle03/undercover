import { useCountdown } from '../hooks'
import { useGame } from '../game'

export default function Countdown() {
  const { state } = useGame()
  const left = useCountdown(state?.phaseEndsAt)
  if (!state?.phaseEndsAt) return null
  return (
    <div className="countdown">
      <span style={{ color: left <= 10 ? 'var(--accent)' : 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
        ⏱ {left}s
      </span>
    </div>
  )
}
