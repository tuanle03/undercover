import { useEffect, useState } from 'react'
import { useGame } from '../game'
import Character from './Character'
import WeatherLayer from './WeatherLayer'

export default function OfficeScene() {
  const { state, chat, typing, lastChatByPlayer } = useGame()
  const [systemToast, setSystemToast] = useState<string | null>(null)
  const lastSystem = [...chat].reverse().find((m) => m.playerId === 'system')

  useEffect(() => {
    if (!lastSystem) {
      setSystemToast(null)
      return
    }
    setSystemToast(lastSystem.text)
    const t = setTimeout(() => setSystemToast(null), 3000)
    return () => clearTimeout(t)
  }, [lastSystem?.id])

  if (!state) return null
  return (
    <div className={`scene ${state.weather ? `scene-${state.weather}` : ''}`}>
      <WeatherLayer theme={state.weather} />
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
          bubble={lastChatByPlayer[p.id]}
          isTyping={typing.includes(p.id)}
        />
      ))}
      {systemToast && <div className="scene-toast">{systemToast}</div>}
    </div>
  )
}
