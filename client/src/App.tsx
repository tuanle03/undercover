import { GameProvider, useGame } from './game'
import Home from './screens/Home'
import Lobby from './screens/Lobby'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <Lobby />
  return <div className="screen">Game (Task 11)</div>
}

export default function App() {
  return (
    <GameProvider>
      <Router />
    </GameProvider>
  )
}
