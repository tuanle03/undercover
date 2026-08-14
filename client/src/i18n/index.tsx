import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { vi, type MsgKey } from './vi'
import { en } from './en'

export type Lang = 'vi' | 'en'
const LS_KEY = 'undercover-lang'
const DICTS: Record<Lang, Record<MsgKey, string>> = { vi, en }

export function detectLang(): Lang {
  const saved = localStorage.getItem(LS_KEY)
  if (saved === 'vi' || saved === 'en') return saved
  return navigator.language?.toLowerCase().startsWith('en') ? 'en' : 'vi'
}

function format(template: string, params?: Record<string, string | number>): string {
  if (!params) return template
  return template.replace(/\{(\w+)\}/g, (m, k) => (k in params ? String(params[k]) : m))
}

type I18n = {
  lang: Lang
  setLang: (l: Lang) => void
  /** Translate a key; unknown keys (e.g. raw server text) pass through untouched. */
  t: (key: MsgKey | (string & {}), params?: Record<string, string | number>) => string
  /** Translate a server error code ("ROOM_FULL" → localized message). */
  tErr: (code: string) => string
}

const Ctx = createContext<I18n>(null!)
export const useT = () => useContext(Ctx)

/** Render a chat message: structured system messages translate in the viewer's language. */
export function renderSysMessage(
  t: I18n['t'],
  m: { text: string; sys?: { key: string; params?: Record<string, string> } },
): string {
  if (!m.sys) return m.text
  const params: Record<string, string> = { ...m.sys.params }
  if (params.role) params.role = t(`role_${params.role}`)
  return t(`sys_${m.sys.key}`, params)
}

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLangState] = useState<Lang>(detectLang)

  const setLang = (l: Lang) => {
    localStorage.setItem(LS_KEY, l)
    setLangState(l)
  }

  useEffect(() => {
    document.documentElement.lang = lang
  }, [lang])

  const value = useMemo<I18n>(() => {
    const dict = DICTS[lang]
    const t: I18n['t'] = (key, params) => format(dict[key as MsgKey] ?? String(key), params)
    const tErr = (code: string) => {
      const k = `err_${code}` as MsgKey
      return dict[k] ?? code
    }
    return { lang, setLang, t, tErr }
  }, [lang])

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
