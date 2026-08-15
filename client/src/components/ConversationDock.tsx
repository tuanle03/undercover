import { useEffect, useMemo, useRef, useState } from 'react'
import { REACTION_EMOJI, type ChatMessage } from '../../../shared/types'
import { useGame } from '../game'
import { getSocket } from '../socket'
import { useT } from '../i18n'
import { Agent, agentColor } from '../scene/AgentSvg'

const QUICK_REACTS = ['😂', '😱', '🤔', '🍅'] as const

type Entry =
  | { kind: 'chat'; msg: ChatMessage }
  | { kind: 'clue'; id: string; playerId: string; nickname: string; text: string }

/**
 * The permanent record of the round: what people said, and the clues they
 * submitted. Voice is optional — this is how a text-only player plays.
 * System/activity events are deliberately absent; they belong on the table.
 */
export default function ConversationDock() {
  const { state, chat, send, react, typing } = useGame()
  const { t } = useT()
  const [text, setText] = useState('')
  const [reactFor, setReactFor] = useState<string | null>(null)
  const listRef = useRef<HTMLDivElement>(null)
  const lastTyping = useRef(0)

  // a round owns its conversation: chat from earlier rounds does not carry over
  const roundStartTs = useRef(0)
  const seenRound = useRef<number | undefined>(undefined)
  if (state && seenRound.current !== state.round) {
    seenRound.current = state.round
    roundStartTs.current = Date.now()
  }

  const entries = useMemo<Entry[]>(() => {
    if (!state) return []
    const round = state.round
    const clues: Entry[] = (state.clues ?? [])
      .filter((c) => c.round === round)
      .map((c) => ({
        kind: 'clue' as const,
        id: `clue-${c.round}-${c.playerId}`,
        playerId: c.playerId,
        nickname: state.players.find((p) => p.id === c.playerId)?.nickname ?? '?',
        text: c.text,
      }))
    const msgs: Entry[] = chat
      .filter((m) => m.playerId !== 'system' && m.ts >= roundStartTs.current)
      .map((m) => ({ kind: 'chat' as const, msg: m }))
    return [...clues, ...msgs]
  }, [state?.clues, state?.round, chat, state?.players])

  useEffect(() => {
    listRef.current?.scrollTo({ top: listRef.current.scrollHeight, behavior: 'smooth' })
  }, [entries.length, typing.length])

  if (!state) return null
  const { you, players } = state
  const avatarIdx = (playerId: string) => players.find((p) => p.id === playerId)?.avatarIdx ?? 0

  const describing = state.phase === 'describing'
  const myTurn = describing && state.turnOrder?.[state.turnIndex ?? 0] === you.id
  const canChat = you.alive && state.phase === 'discussion'
  const canSend = describing ? myTurn : canChat
  const canReact = entries.length > 0 && (state.phase === 'discussion' || !you.alive)
  const waitingFor = describing
    ? players.find((p) => p.id === state.turnOrder?.[state.turnIndex ?? 0])?.nickname
    : null

  const submit = () => {
    const v = text.trim()
    if (!v) return
    const action = describing ? 'describe:submit' : 'chat:send'
    void send(action, { text: v }).then(() => setText(''), () => {})
  }

  const onType = (v: string) => {
    setText(v)
    const now = Date.now()
    if (!describing && now - lastTyping.current > 2000) {
      lastTyping.current = now
      getSocket().emit('chat:typing') // fire-and-forget: server sends no ack for typing
    }
  }

  const placeholder = !you.alive
    ? t('chat_spectator')
    : myTurn
      ? t('describe_ph')
      : describing
        ? t('describe_waiting', { name: waitingFor ?? '…' })
        : canChat
          ? t('chat_ph')
          : t('chat_wait')

  const renderEntry = (e: Entry) => {
    if (e.kind === 'clue') {
      return (
        <div
          key={e.id}
          className="centry cluecard"
          style={{ ['--pc' as string]: agentColor(avatarIdx(e.playerId)) }}
        >
          <span className="cface">
            <Agent idx={avatarIdx(e.playerId)} width={40} />
          </span>
          <div className="cbody">
            <div className="cname" data-clue={t('clue_label')}>
              {e.nickname}
            </div>
            <div className="ctext">{e.text}</div>
          </div>
        </div>
      )
    }
    const m = e.msg
    return (
      <div
        key={m.id}
        className={`centry ${m.playerId === you.id ? 'me' : ''}`}
        style={{ ['--pc' as string]: agentColor(avatarIdx(m.playerId)) }}
      >
        <span className="cface">
          <Agent idx={avatarIdx(m.playerId)} width={40} />
        </span>
        <div className="cbody">
          <div className="cname">{m.nickname}</div>
          <button
            type="button"
            className="ctext"
            style={{ background: 'none', border: 0, padding: 0, textAlign: 'left', font: 'inherit', color: 'inherit', cursor: canReact ? 'pointer' : 'default' }}
            onClick={() => canReact && setReactFor((r) => (r === m.id ? null : m.id))}
          >
            {m.text}
          </button>
          {m.reactions && Object.keys(m.reactions).length > 0 && (
            <div className="creacts">
              {Object.entries(m.reactions).map(([emoji, who]) => (
                <b key={emoji} className={who.includes(you.id) ? 'mine' : ''}>
                  {emoji} {who.length}
                </b>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  const typingPlayers = typing.filter((id) => id !== you.id)
  const lastPlayerMsg = [...chat].reverse().find((m) => m.playerId !== 'system')

  return (
    <aside className="convo">
      <div className="convo-head">
        <b>{t('chat_header')}</b>
        <span className="convo-round">{t('round_n', { n: state.round })}</span>
      </div>
      <div className="convo-list" ref={listRef}>
        {entries.map(renderEntry)}
        {typingPlayers.length > 0 && (
          <div className="convo-typing">
            {typingPlayers.map((id) => (
              <span key={id} className="cface" style={{ width: 22, height: 22 }}>
                <Agent idx={avatarIdx(id)} width={26} />
              </span>
            ))}
            <span className="muted">…</span>
          </div>
        )}
      </div>

      {reactFor && (
        <div className="react-palette">
          {REACTION_EMOJI.map((e) => (
            <button
              key={e}
              onClick={() => {
                react(reactFor, e)
                setReactFor(null)
              }}
            >
              {e}
            </button>
          ))}
        </div>
      )}
      {!reactFor && canReact && lastPlayerMsg && (
        <div className="qreacts">
          {QUICK_REACTS.map((e) => (
            <button key={e} onClick={() => react(lastPlayerMsg.id, e)}>
              {e}
            </button>
          ))}
        </div>
      )}

      <div className="convo-input">
        <span className={`input-mode ${myTurn ? 'clue' : ''}`}>
          {myTurn ? t('mode_clue') : t('mode_chat')}
        </span>
        <input
          className={myTurn ? 'my-turn' : undefined}
          placeholder={placeholder}
          disabled={!canSend}
          value={text}
          maxLength={describing ? 120 : 300}
          onChange={(e) => onType(e.target.value)}
          onKeyDown={(e) => e.key === 'Enter' && submit()}
        />
        <button className="convo-send" disabled={!canSend || !text.trim()} onClick={submit} aria-label={t('send')}>
          ➤
        </button>
      </div>
    </aside>
  )
}
