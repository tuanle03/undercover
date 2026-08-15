import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import Home from './screens/Home'
import Stage from './stage/Stage'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { state } = useGame()
  if (!state) return <Home />
  // one stage carries the whole game, lobby included — exactly like the mockup
  return <Stage />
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
