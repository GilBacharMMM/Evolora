import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { call } from '../api'

// The Read aloud button at the top of a long passage, on the far side from where reading starts
// (Gil, 2026-12-19; REQ-6.18, D-137). The first press asks the checking
// service for the passage's sound (made once by Google's speech service and kept); a small player
// then plays it, and the student can pause it and go back.
export function ReadAloud({ lessonId, place }: { lessonId: string; place: string }) {
  const { t } = useTranslation()
  const [state, setState] = useState<'idle' | 'loading' | 'failed' | { url: string }>('idle')
  if (typeof state === 'object') {
    return (
      <div className="read-aloud no-print">
        <audio className="read-aloud-player" controls autoPlay src={state.url} aria-label={t('readAloud.player')} />
      </div>
    )
  }
  return (
    <div className="read-aloud no-print">
      <button
        type="button"
        className="button secondary small read-aloud-button"
        disabled={state === 'loading'}
        onClick={async () => {
          setState('loading')
          try {
            setState({ url: (await call<{ url: string }>('readAloud', { lessonId, place })).url })
          } catch {
            setState('failed')
          }
        }}
      >
        <span aria-hidden="true">🔊 </span>
        {state === 'loading' ? t('readAloud.preparing') : t('readAloud.button')}
      </button>
      {state === 'failed' && <span className="muted small-note">{t('readAloud.failed')}</span>}
    </div>
  )
}
