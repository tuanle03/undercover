import { useEffect } from 'react'
import { useGame } from '../game'
import { useT } from '../i18n'

export default function ConnectionBanner() {
  const { connected, error, setError, state } = useGame()
  const { t, tErr } = useT()

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 3000)
    return () => clearTimeout(t)
  }, [error, setError])

  return (
    <>
      {!connected && state && <div className="banner">{t('reconnecting')}</div>}
      {error && <div className="banner error">{tErr(error)}</div>}
    </>
  )
}
