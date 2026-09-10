import { useEffect, useRef, useState, type ReactNode } from 'react'
import { createPortal } from 'react-dom'

/* A card is a modal on the stage, not a child of whatever opened it — nested
   inside the lobby stack its own box became the containing block and clipped it. */

/* One Escape press must close exactly one layer. Every open Modal registers on a
   shared stack and only the topmost one answers the key. */
const stack: symbol[] = []

export function Modal({ open, dismiss, children, scrimClass = '' }: { open: boolean; dismiss: () => void; children: ReactNode; scrimClass?: string }) {
  const [host, setHost] = useState<HTMLElement | null>(null)
  // #stage when the stage is up; body otherwise, so the shell screens can reuse
  // this one Escape stack instead of registering a second owner of the key.
  useEffect(() => setHost(document.getElementById('stage') ?? document.body), [])
  const dismissRef = useRef(dismiss)
  dismissRef.current = dismiss
  useEffect(() => {
    if (!open) return
    const token = Symbol('modal')
    stack.push(token)
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || stack[stack.length - 1] !== token) return
      dismissRef.current()
    }
    addEventListener('keydown', onKey)
    return () => {
      removeEventListener('keydown', onKey)
      const i = stack.indexOf(token)
      if (i !== -1) stack.splice(i, 1)
    }
  }, [open])
  if (!host || !open) return null
  return createPortal(
    <>
      <div className={`scrim ${scrimClass}`} onClick={dismiss} />
      {children}
    </>,
    host,
  )
}
