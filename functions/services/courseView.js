// The course page's second view (REQ-6.19, D-148): the student's choice between "in order" and
// "summaries at the end", kept in courseViews/{uid}, with counts per class for Gil: course-page
// visits in each view and presses of the switch. Only this service writes there.

import { FieldValue } from 'firebase-admin/firestore'
import { HttpsError } from 'firebase-functions/v2/https'
import { db, onCallAgreed, validId } from './common.js'

const VIEWS = ['inOrder', 'atEnd']

// { classId, view? }: without view, a visit to the course page: counted under the saved view,
// which is returned. With view, a press of the switch: the choice is saved and the press counted.
export const courseView = onCallAgreed(async (request) => {
  if (!request.auth) throw new HttpsError('unauthenticated', 'Sign in first.')
  const { classId, view } = request.data || {}
  if (!validId(classId)) throw new HttpsError('invalid-argument', 'Missing class.')
  if (view !== undefined && !VIEWS.includes(view)) throw new HttpsError('invalid-argument', 'No such view.')
  const uid = request.auth.uid
  const m = await db.doc(`memberships/${uid}`).get()
  if (!(m.exists && (m.data().classIds || []).includes(classId))) throw new HttpsError('permission-denied', 'Not your class.')
  const ref = db.doc(`courseViews/${uid}`)
  return db.runTransaction(async (tx) => {
    const doc = await tx.get(ref)
    const saved = VIEWS.includes(doc.data()?.view) ? doc.data().view : 'inOrder'
    const shown = view || saved
    const count = view ? { switches: FieldValue.increment(1) } : { [shown]: FieldValue.increment(1) }
    tx.set(ref, { view: shown, byClass: { [classId]: count }, at: FieldValue.serverTimestamp() }, { merge: true })
    return { view: shown }
  })
})
