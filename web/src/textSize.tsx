import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { doc, getDoc, setDoc } from 'firebase/firestore'
import { db } from './site'
import { useSession } from './session'

// Bigger or smaller text in lessons (REQ-6.17, D-115): four sizes, normal first, so text never
// goes below 15 pixels (REQ-12.9). The choice is saved with the person's account (users/{uid}.textSize)
// and follows them to any computer; it is also kept in this browser so a lesson opens at once in the right size.
export const TEXT_SIZES = [1, 1.15, 1.3, 1.5]
const KEY = 'evolora.textSize'
let cached: number | null = null

function clamp(n: unknown): number {
  return typeof n === 'number' && Number.isInteger(n) ? Math.min(TEXT_SIZES.length - 1, Math.max(0, n)) : 0
}

export function useTextSize(): [number, (step: number) => void] {
  const { user } = useSession()
  const [size, setSize] = useState<number>(() => {
    if (cached !== null) return cached
    try {
      return clamp(Number(localStorage.getItem(KEY) ?? 0))
    } catch {
      return 0
    }
  })
  useEffect(() => {
    if (!user) return
    let live = true
    getDoc(doc(db, 'users', user.uid))
      .then((s) => {
        if (!live || !s.exists() || s.data().textSize === undefined) return
        cached = clamp(s.data().textSize)
        setSize(cached)
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [user])
  const change = (step: number) => {
    const next = clamp(size + step)
    if (next === size) return
    cached = next
    setSize(next)
    try {
      localStorage.setItem(KEY, String(next))
    } catch {
      // Without storage the size still applies now, and is saved with the account below.
    }
    if (user) void setDoc(doc(db, 'users', user.uid), { textSize: next }, { merge: true }).catch(() => {})
  }
  return [size, change]
}

// The zoom for a lesson at this size: everything inside the lesson grows together.
export const textZoom = (size: number) => ({ zoom: TEXT_SIZES[size] })

// The A− and A+ buttons, in the lesson's top bar.
export function TextSizeButtons({ size, onChange }: { size: number; onChange: (step: number) => void }) {
  const { t } = useTranslation()
  return (
    <div className="text-size no-print" role="group" aria-label={t('textSize.label')}>
      <button type="button" className="text-size-button" aria-label={t('textSize.smaller')} title={t('textSize.smaller')} disabled={size === 0} onClick={() => onChange(-1)}>
        <span aria-hidden="true">A−</span>
      </button>
      <button type="button" className="text-size-button big" aria-label={t('textSize.bigger')} title={t('textSize.bigger')} disabled={size === TEXT_SIZES.length - 1} onClick={() => onChange(1)}>
        <span aria-hidden="true">A+</span>
      </button>
    </div>
  )
}
