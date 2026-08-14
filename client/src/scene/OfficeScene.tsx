import { useGame } from '../game'
import Character from './Character'

export default function OfficeScene() {
  const { state } = useGame()
  if (!state) return null
  return (
    <div className="scene">
      <div className="scene-room">
        <div className="scene-window" />
        <div className="scene-board">Round {state.round}</div>
        <div className="scene-plant">🪴</div>
        <div className="scene-desk scene-desk-back" />
        <div className="scene-desk scene-desk-front" />
      </div>
      {state.players.map((p, i) => (
        <Character
          key={p.id}
          player={p}
          seatIndex={i}
          isYou={p.id === state.you.id}
          phase={state.phase}
        />
      ))}
    </div>
  )
}
