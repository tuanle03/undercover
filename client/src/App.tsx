import { AuthProvider, useAuth } from './auth'
import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import Home from './screens/Home'
import Login from './screens/Login'
import Stage from './stage/Stage'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { me, loading } = useAuth()
  const { state } = useGame()
  if (loading) return null
  return (
    <>
      {!state && <ConnectionBanner />}
      {!me ? <Login /> : !state ? <Home /> : <Stage />}
    </>
  )
}

export default function App() {
  return (
    <LangProvider>
      <AuthProvider>
        <GameProvider>
          <VoiceProvider>
            <Router />
          </VoiceProvider>
        </GameProvider>
      </AuthProvider>
    </LangProvider>
  )
}
