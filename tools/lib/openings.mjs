// For end-to-end tests on the shared test class: its courses run in order, so a lesson further on is
// locked for a student who has not done the earlier ones, and the checking service refuses it (D-133).
// A test that answers such a lesson first opens it early for its students, as a teacher would
// (REQ-5.20), and takes the opening away again when it ends.
import { addDoc, collection, deleteDoc, serverTimestamp } from 'firebase/firestore'

// ldb: the loading program's connection. Returns a function that removes the openings again.
export async function openForTest(ldb, classId, lessonIds, studentIds) {
  const refs = []
  for (const lessonId of lessonIds) {
    refs.push(await addDoc(collection(ldb, 'classes', classId, 'openings'), { lessonId, everyone: false, studentIds, createdBy: 'evolora-loader', createdAt: serverTimestamp() }))
  }
  return async () => {
    for (const r of refs) await deleteDoc(r)
  }
}
