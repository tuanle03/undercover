import { useEffect, useRef, useState } from 'react'
import { AVATARS, useGame } from '../game'
import { getSocket } from '../socket'

export default function Chat() {
  const { state, chat, typing, send } = useGame()
  const [text, setText] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const lastTyping = useRef(0)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [chat.length, typing.length])

  if (!state) return null
  const { you, players } = state
  const canChat = you.alive && state.phase === 'discussion'
  const typingNames = typing
    .filter((id) => id !== you.id)
    .map((id) => players.find((p) => p.id === id)?.nickname)
    .filter(Boolean)

  const submit = () => {
    const t = text.trim()
    if (!t) return
    void send('chat:send', { text: t }).then(() => setText(''), () => {})
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (now - lastTyping.current > 2000) {
      lastTyping.current = now
      getSocket().emit('chat:typing') // fire-and-forget: server sends no ack for typing
    }
  }

  return (
    <div className="chat">
      <div className="chat-list" ref={listRef}>
        {chat.map((m) => {
          const p = players.find((x) => x.id === m.playerId)
          const mine = m.playerId === you.id
          if (m.playerId === 'system')
            return <p key={m.id} className="muted" style={{ textAlign: 'center', fontSize: 13 }}>{m.text}</p>
          return (
            <div key={m.id} className={`bubble-row ${mine ? 'mine' : ''}`}>
              {!mine && <span className="avatar" style={{ width: 28, height: 28, fontSize: 16 }}>{p ? AVATARS[p.avatarIdx] : '❔'}</span>}
              <div className="bubble">
                {!mine && <span className="bubble-name">{m.nickname}</span>}
                {m.text}
              </div>
            </div>
          )
        })}
        {typingNames.length > 0 && (
          <p className="muted" style={{ fontSize: 13 }}>{typingNames.join(', ')} đang gõ…</p>
        )}
      </div>
      <div className="chat-input">
        <input
          placeholder={canChat ? 'Nói gì đó về từ của bạn…' : you.alive ? 'Chờ giai đoạn thảo luận' : 'Spectator 👻 — chỉ xem'}
          disabled={!canChat}
          value={text}
          maxLength={300}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button className="btn btn-primary" disabled={!canChat || !text.trim()} onClick={submit}>➤</button>
      </div>
    </div>
  )
}
