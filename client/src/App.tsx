import { GameProvider, useGame } from './game'
import Home from './screens/Home'
import Lobby from './screens/Lobby'
import Game from './screens/Game'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <Lobby />
  return <Game />
}

export default function App() {
  return (
    <GameProvider>
      <Router />
    </GameProvider>
  )
}
