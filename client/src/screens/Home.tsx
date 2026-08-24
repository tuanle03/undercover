import { useEffect, useState } from 'react'
import { useGame } from '../game'
import { emitAck } from '../socket'
import { agentSVG, CHARACTERS } from '../stage/rig'
import { useT, type Lang } from '../i18n'

const savedName = () => localStorage.getItem('undercover-nick') ?? ''
const codeFromUrl = () => location.pathname.match(/^\/r\/([a-z]{4})$/i)?.[1].toUpperCase() ?? ''

export default function Home() {
  const { send, setError } = useGame()
  const { t, lang, setLang } = useT()
  const [nickname, setNickname] = useState(savedName)
  const [avatarIdx, setAvatarIdx] = useState(0)
  const [code, setCode] = useState(codeFromUrl)
  const [joining, setJoining] = useState(!!codeFromUrl())
  const [busy, setBusy] = useState(false)
  /* who is already cast in the room you are about to walk into */
  const [taken, setTaken] = useState<number[]>([])

  useEffect(() => {
    if (!joining || code.length !== 4) return setTaken([])
    let live = true
    const timer = setTimeout(() => {
      void emitAck<{ taken: number[] }>('room:peek', { code })
        .then((r) => live && setTaken(r.taken))
        /* an unknown code is not an error worth shouting about while typing */
        .catch(() => live && setTaken([]))
    }, 250)
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [joining, code])

  /* never sit down in a chair you can see is occupied */
  useEffect(() => {
    if (!taken.includes(avatarIdx)) return
    const free = CHARACTERS.findIndex((_, i) => !taken.includes(i))
    if (free >= 0) setAvatarIdx(free)
  }, [taken, avatarIdx])

  const go = async (action: () => Promise<unknown>) => {
    if (!nickname.trim()) return setError('ENTER_NAME')
    localStorage.setItem('undercover-nick', nickname.trim())
    setBusy(true)
    try {
      await action()
    } catch {
      /* error already set by send */
    } finally {
      setBusy(false)
    }
  }

  const create = () =>
    go(async () => {
      const r = await send<{ code: string }>('room:create', { nickname, avatarIdx })
      history.replaceState(null, '', `/r/${r.code}`)
    })

  const join = () =>
    go(async () => {
      await send('room:join', { code, nickname, avatarIdx })
      history.replaceState(null, '', `/r/${code.toUpperCase()}`)
    })

  return (
    <div className="screen" style={{ justifyContent: 'center' }}>
      <div className="lang-switch">
        {(['vi', 'en'] as Lang[]).map((l) => (
          <button key={l} className={lang === l ? 'on' : ''} onClick={() => setLang(l)}>
            {l.toUpperCase()}
          </button>
        ))}
      </div>
      <h1 style={{ textAlign: 'center' }}>🕵️ {t('app_title')}</h1>
      <p className="muted" style={{ textAlign: 'center', marginTop: -8 }}>{t('tagline')}</p>
      <div className="card" style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <input
          placeholder={t('your_name')}
          maxLength={20}
          value={nickname}
          onChange={(e) => setNickname(e.target.value)}
        />
        {/* the same casting call as the in-room picker: you choose a character,
            full body and all, not an avatar. Taken ones stay on the roster. */}
        <div id="avastage">
          <div id="avaspot">
            <div className="agent" key={avatarIdx} dangerouslySetInnerHTML={{ __html: agentSVG(avatarIdx) }} />
          </div>
          <div id="avainfo">
            <h2>{t('char_' + CHARACTERS[avatarIdx].k)}</h2>
            <p>{t('tag_' + CHARACTERS[avatarIdx].k)}</p>
          </div>
        </div>
        <div id="pickgrid">
          {CHARACTERS.map((c, i) => {
            const held = taken.includes(i)
            return (
              <button
                key={c.k}
                className={`pickbtn ${i === avatarIdx ? 'sel' : ''} ${held ? 'taken' : ''}`}
                disabled={held}
                title={held ? t('ava_taken') : t('char_' + c.k)}
                aria-label={`${t('char_' + c.k)}${held ? ` — ${t('ava_taken')}` : ''}`}
                onClick={() => setAvatarIdx(i)}
                dangerouslySetInnerHTML={{ __html: agentSVG(i) }}
              />
            )
          })}
        </div>
        {joining ? (
          <>
            <input
              placeholder={t('room_code_ph')}
              maxLength={4}
              value={code}
              style={{ textTransform: 'uppercase', textAlign: 'center', letterSpacing: 8, fontSize: 24 }}
              onChange={(e) => setCode(e.target.value.toUpperCase().replace(/[^A-Z]/g, ''))}
            />
            <button className="btn btn-primary" disabled={busy || code.length !== 4} onClick={join}>
              {t('join_room')}
            </button>
            <button className="btn" onClick={() => setJoining(false)}>{t('back')}</button>
          </>
        ) : (
          <>
            <button className="btn btn-primary" disabled={busy} onClick={create}>{t('create_room')}</button>
            <button className="btn" onClick={() => setJoining(true)}>{t('enter_code')}</button>
          </>
        )}
      </div>
    </div>
  )
}
