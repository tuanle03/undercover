import { useEffect, useRef, useState } from 'react'
import { REACTION_EMOJI, type ChatMessage } from '../../../shared/types'
import { useGame } from '../game'
import { getSocket } from '../socket'
import { useT, renderSysMessage } from '../i18n'
import { AgentFace } from '../scene/AgentSvg'

const QUICK_REACTS = ['😂', '😱', '🤔', '🍅'] as const

export default function DialogueBar() {
  const { state, chat, send, react, typing } = useGame()
  const { t } = useT()
  const [text, setText] = useState('')
  const [expanded, setExpanded] = useState(false)
  const [reactFor, setReactFor] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastTyping = useRef(0)

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [chat.length, expanded, typing.length])

  if (!state) return null
  const { you, players } = state
  const canChat = you.alive && state.phase === 'discussion'
  const visible = expanded ? chat : chat.slice(-3)
  const avatarIdx = (playerId: string) => players.find((p) => p.id === playerId)?.avatarIdx ?? 0
  const lastPlayerMsg = [...chat].reverse().find((m) => m.playerId !== 'system')
  // spectators keep reactions as their voice; everyone else reacts during discussion
  const canReact = chat.length > 0 && (state.phase === 'discussion' || !you.alive)

  const myTurn =
    state.phase === 'describing' && state.turnOrder?.[state.turnIndex ?? 0] === you.id
  const describing = state.phase === 'describing'
  const waitingFor = describing
    ? players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])?.nickname
    : null

  const submitDescribe = () => {
    const v = text.trim()
    if (!v) return
    void send('describe:submit', { text: v }).then(() => setText(''), () => {})
  }

  const submit = () => {
    const v = text.trim()
    if (!v) return
    void send('chat:send', { text: v }).then(() => setText(''), () => {})
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (!describing && now - lastTyping.current > 2000) {
      lastTyping.current = now
      getSocket().emit('chat:typing') // fire-and-forget: server sends no ack for typing
    }
  }

  const pickReaction = (emoji: string) => {
    if (reactFor) react(reactFor, emoji)
    setReactFor(null)
  }

  const renderMsg = (m: ChatMessage) => {
    if (m.playerId === 'system') {
      return <p key={m.id} className="muted dialogue-line">{renderSysMessage(t, m)}</p>
    }
    const mine = m.playerId === you.id
    return (
      <div key={m.id} className={`msg ${mine ? 'me' : ''}`}>
        <AgentFace idx={avatarIdx(m.playerId)} size={22} />
        <button
          type="button"
          className="bub"
          onClick={() => canReact && setReactFor((r) => (r === m.id ? null : m.id))}
        >
          <span className="who">{m.nickname}</span>
          <span className="tx">{m.text}</span>
          {m.reactions && Object.keys(m.reactions).length > 0 && (
            <span className="reacts">
              {Object.entries(m.reactions).map(([emoji, who]) => (
                <b key={emoji} className={who.includes(you.id) ? 'mine' : ''}>
                  {emoji} {who.length}
                </b>
              ))}
            </span>
          )}
        </button>
      </div>
    )
  }

  const typingPlayers = typing.filter((id) => id !== you.id)

  return (
    <div className={`dialogue ${expanded ? 'expanded' : ''}`}>
      <button className="dialogue-handle" onClick={() => setExpanded((e) => !e)}>
        {expanded ? '▼' : '▲'} {t('chat_header')}
      </button>
      <div className="dialogue-list" ref={listRef}>
        {visible.map(renderMsg)}
        {typingPlayers.length > 0 && (
          <div className="msg typing-row">
            {typingPlayers.map((id) => <AgentFace key={id} idx={avatarIdx(id)} size={20} />)}
            <span className="dots"><i /><i /><i /></span>
          </div>
        )}
      </div>
      {reactFor && (
        <div className="react-palette">
          {REACTION_EMOJI.map((e) => (
            <button key={e} onClick={() => pickReaction(e)}>{e}</button>
          ))}
        </div>
      )}
      {!reactFor && canReact && lastPlayerMsg && (
        <div className="qreacts">
          {QUICK_REACTS.map((e) => (
            <button key={e} onClick={() => react(lastPlayerMsg.id, e)}>{e}</button>
          ))}
        </div>
      )}
      <div className="dialogue-input">
        <input
          className={myTurn ? 'my-turn-input' : undefined}
          placeholder={
            !you.alive
              ? t('chat_spectator')
              : myTurn
                ? t('describe_ph')
                : describing
                  ? t('describe_waiting', { name: waitingFor ?? '…' })
                  : canChat
                    ? t('chat_ph')
                    : t('chat_wait')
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
