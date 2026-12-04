import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { httpsCallable } from 'firebase/functions'
import { functions } from '../site'
import { BackButton } from '../components/BackButton'

interface EmailPrefs {
  on: boolean
  days: number[]
  hour: number
}

const DAYS = [0, 1, 2, 3, 4, 5, 6]
const HOURS = Array.from({ length: 24 }, (_, h) => h)

// The teacher's Settings page (REQ-5.31, D-104): the daily email on or off, the days of the week it
// comes, and the hour. Never more than one email a day. Unticking every day is the same as off.
export function TeacherSettings() {
  const { t } = useTranslation()
  const [prefs, setPrefs] = useState<EmailPrefs | null>(null)
  const [loadFailed, setLoadFailed] = useState(false)
  const [state, setState] = useState<'idle' | 'saving' | 'saved' | 'failed'>('idle')

  useEffect(() => {
    let live = true
    httpsCallable<unknown, EmailPrefs>(functions, 'getEmailPrefs')({})
      .then((r) => live && setPrefs(r.data))
      .catch(() => live && setLoadFailed(true))
    return () => {
      live = false
    }
  }, [])

  const change = (p: EmailPrefs) => {
    setPrefs(p)
    setState('idle')
  }

  const save = async () => {
    if (!prefs) return
    setState('saving')
    try {
      const r = await httpsCallable<EmailPrefs, EmailPrefs>(functions, 'setEmailPrefs')(prefs)
      setPrefs(r.data)
      setState('saved')
    } catch {
      setState('failed')
    }
  }

  return (
    <main className="page narrow">
      <BackButton />
      <h1 className="page-title">{t('settings.title')}</h1>
      {loadFailed && (
        <p className="notice" role="alert">
          {t('settings.loadFailed')}
        </p>
      )}
      {!prefs && !loadFailed && <p className="loading">{t('common.loading')}</p>}
      {prefs && (
        <section className="card settings-card" aria-labelledby="email-title">
          <h2 id="email-title">{t('settings.emailTitle')}</h2>
          <p className="muted">{t('settings.emailIntro')}</p>
          <label className="settings-row">
            <input type="checkbox" checked={prefs.on} onChange={(e) => change({ ...prefs, on: e.target.checked })} />
            <span>{t('settings.emailOn')}</span>
          </label>
          <fieldset className="settings-days" disabled={!prefs.on}>
            <legend>{t('settings.days')}</legend>
            {DAYS.map((d) => (
              <label key={d} className="settings-day">
                <input
                  type="checkbox"
                  checked={prefs.days.includes(d)}
                  onChange={(e) => change({ ...prefs, days: e.target.checked ? [...prefs.days, d].sort() : prefs.days.filter((x) => x !== d) })}
                />
                <span>{t(`settings.day.${d}`)}</span>
              </label>
            ))}
          </fieldset>
          <label className="settings-row">
            <span>{t('settings.hour')}</span>
            <select value={prefs.hour} disabled={!prefs.on} onChange={(e) => change({ ...prefs, hour: Number(e.target.value) })}>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {`${String(h).padStart(2, '0')}:00`}
                </option>
              ))}
            </select>
          </label>
          {prefs.on && prefs.days.length === 0 && <p className="notice">{t('settings.noDays')}</p>}
          <p className="muted small-note">{t('settings.onceADay')}</p>
          <div className="settings-actions">
            <button type="button" className="button primary" onClick={save} disabled={state === 'saving'}>
              {state === 'saving' ? t('settings.saving') : t('settings.save')}
            </button>
            <span role="status" className="muted">
              {state === 'saved' ? t('settings.saved') : ''}
            </span>
          </div>
          {state === 'failed' && (
            <p className="notice" role="alert">
              {t('settings.saveFailed')}
            </p>
          )}
        </section>
      )}
    </main>
  )
}
