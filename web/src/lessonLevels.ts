import { useEffect, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { db } from './site'

// Lesson levels (REQ-4.32, D-109), for teachers only: the database lets only teachers read them,
// so students never learn a lesson's level. Lessons with no level saved are level 1.
export function useLessonLevels(): Record<string, number> {
  const [levels, setLevels] = useState<Record<string, number>>({})
  useEffect(() => {
    let live = true
    getDocs(collection(db, 'lessonLevels'))
      .then((s) => live && setLevels(Object.fromEntries(s.docs.map((d) => [d.id, Number(d.data().level) || 1]))))
      .catch(() => {})
    return () => {
      live = false
    }
  }, [])
  return levels
}
