import { useEffect, useRef, useState } from 'react'
import { AVATARS, useGame } from '../game'
import { getSocket } from '../socket'

export default function DialogueBar() {
  const { state, chat, send } = useGame()
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const listRef = useRef<HTMLDivElement>(null)
  const lastTyping = useRef(0)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [chat.length, expanded])

  if (!state) return null
  const { you, players } = state
  const canChat = you.alive && state.phase === 'discussion'
  const visible = expanded ? chat : chat.slice(-3)

  const myTurn =
    state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] === you.id
  const describing = state.phase === 'describing'
  const waitingFor = describing
    ? players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])?.nickname
    : null

  const submitDescribe = () => {
    const t = text.trim()
    if (!t) return
    void send('describe:submit', { text: t }).then(() => setText(''), () => {})
  }

  const submit = () => {
    const t = text.trim()
    if (!t) return
    void send('chat:send', { text: t }).then(() => setText(''), () => {})
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (!describing && now - lastTyping.current > 2000) {
      lastTyping.current = now
      getSocket().emit('chat:typing') // fire-and-forget: server sends no ack for typing
    }
  }

  return (
    <div className={`dialogue ${expanded ? 'expanded' : ''}`}>
      <button className="dialogue-handle" onClick={() => setExpanded((e) => !e)}>
        {expanded ? '▼' : '▲'} Hội thoại
      </button>
      <div className="dialogue-list" ref={listRef}>
        {visible.map((m) =>
          m.playerId === 'system' ? (
            <p key={m.id} className="muted dialogue-line">{m.text}</p>
          ) : (
            <p key={m.id} className="dialogue-line">
              <span>{AVATARS[players.find((p) => p.id === m.playerId)?.avatarIdx ?? 0]}</span>{' '}
              <strong>{m.nickname}:</strong> {m.text}
            </p>
          ),
        )}
      </div>
      <div className="dialogue-input">
        <input
          className={myTurn ? 'my-turn-input' : undefined}
          placeholder={
            !you.alive
              ? 'Spectator 👻 — chỉ xem'
              : myTurn
                ? 'Mô tả từ của bạn (1 câu)…'
                : describing
                  ? `Đang chờ ${waitingFor ?? '…'} mô tả…`
                  : canChat
                    ? 'Nói gì đó về từ của bạn…'
                    : 'Chờ giai đoạn thảo luận'
          }
          disabled={describing ? !myTurn : !canChat}
          value={text}
          maxLength={describing ? 120 : 300}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && (describing ? submitDescribe() : submit())}
        />
        <button
          className="btn btn-primary"
          disabled={(describing ? !myTurn : !canChat) || !text.trim()}
          onClick={describing ? submitDescribe : submit}
        >
          ➤
        </button>
        {you.isHost && state.phase === 'discussion' && (
          <button className="btn" onClick={() => void send('game:forceVoting')}>⏩</button>
        )}
      </div>
    </div>
  )
}
