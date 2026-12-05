import { useTranslation } from 'react-i18next'
import type { LessonType } from '../lesson/types'

// Every lesson shows its type, in the person's language (REQ-4.20).
export function TypeChip({ type }: { type: LessonType }) {
  const { t } = useTranslation()
  return <span className={`type-chip type-${type}`}>{t(`lessonType.${type}`)}</span>
}

// The lesson's language code (HE, AR, EN), for teachers only (REQ-4.35, D-112).
export function LangChip({ language }: { language: string | undefined }) {
  const { t } = useTranslation()
  if (!language) return null
  const name = t(`library.lang.${language}`, { defaultValue: language })
  return (
    <span className="type-chip lang-chip" title={name}>
      <span aria-hidden="true" lang="en" translate="no">{language.toUpperCase()}</span>
      <span className="visually-hidden">{name}</span>
    </span>
  )
}

// A lesson's level, for teachers only (REQ-4.32). With `always`, level 1 shows too.
export function LevelChip({ level, always = false }: { level: number | undefined; always?: boolean }) {
  const { t } = useTranslation()
  const n = level || 1
  if (n < 2 && !always) return null
  return <span className={`type-chip level-chip level-${n}`}>{t('lessonType.level', { level: n })}</span>
}
