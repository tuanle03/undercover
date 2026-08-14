import { useEffect, useRef, useState } from 'react'

export function useCountdown(endsAt?: number): number {
  const [left, setLeft] = useState(0)
  useEffect(() => {
    if (!endsAt) {
      setLeft(0)
      return
    }
    const tick = () => setLeft(Math.max(0, Math.ceil((endsAt - Date.now()) / 1000)))
    tick()
    const t = setInterval(tick, 250)
    return () => clearInterval(t)
  }, [endsAt])
  return left
}

/** Returns the previous value of x from the last render where it differed. */
export function usePrevious<T>(x: T): T | undefined {
  const ref = useRef<T>()
  useEffect(() => {
    ref.current = x
  }, [x])
  return ref.current
}
