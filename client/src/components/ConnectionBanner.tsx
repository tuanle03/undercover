import { useEffect } from 'react'
import { useGame } from '../game'

export default function ConnectionBanner() {
  const { connected, error, setError, state } = useGame()

  useEffect(() => {
    if (!error) return
    const t = setTimeout(() => setError(null), 3000)
    return () => clearTimeout(t)
  }, [error, setError])

  return (
    <>
      {!connected && state && <div className="banner">Đang kết nối lại… 📡</div>}
      {error && <div className="banner error">{error}</div>}
    </>
  )
}
