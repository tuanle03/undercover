import { GameProvider, useGame } from './game'
import Home from './screens/Home'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <div className="screen">Lobby (Task 10)</div>
  return <div className="screen">Game (Task 11)</div>
}

export default function App() {
  return (
    <GameProvider>
      <Router />
    </GameProvider>
  )
}
