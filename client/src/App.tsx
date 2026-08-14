import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import Home from './screens/Home'
import Lobby from './screens/Lobby'
import Game from './screens/Game'
import ConnectionBanner from './components/ConnectionBanner'
import { AgentDefs } from './scene/AgentSvg'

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
        <AgentDefs />
        <ConnectionBanner />
        <VoiceProvider>
          <Router />
        </VoiceProvider>
      </GameProvider>
    </LangProvider>
  )
}
