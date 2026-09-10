import { useGame } from '../game'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { agentSVG } from './rig'
import { resultHeadline, resultReason, coinLineLabel, payoutTotal } from './result-format'

export function ResultSheet() {
  const { state, send } = useGame()
  const { me } = useAuth()
  const { t } = useT()
  if (!state || state.phase !== 'game_over') return null
  const head = resultHeadline(state, t)
  const pay = state.payout
  const roleClass = (r: string) => (r === 'civilian' ? 'civ' : r === 'undercover' ? 'uc' : 'mw')

  return (
    <div className="result">
      <div className="card paper stack">
        <div className="row between">
          <div>
            <div className={`big-res ${head.won ? 'win' : 'lose'}`}>{head.text}</div>
            <div className="u-dim u-small">{resultReason(state, t)}</div>
          </div>
          {pay && (
            <div style={{ textAlign: 'right' }}>
              <div className="u-label">{t('res_earned')}</div>
              <span className="coin lg"><i />+{payoutTotal(pay.lines)}</span>
            </div>
          )}
        </div>

        {pay ? (
          <div className="earn">
            {pay.lines.map((l) => (
              <div key={l.key}><span>{coinLineLabel(l.key, t)}</span><span>+{l.n}</span></div>
            ))}
            <div className="tot">
              <span>{t('res_total', { n: pay.balance })}</span>
              <span className="coin"><i />+{payoutTotal(pay.lines)}</span>
            </div>
          </div>
        ) : (
          <div className="u-dim u-small">{t(me ? 'res_no_coins' : 'res_sign_in')}</div>
        )}

        <div className="reveal">
          {(state.revealAll ?? []).map((r) => {
            const p = state.players.find((x) => x.id === r.playerId)
            const guess = state.mrWhiteGuess?.playerId === r.playerId ? state.mrWhiteGuess.word : undefined
            return (
              <div key={r.playerId} className={roleClass(r.role)}>
                <span className="face" dangerouslySetInnerHTML={{ __html: agentSVG(p?.avatarIdx ?? 0, { coat: false }) }} />
                <span>{r.playerId === state.you.id ? t('you') : (p?.nickname ?? '?')}</span>
                <span className="rl">{t(`role_${r.role}`)}</span>
                {(r.word ?? guess) && <span className="u-dim">{r.word ?? guess}</span>}
              </div>
            )
          })}
        </div>

        {state.you.isHost
          ? <button className="btn pri lg wide" onClick={() => void send('game:playAgain')}>{t('play_again')}</button>
          : <div className="u-dim u-small" style={{ textAlign: 'center' }}>{t('wait_host_replay')}</div>}
      </div>
    </div>
  )
}
