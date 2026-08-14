import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import Home from './screens/Home'
import Lobby from './screens/Lobby'
import Game from './screens/Game'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  if (state.phase === 'lobby') return <Lobby />
  return <Game />
}

export default function App() {
  return (
    <LangProvider>
      <GameProvider>
        <ConnectionBanner />
        <VoiceProvider>
          <Router />
        </VoiceProvider>
      </GameProvider>
    </LangProvider>
  )
}
