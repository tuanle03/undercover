import { AuthProvider, useAuth } from './auth'
import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import { useRoute } from './router'
import Home from './screens/Home'
import Login from './screens/Login'
import Profile from './screens/Profile'
import Rank from './screens/Rank'
import Stage from './stage/Stage'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { me, loading } = useAuth()
  const { state } = useGame()
  const route = useRoute()
  if (loading) return null
  /* Spec §4: there is no /login path. Unauthenticated, Login renders at
     whatever path was asked for and the path is kept, so /r/YHXN goes
     login -> straight into that room without a detour through Home. */
  if (!me) return <><ConnectionBanner /><Login /></>
  if (state) return <Stage />
  if (route.name === 'room') return <><ConnectionBanner /><Home /></>
  return (
    <>
      <ConnectionBanner />
      {route.name === 'rank' ? <Rank />
        : route.name === 'me' || route.name === 'replay' ? <Profile />
        : <Home />}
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
