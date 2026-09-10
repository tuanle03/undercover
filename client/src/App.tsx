import { useEffect } from 'react'
import { AuthProvider, useAuth } from './auth'
import { GameProvider, useGame } from './game'
import { LangProvider } from './i18n'
import { VoiceProvider } from './voice-context'
import { navigate, useRoute } from './router'
import Home from './screens/Home'
import Login from './screens/Login'
import Profile from './screens/Profile'
import Rank from './screens/Rank'
import Replay from './screens/Replay'
import Stage from './stage/Stage'
import ConnectionBanner from './components/ConnectionBanner'

function Router() {
  const { me, loading } = useAuth()
  const { state } = useGame()
  const route = useRoute()
  /* parsePath deliberately refuses to guess at an unknown path, and rendering
     Home at it would throw that away — Home under /nope, no tab lit. There are
     four screens and no 404 design, so the URL goes back to one that exists.
     In an effect: navigate() during render would set state mid-render. */
  useEffect(() => {
    if (route.name === 'notfound') navigate('/', { replace: true })
  }, [route.name])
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
      {/* Spec §5.5: mobile a full page, desktop a 480px drawer over /me. Profile
          renders for BOTH routes at this one position, so opening or closing the
          drawer never changes the element type here — React keeps it mounted and
          its three endpoints fire once, instead of on every open and close. The
          drawer is a sibling, and covering the viewport on phones is the
          stylesheet's job: one `(min-width:900px)` expression, no JS branch
          deciding what to mount. */}
      {route.name === 'rank' ? <Rank />
        : route.name === 'me' || route.name === 'replay' ? (
            <>
              <Profile />
              {/* keyed by id: the history list stays clickable beside the
                  drawer, so two quick clicks race two fetches. Without the key
                  React reuses one Replay and the loser's response overwrites
                  the winner's — match A's sheet under match B's URL, until the
                  next navigation. A remount per id gives each its own state. */}
              {route.name === 'replay' && <Replay key={route.params.id} id={route.params.id} />}
            </>
          )
        : route.name === 'notfound' ? null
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
