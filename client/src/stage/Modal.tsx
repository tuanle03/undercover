import { useEffect, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/* A card is a modal on the stage, not a child of whatever opened it — nested
   inside the lobby stack its own box became the containing block and clipped it. */
export function Modal({ open, dismiss, children, scrimClass = '' }: { open: boolean; dismiss: () => void; children: ReactNode; scrimClass?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  useEffect(() => setHost(document.getElementById('stage')), [])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && dismiss()
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [open, dismiss])
  if (!host || !open) return null
  return createPortal(
    <>
      <div className={`scrim ${scrimClass}`} onClick={dismiss} />
      {children}
    </>,
    host,
  )
}
