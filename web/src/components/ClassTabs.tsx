import { useTranslation } from 'react-i18next'
import { navigate } from '../router'
import { ElementIcon, useClassTheme, type Element } from '../elements'

// The class name and the tabs of a class: dashboard, grades, class settings, courses in the class
// (REQ-5.35), and open questions to grade (REQ-5.41).
// The class's pages take its colour, and its element's symbol shows beside its name (REQ-5.37).
export function ClassTabs({ classId, name, color, element, active }: { classId: string; name: string; color: string; element?: Element | null; active: 'dashboard' | 'grades' | 'manage' | 'courses' | 'toGrade' }) {
  const { t } = useTranslation()
  useClassTheme(color)
  const tabs: [typeof active, string, string][] = [
    ['dashboard', t('follow.dashboard'), `/teacher/class/${classId}`],
    ['grades', t('follow.grades'), `/teacher/class/${classId}/grades`],
    ['manage', t('follow.manage'), `/teacher/class/${classId}/manage`],
    ['courses', t('follow.courses'), `/teacher/class/${classId}/courses`],
    ['toGrade', t('follow.toGradeTab'), `/teacher/class/${classId}/to-grade`],
  ]
  return (
    <div className="card class-card">
      <div className="class-card-top" style={{ background: color }}>
        <h1 className="class-page-title" dir="auto">
          {element && (
            <span className="element-badge">
              <ElementIcon element={element} size={22} />
              <span className="visually-hidden">{t(`elements.${element}`)}</span>
            </span>
          )}
          {name}
        </h1>
      </div>
      <nav className="class-tabs" aria-label={name}>
        {tabs.map(([key, label, to]) => (
          <button key={key} type="button" className={`class-tab${key === active ? ' active' : ''}`} aria-current={key === active ? 'page' : undefined} onClick={() => navigate(to)}>
            {label}
          </button>
        ))}
      </nav>
    </div>
  )
}
