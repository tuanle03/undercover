import { useState } from 'react'
import { api } from '../api'
import { useAuth } from '../auth'
import { useT } from '../i18n'
import { Face } from '../stage/Face'
import { Modal } from '../stage/Modal'
import { AVATAR_COUNT } from '../../../shared/types'

/** Mounted only while open, so the drafts below start from the live account
    every time and unmounting on Huỷ is what discards them — both of them.
    (Before this, the avatar was saved the instant it was tapped and only the
    name waited for Lưu, so Huỷ discarded half the edit.) */
export default function EditProfile({ close }: { close: () => void }) {
  const { me, refresh } = useAuth()
  const { t, tErr } = useT()
  const [name, setName] = useState(me!.displayName)
  const [avatarIdx, setAvatarIdx] = useState(me!.avatarIdx)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const save = async () => {
    setBusy(true)
    try {
      await api('/api/me', {
        method: 'PATCH',
        body: JSON.stringify({ displayName: name.trim(), avatarIdx }),
      })
      await refresh()
      close()
    } catch (e) {
      setError(tErr((e as Error).message))
    } finally {
      setBusy(false)
    }
  }

  return (
    <Modal open dismiss={close} scrimClass="fixed">
      <div className="editsheet" role="dialog" aria-modal="true" aria-label={t('edit_profile')}>
        <h3>{t('edit_profile')}</h3>
        <input className="input" value={name} maxLength={20} autoFocus
               onChange={(e) => setName(e.target.value)} />
        <div className="avatars">
          {Array.from({ length: AVATAR_COUNT }, (_, i) => (
            <button key={i} aria-label={`${i + 1}`} aria-pressed={i === avatarIdx}
                    onClick={() => setAvatarIdx(i)}>
              <Face idx={i} size={34} />
            </button>
          ))}
        </div>
        {error && <p className="u-dim login-err">{error}</p>}
        <div className="row between">
          <button className="btn ghost" onClick={close}>{t('prof_cancel')}</button>
          <button className="btn pri" disabled={busy || name.trim().length < 2} onClick={save}>
            {t('save')}
          </button>
        </div>
      </div>
    </Modal>
  )
}
